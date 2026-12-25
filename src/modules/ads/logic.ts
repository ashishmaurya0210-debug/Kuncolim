/**
 * What an ad is doing right now. The on/off switch alone isn't enough: a switched-on ad with
 * dates is only live inside them (R2.12).
 */
export function adStatus(
  active: boolean,
  startsAt: string | null,
  endsAt: string | null,
  now: Date,
): "Off" | "Scheduled" | "Live" | "Ended" {
  if (!active) return "Off";
  if (startsAt && new Date(startsAt).getTime() > now.getTime()) return "Scheduled";
  if (endsAt && new Date(endsAt).getTime() <= now.getTime()) return "Ended";
  return "Live";
}
