import { t, useLocale } from "../i18n/index.ts";
import { Award, Leaf, Sunrise } from "lucide-react";
export function BadgeRow({
  proteinHit,
  breakfast,
}: {
  proteinHit: boolean;
  breakfast: boolean;
}) {
  useLocale();
  return (
    <div className="grid w-full grid-cols-3 gap-2">
      {[
        {
          label: t("Protein pro"),
          Icon: Award,
          earned: proteinHit,
          soon: false,
        },
        { label: t("Veggie rainbow"), Icon: Leaf, earned: false, soon: true },
        {
          label: t("Early bird"),
          Icon: Sunrise,
          earned: breakfast,
          soon: false,
        },
      ].map(({ label, Icon, earned, soon }) => (
        <div key={label} className="rounded-[20px] bg-surface p-3 text-center">
          <span
            className={`mx-auto flex size-11 items-center justify-center rounded-full ${earned ? "bg-mint-wash text-protein" : "bg-tint-stone-100 text-muted"}`}
          >
            <Icon size={24} />
          </span>
          <strong className="mt-1 block text-sm">{label}</strong>
          <span className="text-xs text-muted">
            {soon ? t("Soon") : earned ? t("Today") : t("Not yet")}
          </span>
        </div>
      ))}
    </div>
  );
}
