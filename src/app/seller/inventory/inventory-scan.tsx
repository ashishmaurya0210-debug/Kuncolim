"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { BarcodeScanner } from "@/components/barcode-scanner";

/** Scan → open that item (or offer to create it). */
export function InventoryScan() {
  const router = useRouter();
  const onCode = useCallback(
    (code: string) => router.push(`/seller/inventory?barcode=${encodeURIComponent(code)}`),
    [router],
  );
  return <BarcodeScanner label="Scan" onCode={onCode} />;
}
