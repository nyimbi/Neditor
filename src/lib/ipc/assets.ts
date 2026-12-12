export interface MissingAsset {
  document: string;
  line: number;
  link: string;
}

export interface UnusedAsset {
  path: string;
  bytes: number;
}

export interface AssetAudit {
  missing: MissingAsset[];
  unused: UnusedAsset[];
}

export async function auditAssets(workspaceRoot: string): Promise<AssetAudit> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<AssetAudit>("audit_assets", { workspaceRoot });
}
