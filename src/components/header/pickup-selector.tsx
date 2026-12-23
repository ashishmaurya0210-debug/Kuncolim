"use client";

import { useEffect, useId, useOptimistic, useRef, useState, useTransition } from "react";
import { ChevronDownIcon, MapPinIcon } from "@/components/icons";
import { setPickupPointAction } from "@/modules/pickup/actions";

type Point = { id: string; name: string };

type Props = {
  marketName: string;
  points: Point[];
  selectedId: string | null;
};

/** "NIT Goa / Hostel Gate 1 ▾" — choose where you collect your orders. */
export function PickupSelector({ marketName, points, selectedId }: Props) {
  const [open, setOpen] = useState(false);
  const [, start] = useTransition();
  const [current, setCurrent] = useOptimistic(selectedId);
  const ref = useRef<HTMLDivElement>(null);
  const listId = useId();
  const selected = points.find((p) => p.id === current) ?? points[0] ?? null;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function choose(id: string) {
    setOpen(false);
    if (id === selected?.id) return;
    start(async () => {
      setCurrent(id);
      // Setting the cookie in a Server Action returns the re-rendered page in the
      // same round trip, so the shop card updates without a separate refresh.
      await setPickupPointAction(id);
    });
  }

  const label = (
    <>
      <MapPinIcon className="hidden size-4 shrink-0 min-[360px]:block md:size-6" />
      <span className="min-w-0 flex-1 overflow-hidden text-left leading-tight">
        <span className="block truncate text-[13px] font-bold md:text-[17px]">{marketName}</span>
        {selected ? (
          <span className="block truncate text-[11px] opacity-80 md:text-sm">{selected.name}</span>
        ) : null}
      </span>
    </>
  );

  if (points.length < 2) {
    return (
      <div className="flex min-w-0 max-w-full items-center gap-1 overflow-hidden md:gap-2.5">
        {label}
      </div>
    );
  }

  return (
    <div ref={ref} className="relative min-w-0 max-w-full">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={`Pickup point: ${selected?.name ?? "choose"}. Change pickup point`}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-11 w-full min-w-0 max-w-full items-center gap-1 overflow-hidden rounded-lg md:gap-2.5 md:px-1"
      >
        {label}
        <ChevronDownIcon className="size-3.5 shrink-0 md:size-4" />
      </button>
      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="Pickup point"
          className="fixed inset-x-4 top-16 z-50 overflow-hidden rounded-xl border border-line bg-white py-1 text-foreground shadow-lg sm:absolute sm:inset-x-auto sm:left-0 sm:top-full sm:mt-2 sm:w-60"
        >
          <li className="px-4 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-muted">
            Collect my orders at
          </li>
          {points.map((p) => {
            const active = p.id === selected?.id;
            return (
              <li key={p.id} role="option" aria-selected={active}>
                <button
                  type="button"
                  onClick={() => choose(p.id)}
                  className={
                    "flex min-h-11 w-full items-center gap-2 px-4 text-left text-sm " +
                    (active ? "bg-rail-active font-bold text-[#0b7522]" : "hover:bg-surface")
                  }
                >
                  <MapPinIcon className="size-4 shrink-0" />
                  {p.name}
                  {active ? <span className="ml-auto">✓</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
