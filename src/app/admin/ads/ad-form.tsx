"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Field, FormMessage, SubmitButton } from "@/components/form";
import { createAdAction } from "@/modules/ads/actions";
import { initialFormState } from "@/modules/auth/types";

/** Add an ad: where it shows, its text, an optional picture and dates. */
export function AdForm() {
  const [state, action] = useActionState(createAdAction, initialFormState);
  const v = state.values ?? {};
  const [placement, setPlacement] = useState(v.placement ?? "mart");
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.status === "success") formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={action} className="space-y-3" noValidate>
      <FormMessage status={state.status} message={state.message} />
      <fieldset className="flex gap-2">
        <legend className="mb-1 text-sm font-semibold">Show on</legend>
        {[
          ["mart", "Mart"],
          ["food", "Food Court"],
        ].map(([value, label]) => (
          <label
            key={value}
            className="flex min-h-11 flex-1 items-center gap-2 rounded-xl border border-line px-3"
          >
            <input
              type="radio"
              name="placement"
              value={value}
              checked={placement === value}
              onChange={() => setPlacement(value)}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <Field
        label="Title"
        name="title"
        required
        maxLength={60}
        placeholder="Mango season"
        defaultValue={v.title}
        error={state.fields?.title}
      />
      <Field
        label="Line under the title (optional)"
        name="subtitle"
        maxLength={120}
        placeholder="Alphonso mangoes, fresh this week"
        defaultValue={v.subtitle}
        error={state.fields?.subtitle}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Button text (optional)"
          name="ctaLabel"
          maxLength={24}
          placeholder="Shop fruit"
          defaultValue={v.ctaLabel}
          error={state.fields?.ctaLabel}
        />
        <Field
          label="Opens page (optional)"
          name="linkPath"
          maxLength={200}
          placeholder="/mart/fruit"
          defaultValue={v.linkPath}
          error={state.fields?.linkPath}
          hint="A Kuncolim page, starting with /"
        />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="ad-image" className="block text-sm font-semibold">
          Picture (optional)
        </label>
        <input
          id="ad-image"
          name="image"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-describedby="ad-image-hint"
          className="block w-full rounded-xl border border-line bg-white p-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-surface file:px-3 file:py-2 file:font-semibold"
        />
        <p
          id="ad-image-hint"
          className={"text-sm " + (state.fields?.image ? "text-danger" : "text-muted")}
        >
          {state.fields?.image ??
            "Tall picture works best (about 1:2). JPG, PNG or WebP, up to 2 MB."}
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Show from (optional)"
          name="startsAt"
          type="datetime-local"
          defaultValue={v.startsAt}
          error={state.fields?.startsAt}
        />
        <Field
          label="Show until (optional)"
          name="endsAt"
          type="datetime-local"
          defaultValue={v.endsAt}
          error={state.fields?.endsAt}
          hint="India time"
        />
      </div>
      <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
        <input type="checkbox" name="active" defaultChecked className="size-5" />
        Show it now
      </label>
      <SubmitButton pendingText="Saving…">Add ad</SubmitButton>
    </form>
  );
}
