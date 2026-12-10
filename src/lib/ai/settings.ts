export interface AiSettings {
  inline: boolean;
  remoteAllowed: boolean;
  grounding: "free" | "prefer" | "strict";
  ghostText: boolean;
  agentRuns: boolean;
  keepRunHistory: boolean;
}

export const defaultAiSettings: AiSettings = {
  inline: false,
  remoteAllowed: false,
  grounding: "free",
  ghostText: false,
  agentRuns: false,
  keepRunHistory: true,
};

const GROUNDING_MODES = ["free", "prefer", "strict"] as const;

function booleanValue(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

/** Keep the known fields with valid values; drop everything else. */
export function normalizeAiSettings(value: unknown): AiSettings {
  const record = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const grounding = GROUNDING_MODES.find((mode) => mode === record.grounding) ?? defaultAiSettings.grounding;
  return {
    inline: booleanValue(record.inline, defaultAiSettings.inline),
    remoteAllowed: booleanValue(record.remoteAllowed, defaultAiSettings.remoteAllowed),
    grounding,
    ghostText: booleanValue(record.ghostText, defaultAiSettings.ghostText),
    agentRuns: booleanValue(record.agentRuns, defaultAiSettings.agentRuns),
    keepRunHistory: booleanValue(record.keepRunHistory, defaultAiSettings.keepRunHistory),
  };
}
