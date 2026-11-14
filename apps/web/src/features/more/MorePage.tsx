import { useState } from "react";
import { ArrowLeft, ChevronRight, Gamepad2, LogOut, UserRound, Users } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { t, useLocale } from "../../i18n/index.ts";
import { Card } from "../../components/ui.tsx";
import { api, useAuthStore } from "../../lib/api.ts";

export function MorePage() {
  useLocale();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  async function signOut() {
    setSigningOut(true);
    try {
      await api.logout();
    } catch {
      // Match Profile: local sign-out still completes if the server is unavailable.
    } finally {
      useAuthStore.getState().clearSession();
      navigate("/login", { replace: true });
    }
  }
  return (
    <main className="app-page">
      <header className="shell-page-header">
        <Link to="/" aria-label={t("Back")}><ArrowLeft size={20} strokeWidth={1.75} /></Link>
        <h1>{t("More")}</h1>
      </header>
      <Card>
        {[
          { to: "/khel", label: t("Khel"), Icon: Gamepad2 },
          { to: "/parivaar", label: t("Parivaar"), Icon: Users },
          { to: "/profile", label: t("Me"), Icon: UserRound },
        ].map(({ to, label, Icon }) => (
          <Link key={to} to={to} className="shell-menu-row">
            <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
            <span>
              <span>{label}</span>
              {to === "/profile" && <small>{[t("Language"), t("Theme"), t("My goal"), t("Privacy")].join(" · ")}</small>}
            </span>
            <ChevronRight size={20} strokeWidth={1.75} aria-hidden="true" />
          </Link>
        ))}
        <button type="button" className="shell-menu-row" disabled={signingOut} onClick={() => void signOut()}>
          <LogOut size={20} strokeWidth={1.75} aria-hidden="true" />
          <span>{t("Sign out")}</span>
          <ChevronRight size={20} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </Card>
    </main>
  );
}
