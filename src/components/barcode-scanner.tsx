"use client";

import { useEffect, useRef, useState } from "react";

type Props = {
  label?: string;
  onCode: (code: string) => void;
  className?: string;
};

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorCtor = new (opts: { formats: string[] }) => Detector;

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "qr_code"];

/**
 * Opens the rear camera and returns the first barcode it reads.
 * Uses the browser's built-in BarcodeDetector (Chrome on Android) and falls back
 * to @zxing/browser elsewhere (iPhone Safari, Firefox). Nothing is uploaded.
 */
export function BarcodeScanner({ label = "Scan barcode", onCode, className }: Props) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!open) return;
    let stopped = false;
    let stream: MediaStream | null = null;
    let stopZxing: (() => void) | null = null;
    let frame = 0;

    function finish(code: string) {
      if (stopped) return;
      stopped = true;
      if (typeof navigator.vibrate === "function") navigator.vibrate(60);
      setOpen(false);
      onCode(code.trim());
    }

    async function start() {
      setError(null);
      const video = videoRef.current;
      if (!video) return;
      const Native = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
      try {
        if (Native) {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: "environment" },
            audio: false,
          });
          video.srcObject = stream;
          await video.play();
          const detector = new Native({ formats: FORMATS });
          const tick = async () => {
            if (stopped) return;
            try {
              const found = await detector.detect(video);
              if (found[0]?.rawValue) return finish(found[0].rawValue);
            } catch {
              /* frame not ready */
            }
            frame = requestAnimationFrame(tick);
          };
          frame = requestAnimationFrame(tick);
        } else {
          const { BrowserMultiFormatReader } = await import("@zxing/browser");
          const reader = new BrowserMultiFormatReader();
          const controls = await reader.decodeFromConstraints(
            { video: { facingMode: "environment" }, audio: false },
            video,
            (result) => {
              if (result) finish(result.getText());
            },
          );
          stopZxing = () => controls.stop();
        }
      } catch {
        setError("Camera unavailable. Allow camera access, or type the barcode instead.");
      }
    }
    void start();

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stopZxing?.();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [open, onCode]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          className ??
          "inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-white px-4 font-semibold"
        }
      >
        <span aria-hidden="true">▦</span> {label}
      </button>
      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Barcode scanner"
          className="fixed inset-0 z-50 flex flex-col bg-black"
        >
          <video ref={videoRef} className="h-full w-full flex-1 object-cover" muted playsInline />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-8 top-1/3 h-32 rounded-2xl border-4 border-white/80"
          />
          <div className="space-y-2 bg-black p-4 text-center text-white">
            <p>{error ?? "Point the camera at the barcode"}</p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="min-h-12 w-full rounded-xl bg-white font-semibold text-black"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
