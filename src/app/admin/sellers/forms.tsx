"use client";

import { useActionState, useState } from "react";
import { Field, FormMessage, SubmitButton } from "@/components/form";
import { createSellerAction, inviteAction } from "@/modules/admin/actions";
import { initialFormState } from "@/modules/auth/types";

const selectClass = "block min-h-12 w-full rounded-xl border border-line bg-white px-3";

export function CreateSellerForm({
  departments,
}: {
  departments: { id: string; name: string; sellerName: string | null }[];
}) {
  const [state, action] = useActionState(createSellerAction, initialFormState);
  const [kind, setKind] = useState(state.values?.kind ?? "mart");
  const v = state.values ?? {};

  return (
    <form action={action} className="space-y-3" noValidate>
      <FormMessage status={state.status} message={state.message} />
      <Field
        label="Shop name"
        name="name"
        required
        defaultValue={v.name}
        error={state.fields?.name}
      />
      <fieldset className="flex gap-2">
        <legend className="mb-1 text-sm font-semibold">Type</legend>
        {[
          ["mart", "Mart shop"],
          ["restaurant", "Restaurant"],
        ].map(([value, label]) => (
          <label
            key={value}
            className="flex min-h-11 flex-1 items-center gap-2 rounded-xl border border-line px-3"
          >
            <input
              type="radio"
              name="kind"
              value={value}
              checked={kind === value}
              onChange={() => setKind(value)}
            />
            {label}
          </label>
        ))}
      </fieldset>
      {kind === "mart" ? (
        <div className="space-y-1.5">
          <label htmlFor="departmentId" className="block text-sm font-semibold">
            Department
          </label>
          <select
            id="departmentId"
            name="departmentId"
            defaultValue={v.departmentId ?? ""}
            className={selectClass}
          >
            <option value="">Choose…</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
                {d.sellerName ? ` (taken by ${d.sellerName})` : ""}
              </option>
            ))}
          </select>
          {state.fields?.departmentId ? (
            <p className="text-sm text-danger">{state.fields.departmentId}</p>
          ) : null}
        </div>
      ) : (
        <input type="hidden" name="departmentId" value="" />
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field
          label="Location"
          name="locationLabel"
          placeholder="Cuncolim Market"
          defaultValue={v.locationLabel}
        />
        <Field
          label="Distance (m)"
          name="distanceM"
          inputMode="numeric"
          defaultValue={v.distanceM}
          error={state.fields?.distanceM}
        />
      </div>
      <Field
        label="Icon (optional)"
        name="illustration"
        placeholder="🏪"
        defaultValue={v.illustration}
      />
      <SubmitButton pendingText="Adding…">Add shop</SubmitButton>
    </form>
  );
}

export function InviteForm({ sellers }: { sellers: { id: string; name: string }[] }) {
  const [state, action] = useActionState(inviteAction, initialFormState);
  const [role, setRole] = useState(state.values?.role ?? "seller");
  const v = state.values ?? {};

  return (
    <form action={action} className="space-y-3" noValidate>
      <FormMessage status={state.status} message={state.message} />
      <Field
        label="Email"
        name="email"
        type="email"
        required
        defaultValue={v.email}
        error={state.fields?.email}
      />
      <fieldset className="flex gap-2">
        <legend className="mb-1 text-sm font-semibold">Role</legend>
        {[
          ["seller", "Seller"],
          ["admin", "Admin"],
        ].map(([value, label]) => (
          <label
            key={value}
            className="flex min-h-11 flex-1 items-center gap-2 rounded-xl border border-line px-3"
          >
            <input
              type="radio"
              name="role"
              value={value}
              checked={role === value}
              onChange={() => setRole(value)}
            />
            {label}
          </label>
        ))}
      </fieldset>
      {role === "seller" ? (
        <div className="space-y-1.5">
          <label htmlFor="sellerId" className="block text-sm font-semibold">
            Shop
          </label>
          <select
            id="sellerId"
            name="sellerId"
            defaultValue={v.sellerId ?? ""}
            className={selectClass}
          >
            <option value="">Choose…</option>
            {sellers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          {state.fields?.sellerId ? (
            <p className="text-sm text-danger">{state.fields.sellerId}</p>
          ) : null}
        </div>
      ) : (
        <input type="hidden" name="sellerId" value="" />
      )}
      <SubmitButton pendingText="Sending invite…">Send invite</SubmitButton>
    </form>
  );
}
