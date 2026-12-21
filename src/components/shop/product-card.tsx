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
};

export function ProductCard({ product, saved, cartItemId, quantity, customiseHref }: Props) {
  return (
    <article
      className={
        "relative flex flex-col gap-2 rounded-2xl border border-line bg-white p-2.5 shadow-sm " +
        (product.available ? "" : "opacity-70")
      }
      aria-label={product.name}
    >
      <div className="relative">
        <ProductVisual
          name={product.name}
          illustration={product.illustration}
          imageUrl={product.imageUrl}
        />
        <div className="absolute right-1.5 top-1.5">
          <SaveButton productId={product.id} productName={product.name} saved={saved} />
        </div>
      </div>
      <div className="flex min-h-14 flex-1 flex-col gap-0.5 px-0.5">
        <h3 className="flex items-start gap-1.5 text-sm font-semibold leading-snug">
          {product.diet ? <DietMark diet={product.diet} /> : null}
          <span className="line-clamp-2">{product.name}</span>
        </h3>
        {product.packSize ? <p className="text-xs text-muted">{product.packSize}</p> : null}
      </div>
      <div className="flex items-center justify-between gap-2 px-0.5">
        <span className="text-sm font-bold">{formatPaise(product.pricePaise)}</span>
        <AddControl
          productId={product.id}
          productName={product.name}
          available={product.available}
          customiseHref={customiseHref}
          cartItemId={cartItemId}
          quantity={quantity}
          maxQuantity={product.freeQty}
        />
      </div>
    </article>
  );
}
