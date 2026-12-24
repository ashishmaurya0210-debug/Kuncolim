import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { ProductVisual } from "@/components/shop/product-visual";
import { formatPaise } from "@/lib/money";
import { getShopContext } from "@/modules/shop/context";
import { CartStepper } from "./cart-stepper";

export const metadata: Metadata = { title: "Cart" };

export default async function CartPage() {
  const { viewer, isStudent, cart } = await getShopContext();

  if (!viewer) {
    return (
      <EmptyState title="Your cart is empty">
        <Link
          href="/login?next=%2Fcart"
          className="font-semibold text-action underline underline-offset-4"
        >
          Sign in
        </Link>{" "}
        to start shopping.
      </EmptyState>
    );
  }
  if (!isStudent) {
    return (
      <EmptyState title="Carts are for students">
        Switch to your student workspace from your profile to shop.
      </EmptyState>
    );
  }
  if (cart.groups.length === 0) {
    return (
      <EmptyState title="Your cart is empty">
        <Link href="/mart" className="font-semibold text-action underline underline-offset-4">
          Start shopping in Mart
        </Link>
      </EmptyState>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">Your cart</h1>
      <p className="text-sm text-muted">
        Each shop packs and delivers its own part of your order, so you&rsquo;ll get one receipt per
        shop.
      </p>

      {cart.groups.map((g) => (
        <section
          key={g.seller.id}
          aria-labelledby={`seller-${g.seller.id}`}
          className="rounded-2xl border border-line bg-white"
        >
          <header className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 id={`seller-${g.seller.id}`} className="flex items-center gap-2 font-bold">
              <span aria-hidden="true">{g.seller.illustration}</span>
              {g.seller.name}
            </h2>
            <span className="text-sm text-muted">
              {g.seller.kind === "restaurant" ? "Food Court" : "Mart"}
            </span>
          </header>
          {!g.seller.isOpen ? (
            <p
              role="status"
              className="border-b border-line bg-red-50 px-4 py-2 text-sm text-danger"
            >
              {g.seller.name} is closed right now. You can&rsquo;t add more from it, and these items
              can be ordered when it opens. Remove them to check out the rest now.
            </p>
          ) : null}
          <ul className="divide-y divide-line">
            {g.lines.map((line) => (
              <li key={line.id} className="flex items-center gap-3 px-4 py-3">
                <ProductVisual
                  name={line.product.name}
                  illustration={line.product.illustration}
                  imageUrl={line.product.imageUrl}
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold leading-snug">{line.product.name}</p>
                  <p className="text-xs text-muted">
                    {[line.product.packSize, ...line.options.map((o) => o.name)]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {!line.product.available ? (
                    <p className="text-xs font-semibold text-danger">
                      Now out of stock — remove it to continue
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-col items-end gap-1">
                  <CartStepper
                    itemId={line.id}
                    quantity={line.quantity}
                    name={line.product.name}
                    canAdd={g.seller.isOpen}
                  />
                  <span className="text-sm font-bold">{formatPaise(line.lineTotalPaise)}</span>
                </div>
              </li>
            ))}
          </ul>
          <footer className="flex justify-between border-t border-line px-4 py-3 text-sm">
            <span className="text-muted">Subtotal</span>
            <span className="font-bold">{formatPaise(g.subtotalPaise)}</span>
          </footer>
        </section>
      ))}

      <div className="flex items-center justify-between rounded-2xl bg-action-soft px-4 py-4">
        <span className="font-semibold">
          Items total ({cart.itemCount} {cart.itemCount === 1 ? "item" : "items"})
        </span>
        <span className="text-lg font-bold">{formatPaise(cart.totalPaise)}</span>
      </div>
      {cart.groups.some((g) => g.seller.kind === "mart") ? (
        <Link
          href="/checkout"
          className="flex min-h-12 w-full items-center justify-center rounded-xl bg-action px-5 text-base font-semibold text-action-foreground"
        >
          Proceed to checkout
        </Link>
      ) : null}
      {cart.groups.some((g) => g.seller.kind === "restaurant") ? (
        <p className="text-center text-sm text-muted">
          Food Court ordering opens with online payment. Food stays in your cart until then.
        </p>
      ) : null}
    </div>
  );
}
