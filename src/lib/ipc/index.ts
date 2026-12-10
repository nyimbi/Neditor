import { Channel, invoke } from "@tauri-apps/api/core";
import { toIpcError } from "./error.js";

export type IndexPhase = "scan" | "chunk" | "embed" | "done";

export interface IndexProgress {
  phase: IndexPhase;
  done: number;
  total: number;
}

export interface IndexStatus {
  files: number;
  chunks: number;
  embedded: number;
  embeddingModel: string | null;
  running: boolean;
  lastError: string | null;
}

/** The shared fixture shape, checked by both the Rust and TypeScript tests. */
export interface IndexFixture {
  progress: IndexProgress;
  status: IndexStatus;
}

/** Start indexing a workspace. Returns at once; progress arrives on the channel. */
export async function indexOpen(
  workspaceRoot: string,
  onProgress: (progress: IndexProgress) => void,
): Promise<void> {
  const channel = new Channel<IndexProgress>();
  channel.onmessage = onProgress;
  try {
    await invoke<void>("index_open", { workspaceRoot, onProgress: channel });
  } catch (error) {
    throw toIpcError(error);
  }
}

/** Read the current index status for a workspace. */
export async function indexStatus(workspaceRoot: string): Promise<IndexStatus> {
  try {
    return await invoke<IndexStatus>("index_status", { workspaceRoot });
  } catch (error) {
    throw toIpcError(error);
  }
}

/** Ask the running index job for a workspace to stop between files. */
export async function indexCancel(workspaceRoot: string): Promise<void> {
  try {
    await invoke<void>("index_cancel", { workspaceRoot });
  } catch (error) {
    throw toIpcError(error);
  }
}
