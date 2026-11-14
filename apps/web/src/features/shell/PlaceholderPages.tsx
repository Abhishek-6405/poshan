import { t, useLocale } from "../../i18n/index.ts";
import { Card } from "../../components/ui.tsx";
import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";

export function StrategyPage() {
  useLocale();
  return (
    <main className="app-page">
      <header className="shell-page-header">
        <Link to="/" aria-label={t("Back")}><ArrowLeft size={20} strokeWidth={1.75} /></Link>
        <h1>{t("Strategy")}</h1>
      </header>
      <Card><p className="text-muted">{t("Coming soon")}</p></Card>
    </main>
  );
}
