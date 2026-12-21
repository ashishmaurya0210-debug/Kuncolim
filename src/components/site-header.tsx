"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { MODE_LABELS, MODE_PATHS, modeFromPath, type ShopMode } from "@/lib/mode";
import { workspaceFromPath } from "@/lib/workspace";
import { BagIcon, CartIcon, FoodIcon, MapPinIcon, StoreIcon } from "@/components/icons";

type Props = {
  marketName: string | null;
  /** Initials of the signed-in user, or null when signed out. */
  initials: string | null;
  cartCount: number;
};

const modes: ShopMode[] = ["mart", "food"];

function AccountLink({ initials, dark }: { initials: string | null; dark?: boolean }) {
  return initials ? (
    <Link
      href="/account"
      aria-label="Your account"
      className={
        "grid size-11 place-items-center rounded-full text-sm font-bold ring-1 " +
        (dark ? "bg-white/10 text-white ring-white/30" : "bg-white text-foreground ring-black/10")
      }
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
  );
}

export function SiteHeader({ marketName, initials, cartCount }: Props) {
  const pathname = usePathname();
  const workspace = workspaceFromPath(pathname);
  const mode = modeFromPath(pathname);

  // Theme the whole document (header, tabs, actions) from the current mode.
  useEffect(() => {
    document.documentElement.dataset.mode = workspace ? "mart" : mode;
  }, [mode, workspace]);

  // Seller and admin workspaces: plain dark header, no cart or shop tabs.
  if (workspace) {
    return (
      <header className="sticky top-0 z-40 bg-[#172918] text-white shadow-sm">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-3 px-4">
          <Link
            href={`/${workspace}`}
            className="flex min-h-11 items-center gap-1.5 text-lg font-extrabold"
          >
            <BagIcon className="size-5" />
            Kuncolim
            <span className="ml-1 rounded-md bg-white/15 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide">
              {workspace === "seller" ? "Seller" : "Admin"}
            </span>
          </Link>
          {marketName ? (
            <span className="hidden text-sm text-white/70 sm:inline">{marketName}</span>
          ) : null}
          <div className="ml-auto">
            <AccountLink initials={initials} dark />
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-40 bg-background shadow-sm">
      <div className="bg-header text-header-foreground">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-3 px-4 py-3">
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
              aria-label={cartCount > 0 ? `Cart, ${cartCount} items` : "Cart"}
              className="relative grid size-11 place-items-center rounded-xl bg-action text-action-foreground ring-1 ring-white/40"
            >
              <CartIcon className="size-5" />
              {cartCount > 0 ? (
                <span className="absolute -right-1.5 -top-1.5 grid min-w-5 place-items-center rounded-full bg-white px-1 text-xs font-bold text-foreground ring-1 ring-black/10">
                  {cartCount > 99 ? "99+" : cartCount}
                </span>
              ) : null}
            </Link>
            <AccountLink initials={initials} />
          </div>
        </div>
      </div>

      <nav aria-label="Shopping mode" className="mx-auto w-full max-w-6xl px-4 py-2">
        <div className="grid grid-cols-2 gap-2 md:max-w-md">
          {modes.map((m) => {
            const active = m === mode;
            const Icon = m === "mart" ? StoreIcon : FoodIcon;
            return (
              <Link
                key={m}
                href={MODE_PATHS[m]}
                aria-current={active ? "page" : undefined}
                className={
                  "flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold " +
                  (active
                    ? "bg-tab-active text-tab-active-foreground shadow-sm"
                    : "bg-surface text-foreground")
                }
              >
                <Icon className="size-4" />
                {MODE_LABELS[m]}
              </Link>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
