import { t, useLocale } from "../i18n/index.ts";
import { Gamepad2, Home, Plus, Users, UserRound } from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";
import { useAuthStore } from "../lib/api.ts";
export function BottomNav() {
  useLocale();
  const me = useAuthStore((state) => state.me);
  const location = useLocation();
  if (location.pathname.startsWith("/story/") || location.pathname === "/photo")
    return null;
  if (!me?.onboardingCompleted) return null;
  return (
    <nav className="bottom-nav" aria-label={t("Main menu")}>
      <NavLink to="/" end>
        <Home size={24} />
        {t("Home")}
      </NavLink>
      <NavLink to="/khel">
        <Gamepad2 size={24} />
        {t("Khel")}
      </NavLink>
      <NavLink to="/foods" className="log-action" aria-label={t("Log food")}>
        <Plus size={28} />
      </NavLink>
      <NavLink to="/parivaar">
        <Users size={24} />
        {t("Parivaar")}
      </NavLink>
      <NavLink to="/profile">
        <UserRound size={24} />
        {t("Me")}
      </NavLink>
    </nav>
  );
}
