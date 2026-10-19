import { t, useLocale } from "../../i18n/index.ts";
import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";

export function AboutFoodDataPage() {
  useLocale();
  return (
    <main className="app-page">
      <Link
        to="/profile"
        className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-semibold"
      >
        <ArrowLeft size={18} aria-hidden="true" />
        {t("Profile")}
      </Link>
      <h1 className="text-2xl font-bold">{t("About our food data")}</h1>
      <section className="space-y-3 border-b border-border py-4">
        <h2 className="text-lg font-bold">{t("Sources and credits")}</h2>
        <p>
          {t(
            "Recipe nutrient data is sourced from the Indian Nutrient Databank (INDB). The local files contain 1,014 recipes from recipe manuals and open-source recipes, not a raw-food composition table.",
          )}
        </p>
        <p>
          {t(
            "We credit INDB and ICMR-National Institute of Nutrition (ICMR-NIN), publishers of the Indian Food Composition Tables 2017 (IFCT 2017), for food-composition work underlying Indian nutrient data. An INDB recipe is not a direct IFCT food measurement or an expert verification.",
          )}
        </p>
        <a
          className="inline-block min-h-11 py-2 underline"
          href="https://www.nin.res.in/"
          target="_blank"
          rel="noopener noreferrer"
        >
          {t("ICMR-National Institute of Nutrition")}
        </a>
        <p>
          {t(
            "Packaged-food data from Open Food Facts keeps its own attribution.",
          )}
        </p>
      </section>
      <section className="space-y-3 border-b border-border py-4">
        <h2 className="text-lg font-bold">{t("Data status")}</h2>
        <dl className="space-y-3">
          <div>
            <dt className="font-semibold">{t("Estimate")}</dt>
            <dd>
              {t("Placeholder values not checked against a supplied source.")}
            </dd>
          </div>
          <div>
            <dt className="font-semibold">{t("Source: INDB")}</dt>
            <dd>
              {t(
                "Values taken from INDB. Sourced does not mean expert-verified; recipes and source values may need review.",
              )}
            </dd>
          </div>
          <div>
            <dt className="font-semibold">{t("Verified")}</dt>
            <dd>
              {t(
                "Reserved for nutrition data reviewed by an expert. Importing a file never earns this status.",
              )}
            </dd>
          </div>
        </dl>
      </section>
      <section className="space-y-3 py-4">
        <h2 className="text-lg font-bold">{t("Amounts and missing values")}</h2>
        <p>
          {t(
            "Nutrients are stored per 100 g: energy in kcal, protein/carbohydrate/fat/fibre in g, iron/calcium in mg, and vitamins B12/D in micrograms. Vitamin D combines supplied D2 and D3.",
          )}
        </p>
        <p>
          {t(
            "Missing values stay empty, not zero. These INDB files do not supply B12. A reported zero is retained as zero; an empty value does not establish absence.",
          )}
        </p>
        <p>
          {t(
            "Household servings vary. Some source labels were guessed, and some gram equivalents are calculated from consistent serving nutrient ratios rather than measured weights. Existing portion weights are retained; use grams when a serving needs review.",
          )}
        </p>
        <p>
          {t(
            "Past meal logs keep their saved nutrition values when food data changes.",
          )}
        </p>
      </section>
    </main>
  );
}
