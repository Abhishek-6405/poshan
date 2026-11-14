import { ScanBarcode, Search } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { t, useLocale } from "../i18n/index.ts";

export function HomeFoodSearchBar(_props: { onSearch: () => void }) {
  useLocale();
  const navigate = useNavigate();
  return (
    <div className="home-food-search">
      <button type="button" onClick={() => navigate("/foods")}>
        <Search size={20} strokeWidth={1.75} aria-hidden="true" />
        <span>{t("Search for a food")}</span>
      </button>
      <Link to="/foods?tab=scan" aria-label={t("Scan barcode")}>
        <ScanBarcode size={20} strokeWidth={1.75} />
      </Link>
    </div>
  );
}
