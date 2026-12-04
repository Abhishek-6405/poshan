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

export function openStudioModal(view: Window, modal: HTMLElement, opener: HTMLElement, closeButton: HTMLElement | null) {
  const unlock = lockStudioScroll(view);
  const restoreBackground = isolateStudioBackground(modal);
  const motion = view.matchMedia("(prefers-reduced-motion: reduce)");
  const chrome = Array.from(modal.querySelectorAll<HTMLElement>(".buddy-studio-bar, .buddy-studio-panel"))
    .map((element) => ({ element, inert: element.inert }));
  // Both regions exit together. The panel is the sole event source for completion.
  const panel = modal.querySelector<HTMLElement>(".buddy-studio-panel");
  let phase: "open" | "closing" | "finished" = "open";
  let complete: (() => void) | undefined;
  let timer: number | undefined;
  let disposed = false;

  (closeButton ?? modal).focus({ preventScroll: true });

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
      if (opener.isConnected) opener.focus({ preventScroll: true });
    },
  };
}

export function studioFocusableElements(modal: HTMLElement): HTMLElement[] {
  const view = modal.ownerDocument.defaultView;
  if (!view) return [];
  return Array.from(modal.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, [tabindex], [contenteditable]"))
    .filter((element) => element.tabIndex >= 0 && !element.matches(":disabled") &&
      !element.closest("[inert], [hidden]") && element.getClientRects().length > 0 &&
      view.getComputedStyle(element).visibility === "visible");
}

export function studioTabTarget<T>(items: readonly T[], current: T | null, backwards: boolean): T | undefined {
  if (!items.length) return undefined;
  const index = current === null ? -1 : items.indexOf(current);
  if (backwards && index <= 0) return items.at(-1);
  if (!backwards && (index < 0 || index === items.length - 1)) return items[0];
  return undefined;
}
