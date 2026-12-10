use std::{
    collections::{HashMap, VecDeque},
    future::Future,
    pin::Pin,
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc, Mutex,
    },
    task::{Context, Poll, Waker},
};

/// Who is waiting for a generation slot on a host.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Priority {
    Interactive,
    Background,
}

struct Waiter {
    id: u64,
    priority: Priority,
    waker: Waker,
}

#[derive(Default)]
struct HostState {
    limit: usize,
    active: usize,
    waiters: VecDeque<Waiter>,
}

/// Per-host generation queue. At most `limit` generations run at once per
/// host (default 1, user setting clamped to 1..=4). Interactive waiters are
/// granted slots ahead of queued background work; dropping a waiting acquire
/// future removes its waiter. Background callers release the permit between
/// embedding batches so interactive work can take the slot.
#[derive(Clone)]
pub(crate) struct HostQueue {
    hosts: Arc<Mutex<HashMap<String, HostState>>>,
    default_limit: usize,
    next_id: Arc<AtomicU64>,
}

impl Default for HostQueue {
    fn default() -> Self {
        Self::with_limit(1)
    }
}

impl HostQueue {
    pub(crate) fn new() -> Self {
        Self::default()
    }

    pub(crate) fn with_limit(limit: usize) -> Self {
        HostQueue {
            hosts: Arc::new(Mutex::new(HashMap::new())),
            default_limit: limit.clamp(1, 4),
            next_id: Arc::new(AtomicU64::new(1)),
        }
    }

    /// Change the concurrent-generation limit for one host (clamped 1..=4)
    /// and wake waiters that may now fit.
    pub(crate) fn set_limit(&self, host: &str, limit: usize) {
        let mut hosts = self.hosts.lock().expect("host queue");
        let mut wake = Vec::new();
        if let Some(state) = hosts.get_mut(host) {
            state.limit = limit.clamp(1, 4);
            while state.active + wake.len() < state.limit {
                match state.waiters.front() {
                    Some(front) => wake.push(front.waker.clone()),
                    None => break,
                }
                break;
            }
        }
        drop(hosts);
        for waker in wake {
            waker.wake();
        }
    }

    pub(crate) fn acquire(&self, host: &str, priority: Priority) -> AcquireFuture {
        AcquireFuture {
            queue: self.clone(),
            host: host.to_string(),
            priority,
            id: self.next_id.fetch_add(1, Ordering::SeqCst),
            granted: Arc::new(AtomicBool::new(false)),
        }
    }

    fn remove_waiter(&self, host: &str, id: u64) {
        let mut hosts = self.hosts.lock().expect("host queue");
        if let Some(state) = hosts.get_mut(host) {
            state.waiters.retain(|waiter| waiter.id != id);
        }
    }

    fn wake_front(&self, host: &str) {
        let waker = {
            let hosts = self.hosts.lock().expect("host queue");
            hosts
                .get(host)
                .and_then(|state| state.waiters.front())
                .map(|front| front.waker.clone())
        };
        if let Some(waker) = waker {
            waker.wake();
        }
    }
}

/// Holds one generation slot. Dropping it (or calling `release`) frees the
/// slot and wakes the next waiter in priority order.
pub(crate) struct Permit {
    queue: HostQueue,
    host: String,
    released: bool,
}

impl Permit {
    pub(crate) fn release(mut self) {
        self.release_inner();
    }

    fn release_inner(&mut self) {
        if self.released {
            return;
        }
        self.released = true;
        {
            let mut hosts = self.queue.hosts.lock().expect("host queue");
            if let Some(state) = hosts.get_mut(&self.host) {
                state.active = state.active.saturating_sub(1);
            }
        }
        self.queue.wake_front(&self.host);
    }
}

impl Drop for Permit {
    fn drop(&mut self) {
        self.release_inner();
    }
}

/// Future returned by `HostQueue::acquire`. Dropping it while pending
/// removes the waiter so a cancelled acquire never consumes a slot later.
pub(crate) struct AcquireFuture {
    queue: HostQueue,
    host: String,
    priority: Priority,
    id: u64,
    granted: Arc<AtomicBool>,
}

impl Future for AcquireFuture {
    type Output = Permit;

    fn poll(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Permit> {
        let mut hosts = self.queue.hosts.lock().expect("host queue");
        let state = hosts.entry(self.host.clone()).or_insert_with(|| HostState {
            limit: self.queue.default_limit,
            active: 0,
            waiters: VecDeque::new(),
        });
        if let Some(position) = state.waiters.iter().position(|waiter| waiter.id == self.id) {
            state.waiters[position].waker = cx.waker().clone();
            if position == 0 && state.active < state.limit {
                state.waiters.pop_front();
                state.active += 1;
                self.granted.store(true, Ordering::SeqCst);
                return Poll::Ready(Permit {
                    queue: self.queue.clone(),
                    host: self.host.clone(),
                    released: false,
                });
            }
            return Poll::Pending;
        }
        if state.active < state.limit && state.waiters.is_empty() {
            state.active += 1;
            self.granted.store(true, Ordering::SeqCst);
            return Poll::Ready(Permit {
                queue: self.queue.clone(),
                host: self.host.clone(),
                released: false,
            });
        }
        let waiter = Waiter {
            id: self.id,
            priority: self.priority,
            waker: cx.waker().clone(),
        };
        match self.priority {
            Priority::Interactive => {
                let insert_at = state
                    .waiters
                    .iter()
                    .position(|queued| queued.priority == Priority::Background)
                    .unwrap_or(state.waiters.len());
                state.waiters.insert(insert_at, waiter);
            }
            Priority::Background => state.waiters.push_back(waiter),
        }
        Poll::Pending
    }
}

impl Drop for AcquireFuture {
    fn drop(&mut self) {
        if !self.granted.load(Ordering::SeqCst) {
            self.queue.remove_waiter(&self.host, self.id);
            self.queue.wake_front(&self.host);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[tokio::test]
    async fn limit_holds_one_generation_per_host() {
        let queue = HostQueue::new();
        let first = queue.acquire("host-a", Priority::Interactive).await;
        let timed_out = tokio::time::timeout(
            Duration::from_millis(50),
            queue.acquire("host-a", Priority::Interactive),
        )
        .await;
        assert!(timed_out.is_err(), "second acquire must wait for the slot");
        drop(first);
        let second = tokio::time::timeout(
            Duration::from_secs(1),
            queue.acquire("host-a", Priority::Interactive),
        )
        .await
        .expect("slot frees after release");
        drop(second);
    }

    #[tokio::test]
    async fn interactive_overtakes_queued_background() {
        let queue = HostQueue::new();
        let holder = queue.acquire("host-a", Priority::Interactive).await;
        let order = Arc::new(AtomicU64::new(0));
        let background_order = {
            let queue = queue.clone();
            let order = order.clone();
            tokio::spawn(async move {
                let _permit = queue.acquire("host-a", Priority::Background).await;
                order.fetch_add(1, Ordering::SeqCst)
            })
        };
        tokio::time::sleep(Duration::from_millis(30)).await;
        let interactive_order = {
            let queue = queue.clone();
            let order = order.clone();
            tokio::spawn(async move {
                let _permit = queue.acquire("host-a", Priority::Interactive).await;
                order.fetch_add(1, Ordering::SeqCst)
            })
        };
        tokio::time::sleep(Duration::from_millis(30)).await;
        drop(holder);
        let interactive_seen = tokio::time::timeout(Duration::from_secs(2), interactive_order)
            .await
            .expect("interactive completes")
            .expect("task");
        let background_seen = tokio::time::timeout(Duration::from_secs(2), background_order)
            .await
            .expect("background completes")
            .expect("task");
        assert_eq!(interactive_seen, 0);
        assert_eq!(background_seen, 1);
    }

    #[tokio::test]
    async fn a_cancelled_waiter_is_removed() {
        let queue = HostQueue::new();
        let holder = queue.acquire("host-a", Priority::Interactive).await;
        {
            let pending = queue.acquire("host-a", Priority::Background);
            tokio::pin!(pending);
            assert!(pending
                .as_mut()
                .poll(&mut Context::from_waker(std::task::Waker::noop()))
                .is_pending());
        }
        {
            let hosts = queue.hosts.lock().expect("hosts");
            let state = hosts.get("host-a").expect("host state");
            assert_eq!(state.waiters.len(), 0, "cancelled waiter removed on drop");
        }
        drop(holder);
    }

    #[tokio::test]
    async fn limits_are_clamped_and_independent_per_host() {
        let queue = HostQueue::with_limit(99);
        let a1 = queue.acquire("host-a", Priority::Interactive).await;
        let a2 = queue.acquire("host-a", Priority::Interactive).await;
        let a3 = queue.acquire("host-a", Priority::Interactive).await;
        let a4 = queue.acquire("host-a", Priority::Interactive).await;
        let timed_out = tokio::time::timeout(
            Duration::from_millis(30),
            queue.acquire("host-a", Priority::Interactive),
        )
        .await;
        assert!(timed_out.is_err(), "limit clamps to 4");
        // A different host has its own slots.
        let _b1 = queue.acquire("host-b", Priority::Interactive).await;
        drop((a1, a2, a3, a4));
    }
}
