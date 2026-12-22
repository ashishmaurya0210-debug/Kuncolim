"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { CloseIcon } from "@/components/icons";
import type { Ad } from "@/modules/ads/types";

const KEY = "kc_hidden_ads";

const EVENT = "kc-hidden-ads";
/** Fallback when sessionStorage is blocked: hide for this page view only. */
let memory = "[]";

function readRaw(): string {
  try {
    return sessionStorage.getItem(KEY) ?? memory;
  } catch {
    return memory;
  }
}

function readHidden(): string[] {
  try {
    return JSON.parse(readRaw()) as string[];
  } catch {
    return [];
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
}

/**
 * Right-hand "Sponsored" column on laptops. Only rendered when an admin has an ad
 * turned on. Closing it hides that ad for the rest of the visit.
 */
export function SponsoredAd({ ad }: { ad: Ad }) {
  // Read from sessionStorage after hydration; the server always renders the ad.
  const raw = useSyncExternalStore(subscribe, readRaw, () => "[]");
  const hidden = raw.includes(`"${ad.id}"`);

  if (hidden) return null;

  function close() {
    memory = JSON.stringify([...readHidden(), ad.id]);
    try {
      sessionStorage.setItem(KEY, memory);
    } catch {
      // Storage unavailable: the in-memory copy hides it for this page view.
    }
    window.dispatchEvent(new Event(EVENT));
  }

  const card = (
    <div
      className={
        "relative flex min-h-[560px] flex-col overflow-hidden rounded-2xl p-6 " +
        (ad.imageUrl ? "bg-[#172918] text-white" : "bg-card-tint text-foreground")
      }
    >
      {ad.imageUrl ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={ad.imageUrl}
            alt=""
            className="absolute inset-0 size-full object-cover"
            loading="lazy"
          />
          <span
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/35"
          />
        </>
      ) : null}
      <div className="relative">
        <p className="text-[34px] font-extrabold leading-[1.05] tracking-tight">{ad.title}</p>
        {ad.subtitle ? <p className="mt-3 text-base font-semibold">{ad.subtitle}</p> : null}
      </div>
      {ad.ctaLabel ? (
        <span className="relative mt-auto inline-flex w-fit items-center rounded-full bg-[#172918] px-5 py-2.5 text-sm font-bold text-white shadow">
          {ad.ctaLabel}
        </span>
      ) : null}
    </div>
  );

  return (
    <aside
      aria-label="Sponsored"
      className="hidden w-[260px] shrink-0 border-l border-line pl-6 lg:block xl:w-[280px]"
    >
      <div className="sticky top-28">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-sm text-muted">Sponsored</span>
          <button
            type="button"
            onClick={close}
            aria-label="Hide this ad"
            className="grid size-8 place-items-center rounded-full text-muted hover:bg-surface"
          >
            <CloseIcon className="size-4" />
          </button>
        </div>
        {ad.linkPath ? (
          <Link
            href={ad.linkPath}
            aria-label={`${ad.title}${ad.subtitle ? `. ${ad.subtitle}` : ""}`}
          >
            {card}
          </Link>
        ) : (
          card
        )}
      </div>
    </aside>
  );
}
