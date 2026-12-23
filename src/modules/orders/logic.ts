import type { OpenRun } from "@/modules/runs/types";

export type SectionChoice = { runId: string | null; dropPointId: string | null };

/**
 * Default slot and pickup point for one shop at checkout (BUSINESS_RULES R5.2): the next
 * open run, preferring one that serves the shopper's chosen pickup point; the pickup point
 * is that choice when the run serves it, otherwise the run's first point.
 */
export function defaultChoice(
  runs: readonly OpenRun[],
  preferredDropPointId: string | null,
  now: Date,
): SectionChoice {
  const open = runs
    .filter((r) => r.cutoffAt.getTime() > now.getTime())
    .sort((a, b) => a.cutoffAt.getTime() - b.cutoffAt.getTime());
  const run =
    (preferredDropPointId && open.find((r) => r.dropPointIds.includes(preferredDropPointId))) ||
    open[0];
  if (!run) return { runId: null, dropPointId: null };
  return { runId: run.id, dropPointId: pointForRun(run, preferredDropPointId) };
}

/** Keep the current pickup point when the new run serves it; otherwise its first point. */
export function pointForRun(run: OpenRun, current: string | null): string | null {
  if (current && run.dropPointIds.includes(current)) return current;
  return run.dropPointIds[0] ?? null;
}

/** Messages from place_order / cancel_suborder that are safe to show as they are. */
export function friendlyOrderError(message: string | undefined, code: string | undefined): string {
  if (code === "42501") {
    return /students/i.test(message ?? "")
      ? "Switch to your student workspace to place orders."
      : "Sign in again to continue.";
  }
  if ((code === "P0001" || code === "22023") && message && message.length < 200) return message;
  return "Something went wrong. Nothing was charged — please try again.";
}
