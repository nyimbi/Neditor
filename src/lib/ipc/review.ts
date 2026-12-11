import { invoke } from "@tauri-apps/api/core";
import { toIpcError } from "./error.js";

export interface ReviewLoadRequest {
  workspaceRoot: string;
  docPath: string;
}

export interface ReviewLoadResponse {
  file: Record<string, unknown> | null;
  hash: string | null;
}

export interface ReviewSaveRequest {
  workspaceRoot: string;
  docPath: string;
  file: unknown;
  expectedHash?: string | null;
}

export interface ReviewSaveResponse {
  hash: string;
}

export interface ReviewMoveRequest {
  workspaceRoot: string;
  fromPath: string;
  toPath: string;
  copy?: boolean;
}

/** The shared fixture shape, checked by both the Rust and TypeScript tests. */
export interface ReviewFixture {
  loadRequest: ReviewLoadRequest;
  loadResponse: ReviewLoadResponse;
  saveRequest: ReviewSaveRequest;
  saveResponse: ReviewSaveResponse;
  moveRequest: ReviewMoveRequest;
}

export async function reviewLoad(request: ReviewLoadRequest): Promise<ReviewLoadResponse> {
  try {
    return await invoke<ReviewLoadResponse>("review_load", { request });
  } catch (error) {
    throw toIpcError(error);
  }
}

export async function reviewSave(request: ReviewSaveRequest): Promise<ReviewSaveResponse> {
  try {
    return await invoke<ReviewSaveResponse>("review_save", { request });
  } catch (error) {
    throw toIpcError(error);
  }
}

export async function reviewMove(request: ReviewMoveRequest): Promise<void> {
  try {
    await invoke<void>("review_move", { request });
  } catch (error) {
    throw toIpcError(error);
  }
}
