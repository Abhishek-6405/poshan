import { t } from "../i18n/index.ts";
import { useLocale } from "../i18n/index.ts";
import { useToastStore } from "../lib/toast.ts";
import { CheckCircle2 } from "lucide-react";

export function Toaster() {
  useLocale();
  const toast = useToastStore((s) => s.toast);
  const dismiss = useToastStore((s) => s.dismiss);
  if (!toast) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
      <div
        role="status"
        aria-live="polite"
        className="poshan-fade-in pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl bg-inverse px-4 py-3 text-inverse-foreground shadow-lg"
      >
        <span className="text-lg" aria-hidden>
          <CheckCircle2 size={22} />
        </span>
        <span className="text-sm font-medium">{t(toast.message)}</span>
        {toast.actionLabel && toast.onAction ? (
          <button
            type="button"
            onClick={() => {
              toast.onAction?.();
              dismiss(toast.id);
            }}
            className="min-h-9 rounded-xl bg-indicator-amber-500 px-3 text-sm font-semibold text-toast-action-foreground"
          >
            {t(toast.actionLabel)}
          </button>
        ) : null}
      </div>
    </div>
  );
}
