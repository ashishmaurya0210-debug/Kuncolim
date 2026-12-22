"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { getCurrentMarket } from "@/modules/markets/queries";
import { PICKUP_COOKIE } from "./constants";
import { getDropPoints } from "./queries";

const ONE_YEAR = 60 * 60 * 24 * 365;

/** Remembers the pickup point on this device. Only active points of this market are accepted. */
export async function setPickupPointAction(id: string): Promise<{ ok: boolean }> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false };
  const market = await getCurrentMarket();
  if (!market) return { ok: false };
  const points = await getDropPoints(market.id);
  if (!points.some((p) => p.id === parsed.data)) return { ok: false };

  (await cookies()).set(PICKUP_COOKIE, parsed.data, {
    path: "/",
    maxAge: ONE_YEAR,
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
  return { ok: true };
}
