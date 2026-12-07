import { useEffect, useLayoutEffect, useRef, useState, type Ref } from "react";
import { Link } from "react-router-dom";
import { Settings, Shirt } from "lucide-react";
import type { BuddyType, WorldState } from "@poshan/shared";
import { t } from "../../i18n/index.ts";
import { BuddyStageHost } from "./BuddyStageHost.tsx";
import type { StageClothes } from "./BuddyStageCanvas.tsx";
import type { OutfitPurchase } from "./buddy-studio-purchase.ts";
import { collapsedCameraForProgress, headerMetrics, HERO_COLLAPSE_DISTANCE, scrollProgress } from "./me-hero.ts";
import "./me-studio.css";

export function MeHeader({ name, buddyName, buddyType, stage, streak, coins, clothes, onChangeLook, studioOpener, onCloseStudio,
  world, catalogueUnavailable, purchase, changeLookRef }: {
  name: string;
  buddyName: string;
  buddyType: BuddyType;
  stage: number;
  streak: number;
  coins: number | null;
  world: WorldState | null;
  purchase: OutfitPurchase;
  catalogueUnavailable: boolean;
  clothes: StageClothes;
  onChangeLook: (opener: HTMLButtonElement) => void;
  changeLookRef: Ref<HTMLButtonElement>;
  studioOpener: HTMLButtonElement | null;
  onCloseStudio: () => void;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  const studioOpen = useRef(false);
  const scheduleScroll = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    studioOpen.current = studioOpener !== null;
    if (!studioOpen.current) scheduleScroll.current?.();
  }, [studioOpener]);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let request = 0;
    let lastProgress: number | undefined;
    let cameraCollapsed = false;
    const update = () => {
      request = 0;
      if (studioOpen.current) return;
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
      if (!request && !document.hidden && !studioOpen.current) request = window.requestAnimationFrame(update);
    };
    const visibilityChanged = () => {
      if (!document.hidden) schedule();
      else if (request) {
        window.cancelAnimationFrame(request);
        request = 0;
      }
    };
    scheduleScroll.current = schedule;
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    motion.addEventListener("change", schedule);
    document.addEventListener("visibilitychange", visibilityChanged);
    return () => {
      scheduleScroll.current = null;
      window.removeEventListener("scroll", schedule);
      motion.removeEventListener("change", schedule);
      document.removeEventListener("visibilitychange", visibilityChanged);
      if (request) window.cancelAnimationFrame(request);
    };
  }, []);

  return (
    <>
      <div className="me-top-bar" data-studio-open={studioOpener !== null} ref={bar}>
        <span className="me-top-title" aria-hidden="true">{name}</span>
        <a className="me-settings-link" href="#me-settings" aria-label={t("Settings")}>
          <Settings size={20} aria-hidden="true" />
        </a>
        <Link className="me-buddy-link" to="/buddy" data-collapsed={collapsed}
          aria-label={t("Visit {{value1}}'s home", { value1: buddyName })} />
        <BuddyStageHost type={buddyType} name={buddyName} stage={stage} coins={coins}
          world={world} catalogueUnavailable={catalogueUnavailable} purchase={purchase}
          clothes={clothes} collapsed={collapsed} opener={studioOpener} onClose={onCloseStudio} />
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
          <button ref={changeLookRef} className="me-change-look" type="button" aria-haspopup="dialog"
            onClick={(event) => onChangeLook(event.currentTarget)}>
            <Shirt size={17} aria-hidden="true" />
            {t("Change look")}
          </button>
        </div>
      </section>
    </>
  );
}
