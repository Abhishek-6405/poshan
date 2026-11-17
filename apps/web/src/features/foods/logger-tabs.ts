/** Logger tabs in display order, per DESIGN_SPEC section 4. */
export const LOGGER_TABS = [
  "scan",
  "search",
  "quick",
  "library",
  "describe",
] as const;
export type LoggerTab = (typeof LOGGER_TABS)[number];

/**
 * Maps a ?tab= deep-link value to a logger tab. Old links keep working:
 * "ai" was the text/voice tab (now Describe) and "favorites" the starred
 * list (now Library). Unknown values open Search.
 */
export function loggerTabFromParam(value: string | null): LoggerTab {
  switch (value) {
    case "scan":
    case "quick":
    case "library":
    case "describe":
      return value;
    case "ai":
      return "describe";
    case "favorites":
      return "library";
    default:
      return "search";
  }
}
