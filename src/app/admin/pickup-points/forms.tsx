"use client";

import { useState, useTransition } from "react";
import { saveDropPointAction } from "@/modules/schedules/actions";
import type { AdminDropPoint } from "@/modules/schedules/queries";

const inputClass =
  "block min-h-11 w-full min-w-0 rounded-xl border border-line bg-white px-3 text-base outline-none focus:ring-2 focus:ring-action";

export function PickupPointRow({ point }: { point: AdminDropPoint }) {
  const [name, setName] = useState(point.name);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function save(active: boolean, newName = name) {
    setMessage(null);
    start(async () => {
      const r = await saveDropPointAction({ id: point.id, name: newName, active });
      setMessage(r.ok ? "Saved" : r.message);
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(point.active);
      }}
      className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-white p-3"
    >
      <label htmlFor={`dp-${point.id}`} className="sr-only">
        Name of {point.name}
      </label>
      <input
        id={`dp-${point.id}`}
        value={name}
        maxLength={60}
        onChange={(e) => setName(e.target.value)}
        className={inputClass + " flex-1 basis-48"}
      />
      <button
        type="submit"
        disabled={pending || name.trim() === point.name}
        className="min-h-11 rounded-xl border border-line px-4 text-sm font-semibold disabled:opacity-50"
      >
        Rename
      </button>
      <button
        type="button"
        role="switch"
        aria-checked={point.active}
        aria-label={`${point.name}: ${point.active ? "on" : "off"}`}
        disabled={pending}
        onClick={() => save(!point.active, point.name)}
        className={
          "min-h-11 min-w-20 rounded-xl px-3 text-sm font-bold " +
          (point.active ? "bg-action-soft text-success" : "bg-red-50 text-danger")
        }
      >
        {point.active ? "On" : "Off"}
      </button>
      {message ? (
        <span role="status" className="w-full text-xs text-muted">
          {message}
        </span>
      ) : null}
    </form>
  );
}

export function NewPickupPoint() {
  const [name, setName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveDropPointAction({ id: null, name, active: true });
          if (r.ok) {
            setName("");
            setMessage("Added");
          } else setMessage(r.message);
        });
      }}
      className="flex flex-wrap items-end gap-2 rounded-2xl border border-dashed border-line p-3"
    >
      <div className="flex-1 basis-48 space-y-1">
        <label htmlFor="dp-new" className="block text-sm font-semibold">
          New pickup point
        </label>
        <input
          id="dp-new"
          value={name}
          maxLength={60}
          placeholder="e.g. Library entrance"
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
      </div>
      <button
        type="submit"
        disabled={pending || name.trim().length < 2}
        className="min-h-11 rounded-xl bg-action px-4 text-sm font-semibold text-action-foreground disabled:opacity-50"
      >
        Add
      </button>
      {message ? (
        <span role="status" className="w-full text-xs text-muted">
          {message}
        </span>
      ) : null}
    </form>
  );
}
