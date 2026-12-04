import {
  Component, lazy, Suspense, useCallback, useEffect, useId, useLayoutEffect, useRef, useState,
  type CSSProperties, type ReactNode,
} from "react";
import type { BuddyType, WorldState } from "@poshan/shared";
import { BuddyAvatar } from "../../components/BuddyAvatar.tsx";
import { t } from "../../i18n/index.ts";
import { probeBuddyWebGL2 } from "../world/buddy-3d-support.ts";
import { buddyFrame, canRenderStaticBuddy, getBuddyModel } from "./buddy-models.ts";
import { BuddyStudio } from "./BuddyStudio.tsx";
import type { StageClothes } from "./BuddyStageCanvas.tsx";
import type { OutfitPurchase } from "./buddy-studio-purchase.ts";
import { canPreviewOutfit, effectiveStageAppearance, emptyPreview, syncPreviewSession, type PreviewSession } from "./buddy-studio-state.ts";
import { isolateStudioBackground, lockStudioScroll, studioFocusableElements, studioTabTarget } from "./buddy-studio-shell.ts";

const BuddyStageCanvas = lazy(() => import("./BuddyStageCanvas.tsx"));

class LazyStageBoundary extends Component<{ children: ReactNode; onError: () => void }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}

export function BuddyStageHost({ type, name, stage, coins, clothes, collapsed, opener, onClose, world, catalogueUnavailable, purchase }: {
  type: BuddyType;
  name: string;
  stage: number;
  coins: number | null;
  world: WorldState | null;
  purchase: OutfitPurchase;
  catalogueUnavailable: boolean;
  clothes: StageClothes;
  collapsed: boolean;
  opener: HTMLButtonElement | null;
  onClose: () => void;
}) {
  const studio = opener !== null;
  const model = getBuddyModel(type);
  const mode = studio ? "studio" : collapsed ? "collapsed" : "expanded";
  const [session, setSession] = useState<PreviewSession>({ opener, type, overrides: emptyPreview });
  const currentSession = syncPreviewSession(session, opener, type);
  if (currentSession !== session) setSession(currentSession);
  const host = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const checked = useRef(false);
  const [visible, setVisible] = useState(false);
  const [tabVisible, setTabVisible] = useState(() => !document.hidden);
  const [supported, setSupported] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const previewReady = studio && supported && ready && !failed;
  const preview = effectiveStageAppearance(studio, clothes, world, currentSession.overrides, model, previewReady);
  const frame = model && buddyFrame(model, mode, preview.clothes.hat !== undefined);
  const elevation = studio ? model?.studioElevation ?? 0 : 0;
  const onReady = useCallback(() => setReady(true), []);
  const onError = useCallback(() => setFailed(true), []);
  const active = tabVisible && (studio || visible);

  useEffect(() => {
    if (!model || !slot.current) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(slot.current);
    const updateVisibility = () => setTabVisible(!document.hidden);
    document.addEventListener("visibilitychange", updateVisibility);
    updateVisibility();
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", updateVisibility);
    };
  }, [model]);

  useEffect(() => {
    if (!model || !active || checked.current) return;
    checked.current = true;
    const { available, softwareRenderer } = probeBuddyWebGL2();
    setSupported(canRenderStaticBuddy(available, softwareRenderer));
  }, [model, active]);

  useLayoutEffect(() => {
    const element = host.current;
    if (!opener || !element) return;
    const unlock = lockStudioScroll(window);
    const restoreBackground = isolateStudioBackground(element);
    (close.current ?? element).focus({ preventScroll: true });
    return () => {
      restoreBackground();
      unlock();
      if (opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);

  // The Canvas fits vertically or by minimum width, whichever needs more room.
  const ground = frame && model ? frame.target[1] - model.groundOffset[1] : 0;
  const shadowStyle = frame ? {
    "--studio-shadow-y": `${100 * ground * Math.cos(elevation) / frame.viewHeight}%`,
    "--studio-shadow-width-y": `${100 * ground * Math.cos(elevation) / (frame.minViewWidth ?? 0.75)}cqw`,
  } as CSSProperties : undefined;

  return (
    <div ref={host} className={studio ? "me-stage-host buddy-studio" : "me-stage-host"}
      role={studio ? "dialog" : undefined} aria-modal={studio || undefined}
      aria-labelledby={studio ? titleId : undefined} tabIndex={studio ? -1 : undefined}
      onKeyDown={studio ? (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        } else if (event.key === "Tab") {
          const modal = event.currentTarget;
          const items = studioFocusableElements(modal);
          const focused = modal.ownerDocument.activeElement as HTMLElement | null;
          const target = items.length ? studioTabTarget(items, focused, event.shiftKey) : modal;
          if (target) {
            event.preventDefault();
            target.focus({ preventScroll: true });
          }
        }
      } : undefined}>
      <div className={studio ? "me-stage-layout buddy-studio-layout" : "me-stage-layout"}>
        <div className={studio ? "me-stage-portrait buddy-studio-stage" : "me-stage-portrait"}>
          <div className="me-buddy-slot" ref={slot} aria-hidden={!studio || undefined}
            data-collapsed={!studio && collapsed}>
            {(!ready || failed) && <span className="me-buddy-illustration">
              <BuddyAvatar type={type} name={name} size={studio ? 180 : 112} />
            </span>}
            {studio && ready && !failed && <span className="buddy-studio-contact" style={shadowStyle} aria-hidden="true" />}
            {model && frame && supported && !failed && (
              <div className="me-buddy-canvas" data-ready={ready} aria-hidden="true">
                <LazyStageBoundary onError={onError}>
                  <Suspense fallback={null}>
                    <BuddyStageCanvas model={model} frame={frame} elevation={elevation} clothes={preview.clothes}
                      active={active} onReady={onReady} onError={onError} />
                  </Suspense>
                </LazyStageBoundary>
              </div>
            )}
          </div>
          {studio && <p>{t("{{value1}} · Stage {{value2}}", { value1: name, value2: stage })}</p>}
        </div>
        {studio && <BuddyStudio titleId={titleId} closeRef={close} coins={coins} onClose={onClose}
          world={world} unavailable={catalogueUnavailable} buddyType={type} purchase={purchase}
          preview={{
            ...preview,
            available: canPreviewOutfit(model, previewReady),
            onSelect: (id) => setSession((current) => ({ ...current, overrides: { outfit: id } })),
            onReset: () => setSession((current) => ({ ...current, overrides: emptyPreview })),
          }} />}
      </div>
    </div>
  );
}
