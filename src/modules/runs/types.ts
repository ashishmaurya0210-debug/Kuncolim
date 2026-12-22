/**
 * What a shop card shows about the shop's next delivery run.
 * Filled from real runs in Phase 4; until then pages pass null and no run figures appear.
 */
export type RunSummary = {
  /** e.g. "5–6 PM" (Asia/Kolkata) */
  dropWindowLabel: string;
  /** e.g. "3 PM" */
  orderByLabel: string;
  totalPaise: number;
  minimumPaise: number;
};
