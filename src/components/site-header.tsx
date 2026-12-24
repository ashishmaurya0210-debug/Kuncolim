"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect } from "react";
import { MODE_LABELS, MODE_PATHS, modeFromPath, type ShopMode } from "@/lib/mode";
import { workspaceFromPath } from "@/lib/workspace";
import { CONTAINER } from "@/lib/layout";
import {
  CartIcon,
  FoodIcon,
  HeartIcon,
  ReceiptIcon,
  StoreIcon,
  UserIcon,
} from "@/components/icons";
import { Logo } from "@/components/logo";
import { HeaderSearch } from "@/components/header/header-search";
import { PickupSelector } from "@/components/header/pickup-selector";

type Props = {
  marketName: string | null;
  /** Mart's opening department page (links skip the /mart redirect). */
  martHref: string;
  /** Initials of the signed-in user, or null when signed out. */
  initials: string | null;
  cartCount: number;
  dropPoints: { id: string; name: string }[];
  selectedDropPointId: string | null;
};

const modes: ShopMode[] = ["mart", "food"];

/** Pages that show the Mart / Food Court switch. */
const SHOPPING_PATH = /^\/(mart|food)(\/|$)/;

const SOFT_BUTTON =
  "grid size-10 place-items-center rounded-xl bg-header-soft text-header-soft-foreground md:size-[52px]";

function AccountLink({ initials, dark }: { initials: string | null; dark?: boolean }) {
  return initials ? (
    <Link
      href="/account"
      aria-label="Your account"
      className={
        "grid size-10 shrink-0 place-items-center rounded-full text-sm font-bold md:size-[52px] md:text-base " +
        (dark
          ? "bg-white/10 text-white ring-1 ring-white/30"
          : "bg-header-soft text-header-soft-foreground")
      }
    >
      {initials}
    </Link>
  ) : (
    // Phones: a round person icon (same size as the initials circle) so the top row
    // never wraps; the word "Sign in" from 640 px up.
    <Link
      href="/login"
      aria-label="Sign in"
      className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-foreground ring-1 ring-black/10 sm:flex sm:size-auto sm:min-h-11 sm:items-center sm:rounded-xl sm:px-3 sm:text-sm sm:font-semibold md:min-h-[52px] md:px-5"
    >
      <UserIcon className="size-5 sm:hidden" />
      <span className="hidden sm:inline">Sign in</span>
    </Link>
  );
}

export function SiteHeader({
  marketName,
  martHref,
  initials,
  cartCount,
  dropPoints,
  selectedDropPointId,
}: Props) {
  const pathname = usePathname();
  const workspace = workspaceFromPath(pathname);
  const mode = modeFromPath(pathname);
  // Mart / Food Court tabs belong to the shopping pages only, not to sign-in,
  // account, cart, orders or saved items.
  const showModeTabs = SHOPPING_PATH.test(pathname);
  const modePaths: Record<ShopMode, string> = { mart: martHref, food: MODE_PATHS.food };

  // Theme the whole document (header, tabs, actions) from the current mode.
  useEffect(() => {
    document.documentElement.dataset.mode = workspace ? "mart" : mode;
  }, [mode, workspace]);

  // Seller and admin workspaces: plain dark header, no cart or shop tabs.
  if (workspace) {
    return (
      <header data-workspace className="sticky top-0 z-40 bg-[#172918] text-white shadow-sm">
        <div className={`${CONTAINER} flex h-16 items-center gap-3`}>
          <Link href={`/${workspace}`} className="flex min-h-11 items-center gap-2">
            <Logo size="sm" />
            <span className="rounded-md bg-white/15 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide">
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

  const cartLabel = cartCount > 0 ? `Cart, ${cartCount} items` : "Cart";

  return (
    <>
      <header className="sticky top-0 z-40 bg-header text-header-foreground shadow-sm">
        <div
          className={`${CONTAINER} grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2.5 pb-3 pt-2.5 md:flex md:h-24 md:gap-3 md:py-0 xl:gap-6`}
        >
          <Link
            href={modePaths[mode]}
            aria-label="Kuncolim home"
            className="flex min-h-11 shrink-0 items-center"
          >
            <Logo />
          </Link>

          {marketName ? (
            <div className="flex min-w-0 shrink items-center md:shrink-0 md:gap-3 xl:gap-6">
              <span
                aria-hidden="true"
                className="hidden h-12 w-px bg-current opacity-20 md:block"
              />
              <PickupSelector
                marketName={marketName}
                points={dropPoints}
                selectedId={selectedDropPointId}
              />
            </div>
          ) : null}

          {/* One search box: its own full-width row on phones, centred in the bar on laptops. */}
          <div className="col-span-3 row-start-2 min-w-0 md:mx-auto md:max-w-[700px] md:flex-1">
            <Suspense>
              <HeaderSearch />
            </Suspense>
          </div>

          <div className="col-start-3 row-start-1 flex shrink-0 items-center justify-self-end gap-1.5 md:gap-2 xl:gap-3">
            <Link
              href="/saved"
              aria-label="Saved items"
              className={`${SOFT_BUTTON} hidden lg:grid`}
            >
              <HeartIcon className="size-6" />
            </Link>
            <Link
              href="/orders"
              aria-label="Your orders"
              className={`${SOFT_BUTTON} hidden lg:grid`}
            >
              <ReceiptIcon className="size-6" />
            </Link>
            <Link
              href="/cart"
              aria-label={cartLabel}
              className="relative flex size-10 items-center justify-center gap-2 rounded-xl bg-header-cta font-bold text-header-cta-foreground md:size-[52px] lg:h-14 lg:w-auto lg:px-6 lg:text-lg"
            >
              <CartIcon className="size-5 md:size-6" />
              <span className="hidden lg:inline">Cart</span>
              {cartCount > 0 ? (
                <span className="absolute -right-1.5 -top-1.5 grid min-w-5 place-items-center rounded-full bg-white px-1 text-xs font-bold text-foreground ring-1 ring-black/10">
                  {cartCount > 99 ? "99+" : cartCount}
                </span>
              ) : null}
            </Link>
            <AccountLink initials={initials} />
          </div>
        </div>
      </header>

      {showModeTabs ? (
        <nav aria-label="Shopping mode" className={`${CONTAINER} pt-3 md:pt-3.5`}>
          <div className="grid grid-cols-2 gap-2.5 md:gap-3">
            {modes.map((m) => {
              const active = m === mode;
              const Icon = m === "mart" ? StoreIcon : FoodIcon;
              return (
                <Link
                  key={m}
                  href={modePaths[m]}
                  aria-current={active ? "page" : undefined}
                  className={
                    "flex min-h-12 items-center justify-center gap-2.5 rounded-xl text-base font-semibold md:min-h-[60px] md:text-lg " +
                    (active
                      ? "bg-tab-active text-tab-active-foreground shadow-sm"
                      : "border border-black/5 bg-tab-inactive text-foreground hover:bg-[#eeeeee]")
                  }
                >
                  <Icon className="size-5 md:size-6" />
                  {MODE_LABELS[m]}
                </Link>
              );
            })}
          </div>
        </nav>
      ) : null}
    </>
  );
}
