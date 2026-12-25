/**
 * Phase 5 fulfilment: pure helpers shared by student, seller and admin screens.
 * The server decides every rule (deadlines, kinds, eligibility); these only turn its answers
 * into words and lists. BUSINESS_RULES R7–R9, R12.
 */

export type CancelKind =
  "free" | "late" | "after_order_by" | "no_reschedule" | "after_reschedule" | "no_fault";

export type RescheduleReason = "used" | "perishable" | "no_run";

export type RescheduleOption =
  | { available: true; runId: string; deliveryStartAt: Date; deliveryEndAt: Date }
  | { available: false; reason: RescheduleReason | null };

/** What the signed-in student may do with one suborder right now (from get_my_order_options). */
export type SuborderOptions = {
  cancel: { allowed: boolean; kind: CancelKind | null };
  cantCollect: { allowed: boolean; cancelKind: CancelKind | null; reschedule: RescheduleOption };
  rescheduled: boolean;
  freeCancelUntil: Date | null;
  cutoffAt: Date | null;
  deliveryEndAt: Date | null;
};

const CANCEL_KINDS: readonly CancelKind[] = [
  "free",
  "late",
  "after_order_by",
  "no_reschedule",
  "after_reschedule",
  "no_fault",
];

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === "object" ? (v as Raw) : {});
const date = (v: unknown): Date | null => (typeof v === "string" ? new Date(v) : null);
const kind = (v: unknown): CancelKind | null =>
  CANCEL_KINDS.includes(v as CancelKind) ? (v as CancelKind) : null;

export function parseOptions(raw: unknown): SuborderOptions | null {
  if (!raw || typeof raw !== "object") return null;
  const r = obj(raw);
  const cancel = obj(r.cancel);
  const cc = obj(r.cant_collect);
  const rs = obj(cc.reschedule);
  const reschedule: RescheduleOption =
    rs.available === true && typeof rs.run_id === "string"
      ? {
          available: true,
          runId: rs.run_id,
          deliveryStartAt: new Date(String(rs.delivery_start_at)),
          deliveryEndAt: new Date(String(rs.delivery_end_at)),
        }
      : {
          available: false,
          reason: ["used", "perishable", "no_run"].includes(rs.reason as string)
            ? (rs.reason as RescheduleReason)
            : null,
        };
  return {
    cancel: { allowed: cancel.allowed === true, kind: kind(cancel.kind) },
    cantCollect: { allowed: cc.allowed === true, cancelKind: kind(cc.cancel_kind), reschedule },
    rescheduled: r.rescheduled === true,
    freeCancelUntil: date(r.free_cancel_until),
    cutoffAt: date(r.cutoff_at),
    deliveryEndAt: date(r.delivery_end_at),
  };
}

/** How a cancelled order is described to its student. Sellers never see these (R12.2). */
export const CANCEL_KIND_LABELS: Record<CancelKind, string> = {
  free: "Cancelled for free",
  late: "Cancelled late",
  after_order_by: "Cancelled after the order-by time",
  no_reschedule: "Cancelled — no later delivery was possible",
  after_reschedule: "Cancelled after rescheduling",
  no_fault: "Cancelled — not counted against you",
};

/** The pilot records behaviour for review only (R12.2); every warning says so. */
export const PILOT_NOTE = "During the pilot this record has no effect on your account.";

/**
 * The factual warning shown before a student confirms a cancellation (R9.2–R9.5).
 * `freeUntil` and `orderBy` are already formatted times, e.g. "2:30 PM".
 */
export function cancelWarning(k: CancelKind, ctx: { freeUntil: string; orderBy: string }): string {
  switch (k) {
    case "free":
      return `Free to cancel until ${ctx.freeUntil}. Your other shops’ parts stay as they are.`;
    case "late":
      return `Free cancellation ended at ${ctx.freeUntil}. Cancelling now is recorded as a late cancellation. ${PILOT_NOTE}`;
    case "after_order_by":
      return `The order-by time (${ctx.orderBy}) has passed and the shop is preparing this delivery. Cancelling now is recorded as a cancellation after the order-by time. You could reschedule once instead. ${PILOT_NOTE}`;
    case "no_reschedule":
      return `There is no later delivery this order can move to. Cancelling now is recorded as a cancellation with no reschedule possible. ${PILOT_NOTE}`;
    case "after_reschedule":
      return `You have already rescheduled this order, so it can’t be cancelled the usual way. Cancelling now is recorded as a cancellation after rescheduling. ${PILOT_NOTE}`;
    case "no_fault":
      return "The shop changed this order, so cancelling now is not counted against you.";
  }
}

export function rescheduleReasonText(reason: RescheduleReason | null): string {
  switch (reason) {
    case "used":
      return "You have already rescheduled this order once.";
    case "perishable":
      return "Fresh items can only move to the next day’s delivery, and there isn’t one to your pickup point.";
    default:
      return "There is no later delivery to your pickup point yet.";
  }
}

export type Decision = "pack" | "deliver_anyway" | "move";

/** Buttons a shop gets for a closed run (R8.2): one tap if it goes ahead, else its two choices. */
export function decisionChoices(run: {
  totalAtCutoffPaise: number;
  minimumPaise: number;
  mustGo: boolean;
}): Decision[] {
  return run.mustGo || run.totalAtCutoffPaise >= run.minimumPaise
    ? ["pack"]
    : ["deliver_anyway", "move"];
}

export const DECISION_LABELS: Record<Decision, string> = {
  pack: "Confirm and pack",
  deliver_anyway: "Deliver anyway",
  move: "Move",
};

/** One plain line under each decision button (sellers and admins see the same words). */
export const DECISION_HELP: Record<Decision, string> = {
  pack: "Accept the orders and pack them for this delivery.",
  deliver_anyway: "Deliver even though the total is below the minimum.",
  move: "Students who agreed go to the next delivery; the others are cancelled, with no penalty for anyone.",
};

/** How far a delivery is from its minimum: shown as "₹130 to go" (open) or "₹130 short" (closed). */
export function minimumGap(
  totalPaise: number,
  minimumPaise: number,
): { reached: boolean; gapPaise: number } {
  const gap = Math.max(0, minimumPaise - totalPaise);
  return { reached: gap === 0, gapPaise: gap };
}

/** The student's choice for a missed minimum, in plain words (R8.3). */
export function fallbackText(fallback: "move" | "cancel" | string | null): string {
  return fallback === "move"
    ? "If the minimum isn’t reached: move to your next delivery"
    : "If the minimum isn’t reached: cancel";
}

const orders = (n: number) => `${n} order${n === 1 ? "" : "s"}`;

/** What a decision will do, shown before the shop (or an admin) confirms it. */
export function decisionText(d: "pack" | "deliver_anyway", orderCount: number): string {
  const one = orderCount === 1;
  if (d === "pack") {
    return one
      ? "Accept the order and pack it for this delivery."
      : `Accept all ${orderCount} orders and pack them for this delivery.`;
  }
  return one
    ? "Deliver the order even though the total is below your minimum. It is accepted now and you pack it for this delivery."
    : `Deliver all ${orderCount} orders even though the total is below your minimum. They are accepted now and you pack them for this delivery.`;
}

/** Move preview (R8.4): who moves where, who is cancelled no-fault. */
export function movePreviewText(p: {
  moving: number;
  cancelling: number;
  targets: string;
}): string {
  const parts: string[] = [];
  if (p.moving) {
    parts.push(
      `${orders(p.moving)} that agreed to move ${p.moving === 1 ? "goes" : "go"} to ${p.targets} with a new PIN.`,
    );
  }
  if (p.cancelling) {
    const one = p.cancelling === 1;
    parts.push(
      `${orders(p.cancelling)} that didn’t agree (or ${one ? "was" : "were"} already moved once) ${one ? "is" : "are"} cancelled — not counted against the students.`,
    );
  }
  return parts.join(" ");
}

export function moveBlockedText(blocked: number): string {
  const one = blocked === 1;
  return `Move isn’t possible: ${orders(blocked)} that agreed to move ${one ? "has" : "have"} no later delivery to ${one ? "its" : "their"} pickup point. Deliver anyway instead.`;
}

/** Out-of-stock preview (R7.4): what happens to open orders that include the item. */
export function unavailablePreviewText(p: {
  name: string;
  affected: number;
  cancelCount: number;
  protectedCount: number;
}): { affected: string | null; protected: string | null } {
  const a = p.affected === 1;
  const k = p.protectedCount === 1;
  return {
    affected: p.affected
      ? `${p.affected} open order${a ? "" : "s"} ${a ? "includes" : "include"} ${p.name}. It will be removed from ${a ? "it" : "them"} at a revised price${
          p.cancelCount
            ? `; ${p.cancelCount} left empty will be cancelled (not counted against the student)`
            : ""
        }.`
      : null,
    protected: p.protectedCount
      ? `${p.protectedCount} accepted order${k ? "" : "s"} ${k ? "keeps" : "keep"} ${p.name}. If you can’t supply ${k ? "it" : "them"}, report it from the order.`
      : null,
  };
}

type PackItem = { name: string; packSize: string | null; options: string[]; quantity: number };
type PackOrder = {
  code: string;
  status: string;
  dropPointName: string;
  carriedOver: "moved" | "rescheduled" | null;
  codPaise: number;
  items: PackItem[];
};

const OPEN = new Set(["confirmed", "approved", "ready"]);

/** Picking list (R8.5): total quantity of each item and variant across the run's open orders. */
export function pickingList(
  orders: readonly PackOrder[],
): { label: string; detail: string; quantity: number }[] {
  const map = new Map<string, { label: string; detail: string; quantity: number }>();
  for (const o of orders) {
    if (!OPEN.has(o.status)) continue;
    for (const i of o.items) {
      const detail = [i.packSize, ...i.options].filter(Boolean).join(" · ");
      const key = `${i.name}\u0000${detail}`;
      const row = map.get(key) ?? { label: i.name, detail, quantity: 0 };
      row.quantity += i.quantity;
      map.set(key, row);
    }
  }
  return [...map.values()].sort(
    (a, b) => a.label.localeCompare(b.label) || a.detail.localeCompare(b.detail),
  );
}

/** Packing list (R8.5): open orders grouped by pickup point (admin order), then by code. */
export function packingGroups<T extends PackOrder>(
  orders: readonly T[],
  pointOrder: readonly string[],
): { dropPointName: string; orders: T[]; codPaise: number }[] {
  const groups = new Map<string, T[]>();
  for (const o of orders) {
    if (!OPEN.has(o.status)) continue;
    groups.set(o.dropPointName, [...(groups.get(o.dropPointName) ?? []), o]);
  }
  const rank = (name: string) => {
    const i = pointOrder.indexOf(name);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  return [...groups.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([dropPointName, list]) => ({
      dropPointName,
      orders: [...list].sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true })),
      codPaise: list.reduce((sum, o) => sum + o.codPaise, 0),
    }));
}

export type PickupStatus =
  | "not_found"
  | "invalid_pin_format"
  | "changed"
  | "cancelled"
  | "already_collected"
  | "closed"
  | "rescheduled"
  | "not_today"
  | "expired"
  | "not_ready"
  | "not_arrived"
  | "locked"
  | "wrong_pin"
  | "ok"
  | "amount_mismatch"
  | "collected";

/** Words for each answer of check_pickup / complete_pickup (R8.6). Never includes the PIN. */
export function pickupMessage(r: {
  status: PickupStatus;
  attemptsLeft?: number;
  dropPoint?: string | null;
  codDue?: string;
  when?: string;
}): { tone: "ok" | "warn" | "error"; text: string } {
  switch (r.status) {
    case "ok":
      return { tone: "ok", text: "PIN matches. Check the items and take the cash." };
    case "collected":
      return { tone: "ok", text: "Handed over and recorded." };
    case "wrong_pin":
      return {
        tone: "error",
        text: `Wrong PIN. ${r.attemptsLeft ?? 0} ${r.attemptsLeft === 1 ? "try" : "tries"} left before the order locks.`,
      };
    case "locked":
      return {
        tone: "error",
        text: "Too many wrong PINs — this order is locked. Ask the Kuncolim team to reset it.",
      };
    case "invalid_pin_format":
      return { tone: "warn", text: "Enter the 4-digit PIN from the student’s phone." };
    case "not_found":
      return { tone: "error", text: "No order with that code in your shop. Check the code." };
    case "cancelled":
      return { tone: "error", text: "This order was cancelled. Don’t hand it over." };
    case "already_collected":
      return { tone: "warn", text: "This order was already collected. Don’t hand it over again." };
    case "closed":
      return { tone: "error", text: "This order is closed. Don’t hand it over." };
    case "rescheduled":
      return {
        tone: "error",
        text: `This order was moved to another delivery${r.when ? ` (${r.when})` : ""}. Don’t hand it over now.`,
      };
    case "not_today":
      return {
        tone: "error",
        text: `This order is for another day${r.when ? ` (${r.when})` : ""}.`,
      };
    case "expired":
      return {
        tone: "error",
        text: "This PIN expired at midnight after its delivery day. Contact the Kuncolim team.",
      };
    case "not_ready":
      return { tone: "warn", text: "Confirm this delivery on the Orders tab first." };
    case "not_arrived":
      return {
        tone: "warn",
        text: `Tap Arrived at ${r.dropPoint ?? "this pickup point"} first.`,
      };
    case "amount_mismatch":
      return {
        tone: "error",
        text: `The cash amount doesn’t match. Collect ${r.codDue ?? "the amount shown"}.`,
      };
    case "changed":
      return { tone: "warn", text: "This order just changed. Try again." };
  }
}

/** Seller-facing note for an order carried over from an earlier run (R8.5). */
export function carriedOverLabel(c: "moved" | "rescheduled" | null): string | null {
  if (c === "moved") return "Moved from an earlier delivery";
  if (c === "rescheduled") return "Rescheduled by the student";
  return null;
}

/** "45" → 45 within [min, max] whole numbers, else null. */
export function wholeNumberInRange(value: string, min: number, max: number): number | null {
  if (!/^\d{1,4}$/.test(value.trim())) return null;
  const n = Number(value.trim());
  return n >= min && n <= max ? n : null;
}

/** Settings admins edit on the Settings page (R9.1, R7.6, R8.3, R8.6), with allowed ranges. */
export const MARKET_SETTING_FIELDS = [
  {
    key: "booking_days",
    group: "Ordering",
    label: "Booking window (days after today)",
    hint: "0 = today only. Students can pick any open delivery in this window.",
    min: 0,
    max: 14,
  },
  {
    key: "min_cutoff_gap_minutes",
    group: "Ordering",
    label: "Minimum gap between order-by and delivery (minutes)",
    hint: "Applies when a schedule is next saved.",
    min: 0,
    max: 480,
  },
  {
    key: "late_cancel_window_minutes",
    group: "Cancelling",
    label: "Free cancellation ends this many minutes before the order-by time",
    hint: "From then until the order-by time, a cancellation is recorded as late. Existing orders keep their deadline.",
    min: 0,
    max: 240,
  },
  {
    key: "mistake_window_minutes",
    group: "Cancelling",
    label: "Minutes after ordering that are always free to cancel",
    hint: "Protects quick mistakes when ordering close to the order-by time.",
    min: 0,
    max: 30,
  },
  {
    key: "perishable_max_days",
    group: "Moving and rescheduling",
    label: "Perishable orders can be rescheduled up to (days later)",
    hint: "1 = next day’s delivery at the latest.",
    min: 0,
    max: 7,
  },
  {
    key: "pickup_pin_max_attempts",
    group: "Pickup",
    label: "Wrong PIN tries before an order locks",
    hint: "An admin resets a locked order from Exceptions.",
    min: 3,
    max: 10,
  },
  {
    key: "max_rollovers",
    group: "Moving and rescheduling",
    label: "Times a shop may move one order to a later delivery",
    hint: "0 = Move cancels every order without fault.",
    min: 0,
    max: 1,
  },
] as const;

export type MarketSettingKey = (typeof MARKET_SETTING_FIELDS)[number]["key"];

/** Settings in the order the page shows them, under plain headings. */
export const SETTING_GROUPS = [
  "Ordering",
  "Cancelling",
  "Moving and rescheduling",
  "Pickup",
] as const;
export type MarketSettings = Record<MarketSettingKey, number>;

const LIVE_ORDER = new Set(["confirmed", "approved", "ready"]);

/**
 * The seller's Orders page shows only today and later (owner, 24 Dec): deliveries to decide, then
 * today's and upcoming deliveries (soonest first; orders placed after today's order-by time go to
 * tomorrow's), then today's finished and cancelled ones (folded away). Earlier days are on the
 * History page; only a count of their uncollected orders is kept here, for a notice.
 */
export function groupSellerRuns<
  T extends { status: string; runDate: string; suborders: readonly { status: string }[] },
>(runs: readonly T[], today: string) {
  const toDecide: T[] = [];
  const upcoming: T[] = [];
  const finished: T[] = [];
  // Orders still open on an earlier day's delivery: never handed over (History shows them).
  let earlierNotCollected = 0;
  for (const r of runs) {
    if (r.runDate < today) {
      earlierNotCollected += r.suborders.filter((s) => LIVE_ORDER.has(s.status)).length;
      continue;
    }
    if (r.status === "awaiting_decision") toDecide.push(r);
    else if (r.status === "open" || r.status === "confirmed") upcoming.push(r);
    else if (r.suborders.length) finished.push(r);
  }
  return { toDecide, upcoming, finished, earlierNotCollected };
}

/**
 * Newest first (owner, 24 Dec): the order that joined the delivery last is at the top. An order
 * the shop moved in or the student rescheduled counts from when it arrived; ties by code.
 */
export function newestFirst<T extends { arrivedAt: Date; code: string }>(
  orders: readonly T[],
): T[] {
  return [...orders].sort(
    (a, b) =>
      b.arrivedAt.getTime() - a.arrivedAt.getTime() ||
      b.code.localeCompare(a.code, "en", { numeric: true }),
  );
}

/** What happened to an earlier day's delivery, for the seller's History. */
export function historySummary(run: {
  status: string;
  suborders: readonly { status: string; codPaise: number }[];
}): { outcome: string; needsAdmin: boolean; counts: string; cashPaise: number } {
  const count = (pred: (s: { status: string }) => boolean) => run.suborders.filter(pred).length;
  const open = count((s) => LIVE_ORDER.has(s.status));
  const collected = run.suborders.filter((s) => s.status === "collected");
  const cancelled = count((s) => s.status === "cancelled");
  const noShow = count((s) => s.status === "no_show");
  const outcome =
    run.status === "awaiting_decision"
      ? "Not decided — the admin resolves it"
      : open
        ? "Not collected — the admin resolves it"
        : run.status === "moved"
          ? "Moved"
          : run.status === "cancelled"
            ? "Cancelled"
            : "Completed";
  const parts = [
    open ? `${open} not collected` : "",
    collected.length ? `${collected.length} collected` : "",
    noShow ? `${noShow} no-show${noShow === 1 ? "" : "s"}` : "",
    cancelled ? `${cancelled} cancelled` : "",
  ].filter(Boolean);
  return {
    outcome,
    needsAdmin: open > 0,
    counts: parts.join(" · "),
    cashPaise: collected.reduce((sum, s) => sum + s.codPaise, 0),
  };
}
