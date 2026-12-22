import { redirect } from "next/navigation";

// Today's runs arrive in Phase 4; until then the seller home is the inventory.
export default function SellerHomePage() {
  redirect("/seller/inventory");
}
