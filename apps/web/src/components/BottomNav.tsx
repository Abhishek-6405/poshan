import { t, useLocale } from "../i18n/index.ts";
import { useEffect, useState } from "react";
import { BookOpen, Ellipsis, Home, Plus, Target } from "lucide-react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useAuthStore } from "../lib/api.ts";
import { HomeFoodSearchBar } from "./HomeFoodSearchBar.tsx";
import { LoggingMenuSheet } from "./LoggingMenuSheet.tsx";
export function BottomNav() {
  useLocale();
  const me = useAuthStore((state) => state.me);
  const location = useLocation();
  const [loggingOpen, setLoggingOpen] = useState(false);
  useEffect(() => { setLoggingOpen(false); }, [location.key]);
  const moreActive = ["/more", "/profile", "/parivaar", "/khel"].some(
    (path) => location.pathname === path || location.pathname.startsWith(`${path}/`),
  );
  if (location.pathname.startsWith("/story/") || location.pathname === "/photo")
    return null;
  if (!me?.onboardingCompleted) return null;
  return (
    <>
      {location.pathname === "/" && <HomeFoodSearchBar onSearch={() => setLoggingOpen(true)} />}
    <nav className="bottom-nav" aria-label={t("Main menu")}>
      <NavLink to="/" end>
        <Home size={20} strokeWidth={1.75} />
        {t("Home")}
      </NavLink>
      <NavLink to="/today">
        <BookOpen size={20} strokeWidth={1.75} />
        {t("Food Log")}
      </NavLink>
      <button type="button" className="log-action" aria-label={t("Log food")}
        aria-haspopup="dialog" aria-expanded={loggingOpen} onClick={() => setLoggingOpen(true)}>
        <Plus size={28} strokeWidth={1.75} />
      </button>
      <NavLink to="/strategy">
        <Target size={20} strokeWidth={1.75} />
        {t("Strategy")}
      </NavLink>
      <Link to="/more" aria-current={moreActive ? "page" : undefined}>
        <Ellipsis size={20} strokeWidth={1.75} />
        {t("More")}
      </Link>
    </nav>
      {loggingOpen && <LoggingMenuSheet onClose={() => setLoggingOpen(false)} />}
    </>
  );
}
