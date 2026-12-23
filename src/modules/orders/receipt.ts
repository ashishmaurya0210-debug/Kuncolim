import { formatPaise } from "@/lib/money";
import { DEFAULT_TIMEZONE } from "@/lib/time";
import { formatClock, formatWindow } from "@/modules/runs/logic";
import type { SuborderStatus } from "./queries";

export const STATUS_LABELS: Record<SuborderStatus, string> = {
  confirmed: "Confirmed — waiting for the shop",
  approved: "Accepted by the shop",
  ready: "Ready for pickup",
  collected: "Collected",
  cancelled: "Cancelled",
  no_show: "Not collected",
};

/** What the receipt image is drawn from. Deliberately has no PIN field. */
export type ReceiptData = {
  orderNumber: number;
  code: string;
  status: SuborderStatus;
  shopName: string;
  dropPointName: string;
  deliveryStartAt: string;
  deliveryEndAt: string;
  cutoffAt: string;
  placedAt: string;
  items: { name: string; quantity: number; lineTotalPaise: number }[];
  netPaise: number;
  advancePaise: number;
  codPaise: number;
};

export type ReceiptLine = {
  text: string;
  right?: string;
  style: "title" | "strong" | "normal" | "muted" | "rule";
};

function day(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  }).format(new Date(iso));
}

/** Lines for the downloadable receipt image (brief: receipt images never show the PIN). */
export function receiptLines(r: ReceiptData, timeZone: string = DEFAULT_TIMEZONE): ReceiptLine[] {
  const start = new Date(r.deliveryStartAt);
  return [
    { text: "Kuncolim", style: "title" },
    { text: `Receipt · ${r.code}`, style: "strong" },
    { text: `Order ${r.orderNumber} · placed ${day(r.placedAt, timeZone)}`, style: "muted" },
    { text: "", style: "rule" },
    { text: r.shopName, style: "strong" },
    {
      text: `Pickup: ${r.dropPointName}, ${day(r.deliveryStartAt, timeZone)} ${formatWindow(start, new Date(r.deliveryEndAt), timeZone)}`,
      style: "normal",
    },
    { text: `Order by ${formatClock(new Date(r.cutoffAt), timeZone)}`, style: "muted" },
    { text: STATUS_LABELS[r.status], style: "muted" },
    { text: "", style: "rule" },
    ...r.items.map((i): ReceiptLine => ({
      text: `${i.quantity} × ${i.name}`,
      right: formatPaise(i.lineTotalPaise),
      style: "normal",
    })),
    { text: "", style: "rule" },
    { text: "Total", right: formatPaise(r.netPaise), style: "strong" },
    { text: "Paid online", right: formatPaise(r.advancePaise), style: "normal" },
    { text: "Due at pickup (cash)", right: formatPaise(r.codPaise), style: "strong" },
    { text: "", style: "rule" },
    { text: "Show your order code and private PIN at pickup.", style: "muted" },
  ];
}
