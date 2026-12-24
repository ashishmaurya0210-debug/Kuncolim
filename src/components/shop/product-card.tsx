import { formatPaise } from "@/lib/money";
import type { Product } from "@/modules/catalogue/types";
import { AddControl } from "./add-control";
import { ProductVisual } from "./product-visual";
import { SaveButton } from "./save-button";
import { DietMark } from "./diet-mark";

type Props = {
  product: Product;
  saved: boolean;
  cartItemId: string | null;
  quantity: number;
  customiseHref: string | null;
  /** False when the shop is closed: nothing new can be added. */
  shopOpen: boolean;
};

export function ProductCard({
  product,
  saved,
  cartItemId,
  quantity,
  customiseHref,
  shopOpen,
}: Props) {
  return (
    <article
      className={
        "relative flex h-full min-w-0 flex-col rounded-2xl border border-line bg-white p-2.5 transition hover:shadow-md sm:p-3 md:p-4 " +
        (product.available && shopOpen ? "" : "opacity-70")
      }
      aria-label={product.name}
    >
      <ProductVisual
        name={product.name}
        illustration={product.illustration}
        imageUrl={product.imageUrl}
        size="card"
      />
      <div className="absolute right-1.5 top-1.5 md:right-2.5 md:top-2.5">
        <SaveButton productId={product.id} productName={product.name} saved={saved} />
      </div>
      <div className="mt-3 flex min-h-12 flex-1 flex-col gap-1">
        <h3 className="flex items-start gap-1.5 text-sm font-semibold leading-snug md:text-lg">
          {product.diet ? <DietMark diet={product.diet} /> : null}
          <span className="line-clamp-2">{product.name}</span>
        </h3>
        {product.packSize ? (
          <p className="text-xs text-muted md:text-base">{product.packSize}</p>
        ) : null}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1.5">
        <span className="text-[15px] font-bold md:text-xl">{formatPaise(product.pricePaise)}</span>
        <AddControl
          productId={product.id}
          productName={product.name}
          available={product.available}
          shopOpen={shopOpen}
          customiseHref={customiseHref}
          cartItemId={cartItemId}
          quantity={quantity}
          maxQuantity={product.freeQty}
        />
      </div>
    </article>
  );
}
