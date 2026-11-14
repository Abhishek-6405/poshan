import { errorMessage } from "./i18n/index.ts";
import { t, useLocale } from "./i18n/index.ts";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "./components/Toaster.tsx";
import { LevelUpCelebration } from "./components/LevelUpCelebration.tsx";
import { BottomNav } from "./components/BottomNav.tsx";
import { FastingReminder } from "./components/FastingReminder.tsx";
import { api, loadMe, refreshSessionOnce, useAuthStore } from "./lib/api.ts";
import "./App.css";

const MorePage = lazy(() => import("./features/more/MorePage.tsx").then((module) => ({ default: module.MorePage })));
const StrategyPage = lazy(() => import("./features/shell/PlaceholderPages.tsx").then((module) => ({ default: module.StrategyPage })));

const LoginPage = lazy(() =>
  import("./features/auth/AuthPages.tsx").then((module) => ({
    default: module.LoginPage,
  })),
);
const SignupPage = lazy(() =>
  import("./features/auth/AuthPages.tsx").then((module) => ({
    default: module.SignupPage,
  })),
);
const HomePage = lazy(() =>
  import("./features/home/HomePage.tsx").then((module) => ({
    default: module.HomePage,
  })),
);
const FoodSearchPage = lazy(() =>
  import("./features/foods/FoodSearchPage.tsx").then((module) => ({
    default: module.FoodSearchPage,
  })),
);
const MyFoodsPage = lazy(() =>
  import("./features/foods/FoodEntryForms.tsx").then((module) => ({
    default: module.MyFoodsPage,
  })),
);
const AboutFoodDataPage = lazy(() =>
  import("./features/foods/AboutFoodDataPage.tsx").then((module) => ({
    default: module.AboutFoodDataPage,
  })),
);
const OnboardingPage = lazy(() =>
  import("./features/onboarding/OnboardingPage.tsx").then((module) => ({
    default: module.OnboardingPage,
  })),
);
const ProfilePage = lazy(() =>
  import("./features/profile/ProfilePage.tsx").then((module) => ({
    default: module.ProfilePage,
  })),
);
const ProgressPage = lazy(() =>
  import("./features/progress/ProgressPage.tsx").then((module) => ({
    default: module.ProgressPage,
  })),
);
const RecipeBuilderPage = lazy(() =>
  import("./features/recipes/RecipesPages.tsx").then((module) => ({
    default: module.RecipeBuilderPage,
  })),
);
const RecipesListPage = lazy(() =>
  import("./features/recipes/RecipesPages.tsx").then((module) => ({
    default: module.RecipesListPage,
  })),
);
const TodayPage = lazy(() =>
  import("./features/today/TodayPage.tsx").then((module) => ({
    default: module.TodayPage,
  })),
);
const BuddyHomePage = lazy(() =>
  import("./features/world/WorldPages.tsx").then((module) => ({
    default: module.BuddyHomePage,
  })),
);
const KhelHubPage = lazy(() =>
  import("./features/world/WorldPages.tsx").then((module) => ({
    default: module.KhelHubPage,
  })),
);
const SwapCardsPage = lazy(() =>
  import("./features/world/WorldPages.tsx").then((module) => ({
    default: module.SwapCardsPage,
  })),
);
const GamesPage = lazy(() =>
  import("./features/world/GamesPage.tsx").then((module) => ({
    default: module.GamesPage,
  })),
);
const PhotoLogPage = lazy(() =>
  import("./features/ai/PhotoLogPage.tsx").then((module) => ({
    default: module.PhotoLogPage,
  })),
);
const ParivaarPage = lazy(() =>
  import("./features/parivaar/ParivaarPage.tsx").then((module) => ({
    default: module.ParivaarPage,
  })),
);
const FoodStoryPage = lazy(() =>
  import("./features/stories/FoodStoryPage.tsx").then((module) => ({
    default: module.FoodStoryPage,
  })),
);
const StoriesPage = lazy(() =>
  import("./features/stories/StoriesPage.tsx").then((module) => ({
    default: module.StoriesPage,
  })),
);
const MealPlanPage = lazy(() =>
  import("./features/planning/PlanningPages.tsx").then((module) => ({
    default: module.MealPlanPage,
  })),
);
const InsightsPage = lazy(() =>
  import("./features/planning/PlanningPages.tsx").then((module) => ({
    default: module.InsightsPage,
  })),
);
const FestivalPage = lazy(() =>
  import("./features/planning/PlanningPages.tsx").then((module) => ({
    default: module.FestivalPage,
  })),
);
const PrivacyPage = lazy(() =>
  import("./features/legal/LegalPages.tsx").then((module) => ({
    default: module.PrivacyPage,
  })),
);
const TermsPage = lazy(() =>
  import("./features/legal/LegalPages.tsx").then((module) => ({
    default: module.TermsPage,
  })),
);

function ProtectedRoute({ children }: { children: ReactNode }) {
  useLocale();
  const user = useAuthStore((s) => s.user);
  const ready = useAuthStore((s) => s.ready);
  if (!ready) {
    return (
      <main className="flex min-h-svh items-center justify-center text-label-stone-600">
        {t("Loading…")}
      </main>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

function PublicOnlyRoute({ children }: { children: ReactNode }) {
  useLocale();
  const user = useAuthStore((s) => s.user);
  const ready = useAuthStore((s) => s.ready);
  const me = useAuthStore((s) => s.me);
  if (!ready) {
    return (
      <main className="flex min-h-svh items-center justify-center text-label-stone-600">
        {t("Loading…")}
      </main>
    );
  }
  if (user) {
    return (
      <Navigate
        to={
          me?.user.id === user.id && me.onboardingCompleted
            ? "/"
            : "/onboarding"
        }
        replace
      />
    );
  }
  return children;
}

/** Loads /me and sends users to onboarding (or away from it) based on their status. */
function OnboardingGate({
  requireOnboarded,
  children,
}: {
  requireOnboarded: boolean;
  children: ReactNode;
}) {
  useLocale();
  const me = useAuthStore((s) => s.me);
  const userId = useAuthStore((s) => s.user?.id);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (me) return;
    let active = true;
    loadMe().catch((err: unknown) => {
      if (active)
        setError(
          err instanceof Error ? err.message : t("Could not load your profile"),
        );
    });
    return () => {
      active = false;
    };
  }, [me, userId]);

  if (error) {
    return (
      <main className="flex min-h-svh items-center justify-center px-4 text-center text-label-red-700">
        {errorMessage(error)}
      </main>
    );
  }
  if (!me) {
    return (
      <main className="flex min-h-svh items-center justify-center text-label-stone-600">
        {t("Loading…")}
      </main>
    );
  }
  if (requireOnboarded && !me.onboardingCompleted) {
    return <Navigate to="/onboarding" replace />;
  }
  if (!requireOnboarded && me.onboardingCompleted) {
    return <Navigate to="/" replace />;
  }
  return children;
}

/** Requires login and finished onboarding. */
function guarded(page: ReactNode) {
  return (
    <ProtectedRoute>
      <OnboardingGate requireOnboarded>{page}</OnboardingGate>
    </ProtectedRoute>
  );
}

export default function App() {
  useLocale();
  const setSession = useAuthStore((s) => s.setSession);
  const clearSession = useAuthStore((s) => s.clearSession);
  const setReady = useAuthStore((s) => s.setReady);
  const setMe = useAuthStore((s) => s.setMe);

  useEffect(() => {
    let cancelled = false;

    async function restore() {
      try {
        const refreshed = await refreshSessionOnce();
        if (cancelled) return;
        const me = await api.getMe();
        if (cancelled) return;
        setSession(me.user, refreshed.accessToken);
        setMe(me);
      } catch {
        if (!cancelled) clearSession();
      } finally {
        if (!cancelled) setReady(true);
      }
    }

    void restore();
    return () => {
      cancelled = true;
    };
  }, [setSession, clearSession, setReady, setMe]);

  return (
    <>
      <FastingReminder />
      <Suspense
        fallback={
          <div className="app-page" role="status">
            {t("Getting your page ready…")}
          </div>
        }
      >
        <Routes>
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <OnboardingGate requireOnboarded>
                  <HomePage />
                </OnboardingGate>
              </ProtectedRoute>
            }
          />
          <Route
            path="/onboarding"
            element={
              <ProtectedRoute>
                <OnboardingGate requireOnboarded={false}>
                  <OnboardingPage />
                </OnboardingGate>
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <OnboardingGate requireOnboarded>
                  <ProfilePage />
                </OnboardingGate>
              </ProtectedRoute>
            }
          />
          <Route
            path="/my-foods"
            element={
              <ProtectedRoute>
                <OnboardingGate requireOnboarded>
                  <MyFoodsPage />
                </OnboardingGate>
              </ProtectedRoute>
            }
          />
          <Route
            path="/foods"
            element={
              <ProtectedRoute>
                <OnboardingGate requireOnboarded>
                  <FoodSearchPage />
                </OnboardingGate>
              </ProtectedRoute>
            }
          />
          <Route path="/today" element={guarded(<TodayPage />)} />
          <Route path="/food-log" element={guarded(<Navigate to="/today" replace />)} />
          <Route path="/strategy" element={guarded(<StrategyPage />)} />
          <Route path="/more" element={guarded(<MorePage />)} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route
            path="/about-food-data"
            element={guarded(<AboutFoodDataPage />)}
          />
          <Route path="/photo" element={guarded(<PhotoLogPage />)} />
          <Route path="/khel" element={guarded(<KhelHubPage />)} />
          <Route
            path="/khel/which"
            element={guarded(<GamesPage key="which" kind="WHICH_MORE" />)}
          />
          <Route
            path="/khel/thali"
            element={guarded(<GamesPage key="thali" kind="THALI" />)}
          />
          <Route
            path="/khel/puzzle"
            element={guarded(<GamesPage key="puzzle" kind="PUZZLE" />)}
          />
          <Route path="/khel/cards" element={guarded(<SwapCardsPage />)} />
          <Route path="/buddy" element={guarded(<BuddyHomePage />)} />
          <Route path="/parivaar" element={guarded(<ParivaarPage />)} />
          <Route path="/meal-plan" element={guarded(<MealPlanPage />)} />
          <Route path="/insights" element={guarded(<InsightsPage />)} />
          <Route path="/festival" element={guarded(<FestivalPage />)} />
          <Route path="/stories" element={guarded(<StoriesPage />)} />
          <Route
            path="/story/week"
            element={guarded(<FoodStoryPage period="week" />)}
          />
          <Route
            path="/story/month"
            element={guarded(<FoodStoryPage period="month" />)}
          />
          <Route path="/progress" element={guarded(<ProgressPage />)} />
          <Route path="/recipes" element={guarded(<RecipesListPage />)} />
          <Route path="/recipes/new" element={guarded(<RecipeBuilderPage />)} />
          <Route path="/recipes/:id" element={guarded(<RecipeBuilderPage />)} />
          <Route
            path="/login"
            element={
              <PublicOnlyRoute>
                <LoginPage />
              </PublicOnlyRoute>
            }
          />
          <Route
            path="/signup"
            element={
              <PublicOnlyRoute>
                <SignupPage />
              </PublicOnlyRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <Toaster />
      <BottomNav />
      <LevelUpCelebration />
    </>
  );
}
