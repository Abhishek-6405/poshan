import { useEffect, useState, type ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { LoginPage, SignupPage } from "./features/auth/AuthPages.tsx";
import { FoodSearchPage } from "./features/foods/FoodSearchPage.tsx";
import { HomePage } from "./features/home/HomePage.tsx";
import { OnboardingPage } from "./features/onboarding/OnboardingPage.tsx";
import { ProfilePage } from "./features/profile/ProfilePage.tsx";
import { ProgressPage } from "./features/progress/ProgressPage.tsx";
import {
  RecipeBuilderPage,
  RecipesListPage,
} from "./features/recipes/RecipesPages.tsx";
import { TodayPage } from "./features/today/TodayPage.tsx";
import { Toaster } from "./components/Toaster.tsx";
import { LevelUpCelebration } from "./components/LevelUpCelebration.tsx";
import { BottomNav } from "./components/BottomNav.tsx";
import {
  BuddyHomePage,
  KhelHubPage,
  SwapCardsPage,
} from "./features/world/WorldPages.tsx";
import { GamesPage } from "./features/world/GamesPage.tsx";
import { PhotoLogPage } from "./features/ai/PhotoLogPage.tsx";
import { ParivaarPage } from "./features/parivaar/ParivaarPage.tsx";
import { FoodStoryPage } from "./features/stories/FoodStoryPage.tsx";
import { api, loadMe, refreshSessionOnce, useAuthStore } from "./lib/api.ts";
import "./App.css";

function ProtectedRoute({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const ready = useAuthStore((s) => s.ready);
  if (!ready) {
    return (
      <main className="flex min-h-svh items-center justify-center text-stone-600">
        Loading…
      </main>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

function PublicOnlyRoute({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const ready = useAuthStore((s) => s.ready);
  const me = useAuthStore((s) => s.me);
  if (!ready) {
    return (
      <main className="flex min-h-svh items-center justify-center text-stone-600">
        Loading…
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
  const me = useAuthStore((s) => s.me);
  const userId = useAuthStore((s) => s.user?.id);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (me) return;
    let active = true;
    loadMe().catch((err: unknown) => {
      if (active)
        setError(
          err instanceof Error ? err.message : "Could not load your profile",
        );
    });
    return () => {
      active = false;
    };
  }, [me, userId]);

  if (error) {
    return (
      <main className="flex min-h-svh items-center justify-center px-4 text-center text-red-700">
        {error}
      </main>
    );
  }
  if (!me) {
    return (
      <main className="flex min-h-svh items-center justify-center text-stone-600">
        Loading…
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
        <Route path="/story/week" element={guarded(<FoodStoryPage period="week" />)} />
        <Route path="/story/month" element={guarded(<FoodStoryPage period="month" />)} />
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
      <Toaster />
      <BottomNav />
      <LevelUpCelebration />
    </>
  );
}
