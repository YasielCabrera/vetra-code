import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";

/**
 * API-equivalent USD for a thread's finished provider turns. The server prices
 * each turn as it ends, so the sum only grows: compaction shrinks occupancy,
 * never this.
 */
export function sumProviderTurnCostUsd(
  providerTurns: ReadonlyArray<{
    readonly turnTokenUsage?: { readonly costUsd?: number | undefined } | undefined;
  }>,
): number {
  let total = 0;
  for (const turn of providerTurns) {
    const cost = turn.turnTokenUsage?.costUsd;
    if (typeof cost === "number" && Number.isFinite(cost) && cost > 0) total += cost;
  }
  return total;
}

/** Puts the thread's running cost on a snapshot that came from a source without one. */
export function withThreadCost(
  snapshot: ContextWindowSnapshot | null,
  costUsd: number,
): ContextWindowSnapshot | null {
  if (snapshot === null || !(costUsd > 0) || snapshot.costUsd !== null) return snapshot;
  return { ...snapshot, costUsd, costSource: "modelPriced" };
}

/** Providers whose live usage we can turn into API-equivalent dollars. */
export function canPriceThreadCost(provider: string | null | undefined): boolean {
  switch (provider) {
    case "claudeAgent":
    case "claude":
    case "codex":
      return true;
    default:
      return false;
  }
}

const formats = new Map<string, Intl.NumberFormat>();

function formatFraction(value: number, locale: string | undefined): string {
  const key = locale ?? "";
  let format = formats.get(key);
  if (!format) {
    format = new Intl.NumberFormat(locale, { maximumFractionDigits: 1, useGrouping: false });
    formats.set(key, format);
  }
  return format.format(value);
}

// Callers pass `useFormattingLocale()` so the React Compiler re-formats on a language switch.
export function formatContextWindowTokens(
  value: number | null,
  locale: string | undefined,
): string {
  if (value === null || !Number.isFinite(value)) {
    return "0";
  }
  if (value < 1_000) {
    return `${Math.round(value)}`;
  }
  if (value < 10_000) {
    return `${formatFraction(Math.round(value / 100) / 10, locale)}k`;
  }
  if (value < 999_500) {
    return `${Math.round(value / 1_000)}k`;
  }
  return `${formatFraction(Math.round(value / 100_000) / 10, locale)}m`;
}
