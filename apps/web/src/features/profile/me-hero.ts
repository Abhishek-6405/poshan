import type { BuddyFrame } from "./buddy-models.ts";

export const HERO_COLLAPSE_DISTANCE = 164;
const TITLE_HANDOFF = 0.52;

export function scrollProgress(scrollY: number, collapseDistance: number): number {
  if (!Number.isFinite(scrollY) || scrollY <= 0) return 0;
  if (!Number.isFinite(collapseDistance) || collapseDistance <= 0) return 1;
  return Math.min(scrollY / collapseDistance, 1);
}

export function interpolate(a: number, b: number, t: number): number {
  const progress = scrollProgress(t, 1);
  if (progress === 0) return a;
  if (progress === 1) return b;
  return a * (1 - progress) + b * progress;
}

export function headerMetrics(progress: number) {
  const showTitle = scrollProgress(progress, 1) >= TITLE_HANDOFF;
  return {
    avatarSize: interpolate(144, 54, progress),
    avatarOffset: interpolate(10, -11.375, progress),
    headerHeight: interpolate(220, 56, progress),
    nameOpacity: showTitle ? 0 : 1,
    titleOpacity: showTitle ? 1 : 0,
  };
}

export function collapsedCameraForProgress(progress: number, wasCollapsed: boolean): boolean {
  return scrollProgress(progress, 1) >= (wasCollapsed ? 0.64 : 0.72);
}

export function responsiveViewHeight(frame: BuddyFrame, width: number, height: number): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 ||
    !Number.isFinite(frame.minViewWidth) || !frame.minViewWidth || frame.minViewWidth <= 0) {
    return frame.viewHeight;
  }
  const heightForWidth = frame.minViewWidth * (height / width);
  return Number.isFinite(heightForWidth) ? Math.max(frame.viewHeight, heightForWidth) : frame.viewHeight;
}

export function frameForProgress(from: BuddyFrame, to: BuddyFrame, progress: number): BuddyFrame {
  const t = scrollProgress(progress, 1);
  if (t === 0) return from;
  if (t === 1) return to;
  return {
    viewHeight: interpolate(from.viewHeight, to.viewHeight, t),
    ...(from.minViewWidth !== undefined || to.minViewWidth !== undefined
      ? { minViewWidth: interpolate(from.minViewWidth ?? 0, to.minViewWidth ?? 0, t) }
      : {}),
    target: [
      interpolate(from.target[0], to.target[0], t),
      interpolate(from.target[1], to.target[1], t),
      interpolate(from.target[2], to.target[2], t),
    ],
  };
}
