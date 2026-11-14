import { useEffect, useRef } from "react";
import { Camera, ChevronRight, ScanBarcode, Search, X, Zap } from "lucide-react";
import { Link } from "react-router-dom";
import { t, useLocale } from "../i18n/index.ts";

export function LoggingMenuSheet({ onClose }: { onClose: () => void }) {
  useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const element = dialog.current!;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    element.showModal();
    element.querySelector<HTMLAnchorElement>("a")?.focus();
    return () => {
      element.close();
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      id="logging-menu"
      className="logging-menu"
      aria-labelledby="logging-menu-title"
      onCancel={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="logging-menu-content">
        <div className="logging-menu-handle" aria-hidden="true" />
        <header className="flex items-center justify-between gap-3">
          <h2 id="logging-menu-title" className="text-xl font-bold">{t("Log food")}</h2>
          <button type="button" className="icon-button" aria-label={t("Close")} onClick={onClose}>
            <X size={20} strokeWidth={1.75} />
          </button>
        </header>
        {[
          { to: "/foods", label: t("Search"), Icon: Search },
          { to: "/foods?tab=scan", label: t("Scan barcode"), Icon: ScanBarcode },
          { to: "/foods?tab=quick", label: t("Quick add"), Icon: Zap },
          { to: "/photo", label: t("Photo"), Icon: Camera },
        ].map(({ to, label, Icon }) => (
          <Link key={to} to={to} className="shell-menu-row" onClick={onClose}>
            <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
            <span>{label}</span>
            <ChevronRight size={20} strokeWidth={1.75} aria-hidden="true" />
          </Link>
        ))}
      </div>
    </dialog>
  );
}
