export function lockStudioScroll(view: Window): () => void {
  const { document, scrollX, scrollY } = view;
  const root = document.documentElement;
  const gutter = Math.max(0, view.innerWidth - root.clientWidth);
  const computed = view.getComputedStyle(root);
  const changes: [CSSStyleDeclaration, string, string][] = [
    [root.style, "overflow-y", "hidden"],
    [root.style, "overscroll-behavior", "none"],
    [document.body.style, "overflow-y", "hidden"],
  ];
  if (gutter > 0 && !computed.scrollbarGutter?.includes("stable")) {
    if (CSS.supports("scrollbar-gutter", "stable")) {
      changes.push([root.style, "scrollbar-gutter", "stable"]);
    } else {
      changes.push([root.style, "padding-inline-end", `${(parseFloat(computed.paddingInlineEnd) || 0) + gutter}px`]);
    }
  }
  const previous = changes.map(([style, key]) => ({
    style, key, value: style.getPropertyValue(key), priority: style.getPropertyPriority(key),
  }));
  for (const [style, key, value] of changes) style.setProperty(key, value, "important");
  let locked = true;
  return () => {
    if (!locked) return;
    locked = false;
    for (const { style, key, value, priority } of previous) {
      if (value) style.setProperty(key, value, priority);
      else style.removeProperty(key);
    }
    view.scrollTo({ left: scrollX, top: scrollY, behavior: "instant" });
  };
}

export function isolateStudioBackground(modal: HTMLElement): () => void {
  const previous = new Map<Element, string | null>();
  for (let branch: Element = modal; branch.parentElement && branch !== modal.ownerDocument.body; branch = branch.parentElement) {
    for (const sibling of Array.from(branch.parentElement.children)) {
      if (sibling === branch) continue;
      previous.set(sibling, sibling.getAttribute("inert"));
      sibling.setAttribute("inert", "");
    }
  }
  return () => {
    for (const [element, value] of previous) {
      if (value === null) element.removeAttribute("inert");
      else element.setAttribute("inert", value);
    }
    previous.clear();
  };
}

const STUDIO_EXIT_ANIMATION = "buddy-studio-controls-out";
const STUDIO_EXIT_TIMEOUT_MS = 260;

function isStudioFocusTarget(element: HTMLElement): boolean {
  const view = element.ownerDocument.defaultView;
  if (!element.isConnected || !view || element.matches(":disabled") ||
      element.closest('[inert], [hidden], [aria-hidden="true"]') || !element.getClientRects().length) return false;
  const { visibility, opacity } = view.getComputedStyle(element);
  return visibility === "visible" && opacity !== "0";
}

export function focusStudioTarget(element: HTMLElement | null | undefined, preventScroll = true): boolean {
  if (!element || !isStudioFocusTarget(element)) return false;
  element.focus({ preventScroll });
  return element.ownerDocument.activeElement === element;
}

export function captureStudioFocus(anchor: HTMLElement) {
  let retained = anchor.ownerDocument.activeElement === anchor;
  const cancel = () => {
    retained = false;
    anchor.removeEventListener("blur", cancel);
  };
  if (retained) anchor.addEventListener("blur", cancel);
  return {
    cancel,
    moveTo(target: HTMLElement | null) {
      const canMove = retained && anchor.ownerDocument.activeElement === anchor;
      cancel();
      return canMove && focusStudioTarget(target, false);
    },
  };
}

export function studioMutationMessage<Key extends string>(
  status: "idle" | "pending" | "uncertain", feedback: Key | undefined,
  messages: Record<Key | "pending" | "uncertain", string>,
): string {
  const key = status === "idle" ? feedback : status;
  return key ? messages[key] : "";
}

export function createStudioAnnouncements(
  studioOpen: () => boolean,
  meRegion: () => HTMLElement | null,
) {
  let generation = 0;
  let pending: string | undefined;
  let previousRegion: HTMLElement | null = null;

  function publish(region: HTMLElement | null, message: string) {
    if (!region?.isConnected || region.closest("[inert], [hidden]")) return false;
    region.replaceChildren(message);
    previousRegion = region;
    return true;
  }

  function flush() {
    if (pending && !studioOpen() && publish(meRegion(), pending)) pending = undefined;
  }

  function reset() {
    generation += 1;
    pending = undefined;
    previousRegion?.replaceChildren();
    previousRegion = null;
  }

  return {
    begin(origin: HTMLElement | null) {
      reset();
      const operation = generation;
      let completed = false;
      return (message: string) => {
        if (!message || completed || operation !== generation) return;
        completed = true;
        if (studioOpen() && publish(origin, message)) return;
        pending = message;
        flush();
      };
    },
    flush,
    reset,
  };
}

function restoreMeFocus(view: Window, opener: HTMLElement, page: HTMLElement | null) {
  for (const element of [opener, ...[".me-change-look", ".me-settings-link"]
    .map((selector) => page?.querySelector<HTMLElement>(selector))]) {
    if (!element || !isStudioFocusTarget(element)) continue;
    const rect = element.getBoundingClientRect();
    if (rect.bottom > 0 && rect.top < view.innerHeight && rect.right > 0 && rect.left < view.innerWidth &&
        focusStudioTarget(element)) return;
  }
  if (!page || !isStudioFocusTarget(page)) return;
  const previous = page.getAttribute("tabindex");
  if (previous === null) page.setAttribute("tabindex", "-1");
  focusStudioTarget(page);
  if (previous === null) page.removeAttribute("tabindex");
}

export function openStudioModal(view: Window, modal: HTMLElement, opener: HTMLElement, closeButton: HTMLElement | null) {
  const unlock = lockStudioScroll(view);
  const restoreBackground = isolateStudioBackground(modal);
  const motion = view.matchMedia("(prefers-reduced-motion: reduce)");
  const page = modal.closest<HTMLElement>("main");
  const chrome = Array.from(modal.querySelectorAll<HTMLElement>(".buddy-studio-bar, .buddy-studio-panel"))
    .map((element) => ({ element, inert: element.inert }));
  // Both regions exit together. The panel is the sole event source for completion.
  const panel = modal.querySelector<HTMLElement>(".buddy-studio-panel");
  let phase: "open" | "closing" | "finished" = "open";
  let complete: (() => void) | undefined;
  let timer: number | undefined;
  let disposed = false;

  if (!focusStudioTarget(closeButton)) focusStudioTarget(studioFocusableElements(modal)[0] ?? modal);

  function stopWatching() {
    panel?.removeEventListener("animationend", onAnimation);
    panel?.removeEventListener("animationcancel", onAnimation);
    motion.removeEventListener("change", onMotionChange);
    if (timer !== undefined) view.clearTimeout(timer);
    timer = undefined;
  }

  function finish() {
    if (phase !== "closing" || disposed) return;
    phase = "finished";
    stopWatching();
    const callback = complete;
    complete = undefined;
    callback?.();
  }

  function onAnimation(event: AnimationEvent) {
    if (event.target === panel && event.animationName === STUDIO_EXIT_ANIMATION) finish();
  }

  function onMotionChange() {
    if (motion.matches) finish();
  }

  return {
    requestClose(onClose: () => void) {
      if (phase !== "open" || disposed) return;
      phase = "closing";
      complete = onClose;
      const animate = !motion.matches && !view.document.hidden && panel !== null;
      if (animate) {
        // Resume from the current visual state when Close interrupts the entry animation.
        const frames = chrome.map(({ element }) => {
          const { opacity, transform } = view.getComputedStyle(element);
          return { element, opacity, transform };
        });
        for (const { element, opacity, transform } of frames) {
          element.style.setProperty("--studio-exit-opacity", opacity);
          element.style.setProperty("--studio-exit-transform", transform);
        }
      }
      for (const { element } of chrome) element.inert = true;
      if (!animate) {
        finish();
        return;
      }
      modal.focus({ preventScroll: true });
      panel.addEventListener("animationend", onAnimation);
      panel.addEventListener("animationcancel", onAnimation);
      motion.addEventListener("change", onMotionChange);
      timer = view.setTimeout(finish, STUDIO_EXIT_TIMEOUT_MS);
      modal.dataset.studioClosing = "true";
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      complete = undefined;
      stopWatching();
      delete modal.dataset.studioClosing;
      for (const { element, inert } of chrome) {
        element.inert = inert;
        element.style.removeProperty("--studio-exit-opacity");
        element.style.removeProperty("--studio-exit-transform");
      }
      restoreBackground();
      unlock();
      restoreMeFocus(view, opener, page);
    },
  };
}

export function studioFocusableElements(modal: HTMLElement): HTMLElement[] {
  return Array.from(modal.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, [tabindex], [contenteditable]"))
    .filter((element) => element.tabIndex >= 0 && isStudioFocusTarget(element));
}

export function studioTabTarget<T>(items: readonly T[], current: T | null, backwards: boolean): T | undefined {
  if (!items.length) return undefined;
  const index = current === null ? -1 : items.indexOf(current);
  if (backwards && index <= 0) return items.at(-1);
  if (!backwards && (index < 0 || index === items.length - 1)) return items[0];
  return undefined;
}
