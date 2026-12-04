import {
  Component, lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { Settings, Shirt } from "lucide-react";
import type { BuddyType } from "@poshan/shared";
import { BuddyAvatar } from "../../components/BuddyAvatar.tsx";
import { t } from "../../i18n/index.ts";
import { probeBuddyWebGL2 } from "../world/buddy-3d-support.ts";
import { canRenderStaticBuddy, getBuddyModel } from "./buddy-models.ts";
import type { StageClothes } from "./BuddyStageCanvas.tsx";
import { collapsedCameraForProgress, headerMetrics, HERO_COLLAPSE_DISTANCE, scrollProgress } from "./me-hero.ts";
import "./me-studio.css";

const BuddyStageCanvas = lazy(() => import("./BuddyStageCanvas.tsx"));

class LazyStageBoundary extends Component<{ children: ReactNode; onError: () => void }> {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}

function HeaderBuddy({ type, clothes, collapsed }: { type: BuddyType; clothes: StageClothes; collapsed: boolean }) {
  const model = getBuddyModel(type);
  const slot = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const [supported, setSupported] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  const onError = useCallback(() => setFailed(true), []);

  useEffect(() => {
    if (!model || !slot.current) return;
    let visible = false;
    let checked = false;
    const sync = () => {
      const render = visible && !document.hidden;
      if (render && !checked) {
        checked = true;
        const { available, softwareRenderer } = probeBuddyWebGL2();
        setSupported(canRenderStaticBuddy(available, softwareRenderer));
      }
      setActive(render);
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(slot.current);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, [model]);

  return (
    <div className="me-buddy-slot" ref={slot} aria-hidden="true" data-collapsed={collapsed}>
      {(!ready || failed) && <span className="me-buddy-illustration"><BuddyAvatar type={type} size={112} /></span>}
      {model && supported && !failed && (
        <div className="me-buddy-canvas" data-ready={ready}>
          <LazyStageBoundary onError={onError}>
            <Suspense fallback={null}>
              <BuddyStageCanvas model={model}
                frame={collapsed
                  ? (clothes.hat !== undefined ? model.framing.collapsedWithHat : undefined) ?? model.framing.collapsed
                  : model.framing.header}
                clothes={clothes}
                active={active} onReady={onReady} onError={onError} />
            </Suspense>
          </LazyStageBoundary>
        </div>
      )}
    </div>
  );
}

export function MeHeader({ name, buddyName, buddyType, stage, streak, coins, clothes, onChangeLook }: {
  name: string;
  buddyName: string;
  buddyType: BuddyType;
  stage: number;
  streak: number;
  coins: number | null;
  clothes: StageClothes;
  onChangeLook: (opener: HTMLButtonElement) => void;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let request = 0;
    let lastProgress: number | undefined;
    let cameraCollapsed = false;
    const update = () => {
      request = 0;
      const raw = scrollProgress(window.scrollY, HERO_COLLAPSE_DISTANCE);
      const progress = motion.matches ? Number(raw >= 0.5) : raw;
      if (progress === lastProgress) return;
      lastProgress = progress;
      const nextCamera = collapsedCameraForProgress(progress, cameraCollapsed);
      if (nextCamera !== cameraCollapsed) {
        cameraCollapsed = nextCamera;
        setCollapsed(nextCamera);
      }
      const metrics = headerMetrics(progress);
      if (bar.current) {
        bar.current.style.setProperty("--me-progress", String(progress));
        bar.current.style.setProperty("--me-title-opacity", String(metrics.titleOpacity));
        bar.current.style.setProperty("--me-avatar-scale", String(metrics.avatarSize / headerMetrics(0).avatarSize));
        bar.current.style.setProperty("--me-avatar-offset", `${metrics.avatarOffset}px`);
        const showSettings = String(progress >= 0.7);
        if (bar.current.dataset.showSettings !== showSettings) bar.current.dataset.showSettings = showSettings;
      }
      if (hero.current) {
        hero.current.style.setProperty("--me-name-opacity", String(metrics.nameOpacity));
        const showChangeLook = String(metrics.nameOpacity === 1);
        if (hero.current.dataset.showChangeLook !== showChangeLook) hero.current.dataset.showChangeLook = showChangeLook;
      }
    };
    const schedule = () => {
      if (!request && !document.hidden) request = window.requestAnimationFrame(update);
    };
    const visibilityChanged = () => {
      if (!document.hidden) schedule();
      else if (request) {
        window.cancelAnimationFrame(request);
        request = 0;
      }
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    motion.addEventListener("change", schedule);
    document.addEventListener("visibilitychange", visibilityChanged);
    return () => {
      window.removeEventListener("scroll", schedule);
      motion.removeEventListener("change", schedule);
      document.removeEventListener("visibilitychange", visibilityChanged);
      if (request) window.cancelAnimationFrame(request);
    };
  }, []);

  return (
    <>
      <div className="me-top-bar" ref={bar}>
        <span className="me-top-title" aria-hidden="true">{name}</span>
        <a className="me-settings-link" href="#me-settings" aria-label={t("Settings")}>
          <Settings size={20} aria-hidden="true" />
        </a>
        <Link className="me-buddy-link" to="/buddy" data-collapsed={collapsed}
          aria-label={t("Visit {{value1}}'s home", { value1: buddyName })}>
          <HeaderBuddy key={buddyType} type={buddyType} clothes={clothes} collapsed={collapsed} />
        </Link>
      </div>
      <section className="me-hero" ref={hero}>
        <div className="me-hero-copy">
          <h1>{name}</h1>
          <p>{t("{{value1}} · Stage {{value2}}", { value1: buddyName, value2: stage })}</p>
          <div className="me-hero-chips">
            <span>{t("Level {{value1}}", { value1: stage })}</span>
            <span>{t("{{value1}}-day streak", { value1: streak })}</span>
            <span>{t("{{value1}} coins", { value1: coins ?? "—" })}</span>
          </div>
          <button className="me-change-look" type="button" aria-haspopup="dialog"
            onClick={(event) => onChangeLook(event.currentTarget)}>
            <Shirt size={17} aria-hidden="true" />
            {t("Change look")}
          </button>
        </div>
      </section>
    </>
  );
}
