import { t, useLocale } from "../i18n/index.ts";
import { BookOpen, Ellipsis, Home, Plus, TrendingUp } from "lucide-react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useAuthStore } from "../lib/api.ts";
import { HomeFoodSearchBar } from "./HomeFoodSearchBar.tsx";
export function BottomNav() {
  useLocale();
  const me = useAuthStore((state) => state.me);
  const location = useLocation();
  const moreActive = ["/more", "/profile", "/parivaar", "/khel"].some(
    (path) => location.pathname === path || location.pathname.startsWith(`${path}/`),
  );
  if (location.pathname.startsWith("/story/") || location.pathname === "/photo")
    return null;
  if (!me?.onboardingCompleted) return null;
  return (
    <>
      {location.pathname === "/" && <HomeFoodSearchBar />}
    <nav className="bottom-nav" aria-label={t("Main menu")}>
      <NavLink to="/" end>
        <Home size={20} strokeWidth={1.75} />
        {t("Home")}
      </NavLink>
      <NavLink to="/today">
        <BookOpen size={20} strokeWidth={1.75} />
        {t("Food Log")}
      </NavLink>
      <Link to="/foods?tab=search" className="log-action" aria-label={t("Log food")}>
        <Plus size={28} strokeWidth={1.75} />
      </Link>
      <NavLink to="/progress">
        <TrendingUp size={20} strokeWidth={1.75} />
        {t("Progress")}
      </NavLink>
      <Link to="/more" aria-current={moreActive ? "page" : undefined}>
        <Ellipsis size={20} strokeWidth={1.75} />
        {t("More")}
      </Link>
    </nav>
    </>
  );
}
