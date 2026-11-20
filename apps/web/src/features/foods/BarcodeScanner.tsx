import { errorMessage } from "../../i18n/index.ts";
import { t, useLocale } from "../../i18n/index.ts";
import { useEffect, useRef, useState } from "react";

type ScannerStatus = "idle" | "starting" | "scanning" | "error";

type Controls = { stop: () => void };

/** Camera barcode scanner (EAN/UPC). The ZXing library is loaded only when the user starts scanning. */
export function BarcodeScanner({
  onDetected,
}: {
  onDetected: (code: string) => void;
}) {
  useLocale();
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<Controls | null>(null);
  const [status, setStatus] = useState<ScannerStatus>("idle");
  const [error, setError] = useState<string | null>(null);

  function stop() {
    controlsRef.current?.stop();
    controlsRef.current = null;
  }

  useEffect(() => stop, []);

  async function start() {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("error");
      setError(
        t(
          "This browser cannot open the camera here. Please type the barcode below.",
        ),
      );
      return;
    }
    setStatus("starting");
    try {
      const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] =
        await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
      const hints = new Map([
        [
          DecodeHintType.POSSIBLE_FORMATS,
          [
            BarcodeFormat.EAN_13,
            BarcodeFormat.EAN_8,
            BarcodeFormat.UPC_A,
            BarcodeFormat.UPC_E,
          ],
        ],
      ]);
      const reader = new BrowserMultiFormatReader(hints);
      if (!videoRef.current) return;
      controlsRef.current = await reader.decodeFromConstraints(
        { video: { facingMode: "environment" } },
        videoRef.current,
        (result, _err, controls) => {
          if (!result) return;
          controls.stop();
          controlsRef.current = null;
          setStatus("idle");
          onDetected(result.getText());
        },
      );
      setStatus("scanning");
    } catch (err) {
      stop();
      setStatus("error");
      const name = err instanceof Error ? err.name : "";
      setError(
        name === "NotAllowedError"
          ? t(
              "Camera permission was denied. You can type the barcode below instead.",
            )
          : name === "NotFoundError"
            ? t("No camera was found. You can type the barcode below instead.")
            : t(
                "Could not start the camera. You can type the barcode below instead.",
              ),
      );
    }
  }

  const active = status === "starting" || status === "scanning";
  return (
    <div className="flex flex-col gap-3">
      <div
        className={`relative overflow-hidden rounded-3xl bg-camera-surface ${active ? "aspect-[4/3]" : "hidden"}`}
      >
        <video
          ref={videoRef}
          className="h-full w-full object-cover"
          muted
          playsInline
        />
        <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-indicator-amber-400/80" />
      </div>
      {active ? (
        <button
          type="button"
          onClick={() => {
            stop();
            setStatus("idle");
          }}
          className="min-h-12 rounded-2xl border border-control-border bg-control px-4 py-3 font-semibold text-label-stone-800"
        >
          {status === "starting" ? t("Opening camera…") : t("Stop scanning")}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void start()}
          className="min-h-12 rounded-2xl bg-indicator-amber-600 px-4 py-3 font-semibold text-primary-foreground transition hover:bg-indicator-amber-700"
        >
          {t("Scan with camera")}
        </button>
      )}
      {status === "scanning" ? (
        <p className="text-center text-sm text-label-stone-600">
          {t("Point the camera at the barcode on the pack.")}
        </p>
      ) : null}
      {error ? (
        <p className="text-sm text-label-red-700" role="alert">
          {errorMessage(error)}
        </p>
      ) : null}
    </div>
  );
}
