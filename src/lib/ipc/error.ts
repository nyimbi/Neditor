export interface IpcError {
  code: string;
  message: string;
  retriable: boolean;
}

export function toIpcError(value: unknown): IpcError {
  if (typeof value === "object" && value !== null) {
    const candidate = value as { code?: unknown; message?: unknown; retriable?: unknown };
    if (typeof candidate.code === "string" && typeof candidate.message === "string") {
      return { code: candidate.code, message: candidate.message, retriable: candidate.retriable === true };
    }
  }
  return { code: "unknown", message: String(value), retriable: false };
}
