export type AdPlacement = "mart" | "food";

export type Ad = {
  id: string;
  placement: AdPlacement;
  title: string;
  subtitle: string | null;
  ctaLabel: string | null;
  linkPath: string | null;
  imageUrl: string | null;
  active: boolean;
  startsAt: string | null;
  endsAt: string | null;
};

export const PLACEMENT_LABELS: Record<AdPlacement, string> = {
  mart: "Mart",
  food: "Food Court",
};
