"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { MODE_LABELS, MODE_PATHS, modeFromPath, type ShopMode } from "@/lib/mode";
import { BagIcon, CartIcon, FoodIcon, MapPinIcon, StoreIcon } from "@/components/icons";

type Props = {
  marketName: string | null;
  /** Initials of the signed-in user, or null when signed out. */
  initials: string | null;
};

const modes: ShopMode[] = ["mart", "food"];

export function SiteHeader({ marketName, initials }: Props) {
  const pathname = usePathname();
  const mode = modeFromPath(pathname);

  // Theme the whole document (header, tabs, actions) from the current mode.
  useEffect(() => {
    document.documentElement.dataset.mode = mode;
  }, [mode]);

  return (
    <header className="sticky top-0 z-40 bg-header text-header-foreground shadow-sm">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 pb-3 pt-3">
        <div className="flex items-center gap-3">
          <Link
            href={MODE_PATHS[mode]}
            className="flex min-h-11 items-center gap-1.5 text-xl font-extrabold tracking-tight"
          >
            <BagIcon className="size-6" />
            Kuncolim
          </Link>

          {marketName ? (
            <span className="flex min-w-0 items-center gap-1 text-xs leading-tight">
              <MapPinIcon className="size-4 shrink-0" />
              <span className="truncate font-semibold">{marketName}</span>
            </span>
          ) : null}

          <div className="ml-auto flex items-center gap-2">
            <Link
              href="/cart"
              aria-label="Cart"
              className="grid size-11 place-items-center rounded-xl bg-action text-action-foreground"
            >
              <CartIcon className="size-5" />
            </Link>
            {initials ? (
              <Link
                href="/account"
                aria-label="Your account"
                className="grid size-11 place-items-center rounded-full bg-white text-sm font-bold text-foreground ring-1 ring-black/10"
              >
                {initials}
              </Link>
            ) : (
              <Link
                href="/login"
                className="flex min-h-11 items-center rounded-xl bg-white px-3 text-sm font-semibold text-foreground ring-1 ring-black/10"
              >
                Sign in
              </Link>
            )}
          </div>
        </div>

        <nav aria-label="Shopping mode" className="grid grid-cols-2 gap-2">
          {modes.map((m) => {
            const active = m === mode;
            const Icon = m === "mart" ? StoreIcon : FoodIcon;
            return (
              <Link
                key={m}
                href={MODE_PATHS[m]}
                aria-current={active ? "page" : undefined}
                className={
                  "flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors " +
                  (active
                    ? "bg-tab-active text-tab-active-foreground ring-1 ring-black/10"
                    : "bg-white/90 text-foreground")
                }
              >
                <Icon className="size-4" />
                {MODE_LABELS[m]}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
