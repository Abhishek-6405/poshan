import { errorMessage } from "../../i18n/index.ts";
import { foodName } from "../../i18n/index.ts";
import { locale, t, useLocale } from "../../i18n/index.ts";
import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Info,
  ChevronDown,
  Minus,
  Plus,
  Search,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";
import {
  OIL_CHOICES,
  MEAL_TYPES,
  adjustPieceCount,
  calculatePortionNutrition,
  needsPhotoConfirmation,
  photoMealTotals,
  percentOfTarget,
  type FoodDetail,
  type FoodSummary,
  type MealType,
  type PhotoLoggingStatus,
  type PhotoScanItem,
  type PhotoScanJob,
} from "@poshan/shared";
import { Button, Card } from "../../components/ui.tsx";
import { api } from "../../lib/api.ts";
import { cheer } from "../../lib/toast.ts";
import { announceRewards } from "../../lib/rewards.ts";
import {
  currentMealType,
  useTimezone,
  MEAL_TYPE_LABELS,
} from "../../lib/day.ts";
import { unitLabel } from "../../lib/labels.ts";
import { FoodDataBadge } from "../foods/FoodBits.tsx";
import { PhotoScanExperience } from "./PhotoScanExperience.tsx";
import { todayIn } from "../../lib/day.ts";
import { MealWriteFeedback, mealWriteStale, useMealWrite, useMealWriteStatus } from "../../lib/meal-write.ts";
import { dateRoute, dateText, loggingDate, validLoggingDate } from "../today/diary.ts";
import { SnapLogCamera } from "./SnapLogCamera.tsx";
import { BuddyAvatar } from "../../components/BuddyAvatar.tsx";
import { useAuthStore } from "../../lib/api.ts";
import "./snaplog.css";
import { FoodIcon } from "../../components/FoodIcon.tsx";

const OIL_OPTIONS = [
  {
    get label() {
      return t("Less");
    },
    grams: OIL_CHOICES.LESS,
    detail: "½ spoon · 2.5 g",
  },
  {
    get label() {
      return t("Normal");
    },
    grams: OIL_CHOICES.NORMAL,
    detail: "1 spoon · 5 g",
  },
  {
    get label() {
      return t("Extra");
    },
    grams: OIL_CHOICES.EXTRA,
    detail: "2 spoons · 10 g",
  },
] as const;

type ScanRow = {
  id: string;
  query: string;
  seenName: string;
  quantityText: string;
  unitName: string;
  unitMatched: boolean;
  cookedWithOil: boolean;
  confidence: number;
  matchQuality: number | null;
  plateCheck: boolean;
  alternatives: FoodSummary[];
  food: FoodDetail | null;
  include: boolean;
  searchText: string;
  searchResults: FoodSummary[];
  searching: boolean;
};

function unitsFor(food: FoodDetail) {
  return food.servingUnits.some((unit) => unit.name === "g")
    ? food.servingUnits
    : [
        ...food.servingUnits,
        { id: "grams-standard", name: "g", gramsPerUnit: 1, isDefault: false },
      ];
}

async function compressPhoto(file: File): Promise<Blob> {
  if (file.size > 20 * 1024 * 1024) {
    throw new Error(t("Choose a photo smaller than 20 MB."));
  }
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 768 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error(t("This browser cannot prepare the photo."));
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.8),
    );
    if (!jpeg) throw new Error(t("This photo could not be prepared."));
    return jpeg;
  } finally {
    bitmap.close();
  }
}

function initialRow(item: PhotoScanItem): ScanRow {
  return {
    id: item.id,
    query: item.query,
    seenName: item.seenName,
    quantityText: String(item.quantity),
    unitName: item.unitName,
    unitMatched: item.unitMatched,
    cookedWithOil: item.cookedWithOil,
    confidence: item.confidence,
    matchQuality: item.matchQuality,
    plateCheck: false,
    alternatives: item.alternatives,
    food: item.food,
    include: true,
    searchText: item.food ? "" : item.query,
    searchResults: [],
    searching: false,
  };
}

function initialRows(items: PhotoScanItem[]): ScanRow[] {
  const hasMainDish = items.some((item) =>
    /\b(misal|usal|poha)\b/i.test(
      `${item.seenName} ${item.food?.nameEn ?? ""}`,
    ),
  );
  return items.map((item) => {
    const row = initialRow(item);
    const needsCheck = needsPhotoConfirmation({
      seenName: item.seenName,
      matchedName: item.food?.nameEn ?? null,
      confidence: item.confidence,
      hasMainDish,
    });
    return { ...row, include: !needsCheck, plateCheck: needsCheck };
  });
}

export function PhotoLogPage() {
  useLocale();
  const reduceMotion = useReducedMotion();
  const timezone = useTimezone();
  const navigate = useNavigate();
  const mealWrite = useMealWrite();
  const writeBlocked = useMealWriteStatus() !== null;
  const [params] = useSearchParams();
  const loggingDay = loggingDate(params);
  const returnRoute = loggingDay === null ? "/" : dateRoute("/today", loggingDay);
  const foodSearchRoute = dateRoute("/foods", loggingDay);
  const successTimer = useRef<number | undefined>(undefined);
  const loggingContext = useRef(0);
  useEffect(() => () => {
    loggingContext.current += 1;
    window.clearTimeout(successTimer.current);
  }, [loggingDay]);
  const inputRef = useRef<HTMLInputElement>(null);
  const retainedPhoto = useRef<Blob | null>(null);
  const activeScan = useRef<string | null>(null);
  const scanAttempt = useRef(0);
  const [scanJob, setScanJob] = useState<PhotoScanJob | null>(null);
  const [startingScan, setStartingScan] = useState(false);
  const [status, setStatus] = useState<PhotoLoggingStatus | null>(null);
  const [scanMeta, setScanMeta] = useState<{
    targets: {
      caloriesKcal: number;
      proteinG: number;
      carbsG: number;
      fatG: number;
    } | null;
    tip: string | null;
  } | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rows, setRows] = useState<ScanRow[] | null>(null);
  const [addFoodOpen, setAddFoodOpen] = useState(false);
  const [addFoodQuery, setAddFoodQuery] = useState("");
  const [addFoodResults, setAddFoodResults] = useState<FoodSummary[]>([]);
  const [addFoodSearching, setAddFoodSearching] = useState(false);
  const [removedRow, setRemovedRow] = useState<{
    row: ScanRow;
    index: number;
  } | null>(null);
  const [mealType, setMealType] = useState<MealType>(() =>
    currentMealType(timezone),
  );
  const [oilGrams, setOilGrams] = useState<number>(OIL_CHOICES.NORMAL);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [logged, setLogged] = useState(false);
  const buddy = useAuthStore((state) => state.me?.companion);

  async function refreshAllowance() {
    try {
      setStatus(await api.getPhotoLoggingStatus());
    } catch {
      /* Keep the last known allowance if status cannot be loaded. */
    }
  }

  useEffect(
    () => () => {
      scanAttempt.current++;
      retainedPhoto.current = null;
      if (activeScan.current)
        void api.cancelPhotoScan(activeScan.current).catch(() => {});
    },
    [],
  );

  useEffect(() => {
    let active = true;
    api
      .getPhotoLoggingStatus()
      .then((value) => {
        if (active) setStatus(value);
      })
      .catch((err: unknown) => {
        if (active)
          setError(
            err instanceof Error
              ? err.message
              : t("Photo scan is unavailable right now."),
          );
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  function update(id: string, patch: Partial<ScanRow>) {
    setRows(
      (previous) =>
        previous?.map((row) => (row.id === id ? { ...row, ...patch } : row)) ??
        null,
    );
  }

  async function acceptNotice() {
    setBusy(true);
    setError("");
    try {
      setStatus(await api.acceptPhotoPrivacyNotice());
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Could not save this setting."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function scan(file?: File) {
    if (!file) return;
    const attempt = ++scanAttempt.current;
    setStartingScan(true);
    setError("");
    setRows(null);
    setScanJob(null);
    retainedPhoto.current = file;
    setPreviewUrl(URL.createObjectURL(file));
    try {
      const image = await compressPhoto(file);
      if (attempt !== scanAttempt.current) return;
      retainedPhoto.current = image;
      await startScan(image, attempt);
    } catch (err) {
      if (attempt !== scanAttempt.current) return;
      setError(
        err instanceof Error
          ? err.message
          : t("Photo scan is unavailable right now."),
      );
      setScanJob({
        scanId: "",
        status: "failed",
        result: null,
        error:
          err instanceof Error
            ? err.message
            : "Photo scan is unavailable right now.",
      });
      void refreshAllowance();
    } finally {
      if (attempt === scanAttempt.current) setStartingScan(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function startScan(image: Blob, attempt: number): Promise<void> {
    const job = await api.startPhotoScan(image);
    if (attempt !== scanAttempt.current) {
      void api.cancelPhotoScan(job.scanId).catch(() => {});
      return;
    }
    activeScan.current = job.scanId;
    setScanJob(job);
  }

  async function retryScan() {
    const image = retainedPhoto.current;
    if (!image) return;
    const attempt = ++scanAttempt.current;
    setStartingScan(true);
    setError("");
    setScanJob(null);
    try {
      const prepared =
        image instanceof File ? await compressPhoto(image) : image;
      retainedPhoto.current = prepared;
      await startScan(prepared, attempt);
    } catch (reason) {
      if (attempt === scanAttempt.current)
        setScanJob({
          scanId: "",
          status: "failed",
          result: null,
          error:
            reason instanceof Error
              ? reason.message
              : "Photo scan is unavailable right now.",
        });
    } finally {
      if (attempt === scanAttempt.current) setStartingScan(false);
    }
  }

  function cancelScan(search = false) {
    scanAttempt.current++;
    const scanId = activeScan.current;
    activeScan.current = null;
    if (scanId) void api.cancelPhotoScan(scanId).catch(() => {});
    setScanJob(null);
    setStartingScan(false);
    retainedPhoto.current = null;
    setPreviewUrl(null);
    setError("");
    if (search) navigate(foodSearchRoute);
  }

  useEffect(() => {
    if (!scanJob?.scanId || ["done", "failed"].includes(scanJob.status)) return;
    const scanId = scanJob.scanId;
    const attempt = scanAttempt.current;
    let timer: number | undefined;
    let stopped = false;
    async function check() {
      try {
        const next = await api.getPhotoScan(scanId);
        if (stopped || attempt !== scanAttempt.current) return;
        setScanJob(next);
        if (next.status === "done" && next.result) {
          activeScan.current = null;
          setScanMeta({ targets: next.result.targets, tip: next.result.tip });
          setStatus((previous) =>
            previous
              ? { ...previous, scansRemaining: next.result!.scansRemaining }
              : previous,
          );
          setRows(initialRows(next.result.items));
          setOilGrams(OIL_CHOICES.NORMAL);
          return;
        }
        if (next.status === "failed") {
          activeScan.current = null;
          setError(next.error ?? "Photo scan is unavailable right now.");
          void refreshAllowance();
          return;
        }
        timer = window.setTimeout(() => void check(), 2000);
      } catch (reason) {
        if (stopped || attempt !== scanAttempt.current) return;
        void api.cancelPhotoScan(scanId).catch(() => {});
        activeScan.current = null;
        const message =
          reason instanceof Error
            ? reason.message
            : "Photo scan is unavailable right now.";
        setError(message);
        setScanJob({ scanId, status: "failed", result: null, error: message });
        void refreshAllowance();
      }
    }
    timer = window.setTimeout(() => void check(), 2000);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [scanJob?.scanId, scanJob?.status]);

  const scanning =
    startingScan ||
    (scanJob !== null && !["done", "failed"].includes(scanJob.status));

  async function searchForFood(row: ScanRow) {
    if (!row.searchText.trim()) return;
    update(row.id, { searching: true, searchResults: [] });
    try {
      const result = await api.searchFoods(row.searchText, 10);
      update(row.id, { searchResults: result.items, searching: false });
    } catch (err) {
      update(row.id, { searching: false });
      setError(
        err instanceof Error ? err.message : t("Food search is unavailable."),
      );
    }
  }

  async function selectFood(
    rowId: string,
    food: FoodSummary,
    confirmed = false,
  ) {
    try {
      const detail = (await api.getFood(food.id)).food;
      update(rowId, {
        food: detail,
        unitName: detail.defaultUnit?.name ?? "g",
        unitMatched: true,
        searchResults: [],
        ...(confirmed ? { include: true, plateCheck: false } : {}),
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Could not load this food."),
      );
    }
  }

  function removeRow(id: string) {
    const index = rows?.findIndex((row) => row.id === id) ?? -1;
    if (index < 0 || !rows) return;
    setRemovedRow({ row: rows[index], index });
    setRows((previous) => previous?.filter((row) => row.id !== id) ?? null);
  }

  function undoRemove() {
    if (!removedRow) return;
    setRows((previous) => {
      const restored = [...(previous ?? [])];
      restored.splice(
        Math.min(removedRow.index, restored.length),
        0,
        removedRow.row,
      );
      return restored;
    });
    setRemovedRow(null);
  }

  async function searchFoodsToAdd() {
    if (!addFoodQuery.trim()) return;
    setAddFoodSearching(true);
    setAddFoodResults([]);
    try {
      const result = await api.searchFoods(addFoodQuery, 10);
      setAddFoodResults(result.items);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Food search is unavailable."),
      );
    } finally {
      setAddFoodSearching(false);
    }
  }

  async function addFood(food: FoodSummary) {
    try {
      const detail = (await api.getFood(food.id)).food;
      const unit = detail.defaultUnit ?? {
        id: `${detail.id}-grams`,
        name: "g",
        gramsPerUnit: 1,
        isDefault: true,
      };
      const id = `added-${crypto.randomUUID()}`;
      setRows((previous) => [
        ...(previous ?? []),
        {
          id,
          query: detail.nameEn,
          seenName: detail.nameEn,
          quantityText: "1",
          unitName: unit.name,
          unitMatched: true,
          cookedWithOil: false,
          confidence: 1,
          matchQuality: 1,
          plateCheck: false,
          alternatives: [],
          food: detail,
          include: true,
          searchText: "",
          searchResults: [],
          searching: false,
        },
      ]);
      setAddFoodOpen(false);
      setAddFoodQuery("");
      setAddFoodResults([]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Could not load this food."),
      );
    }
  }

  const totals = useMemo(() => {
    const computed = (rows ?? []).map((row) => {
      const quantity = Number(row.quantityText);
      const unit = row.food
        ? unitsFor(row.food).find((value) => value.name === row.unitName)
        : null;
      const nutrition =
        row.food?.nutrientsPer100g && unit && quantity > 0
          ? {
              ...calculatePortionNutrition(
                row.food.nutrientsPer100g,
                quantity,
                unit.gramsPerUnit,
              ).exact,
              grams: calculatePortionNutrition(
                row.food.nutrientsPer100g,
                quantity,
                unit.gramsPerUnit,
              ).grams,
            }
          : null;
      return { nutrition, include: row.include };
    });
    const hasCookedItems = (rows ?? []).some(
      (row) => row.include && row.cookedWithOil,
    );
    return photoMealTotals(computed, hasCookedItems ? oilGrams : 0);
  }, [rows, oilGrams]);

  const hasCookedItems = (rows ?? []).some(
    (row) => row.include && row.cookedWithOil,
  );
  const chosen = (rows ?? []).filter(
    (row) => row.include && row.food && Number(row.quantityText) > 0,
  );
  const unresolvedIncluded = (rows ?? []).some(
    (row) => row.include && !row.food,
  );
  const oversizedPlates = (rows ?? []).filter(
    (row) =>
      row.include && row.unitName === "plate" && Number(row.quantityText) > 2,
  );
  const totalNeedsReview = totals.energyKcal > 1200;

  function reducePortions() {
    setRows(
      (previous) =>
        previous?.map((row) => {
          if (!row.include || !row.food) return row;
          const quantity = Number(row.quantityText);
          return {
            ...row,
            quantityText: String(
              Math.max(0.25, Math.round(quantity * 0.75 * 4) / 4),
            ),
          };
        }) ?? null,
    );
  }

  async function confirm() {
    if (!chosen.length || unresolvedIncluded || busy || logged) return;
    const context = loggingContext.current;
    setBusy(true);
    setError("");
    try {
      const result = await mealWrite({
        mealType,
        cookingOilGrams: hasCookedItems
          ? (oilGrams as 2.5 | 5 | 10)
          : undefined,
        items: chosen.map((row) => ({
          foodId: row.food!.id,
          quantity: Number(row.quantityText),
          unitName: row.unitName,
        })),
      }, loggingDay, timezone, (request, keyed) => api.createMeal(request, keyed));
      if (context !== loggingContext.current || result.idempotencyStatus === "replayed") return;
      announceRewards(result.rewards, cheer());
      setLogged(true);
      successTimer.current = window.setTimeout(
        () => navigate(returnRoute, { replace: true }),
        reduceMotion ? 0 : 650,
      );
    } catch (err) {
      if (!mealWriteStale(err)) setError(
        err instanceof Error ? errorMessage(err.message) : t("Could not log this meal."),
      );
    } finally {
      setBusy(false);
    }
  }

  if (!validLoggingDate(loggingDay, todayIn(timezone))) return (
    <main className="app-page">
      <p role="alert">{t("Choose a valid logging date.")}</p>
      <Link to={returnRoute}>{t("Food Log")}</Link>
    </main>
  );

  if (!status) {
    return (
      <main className="snaplog-page">
        <Link className="icon-button" to={returnRoute} aria-label={loggingDay === null ? t("Back to Home") : t("Food Log")}>
          <ArrowLeft size={22} />
        </Link>
        <p role="status">{error || t("Preparing photo scan…")}</p>
      </main>
    );
  }

  return (
    <main className="snaplog-page">
      <header className="snaplog-topbar">
        <Link className="icon-button" to={returnRoute} aria-label={loggingDay === null ? t("Back to Home") : t("Food Log")}>
          <ArrowLeft size={22} />
        </Link>
        <h1 className="sr-only">{t("SnapLog")}</h1>
        <label className="snaplog-meal-chip">
          <select
            aria-label={t("Meal")}
            value={mealType}
            onChange={(event) => setMealType(event.target.value as MealType)}
          >
            {MEAL_TYPES.map((meal) => (
              <option key={meal} value={meal}>
                {t(MEAL_TYPE_LABELS[meal])}
              </option>
            ))}
          </select>
          <ChevronDown size={15} aria-hidden="true" />
        </label>
        <span
          className="snaplog-left"
          role="status"
          aria-label={t("Photo scans remaining")}
        >
          {t("{{value1}} left", { value1: status.scansRemaining })}
          <button
            type="button"
            aria-label={t("Photo scan limit information")}
            aria-describedby="photo-scan-limit-info"
            title={t(
              "Your photo is checked by our food recognition system. It is not saved.",
            )}
            className="inline-flex size-7 items-center justify-center rounded-full"
          >
            <Info size={16} />
          </button>
          <span id="photo-scan-limit-info" className="sr-only">
            {t(
              "Your photo is checked by our food recognition system. It is not saved.",
            )}
          </span>
        </span>
      </header>
      <MealWriteFeedback />
      {loggingDay !== null && (
        <p className="px-5 text-sm text-muted">{t("Logging for {{date}}", { date: dateText(loggingDay, locale(), { dateStyle: "long" }) })}</p>
      )}
      {!status.available ? (
        <Card role="status" className="mx-4">
          <p className="font-semibold">
            {t("Photo scan is unavailable right now.")}
          </p>
          <p className="text-sm text-muted">
            {t("Search for foods or type your meal instead.")}
          </p>
          <Link
            to={foodSearchRoute}
            className="mt-3 inline-flex min-h-11 items-center font-semibold text-mango-deep"
          >
            {t("Search foods")}
          </Link>
        </Card>
      ) : !status.noticeAccepted ? (
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby="photo-privacy-title"
          className="snaplog-content rounded-2xl bg-surface p-5 shadow-ledge"
        >
          <h2 id="photo-privacy-title" className="text-xl font-bold">
            {t("Before your first scan")}
          </h2>
          <p className="my-3">
            {t(
              "Your photo is checked by our food recognition system. It is not saved.",
            )}
          </p>
          <Button disabled={busy} onClick={() => void acceptNotice()}>
            {t("OK")}
          </Button>
          {error && (
            <p role="alert" className="mt-2 text-label-red-700">
              {errorMessage(error)}
            </p>
          )}
        </section>
      ) : status.scansRemaining <= 0 && !rows && !scanJob && !startingScan ? (
        <Card role="status">
          <p className="font-semibold">
            {t("You’ve used today’s photo scans.")}
          </p>
          <p className="text-sm text-muted">
            {t(
              "Your scans reset tomorrow. You can still search or type your meal.",
            )}
          </p>
        </Card>
      ) : (
        <>
          <input
            ref={inputRef}
            hidden
            aria-label={t("Choose from gallery")}
            type="file"
            accept="image/*"
            capture="environment"
            disabled={busy || scanning}
            onChange={(event) => void scan(event.currentTarget.files?.[0])}
          />
          {!previewUrl && (
            <SnapLogCamera
              loggingDay={loggingDay}
              onCapture={(file) => void scan(file)}
              onGallery={() => inputRef.current?.click()}
            />
          )}
          {previewUrl && !rows && (
            <PhotoScanExperience
              immersive
              photo={previewUrl}
              status={startingScan ? "queued" : (scanJob?.status ?? "queued")}
              error={scanJob?.error ?? error}
              onCancel={() => cancelScan()}
              onSearch={() => cancelScan(true)}
              onRetry={() => void retryScan()}
            />
          )}
          {error && scanJob?.status !== "failed" && (
            <p role="alert" className="text-label-red-700">
              {errorMessage(error)}
            </p>
          )}
          {rows && (
            <motion.section
              className="snaplog-results"
              role="region"
              aria-label={t("Scan results")}
              initial={reduceMotion ? false : { y: 60, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ duration: reduceMotion ? 0 : 0.3 }}
            >
              <div className="snaplog-results-handle" aria-hidden="true" />
              <header className="snaplog-result-heading">
                {previewUrl && (
                  <img src={previewUrl} alt={t("Your meal photo")} />
                )}
                <div>
                  <h2 className="font-heading text-xl font-bold">
                    {t("Your plate is ready!")}
                  </h2>
                  <p className="text-sm text-muted">
                    {t(MEAL_TYPE_LABELS[mealType])}
                  </p>
                </div>
                <Check
                  className="ml-auto text-protein"
                  size={23}
                  aria-label={t("Complete")}
                />
              </header>
              <div
                role="progressbar"
                aria-label={t("Scan progress")}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={100}
                className="sr-only"
              />
              <section className="snaplog-total" aria-label={t("Meal total")}>
                <h2 className="font-heading text-xl font-bold">
                  {t("Meal total")}
                </h2>
                <p className="font-heading text-5xl font-extrabold">
                  {Math.round(totals.energyKcal)}{" "}
                  <span className="text-base">{t("kcal")}</span>
                </p>
                <div className="snaplog-macro-bar" aria-hidden="true">
                  {[
                    [totals.proteinG, 4, "var(--color-protein)"],
                    [totals.carbsG, 4, "var(--color-carbs)"],
                    [totals.fatG, 9, "var(--color-fat)"],
                  ].map(([amount, factor, color], index) => (
                    <span
                      key={index}
                      style={{
                        backgroundColor: String(color),
                        flexGrow: Number(amount) * Number(factor),
                      }}
                    />
                  ))}
                </div>
                <p className="text-sm">
                  {t("Protein")} {Math.round(totals.proteinG * 10) / 10}{" "}
                  {t("g")} · {t("Carbs")} {Math.round(totals.carbsG * 10) / 10}{" "}
                  {t("g")} · {t("Fat")} {Math.round(totals.fatG * 10) / 10}{" "}
                  {t("g")}
                </p>
              </section>
              <Button
                variant="outline"
                aria-label={t("+ Add item")}
                aria-expanded={addFoodOpen}
                onClick={() => setAddFoodOpen((open) => !open)}
              >
                <Plus size={18} /> {t("Add item")}
              </Button>
              {addFoodOpen && (
                <section
                  aria-label={t("Add a food search")}
                  className="space-y-2"
                >
                  <div className="flex gap-2">
                    <input
                      aria-label={t("Search foods to add")}
                      className="min-h-11 min-w-0 flex-1 rounded-xl border border-control-border bg-control px-3"
                      value={addFoodQuery}
                      onChange={(event) => setAddFoodQuery(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          void searchFoodsToAdd();
                        }
                      }}
                    />
                    <Button
                      variant="outline"
                      aria-label={t("Search foods to add")}
                      disabled={addFoodSearching}
                      onClick={() => void searchFoodsToAdd()}
                    >
                      <Search size={18} />
                    </Button>
                  </div>
                  {addFoodResults.map((food) => (
                    <button
                      type="button"
                      key={food.id}
                      className="flex min-h-11 w-full items-center justify-between border-b border-control-border py-2 text-left"
                      onClick={() => void addFood(food)}
                    >
                      <span>{foodName(food)}</span>
                      <span className="text-xs text-muted">
                        {food.nameHi ?? food.nameMr ?? food.aliases[0]}
                      </span>
                    </button>
                  ))}
                  {!addFoodSearching &&
                    addFoodQuery &&
                    addFoodResults.length === 0 && (
                      <p className="text-sm text-muted">
                        {t("No foods found.")}
                      </p>
                    )}
                </section>
              )}
              {rows.map((row, rowIndex) => {
                const choices = [
                  ...(row.food ? [row.food] : []),
                  ...row.alternatives,
                ].slice(0, 2);
                const units = row.food ? unitsFor(row.food) : [];
                const unit = units.find((value) => value.name === row.unitName);
                const quantity = Number(row.quantityText);
                const portion =
                  row.food?.nutrientsPer100g && unit && quantity > 0
                    ? calculatePortionNutrition(
                        row.food.nutrientsPer100g,
                        quantity,
                        unit.gramsPerUnit,
                      )
                    : null;
                const nutrition = portion?.display ?? null;
                return (
                  <motion.section
                    key={row.id}
                    className="snaplog-food-row"
                    drag="x"
                    dragConstraints={{ left: 0, right: 0 }}
                    dragElastic={0.25}
                    dragMomentum={false}
                    onDragEnd={(_event, info) => {
                      if (info.offset.x < -70) removeRow(row.id);
                    }}
                    initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.25,
                      delay: reduceMotion ? 0 : Math.min(rowIndex * 0.12, 0.8),
                    }}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        aria-label={t("Include {{value1}}", {
                          value1: row.query,
                        })}
                        type="checkbox"
                        checked={row.include}
                        onChange={(event) =>
                          update(row.id, { include: event.target.checked })
                        }
                        className="mt-1 size-5 accent-label-amber-700"
                      />
                      <button
                        type="button"
                        aria-label={t("Remove {{value1}}", {
                          value1: foodName(row.food) ?? row.seenName,
                        })}
                        title={t("Remove item")}
                        className="inline-flex size-8 shrink-0 items-center justify-center rounded-full"
                        onClick={() => removeRow(row.id)}
                      >
                        <X size={18} />
                      </button>
                      <div className="min-w-0 flex-1">
                        {row.plateCheck && (
                          <div
                            role="group"
                            aria-label={t("Is {{value1}} on your plate?", {
                              value1: row.seenName,
                            })}
                            className="mb-3 rounded-xl bg-mango-wash p-3"
                          >
                            <p className="font-semibold">
                              {t("Is this on your plate?")}
                            </p>
                            {choices.length === 2 && (
                              <div className="my-2 space-y-2">
                                <p className="text-sm">
                                  {t("Is this {{value1}} or {{value2}}?", {
                                    value1: foodName(choices[0]),
                                    value2: foodName(choices[1]),
                                  })}
                                </p>
                                <div className="flex flex-wrap gap-2">
                                  {choices.map((choice) => (
                                    <Button
                                      key={choice.id}
                                      variant="outline"
                                      onClick={() =>
                                        void selectFood(row.id, choice, true)
                                      }
                                    >
                                      {foodName(choice)}
                                    </Button>
                                  ))}
                                </div>
                              </div>
                            )}
                            <div className="mt-2 flex gap-2">
                              <Button
                                onClick={() =>
                                  update(row.id, {
                                    include: true,
                                    plateCheck: false,
                                  })
                                }
                              >
                                {t("Yes")}
                              </Button>
                              <Button
                                variant="outline"
                                onClick={() =>
                                  update(row.id, {
                                    include: false,
                                    plateCheck: false,
                                  })
                                }
                              >
                                {t("Remove")}
                              </Button>
                            </div>
                          </div>
                        )}
                        {row.food ? (
                          <>
                            <div className="flex justify-between gap-2">
                              <FoodIcon food={row.food} size={30} />
                              <h2 className="font-bold">
                                {foodName(row.food)}
                              </h2>
                              <span
                                className={`snaplog-confidence ${row.confidence >= 0.8 ? "snaplog-confidence--high" : "snaplog-confidence--check"}`}
                                title={t("Confidence {{value1}}%", {
                                  value1: Math.round(row.confidence * 100),
                                })}
                                aria-label={t("Confidence {{value1}}%", {
                                  value1: Math.round(row.confidence * 100),
                                })}
                              />
                              <span className="shrink-0 font-bold">
                                {nutrition?.energyKcal ?? 0} {t(" kcal")}
                              </span>
                            </div>
                            {nutrition && (
                              <p className="mt-1 text-sm text-muted">
                                {t("Protein")} {nutrition.proteinG} {t("g")} ·{" "}
                                {t("Carbs")} {nutrition.carbsG} {t("g")} ·{" "}
                                {t("Fat")} {nutrition.fatG} {t("g")}
                              </p>
                            )}
                            <details className="snaplog-match-details">
                              <summary>{t("Match details")}</summary>
                              <FoodDataBadge food={row.food} />
                              <p className="text-sm text-muted">
                                {t("Seen: ")}
                                {row.seenName} {t(" → Matched: ")}
                                {foodName(row.food)}
                              </p>
                              <div className="flex flex-wrap gap-x-3 text-xs text-muted">
                                <span>
                                  {t("AI is sure it saw this:")}{" "}
                                  {Math.round(row.confidence * 100)}%
                                </span>
                                <span>
                                  {t("Match quality:")}{" "}
                                  {Math.round((row.matchQuality ?? 0) * 100)}%
                                </span>
                              </div>
                            </details>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              {
                                <>
                                  <span
                                    data-testid="portion-weight"
                                    className="min-w-20 text-sm font-semibold"
                                  >
                                    {quantity} {t(unitLabel(row.unitName))}
                                    {row.unitName !== "g" && (
                                      <>
                                        {" "}
                                        (≈ {portion?.grams ?? 0} {t("g")})
                                      </>
                                    )}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={t(
                                      "Decrease {{value1}} by one",
                                      { value1: foodName(row.food) },
                                    )}
                                    title={t("Remove one piece")}
                                    disabled={
                                      quantity <=
                                      (row.unitName === "piece" ? 1 : 0.25)
                                    }
                                    className="inline-flex size-11 items-center justify-center rounded-full border border-control-border bg-control disabled:opacity-50"
                                    onClick={() =>
                                      update(row.id, {
                                        quantityText: String(
                                          row.unitName === "piece"
                                            ? adjustPieceCount(quantity, -1)
                                            : Math.max(
                                                0.25,
                                                quantity -
                                                  (row.unitName === "g" ||
                                                  row.unitName === "ml"
                                                    ? 10
                                                    : 0.25),
                                              ),
                                        ),
                                      })
                                    }
                                  >
                                    <Minus size={18} />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={t(
                                      "Increase {{value1}} by one",
                                      { value1: foodName(row.food) },
                                    )}
                                    title={t("Add one piece")}
                                    disabled={
                                      quantity >=
                                      (row.unitName === "g" ||
                                      row.unitName === "ml"
                                        ? 10000
                                        : 20)
                                    }
                                    className="inline-flex size-11 items-center justify-center rounded-full border border-control-border bg-control disabled:opacity-50"
                                    onClick={() =>
                                      update(row.id, {
                                        quantityText: String(
                                          row.unitName === "piece"
                                            ? adjustPieceCount(quantity, 1)
                                            : Math.min(
                                                10000,
                                                quantity +
                                                  (row.unitName === "g" ||
                                                  row.unitName === "ml"
                                                    ? 10
                                                    : 0.25),
                                              ),
                                        ),
                                      })
                                    }
                                  >
                                    <Plus size={18} />
                                  </button>
                                </>
                              }
                              <input
                                aria-label={t("Portion of {{value1}}", {
                                  value1: foodName(row.food),
                                })}
                                className="min-h-11 w-24 rounded-xl border border-control-border bg-control px-3 text-center"
                                type="number"
                                min="0.25"
                                max={
                                  row.unitName === "g" || row.unitName === "ml"
                                    ? 10000
                                    : 20
                                }
                                step={
                                  row.unitName === "g" || row.unitName === "ml"
                                    ? 10
                                    : 0.25
                                }
                                value={row.quantityText}
                                onChange={(event) =>
                                  update(row.id, {
                                    quantityText: event.target.value,
                                  })
                                }
                              />
                              <select
                                aria-label={t("Unit for {{value1}}", {
                                  value1: foodName(row.food),
                                })}
                                className="min-h-11 w-fit min-w-36 shrink-0 rounded-xl border border-control-border bg-control px-2"
                                value={row.unitName}
                                onChange={(event) =>
                                  update(row.id, {
                                    unitName: event.target.value,
                                  })
                                }
                              >
                                {units.map((value) => (
                                  <option key={value.id} value={value.name}>
                                    {unitLabel(value.name)}
                                  </option>
                                ))}
                              </select>
                            </div>
                            {!row.unitMatched && (
                              <p className="mt-1 text-sm text-label-amber-800">
                                {t("Check the portion unit.")}
                              </p>
                            )}
                            {rowIndex === 0 && (
                              <p className="mt-1 text-xs text-muted">
                                {t(
                                  "AI portion guesses can be off - adjust if needed.",
                                )}
                              </p>
                            )}
                          </>
                        ) : (
                          <>
                            <h2 className="font-bold">
                              {t("Pick the right food")}
                            </h2>
                            <p className="text-sm text-muted">
                              {t("Seen: ")}
                              {row.seenName} {t(" → Pick the right food.")}
                            </p>
                            <div className="flex flex-wrap gap-x-3 text-xs text-muted">
                              <span>
                                {t("AI is sure it saw this:")}{" "}
                                {Math.round(row.confidence * 100)}%
                              </span>
                              <span>
                                {t("Match quality:")}{" "}
                                {row.matchQuality === null
                                  ? t("no close match")
                                  : t("{{value1}}% (too low)", {
                                      value1: Math.round(
                                        row.matchQuality * 100,
                                      ),
                                    })}
                              </span>
                            </div>
                            <div className="mt-2 flex gap-2">
                              <input
                                aria-label={t("Search for {{value1}}", {
                                  value1: row.query,
                                })}
                                className="min-h-11 min-w-0 flex-1 rounded-xl border border-control-border bg-control px-3"
                                value={row.searchText}
                                onChange={(event) =>
                                  update(row.id, {
                                    searchText: event.target.value,
                                  })
                                }
                                onKeyDown={(event) => {
                                  if (event.key === "Enter") {
                                    event.preventDefault();
                                    void searchForFood(row);
                                  }
                                }}
                              />
                              <Button
                                variant="outline"
                                disabled={row.searching}
                                onClick={() => void searchForFood(row)}
                              >
                                <Search size={18} />
                              </Button>
                            </div>
                            {row.alternatives.length > 0 && (
                              <div className="mt-2">
                                <p className="text-xs font-semibold text-muted">
                                  {t("Closest foods")}
                                </p>
                                {row.alternatives.map((food) => (
                                  <button
                                    type="button"
                                    key={food.id}
                                    className="flex min-h-11 w-full items-center justify-between border-b border-control-border py-2 text-left"
                                    onClick={() =>
                                      void selectFood(row.id, food)
                                    }
                                  >
                                    <span>{foodName(food)}</span>
                                    <span className="text-xs text-muted">
                                      {food.nameHi ??
                                        food.nameMr ??
                                        food.aliases[0]}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                            {row.searchResults.map((food) => (
                              <button
                                type="button"
                                key={food.id}
                                className="mt-2 flex min-h-11 w-full items-center justify-between border-b border-control-border py-2 text-left"
                                onClick={() => void selectFood(row.id, food)}
                              >
                                <span>{foodName(food)}</span>
                                <span className="text-xs text-muted">
                                  {food.nameHi ??
                                    food.nameMr ??
                                    food.aliases[0]}
                                </span>
                              </button>
                            ))}
                          </>
                        )}
                      </div>
                    </div>
                  </motion.section>
                );
              })}
              {removedRow && (
                <p
                  role="status"
                  className="flex items-center justify-between gap-2 text-sm"
                >
                  {t("Removed ")}
                  {foodName(removedRow.row.food) ?? removedRow.row.seenName}.
                  <Button variant="outline" onClick={undoRemove}>
                    <Undo2 size={16} /> {t(" Undo")}
                  </Button>
                </p>
              )}
              {(oversizedPlates.length > 0 || totalNeedsReview) && (
                <Card role="status">
                  <h2 className="font-bold">{t("Does this look right?")}</h2>
                  {oversizedPlates.map((row) => (
                    <div
                      key={row.id}
                      className="mt-2 flex items-center justify-between gap-2"
                    >
                      <p className="text-sm">
                        {row.seenName}
                        {t(": more than 2 plates.")}
                      </p>
                      <Button
                        variant="outline"
                        onClick={() => update(row.id, { quantityText: "2" })}
                      >
                        {t("Set to 2 plates")}
                      </Button>
                    </div>
                  ))}
                  {totalNeedsReview && (
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <p className="text-sm">
                        {t(
                          "This meal is over about 1,200 kcal. Check the portions.",
                        )}
                      </p>
                      <Button variant="outline" onClick={reducePortions}>
                        {t("Reduce portions 25%")}
                      </Button>
                    </div>
                  )}
                </Card>
              )}
              {hasCookedItems && (
                <section className="rounded-2xl bg-mango-wash p-4">
                  <div className="flex items-center gap-2">
                    <Sparkles size={20} />
                    <h2 className="text-lg font-bold">
                      {t("How much oil or ghee?")}
                    </h2>
                  </div>
                  <p className="my-2 text-sm text-muted">
                    {t(
                      "Cooking oil is hard to see in a photo, and changes the total.",
                    )}
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {OIL_OPTIONS.map((option) => (
                      <button
                        key={option.grams}
                        type="button"
                        aria-pressed={oilGrams === option.grams}
                        onClick={() => setOilGrams(option.grams)}
                        className={`min-h-12 rounded-xl border-2 px-1 text-sm font-bold ${oilGrams === option.grams ? "border-inverse bg-inverse text-cream" : "border-control-border bg-control"}`}
                      >
                        {t(option.label)}
                        <span className="block text-xs font-normal">
                          {option.detail}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              )}
              <section className="rounded-[26px] bg-inverse p-4 text-cream">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-heading text-xl font-bold">
                    {t("This meal gives you")}
                  </h2>
                  <span className="text-sm text-inverse-accent">
                    {hasCookedItems
                      ? t("incl. {{value1}} g oil", { value1: oilGrams })
                      : t("database nutrition")}
                  </span>
                </div>
                <p
                  data-testid="scan-total-kcal"
                  className="my-2 font-heading text-4xl font-extrabold"
                >
                  {Math.round(totals.energyKcal)}{" "}
                  <span className="text-base font-semibold text-inverse-accent">
                    {t("kcal ·")}{" "}
                    {percentOfTarget(
                      totals.energyKcal,
                      scanMeta?.targets?.caloriesKcal,
                    ) ?? "—"}
                    {t("% of today")}
                  </span>
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ["Protein", totals.proteinG, scanMeta?.targets?.proteinG],
                      ["Carbs", totals.carbsG, scanMeta?.targets?.carbsG],
                      ["Fat", totals.fatG, scanMeta?.targets?.fatG],
                    ] as const
                  ).map(([label, value, target]) => (
                    <div key={label} className="rounded-2xl bg-surface/10 p-3">
                      <p className="text-xs text-inverse-accent">{t(label)}</p>
                      <p className="font-heading text-xl font-bold">
                        {Math.round(value * 10) / 10} {t(" g")}
                      </p>
                      <p className="text-xs text-inverse-accent">
                        {percentOfTarget(value, target) ?? "—"}
                        {t("% of today")}
                      </p>
                    </div>
                  ))}
                </div>
                {totals.fiberG !== null && (
                  <p className="mt-3 text-sm text-inverse-accent">
                    {t("Fibre ")}
                    {Math.round(totals.fiberG * 10) / 10} {t(" g")}
                  </p>
                )}
              </section>
              {scanMeta?.tip && (
                <Card>
                  <div className="flex items-start gap-2">
                    <Sparkles
                      size={18}
                      className="mt-1 shrink-0 text-mango-deep"
                    />
                    <p>{t(scanMeta.tip)}</p>
                  </div>
                </Card>
              )}
              <div className="snaplog-submit">
                <Button
                  disabled={
                    busy || writeBlocked || logged || !chosen.length || unresolvedIncluded
                  }
                  onClick={() => void confirm()}
                >
                  <span className="flex items-center justify-center gap-2">
                    <Check size={19} />
                    {busy
                      ? t("Logging…")
                      : t("Log to {{value1}} · {{value2}} kcal", {
                          value1: t(MEAL_TYPE_LABELS[mealType]),
                          value2: Math.round(totals.energyKcal),
                        })}
                  </span>
                </Button>
              </div>
              {error && (
                <p role="alert" className="text-label-red-700">
                  {errorMessage(error)}
                </p>
              )}
            </motion.section>
          )}
        </>
      )}
      {logged && (
        <div className="snaplog-success" role="status">
          <motion.div
            initial={reduceMotion ? false : { scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
          >
            <BuddyAvatar
              type={buddy?.buddyType}
              name={buddy?.buddyName}
              mood="celebrating"
              size={100}
            />
            <Check size={32} className="text-protein" />
            <p className="font-heading text-2xl font-bold">
              {t("Meal logged!")}
            </p>
          </motion.div>
        </div>
      )}
    </main>
  );
}
