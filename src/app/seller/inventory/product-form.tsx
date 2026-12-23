"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { BarcodeScanner } from "@/components/barcode-scanner";
import { Field, FormMessage, SubmitButton } from "@/components/form";
import { ProductVisual } from "@/components/shop/product-visual";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { initialFormState } from "@/modules/auth/types";
import type { Category, MenuTag } from "@/modules/catalogue/types";
import { saveProductAction } from "@/modules/seller/actions";
import type { EditableProduct } from "@/modules/seller/queries";

type Props = {
  sellerId: string;
  sellerKind: "mart" | "restaurant";
  categories: Category[];
  tags: MenuTag[];
  product: EditableProduct | null;
  initialBarcode?: string;
};

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export function ProductForm({
  sellerId,
  sellerKind,
  categories,
  tags,
  product,
  initialBarcode,
}: Props) {
  const [state, action] = useActionState(saveProductAction, initialFormState);
  const v = state.values ?? {};
  const [barcode, setBarcode] = useState(v.barcode ?? product?.barcode ?? initialBarcode ?? "");
  const [stockMode, setStockMode] = useState<"tracked" | "simple">(
    (v.stockMode as "tracked" | "simple") ?? product?.stockMode ?? "simple",
  );
  const [imageUrl, setImageUrl] = useState(v.imageUrl ?? product?.imageUrl ?? "");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const price =
    v.price ??
    (product ? (product.pricePaise / 100).toFixed(product.pricePaise % 100 ? 2 : 0) : "");

  async function upload(file: File) {
    setUploadError(null);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setUploadError("Use a JPG, PNG or WebP photo.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setUploadError("Photo must be under 2 MB.");
      return;
    }
    setUploading(true);
    const supabase = createSupabaseBrowserClient();
    const ext = file.type.split("/")[1];
    const path = `${sellerId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage
      .from("product-images")
      .upload(path, file, { contentType: file.type });
    setUploading(false);
    if (error) {
      setUploadError("Upload failed. Try again.");
      return;
    }
    setImageUrl(supabase.storage.from("product-images").getPublicUrl(path).data.publicUrl);
  }

  return (
    <form action={action} className="space-y-5" noValidate>
      {product ? <input type="hidden" name="productId" value={product.id} /> : null}
      <input type="hidden" name="imageUrl" value={imageUrl} />
      <FormMessage status={state.status} message={state.message} />

      <section className="space-y-4 rounded-2xl border border-line bg-white p-4">
        <h2 className="font-bold">Item</h2>
        <Field
          label="Name"
          name="name"
          required
          defaultValue={v.name ?? product?.name}
          error={state.fields?.name}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Price (₹)"
            name="price"
            inputMode="decimal"
            required
            defaultValue={price}
            error={state.fields?.price}
          />
          <Field
            label="Pack size"
            name="packSize"
            placeholder="e.g. 500 g, 1 L, 6 pcs"
            defaultValue={v.packSize ?? product?.packSize ?? ""}
            error={state.fields?.packSize}
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="description" className="block text-sm font-semibold">
            Description <span className="font-normal text-muted">(optional)</span>
          </label>
          <textarea
            id="description"
            name="description"
            rows={2}
            maxLength={300}
            defaultValue={v.description ?? product?.description ?? ""}
            className="block w-full rounded-xl border border-line bg-white px-4 py-3"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="categoryId" className="block text-sm font-semibold">
              Category
            </label>
            <select
              id="categoryId"
              name="categoryId"
              defaultValue={v.categoryId ?? product?.categoryId ?? ""}
              className="block min-h-12 w-full rounded-xl border border-line bg-white px-3"
            >
              <option value="">No category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <Field
            label="Or new category"
            name="newCategory"
            placeholder="e.g. Snacks"
            defaultValue={v.newCategory ?? ""}
            error={state.fields?.newCategory}
          />
        </div>

        {sellerKind === "restaurant" ? (
          <>
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold">Food type</legend>
              <div className="flex flex-wrap gap-2">
                {[
                  ["veg", "Veg"],
                  ["non_veg", "Non-veg"],
                  ["egg", "Egg"],
                ].map(([value, label]) => (
                  <label
                    key={value}
                    className="flex min-h-11 items-center gap-2 rounded-xl border border-line px-3"
                  >
                    <input
                      type="radio"
                      name="diet"
                      value={value}
                      defaultChecked={(v.diet ?? product?.diet) === value}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold">
                Shows under these Food Court categories
              </legend>
              <div className="flex flex-wrap gap-2">
                {tags.map((t) => (
                  <label
                    key={t.id}
                    className="flex min-h-11 items-center gap-2 rounded-xl border border-line px-3"
                  >
                    <input
                      type="checkbox"
                      name="tagIds"
                      value={t.id}
                      defaultChecked={product?.tagIds.includes(t.id)}
                    />
                    {t.illustration} {t.name}
                  </label>
                ))}
              </div>
            </fieldset>
          </>
        ) : null}
      </section>

      <section className="space-y-4 rounded-2xl border border-line bg-white p-4">
        <h2 className="font-bold">Photo and barcode</h2>
        <div className="flex items-center gap-4">
          <div className="w-24">
            <ProductVisual
              name="Preview"
              illustration={v.illustration ?? product?.illustration ?? null}
              imageUrl={imageUrl || null}
            />
          </div>
          <div className="space-y-2">
            <label className="inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-line px-4 font-semibold">
              {uploading ? "Uploading…" : imageUrl ? "Change photo" : "Add photo"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                className="sr-only"
                onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
              />
            </label>
            {imageUrl ? (
              <button
                type="button"
                onClick={() => setImageUrl("")}
                className="block text-sm text-muted underline"
              >
                Remove photo
              </button>
            ) : null}
            {uploadError ? <p className="text-sm text-danger">{uploadError}</p> : null}
          </div>
        </div>
        <Field
          label="Icon when there is no photo (optional)"
          name="illustration"
          maxLength={16}
          placeholder="e.g. 🥛"
          defaultValue={v.illustration ?? product?.illustration ?? ""}
          error={state.fields?.illustration}
        />
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Field
              label="Barcode (optional)"
              name="barcode"
              inputMode="numeric"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              error={state.fields?.barcode}
            />
          </div>
          <BarcodeScanner label="Scan" onCode={setBarcode} />
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border border-line bg-white p-4">
        <h2 className="font-bold">Stock</h2>
        <fieldset className="space-y-2">
          <legend className="sr-only">How do you track stock?</legend>
          {[
            [
              "simple",
              "Just in stock / out of stock",
              "Easiest. You switch it off when you run out.",
            ],
            ["tracked", "Count units", "Kuncolim counts down as students order and stops at zero."],
          ].map(([value, label, hint]) => (
            <label
              key={value}
              className="flex min-h-12 items-start gap-3 rounded-xl border border-line p-3"
            >
              <input
                type="radio"
                name="stockMode"
                value={value}
                checked={stockMode === value}
                onChange={() => setStockMode(value as "tracked" | "simple")}
                className="mt-1"
              />
              <span>
                <span className="block font-semibold">{label}</span>
                <span className="text-sm text-muted">{hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {stockMode === "tracked" ? (
          <Field
            label="Units in shop"
            name="onHand"
            inputMode="numeric"
            defaultValue={v.onHand ?? String(product?.onHand ?? 0)}
            error={state.fields?.onHand}
            hint={
              product && product.reserved + product.approved > 0
                ? `${product.reserved + product.approved} already ordered — can't go below that.`
                : undefined
            }
          />
        ) : (
          <input type="hidden" name="onHand" value="0" />
        )}
        {product ? null : (
          <label className="flex min-h-11 items-center gap-3">
            <input type="hidden" name="availabilityField" value="1" />
            <input type="checkbox" name="isAvailable" defaultChecked className="size-5" />
            In stock now
          </label>
        )}
        {sellerKind === "mart" ? (
          <label className="flex min-h-11 items-start gap-3 py-2">
            <input
              type="checkbox"
              name="perishable"
              defaultChecked={product?.perishable ?? false}
              className="mt-0.5 size-5"
            />
            <span>
              Perishable (fresh milk, bread, fruit…)
              <span className="block text-sm text-muted">
                Orders with this item can only be rescheduled to the next day&rsquo;s delivery.
              </span>
            </span>
          </label>
        ) : null}
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            name="isPopular"
            defaultChecked={product?.isPopular ?? false}
            className="size-5"
          />
          Show under Popular
        </label>
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            name="active"
            defaultChecked={product?.active ?? true}
            className="size-5"
          />
          Visible to students
        </label>
      </section>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link
          href="/seller/inventory"
          className="flex min-h-12 items-center justify-center rounded-xl border border-line px-5 font-semibold"
        >
          Cancel
        </Link>
        <div className="sm:w-48">
          <SubmitButton pendingText="Saving…">{product ? "Save changes" : "Add item"}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
