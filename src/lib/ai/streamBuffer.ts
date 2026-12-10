export interface StreamBufferOptions {
  intervalMs?: number;
  now?: () => number;
  setTimeoutFn?: (fn: () => void, ms: number) => unknown;
  clearTimeoutFn?: (handle: unknown) => void;
}

/**
 * Batches streamed text deltas, flushing at most once per interval (50 ms
 * by default) and immediately on `flush()` (the Done signal). After
 * `dispose()` nothing is ever flushed again.
 */
export class StreamBuffer {
  private buffer = "";
  private timer: unknown = null;
  private lastFlushAt: number;
  private disposed = false;
  private readonly intervalMs: number;
  private readonly now: () => number;
  private readonly schedule: (fn: () => void, ms: number) => unknown;
  private readonly unschedule: (handle: unknown) => void;

  constructor(
    private readonly onFlush: (text: string) => void,
    options: StreamBufferOptions = {},
  ) {
    this.intervalMs = options.intervalMs ?? 50;
    this.now = options.now ?? (() => Date.now());
    this.schedule =
      options.setTimeoutFn ?? ((fn, ms) => setTimeout(fn, ms));
    this.unschedule =
      options.clearTimeoutFn ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
    this.lastFlushAt = this.now();
  }

  push(delta: string): void {
    if (this.disposed || delta.length === 0) return;
    this.buffer += delta;
    const elapsed = this.now() - this.lastFlushAt;
    if (elapsed >= this.intervalMs) {
      this.flushNow();
      return;
    }
    if (this.timer === null) {
      this.timer = this.schedule(() => this.flushNow(), this.intervalMs - elapsed);
    }
  }

  /** Final flush, for when the stream completes. */
  flush(): void {
    if (this.disposed) return;
    this.flushNow();
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer !== null) {
      this.unschedule(this.timer);
      this.timer = null;
    }
    this.buffer = "";
  }

  private flushNow(): void {
    if (this.timer !== null) {
      this.unschedule(this.timer);
      this.timer = null;
    }
    if (this.buffer.length === 0) return;
    const text = this.buffer;
    this.buffer = "";
    this.lastFlushAt = this.now();
    this.onFlush(text);
  }
}

export function createStreamBuffer(
  onFlush: (text: string) => void,
  options?: StreamBufferOptions,
): StreamBuffer {
  return new StreamBuffer(onFlush, options);
}
