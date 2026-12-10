import type { LocalModel } from "../ipc/localModels.js";

export function formatOllamaModelSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

export function formatOllamaModelOption(model: LocalModel): string {
  return [
    model.name,
    model.sizeBytes ? formatOllamaModelSize(model.sizeBytes) : "",
    model.contextLength ? `${model.contextLength.toLocaleString()} ctx` : "",
    model.loaded ? "loaded" : "",
  ]
    .filter(Boolean)
    .join(" | ");
}

export function shouldSelectFirstOllamaModel(
  models: LocalModel[],
  currentModel: string,
  profileModel: string,
): boolean {
  if (!models.length) return false;
  const current = currentModel.trim();
  if (!current) return true;
  if (models.some((model) => model.name === current)) return false;
  return current === profileModel.trim();
}
