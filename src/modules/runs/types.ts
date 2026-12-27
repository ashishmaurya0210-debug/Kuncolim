/** What a shop card shows about the shop's next delivery run. */
export type RunSummary = {
  /** e.g. "5–6 PM" or "Tomorrow 5–6 PM" (Asia/Kolkata) */
  dropWindowLabel: string;
  /** e.g. "3 PM" */
  orderByLabel: string;
  totalPaise: number;
  minimumPaise: number;
};

/** One delivery a student can still order for, as the Mart delivery card lists it. */
export type DeliverySlot = {
  id: string;
  /** "Today", "Tomorrow" or "Tue, 29 Dec" (Asia/Kolkata) */
  dayLabel: string;
  /** e.g. "5–6 PM" */
  windowLabel: string;
  /** e.g. "3 PM"; "today 10 PM" when ordering closes on another day than the delivery */
  orderByLabel: string;
  totalPaise: number;
  minimumPaise: number;
};

/** A delivery run that is still taking orders. */
export type OpenRun = {
  id: string;
  sellerId: string;
  cutoffAt: Date;
  deliveryStartAt: Date;
  deliveryEndAt: Date;
  minimumPaise: number;
  confirmedPaise: number;
  dropPointIds: string[];
};
