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
