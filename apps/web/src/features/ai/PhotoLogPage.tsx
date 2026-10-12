import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Camera,
  Check,
  Info,
  Minus,
  Plus,
  Search,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";
import {
  OIL_CHOICES,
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
} from "@poshan/shared";
import { MealTypePicker } from "../../components/MealTypePicker.tsx";
import { Button, Card } from "../../components/ui.tsx";
import { api } from "../../lib/api.ts";
import { cheer } from "../../lib/toast.ts";
import { announceRewards } from "../../lib/rewards.ts";
import { currentMealType, useTimezone } from "../../lib/day.ts";
import { unitLabel } from "../../lib/labels.ts";
import { FoodDataBadge } from "../foods/FoodBits.tsx";

const OIL_OPTIONS = [
  { label: "Less", grams: OIL_CHOICES.LESS, detail: "½ spoon · 2.5 g" },
  { label: "Normal", grams: OIL_CHOICES.NORMAL, detail: "1 spoon · 5 g" },
  { label: "Extra", grams: OIL_CHOICES.EXTRA, detail: "2 spoons · 10 g" },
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
    throw new Error("Choose a photo smaller than 20 MB.");
  }
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser cannot prepare the photo.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.82),
    );
    if (!jpeg) throw new Error("This photo could not be prepared.");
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
    /\b(misal|usal|poha)\b/i.test(`${item.seenName} ${item.food?.nameEn ?? ""}`),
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
  const timezone = useTimezone();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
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
              : "Photo scan is unavailable right now.",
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
        err instanceof Error ? err.message : "Could not save this setting.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function scan(file?: File) {
    if (!file) return;
    setBusy(true);
    setError("");
    setRows(null);
    try {
      const image = await compressPhoto(file);
      const result = await api.scanMealPhoto(image);
      setPreviewUrl((previous) => {
        if (previous) URL.revokeObjectURL(previous);
        return URL.createObjectURL(image);
      });
      setScanMeta({ targets: result.targets, tip: result.tip });
      setStatus((previous) =>
        previous
          ? { ...previous, scansRemaining: result.scansRemaining }
          : previous,
      );
      setRows(initialRows(result.items));
      setOilGrams(OIL_CHOICES.NORMAL);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Photo scan is unavailable right now.",
      );
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function searchForFood(row: ScanRow) {
    if (!row.searchText.trim()) return;
    update(row.id, { searching: true, searchResults: [] });
    try {
      const result = await api.searchFoods(row.searchText, 10);
      update(row.id, { searchResults: result.items, searching: false });
    } catch (err) {
      update(row.id, { searching: false });
      setError(
        err instanceof Error ? err.message : "Food search is unavailable.",
      );
    }
  }

  async function selectFood(rowId: string, food: FoodSummary) {
    try {
      const detail = (await api.getFood(food.id)).food;
      update(rowId, {
        food: detail,
        unitName: detail.defaultUnit?.name ?? "g",
        unitMatched: true,
        searchResults: [],
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load this food.",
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
      restored.splice(Math.min(removedRow.index, restored.length), 0, removedRow.row);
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
      setError(err instanceof Error ? err.message : "Food search is unavailable.");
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
      setError(err instanceof Error ? err.message : "Could not load this food.");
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
    if (!chosen.length || unresolvedIncluded) return;
    setBusy(true);
    setError("");
    try {
      const result = await api.createMeal({
        mealType,
        cookingOilGrams: hasCookedItems
          ? (oilGrams as 2.5 | 5 | 10)
          : undefined,
        items: chosen.map((row) => ({
          foodId: row.food!.id,
          quantity: Number(row.quantityText),
          unitName: row.unitName,
        })),
      });
      announceRewards(result.rewards, cheer());
      navigate("/today");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not log this meal.");
    } finally {
      setBusy(false);
    }
  }

  if (!status) {
    return (
      <main className="app-page">
        <Link className="icon-button" to="/" aria-label="Back to Home">
          <ArrowLeft size={22} />
        </Link>
        <p role="status">{error || "Preparing photo scan…"}</p>
      </main>
    );
  }

  return (
    <main className="app-page">
      <header className="flex items-center gap-3">
        <Link className="icon-button" to="/" aria-label="Back to Home">
          <ArrowLeft size={22} />
        </Link>
        <h1 className="flex-1 text-xl font-bold">SnapLog</h1>
        <span className="flex items-center gap-1 text-sm text-muted">
          {status.scansRemaining} scans left today
          <button
            type="button"
            aria-label="Photo scan limit information"
            aria-describedby="photo-scan-limit-info"
            title="Each photo scan uses our AI partner. You can scan up to 20 meals a day. Resets at midnight."
            className="inline-flex size-7 items-center justify-center rounded-full"
          >
            <Info size={16} />
          </button>
          <span id="photo-scan-limit-info" className="sr-only">
            Each photo scan uses our AI partner. You can scan up to 20 meals a day. Resets at midnight.
          </span>
        </span>
      </header>
      {!status.available ? (
        <Card role="status">
          <p className="font-semibold">Photo scan is unavailable right now.</p>
          <p className="text-sm text-muted">
            Search for foods or type your meal instead.
          </p>
          <Link
            to="/foods"
            className="mt-3 inline-flex min-h-11 items-center font-semibold text-mango-deep"
          >
            Search foods
          </Link>
        </Card>
      ) : !status.noticeAccepted ? (
        <section
          role="dialog"
          aria-modal="true"
          aria-labelledby="photo-privacy-title"
          className="rounded-2xl bg-white p-5 shadow-ledge"
        >
          <h2 id="photo-privacy-title" className="text-xl font-bold">
            Before your first scan
          </h2>
          <p className="my-3">
            Your photo is sent to our AI partner to recognise the food, then
            deleted.
          </p>
          <Button disabled={busy} onClick={() => void acceptNotice()}>
            OK
          </Button>
          {error && (
            <p role="alert" className="mt-2 text-red-700">
              {error}
            </p>
          )}
        </section>
      ) : status.scansRemaining <= 0 ? (
        <Card role="status">
          <p className="font-semibold">You’ve used today’s photo scans.</p>
          <p className="text-sm text-muted">
            Your scans reset tomorrow. You can still search or type your meal.
          </p>
        </Card>
      ) : (
        <>
          <label className="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-[20px] bg-mango-deep px-4 py-3 font-heading text-lg font-bold text-white">
            <Camera size={22} />
            {busy ? "Recognising foods…" : "Take or choose a meal photo"}
            <input
              ref={inputRef}
              className="sr-only"
              type="file"
              accept="image/*"
              capture="environment"
              disabled={busy}
              onChange={(event) => void scan(event.currentTarget.files?.[0])}
            />
          </label>
          <p className="text-sm text-muted">
            Photos are resized for recognition and are not saved.
          </p>
          {error && (
            <p role="alert" className="text-red-700">
              {error}
            </p>
          )}
          {rows && (
            <>
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt="Your meal photo"
                  className="w-full rounded-2xl object-cover"
                />
              )}
              <Button
                variant="outline"
                aria-expanded={addFoodOpen}
                onClick={() => setAddFoodOpen((open) => !open)}
              >
                <Plus size={18} /> Add a food
              </Button>
              {addFoodOpen && (
                <section aria-label="Add a food search" className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      aria-label="Search foods to add"
                      className="min-h-11 min-w-0 flex-1 rounded-xl border border-border bg-white px-3"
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
                      aria-label="Search foods to add"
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
                      className="flex min-h-11 w-full items-center justify-between border-b border-border py-2 text-left"
                      onClick={() => void addFood(food)}
                    >
                      <span>{food.nameEn}</span>
                      <span className="text-xs text-muted">
                        {food.nameHi ?? food.nameMr ?? food.aliases[0]}
                      </span>
                    </button>
                  ))}
                  {!addFoodSearching && addFoodQuery && addFoodResults.length === 0 && (
                    <p className="text-sm text-muted">No foods found.</p>
                  )}
                </section>
              )}
              {rows.map((row) => {
                const units = row.food ? unitsFor(row.food) : [];
                const unit = units.find((value) => value.name === row.unitName);
                const quantity = Number(row.quantityText);
                const nutrition =
                  row.food?.nutrientsPer100g && unit && quantity > 0
                    ? calculatePortionNutrition(
                        row.food.nutrientsPer100g,
                        quantity,
                        unit.gramsPerUnit,
                      ).display
                    : null;
                return (
                  <Card key={row.id}>
                    <div className="flex items-start gap-3">
                      <input
                        aria-label={`Include ${row.query}`}
                        type="checkbox"
                        checked={row.include}
                        onChange={(event) =>
                          update(row.id, { include: event.target.checked })
                        }
                        className="mt-1 size-5 accent-amber-700"
                      />
                      <button
                        type="button"
                        aria-label={`Remove ${row.food?.nameEn ?? row.seenName}`}
                        title="Remove item"
                        className="inline-flex size-8 shrink-0 items-center justify-center rounded-full"
                        onClick={() => removeRow(row.id)}
                      >
                        <X size={18} />
                      </button>
                      <div className="min-w-0 flex-1">
                        {row.plateCheck && (
                          <div
                            role="group"
                            aria-label={`Is ${row.seenName} on your plate?`}
                            className="mb-3 rounded-xl bg-mango-wash p-3"
                          >
                            <p className="font-semibold">Is this on your plate?</p>
                            <div className="mt-2 flex gap-2">
                              <Button
                                onClick={() => update(row.id, { include: true, plateCheck: false })}
                              >
                                Yes
                              </Button>
                              <Button
                                variant="outline"
                                onClick={() => update(row.id, { include: false, plateCheck: false })}
                              >
                                Remove
                              </Button>
                            </div>
                          </div>
                        )}
                        {row.food ? (
                          <>
                            <div className="flex justify-between gap-2">
                              <h2 className="font-bold">{row.food.nameEn}</h2>
                              <span className="shrink-0 font-bold">
                                {nutrition?.energyKcal ?? 0} kcal
                              </span>
                            </div>
                            <FoodDataBadge food={row.food} />
                            <p className="text-sm text-muted">
                              Seen: {row.seenName} → Matched: {row.food.nameEn}
                            </p>
                            <div className="flex flex-wrap gap-x-3 text-xs text-muted">
                              <span>
                                AI is sure it saw this:{" "}
                                {Math.round(row.confidence * 100)}%
                              </span>
                              <span>
                                Match quality:{" "}
                                {Math.round((row.matchQuality ?? 0) * 100)}%
                              </span>
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              {row.unitName === "piece" && (
                                <>
                                  <span className="min-w-20 text-sm font-semibold">
                                    {quantity} {row.food.nameEn.toLowerCase()}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`Decrease ${row.food.nameEn} by one`}
                                    title="Remove one piece"
                                    disabled={quantity <= 1}
                                    className="inline-flex size-11 items-center justify-center rounded-full border border-border bg-white disabled:opacity-50"
                                    onClick={() => update(row.id, { quantityText: String(adjustPieceCount(quantity, -1)) })}
                                  >
                                    <Minus size={18} />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Increase ${row.food.nameEn} by one`}
                                    title="Add one piece"
                                    disabled={quantity >= 20}
                                    className="inline-flex size-11 items-center justify-center rounded-full border border-border bg-white disabled:opacity-50"
                                    onClick={() => update(row.id, { quantityText: String(adjustPieceCount(quantity, 1)) })}
                                  >
                                    <Plus size={18} />
                                  </button>
                                </>
                              )}
                              <input
                                aria-label={`Portion of ${row.food.nameEn}`}
                                className="min-h-11 w-24 rounded-xl border border-border bg-white px-3 text-center"
                                type="number"
                                min="0.25"
                                max="20"
                                step="0.5"
                                value={row.quantityText}
                                onChange={(event) =>
                                  update(row.id, {
                                    quantityText: event.target.value,
                                  })
                                }
                              />
                              <select
                                aria-label={`Unit for ${row.food.nameEn}`}
                                className="min-h-11 min-w-0 flex-1 rounded-xl border border-border bg-white px-2"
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
                              <p className="mt-1 text-sm text-amber-800">
                                Check the portion unit.
                              </p>
                            )}
                          </>
                        ) : (
                          <>
                            <h2 className="font-bold">Pick the right food</h2>
                            <p className="text-sm text-muted">
                              Seen: {row.seenName} → Pick the right food.
                            </p>
                            <div className="flex flex-wrap gap-x-3 text-xs text-muted">
                              <span>
                                AI is sure it saw this:{" "}
                                {Math.round(row.confidence * 100)}%
                              </span>
                              <span>
                                Match quality:{" "}
                                {row.matchQuality === null
                                  ? "no close match"
                                  : `${Math.round(row.matchQuality * 100)}% (too low)`}
                              </span>
                            </div>
                            <div className="mt-2 flex gap-2">
                              <input
                                aria-label={`Search for ${row.query}`}
                                className="min-h-11 min-w-0 flex-1 rounded-xl border border-border bg-white px-3"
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
                                  Closest foods
                                </p>
                                {row.alternatives.map((food) => (
                                  <button
                                    type="button"
                                    key={food.id}
                                    className="flex min-h-11 w-full items-center justify-between border-b border-border py-2 text-left"
                                    onClick={() =>
                                      void selectFood(row.id, food)
                                    }
                                  >
                                    <span>{food.nameEn}</span>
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
                                className="mt-2 flex min-h-11 w-full items-center justify-between border-b border-border py-2 text-left"
                                onClick={() => void selectFood(row.id, food)}
                              >
                                <span>{food.nameEn}</span>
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
                  </Card>
                );
              })}
              {removedRow && (
                <p role="status" className="flex items-center justify-between gap-2 text-sm">
                  Removed {removedRow.row.food?.nameEn ?? removedRow.row.seenName}.
                  <Button variant="outline" onClick={undoRemove}>
                    <Undo2 size={16} /> Undo
                  </Button>
                </p>
              )}
              {(oversizedPlates.length > 0 || totalNeedsReview) && (
                <Card role="status">
                  <h2 className="font-bold">Does this look right?</h2>
                  {oversizedPlates.map((row) => (
                    <div
                      key={row.id}
                      className="mt-2 flex items-center justify-between gap-2"
                    >
                      <p className="text-sm">
                        {row.seenName}: more than 2 plates.
                      </p>
                      <Button
                        variant="outline"
                        onClick={() => update(row.id, { quantityText: "2" })}
                      >
                        Set to 2 plates
                      </Button>
                    </div>
                  ))}
                  {totalNeedsReview && (
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <p className="text-sm">
                        This meal is over about 1,200 kcal. Check the portions.
                      </p>
                      <Button variant="outline" onClick={reducePortions}>
                        Reduce portions 25%
                      </Button>
                    </div>
                  )}
                </Card>
              )}
              {hasCookedItems && (
                <section className="rounded-2xl bg-mango-wash p-4">
                  <div className="flex items-center gap-2">
                    <Sparkles size={20} />
                    <h2 className="text-lg font-bold">How much oil or ghee?</h2>
                  </div>
                  <p className="my-2 text-sm text-muted">
                    Cooking oil is hard to see in a photo, and changes the
                    total.
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {OIL_OPTIONS.map((option) => (
                      <button
                        key={option.grams}
                        type="button"
                        aria-pressed={oilGrams === option.grams}
                        onClick={() => setOilGrams(option.grams)}
                        className={`min-h-12 rounded-xl border-2 px-1 text-sm font-bold ${oilGrams === option.grams ? "border-ink bg-ink text-cream" : "border-border bg-white"}`}
                      >
                        {option.label}
                        <span className="block text-xs font-normal">
                          {option.detail}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              )}
              <section className="rounded-[26px] bg-ink p-4 text-cream">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-heading text-xl font-bold">
                    This meal gives you
                  </h2>
                  <span className="text-sm text-mango-wash">
                    {hasCookedItems
                      ? `incl. ${oilGrams} g oil`
                      : "database nutrition"}
                  </span>
                </div>
                <p
                  data-testid="scan-total-kcal"
                  className="my-2 font-heading text-4xl font-extrabold"
                >
                  {Math.round(totals.energyKcal)}{" "}
                  <span className="text-base font-semibold text-mango-wash">
                    kcal ·{" "}
                    {percentOfTarget(
                      totals.energyKcal,
                      scanMeta?.targets?.caloriesKcal,
                    ) ?? "—"}
                    % of today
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
                    <div key={label} className="rounded-2xl bg-white/10 p-3">
                      <p className="text-xs text-mango-wash">{label}</p>
                      <p className="font-heading text-xl font-bold">
                        {Math.round(value * 10) / 10} g
                      </p>
                      <p className="text-xs text-mango-wash">
                        {percentOfTarget(value, target) ?? "—"}% of today
                      </p>
                    </div>
                  ))}
                </div>
                {totals.fiberG !== null && (
                  <p className="mt-3 text-sm text-mango-wash">
                    Fibre {Math.round(totals.fiberG * 10) / 10} g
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
                    <p>{scanMeta.tip}</p>
                  </div>
                </Card>
              )}
              <MealTypePicker value={mealType} onChange={setMealType} />
              <Button
                disabled={busy || !chosen.length || unresolvedIncluded}
                onClick={() => void confirm()}
              >
                <span className="flex items-center justify-center gap-2">
                  <Check size={19} />
                  {busy
                    ? "Logging…"
                    : `Log ${mealType.toLowerCase()} · ${Math.round(totals.energyKcal)} kcal`}
                </span>
              </Button>
              {error && (
                <p role="alert" className="text-red-700">
                  {error}
                </p>
              )}
            </>
          )}
        </>
      )}
    </main>
  );
}
