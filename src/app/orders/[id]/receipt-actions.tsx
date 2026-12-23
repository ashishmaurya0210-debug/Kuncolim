"use client";

import { useState, useTransition } from "react";
import { revealPinAction } from "@/modules/orders/actions";
import { receiptLines, type ReceiptData } from "@/modules/orders/receipt";

/** Private pickup PIN: fetched only when the student taps, held only in this component. */
export function PinReveal({ suborderId }: { suborderId: string }) {
  const [pin, setPin] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  if (pin) {
    return (
      <div className="flex items-center gap-3">
        <span className="text-sm text-muted">PIN</span>
        <span
          className="rounded-lg bg-foreground px-3 py-1 font-mono text-xl font-bold tracking-[0.3em] text-background"
          aria-label={`PIN ${pin.split("").join(" ")}`}
        >
          {pin}
        </span>
        <button type="button" onClick={() => setPin(null)} className="text-sm text-muted underline">
          Hide
        </button>
      </div>
    );
  }
  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const { pin } = await revealPinAction(suborderId);
            setFailed(!pin);
            setPin(pin);
          })
        }
        className="min-h-11 rounded-xl border border-line px-4 text-sm font-semibold"
      >
        {pending ? "Loading…" : "Show pickup PIN"}
      </button>
      {failed ? (
        <p className="mt-1 text-xs text-danger">Couldn&rsquo;t load the PIN. Try again.</p>
      ) : null}
    </div>
  );
}

/** Draws the receipt (no PIN) on a canvas and downloads it as a PNG. */
export function DownloadReceipt({ data, timeZone }: { data: ReceiptData; timeZone: string }) {
  function download() {
    const lines = receiptLines(data, timeZone);
    const scale = 2;
    const width = 420;
    const pad = 24;
    const heights = { title: 34, strong: 26, normal: 24, muted: 22, rule: 18 };
    const height = pad * 2 + lines.reduce((h, l) => h + heights[l.style], 0);
    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(scale, scale);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    let y = pad;
    for (const l of lines) {
      const h = heights[l.style];
      if (l.style === "rule") {
        ctx.strokeStyle = "#d9dde3";
        ctx.beginPath();
        ctx.moveTo(pad, y + h / 2);
        ctx.lineTo(width - pad, y + h / 2);
        ctx.stroke();
      } else {
        const size = l.style === "title" ? 24 : l.style === "muted" ? 13 : 15;
        const weight = l.style === "title" || l.style === "strong" ? "700" : "400";
        ctx.font = `${weight} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
        ctx.fillStyle =
          l.style === "muted" ? "#5f6b7a" : l.style === "title" ? "#0b7522" : "#111827";
        ctx.textBaseline = "middle";
        ctx.textAlign = "left";
        ctx.fillText(l.text, pad, y + h / 2, l.right ? width - pad * 2 - 90 : width - pad * 2);
        if (l.right) {
          ctx.textAlign = "right";
          ctx.fillText(l.right, width - pad, y + h / 2);
        }
      }
      y += h;
    }
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Kuncolim-receipt-${data.code}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "image/png");
  }

  return (
    <button
      type="button"
      onClick={download}
      className="min-h-11 rounded-xl border border-line px-4 text-sm font-semibold"
    >
      Download receipt
    </button>
  );
}
