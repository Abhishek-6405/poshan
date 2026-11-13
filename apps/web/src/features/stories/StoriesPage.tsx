import { errorMessage } from "../../i18n/index.ts";
import { t, useLocale } from "../../i18n/index.ts";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, BookOpen } from "lucide-react";
import { api } from "../../lib/api.ts";
export function StoriesPage() {
  useLocale();
  const [history, setHistory] = useState<
    { period: "week" | "month"; start: string; label: string }[]
  >([]);
  const [error, setError] = useState("");
  useEffect(() => {
    api
      .storyHistory()
      .then(setHistory)
      .catch((reason: unknown) =>
        setError(
          reason instanceof Error
            ? reason.message
            : t("Could not load stories."),
        ),
      );
  }, []);
  return (
    <main className="app-page">
      <header className="flex items-center gap-3">
        <Link
          to="/profile"
          className="icon-button"
          aria-label={t("Back to Profile")}
        >
          <ArrowLeft size={22} />
        </Link>
        <h1 className="text-3xl font-bold">{t("My stories")}</h1>
      </header>
      <div className="flex gap-4">
        <Link
          to="/story/week"
          className="min-h-11 py-2 font-bold text-mango-deep"
        >
          {t("Latest week")}
        </Link>
        <Link
          to="/story/month"
          className="min-h-11 py-2 font-bold text-mango-deep"
        >
          {t("Latest month")}
        </Link>
      </div>
      {history.map((story) => (
        <Link
          className="flex min-h-14 items-center gap-3 rounded-xl bg-surface px-4"
          key={`${story.period}-${story.start}`}
          to={`/story/${story.period}?start=${story.start}`}
        >
          <BookOpen size={19} />
          {t(story.label)}
        </Link>
      ))}
      {error && <p role="alert">{errorMessage(error)}</p>}
    </main>
  );
}
