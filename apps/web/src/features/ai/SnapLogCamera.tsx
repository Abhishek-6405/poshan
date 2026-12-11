import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Camera,
  ImagePlus,
  ScanBarcode,
  TextCursorInput,
  Zap,
  ZapOff,
} from "lucide-react";
import { BuddyAvatar } from "../../components/BuddyAvatar.tsx";
import { useAuthStore } from "../../lib/api.ts";
import { t, useLocale } from "../../i18n/index.ts";
import { dateRoute } from "../today/diary.ts";

type TorchCapabilities = MediaTrackCapabilities & { torch?: boolean };
type TorchConstraint = MediaTrackConstraintSet & { torch: boolean };

export function SnapLogCamera({
  onCapture,
  onGallery,
  loggingDay,
}: {
  onCapture: (file: File) => void;
  onGallery: () => void;
  loggingDay: string | null;
}) {
  useLocale();
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [ready, setReady] = useState(false);
  const [fallback, setFallback] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [flash, setFlash] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const buddy = useAuthStore((state) => state.me?.companion);

  useEffect(() => {
    let active = true;
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setFallback(true);
        return;
      }
      try {
        const camera = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
        });
        if (!active) {
          camera.getTracks().forEach((track) => track.stop());
          return;
        }
        stream.current = camera;
        const track = camera.getVideoTracks()[0];
        setTorchSupported(
          Boolean(
            (track?.getCapabilities?.() as TorchCapabilities | undefined)
              ?.torch,
          ),
        );
        if (video.current) {
          video.current.srcObject = camera;
          await video.current.play();
        }
        if (active) setReady(true);
      } catch {
        stream.current?.getTracks().forEach((track) => track.stop());
        stream.current = null;
        if (active) {
          setReady(false);
          setFallback(true);
        }
      }
    }
    void start();
    return () => {
      active = false;
      stream.current?.getTracks().forEach((track) => track.stop());
      stream.current = null;
    };
  }, []);

  async function toggleFlash() {
    const track = stream.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({
        advanced: [{ torch: !flash } as TorchConstraint],
      });
      setFlash(!flash);
    } catch {
      setFlash(false);
      setTorchSupported(false);
    }
  }

  async function capture() {
    const source = video.current;
    if (!ready || !source?.videoWidth || !source.videoHeight) {
      onGallery();
      return;
    }
    setCapturing(true);
    try {
      const canvas = document.createElement("canvas");
      const scale = Math.min(
        1,
        768 / Math.max(source.videoWidth, source.videoHeight),
      );
      canvas.width = Math.max(1, Math.round(source.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(source.videoHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) {
        onGallery();
        return;
      }
      context.drawImage(source, 0, 0, canvas.width, canvas.height);
      const image = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.8),
      );
      if (image)
        onCapture(new File([image], "meal.jpg", { type: "image/jpeg" }));
      else onGallery();
    } finally {
      setCapturing(false);
    }
  }

  return (
    <section className="snaplog-camera" aria-label={t("Meal camera")}>
      <div className="snaplog-viewfinder">
        <video
          ref={video}
          autoPlay
          muted
          playsInline
          className={
            ready ? "snaplog-video" : "snaplog-video snaplog-video--pending"
          }
          aria-label={t("Camera preview")}
        />
        {!ready && (
          <div className="snaplog-camera-placeholder">
            <Camera size={44} strokeWidth={1.2} />
            <p>
              {fallback
                ? t("Camera access is off. Choose a photo instead.")
                : t("Opening camera…")}
            </p>
          </div>
        )}
        <div className="snaplog-frame" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </div>
        <p className="snaplog-camera-hint">
          {t("Fit the whole plate in the frame")}
        </p>
        <div className="snaplog-camera-buddy">
          <BuddyAvatar
            type={buddy?.buddyType}
            name={buddy?.buddyName}
            size={54}
          />
        </div>
        {torchSupported && (
          <button
            type="button"
            className="snaplog-flash"
            aria-label={t("Flash")}
            aria-pressed={flash}
            title={t("Flash")}
            onClick={() => void toggleFlash()}
          >
            {flash ? <Zap size={21} /> : <ZapOff size={21} />}
          </button>
        )}
      </div>
      <div className="snaplog-capture-controls">
        <button
          type="button"
          className="snaplog-gallery"
          onClick={onGallery}
          aria-label={t("Choose from gallery")}
          title={t("Choose from gallery")}
        >
          <ImagePlus size={24} />
        </button>
        <button
          type="button"
          className="snaplog-shutter"
          onClick={() => void capture()}
          disabled={capturing}
          aria-label={t("Take photo")}
          title={t("Take photo")}
        >
          <span />
        </button>
        <span className="snaplog-capture-spacer" aria-hidden="true" />
      </div>
      <nav className="snaplog-modes" aria-label={t("Logging mode")}>
        <button type="button" aria-current="page" className="snaplog-mode">
          <Camera size={17} />
          {t("Photo")}
        </button>
        <Link to={dateRoute("/foods?tab=scan", loggingDay)} className="snaplog-mode">
          <ScanBarcode size={17} />
          {t("Barcode")}
        </Link>
        <Link to={loggingDay === null ? "/today#type" : dateRoute("/foods?tab=describe", loggingDay)} className="snaplog-mode">
          <TextCursorInput size={17} />
          {t("Describe")}
        </Link>
      </nav>
    </section>
  );
}
