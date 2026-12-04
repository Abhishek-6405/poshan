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
