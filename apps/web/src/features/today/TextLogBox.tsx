import type { CreateMealRequest, MealResponse } from "@poshan/shared";
import { errorMessage } from "../../i18n/index.ts";
import { foodName } from "../../i18n/index.ts";
import { t, useLocale } from "../../i18n/index.ts";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Camera, Mic, MicOff } from "lucide-react";
import {
  calculatePortionNutrition,
  sortPortionUnits,
  type DaySummary,
  type MealType,
  type ParsedMealSuggestion,
} from "@poshan/shared";
import { MealTypePicker } from "../../components/MealTypePicker.tsx";
import { api } from "../../lib/api.ts";
import { mealWriteStale, useMealWrite, useMealWriteScope, useMealWriteStatus } from "../../lib/meal-write.ts";
import { dateRoute } from "./diary.ts";
import { currentMealType, useTimezone } from "../../lib/day.ts";
import { unitLabel } from "../../lib/labels.ts";
import { cheer } from "../../lib/toast.ts";
import { announceRewards } from "../../lib/rewards.ts";
import { FoodDataBadge } from "../foods/FoodBits.tsx";

type Row = {
  key: string;
  suggestion: ParsedMealSuggestion;
  include: boolean;
  quantityText: string;
  unitName: string;
  glassSizeMl?: 150 | 250 | 350;
  addedFatGrams?: 0 | 5 | 10;
};

type SpeechResultRow = ArrayLike<{ transcript: string }> & { isFinal: boolean };
type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<SpeechResultRow> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function speechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const speechWindow = window as Window & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return (
    speechWindow.SpeechRecognition ??
    speechWindow.webkitSpeechRecognition ??
    null
  );
}

function unitOptions(s: ParsedMealSuggestion) {
  const units = s.food?.servingUnits ?? [];
  return sortPortionUnits(
    units.some((unit) => unit.name === "g")
      ? units
      : [
          ...units,
          { id: "voice-grams", name: "g", gramsPerUnit: 1, isDefault: false },
        ],
  );
}

/** Type what you ate, check the matches, then log them. Nothing is saved until you confirm. */
export function TextLogBox({
  onLogged,
  loggingDay = null,
  createMeal,
}: {
  onLogged: (day: DaySummary) => void;
  loggingDay?: string | null;
  createMeal?: (body: CreateMealRequest, current: () => boolean) => Promise<MealResponse>;
}) {
  useLocale();
  const timezone = useTimezone();
  const mealWrite = useMealWrite();
  const capture = useMealWriteScope(loggingDay ?? undefined);
  const writeBlocked = useMealWriteStatus() !== null;
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [mealType, setMealType] = useState<MealType>(() =>
    currentMealType(timezone),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voiceLanguage, setVoiceLanguage] = useState("hi-IN");
  const [voiceTranscript, setVoiceTranscript] = useState("");
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const transcriptRef = useRef("");
  const speechConstructor = speechRecognitionConstructor();

  useEffect(() => () => recognitionRef.current?.abort(), []);

  async function parse(input = text) {
    if (!input.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const { suggestions } = await api.parseMealText(input);
      setRows(
        suggestions.map((s, i) => ({
          key: `${i}-${s.query}`,
          suggestion: s,
          include: s.food !== null,
          quantityText: String(s.quantity),
          unitName: s.unitName ?? s.food?.defaultUnit?.name ?? "g",
          glassSizeMl: s.unitName === "glass" ? 250 : undefined,
          addedFatGrams: /paratha|thepla/i.test(`${s.query} ${s.text}`)
            ? 0
            : undefined,
        })),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not read that"));
    } finally {
      setBusy(false);
    }
  }

  function startVoice() {
    if (!speechConstructor || listening) return;
    const recognition = new speechConstructor();
    recognition.lang = voiceLanguage;
    recognition.interimResults = true;
    recognition.continuous = false;
    transcriptRef.current = "";
    setVoiceTranscript("");
    setVoiceError("");
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? "")
        .join(" ")
        .trim();
      transcriptRef.current = transcript;
      setVoiceTranscript(transcript);
      setText(transcript);
    };
    recognition.onerror = () => {
      setVoiceError(t("Voice input stopped. You can type your meal instead."));
    };
    recognition.onend = () => {
      setListening(false);
      const transcript = transcriptRef.current.trim();
      if (transcript) void parse(transcript);
    };
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  }

  function update(key: string, patch: Partial<Row>) {
    setRows(
      (prev) =>
        prev?.map((r) => (r.key === key ? { ...r, ...patch } : r)) ?? null,
    );
  }

  const chosen = (rows ?? []).filter(
    (r) => r.include && r.suggestion.food && Number(r.quantityText) > 0,
  );

  async function confirm() {
    if (chosen.length === 0) return;
    const current = capture();
    setBusy(true);
    setError(null);
    try {
      const body: CreateMealRequest = {
        mealType,
        items: chosen.map((r) => ({
          foodId: r.suggestion.food!.id,
          quantity: Number(r.quantityText),
          unitName: r.unitName,
          glassSizeMl: r.unitName === "glass" ? r.glassSizeMl : undefined,
          addedFatGrams: r.addedFatGrams,
        })),
      };
      const res = await (createMeal ? createMeal(body, current) : mealWrite(body, loggingDay, timezone, (request, keyed) => api.createMeal(request, keyed), { current }));
      if (!current() || ("idempotencyStatus" in res && res.idempotencyStatus === "replayed")) return;
      onLogged(res.day);
      setRows(null);
      setText("");
      announceRewards(
        res.rewards,
        `${cheer()} (${chosen.length} item${chosen.length > 1 ? "s" : ""})`,
      );
    } catch (err) {
      if (!mealWriteStale(err)) setError(
        err instanceof Error ? err.message : t("Could not log these items"),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-3xl bg-surface/85 p-5 shadow-sm ring-1 ring-line-amber-100">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor="meal-text-input"
          className="font-semibold text-label-stone-900"
        >
          {t("Log by typing")}
        </label>
        <div className="flex items-center gap-1">
          <Link
            to={dateRoute("/photo", loggingDay)}
            aria-label={t("Log with a photo")}
            title={t("Log with a photo")}
            className="icon-button"
          >
            <Camera size={20} />
          </Link>
          {speechConstructor && (
            <>
              <select
                aria-label={t("Speech language")}
                className="min-h-11 rounded-xl border border-control-border bg-control px-2 text-sm"
                value={voiceLanguage}
                onChange={(event) => setVoiceLanguage(event.target.value)}
                disabled={listening}
              >
                <option value="hi-IN">हिन्दी</option>
                <option value="en-IN">{t("English")}</option>
                <option value="mr-IN">मराठी</option>
              </select>
              <button
                type="button"
                aria-label={
                  listening ? t("Stop voice logging") : t("Start voice logging")
                }
                title={listening ? t("Stop listening") : t("Speak your meal")}
                onClick={() => {
                  if (listening) recognitionRef.current?.stop();
                  else startVoice();
                }}
                className={`icon-button ${listening ? "bg-mango-wash" : ""}`}
              >
                {listening ? <MicOff size={20} /> : <Mic size={20} />}
              </button>
            </>
          )}
        </div>
      </div>
      <p id="meal-text-example" className="text-sm text-label-stone-500">
        {t("e.g. “2 roti, 1 katori dal” or “do roti aur ek katori dal”")}
      </p>
      {speechConstructor ? (
        voiceTranscript && (
          <p
            role="status"
            aria-live="polite"
            className="rounded-xl bg-mango-wash px-3 py-2"
          >
            {voiceTranscript}
          </p>
        )
      ) : (
        <p className="text-xs text-label-stone-500">
          {t(
            "Voice input isn’t supported in this browser. You can type your meal instead.",
          )}
        </p>
      )}
      {voiceError && (
        <p role="alert" className="text-sm text-label-red-700">
          {voiceError}
        </p>
      )}
      <textarea
        id="meal-text-input"
        aria-describedby="meal-text-example"
        className="min-h-20 rounded-2xl border border-control-border bg-control px-4 py-3 text-label-stone-900 outline-none ring-line-amber-500/30 focus:ring-2"
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={500}
      />
      {rows === null ? (
        <button
          type="button"
          onClick={() => void parse()}
          disabled={busy || !text.trim()}
          className="min-h-12 rounded-2xl border border-control-border bg-control px-4 py-3 font-semibold text-label-stone-800 transition hover:bg-tint-stone-50 disabled:opacity-50"
        >
          {busy ? t("Reading…") : t("Find foods")}
        </button>
      ) : (
        <>
          <p className="text-sm font-medium text-label-stone-700">
            {t("Check these before logging:")}
          </p>
          {rows.length === 0 ? (
            <p className="text-sm text-label-stone-600">
              {t("We couldn’t find any foods in that. Try simpler words.")}
            </p>
          ) : null}
          <ul className="flex flex-col gap-2">
            {rows.map((row) => {
              const food = row.suggestion.food;
              const unit = unitOptions(row.suggestion).find(
                (u) => u.name === row.unitName,
              );
              const quantity = Number(row.quantityText);
              const kcal =
                food?.nutrientsPer100g && unit && quantity > 0
                  ? calculatePortionNutrition(
                      food.nutrientsPer100g,
                      quantity,
                      unit.gramsPerUnit,
                    ).display.energyKcal
                  : null;
              return (
                <li
                  key={row.key}
                  className="rounded-2xl bg-tint-stone-50 p-3 ring-1 ring-line-stone-200"
                >
                  {food ? (
                    <div className="flex flex-col gap-2">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          className="size-5 accent-mango-deep"
                          checked={row.include}
                          onChange={(e) =>
                            update(row.key, { include: e.target.checked })
                          }
                        />
                        <span className="font-semibold text-label-stone-900">
                          {foodName(food)}
                        </span>
                        <FoodDataBadge food={food} />
                        {kcal !== null ? (
                          <span className="ml-auto text-sm text-label-stone-700">
                            {kcal} {t(" kcal")}
                          </span>
                        ) : null}
                      </label>
                      <div className="flex gap-2">
                        <input
                          aria-label={t("Quantity of {{value1}}", {
                            value1: foodName(food),
                          })}
                          className="min-h-11 w-24 rounded-xl border border-control-border bg-control px-3 text-center"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.5"
                          value={row.quantityText}
                          onChange={(e) =>
                            update(row.key, { quantityText: e.target.value })
                          }
                        />
                        <select
                          aria-label={t("Unit for {{value1}}", {
                            value1: foodName(food),
                          })}
                          className="min-h-11 flex-1 rounded-xl border border-control-border bg-control px-3"
                          value={row.unitName}
                          onChange={(e) =>
                            update(row.key, { unitName: e.target.value })
                          }
                        >
                          {unitOptions(row.suggestion).map((u) => (
                            <option key={u.name} value={u.name}>
                              {unitLabel(u.name)}
                            </option>
                          ))}
                        </select>
                      </div>
                      {row.unitName === "glass" &&
                        row.glassSizeMl !== undefined && (
                          <label className="flex items-center gap-2 text-sm">
                            <span>{t("Glass size")}</span>
                            <select
                              aria-label={t("Glass size")}
                              className="min-h-11 flex-1 rounded-xl border border-control-border bg-control px-3"
                              value={row.glassSizeMl}
                              onChange={(event) =>
                                update(row.key, {
                                  glassSizeMl: Number(event.target.value) as
                                    150 | 250 | 350,
                                })
                              }
                            >
                              <option value={150}>{t("Small · 150 ml")}</option>
                              <option value={250}>
                                {t("Regular · 250 ml")}
                              </option>
                              <option value={350}>{t("Tall · 350 ml")}</option>
                            </select>
                          </label>
                        )}
                      {row.addedFatGrams !== undefined && (
                        <fieldset className="rounded-xl bg-mango-wash p-3">
                          <legend className="px-1 text-sm font-semibold">
                            {t("Butter or ghee on it?")}
                          </legend>
                          <div className="grid grid-cols-3 gap-2">
                            {(
                              [
                                { label: t("None"), grams: 0 },
                                { label: "A little", grams: 5 },
                                { label: "A lot", grams: 10 },
                              ] as const
                            ).map((choice) => (
                              <button
                                key={choice.grams}
                                type="button"
                                aria-pressed={
                                  row.addedFatGrams === choice.grams
                                }
                                onClick={() =>
                                  update(row.key, {
                                    addedFatGrams: choice.grams,
                                  })
                                }
                                className={`min-h-11 rounded-xl px-2 text-sm font-semibold ${row.addedFatGrams === choice.grams ? "bg-inverse text-cream" : "bg-control"}`}
                              >
                                {t(choice.label)}
                              </button>
                            ))}
                          </div>
                        </fieldset>
                      )}
                      {!row.suggestion.unitMatched ? (
                        <p className="text-xs text-label-amber-800">
                          {t("Please check the amount for “")}
                          {t(row.suggestion.text)}”.
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <p className="text-sm text-label-stone-600">
                      {t("No match for “")}
                      {row.suggestion.query}
                      {t("”. Try the food search instead.")}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          <MealTypePicker value={mealType} onChange={setMealType} />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setRows(null)}
              className="min-h-12 flex-1 rounded-2xl border border-control-border bg-control px-4 font-semibold text-label-stone-700"
            >
              {t("Edit text")}
            </button>
            <button
              type="button"
              onClick={() => void confirm()}
              disabled={busy || writeBlocked || chosen.length === 0}
              className="min-h-12 flex-[2] rounded-2xl bg-indicator-amber-600 px-4 font-semibold text-primary-foreground transition hover:bg-indicator-amber-700 disabled:opacity-50"
            >
              {busy
                ? t("Logging…")
                : t("Log {{value1}} item{{value2}}", {
                    value1: chosen.length,
                    value2: chosen.length === 1 ? "" : "s",
                  })}
            </button>
          </div>
        </>
      )}
      {error ? (
        <p className="text-sm text-label-red-700" role="alert">
          {errorMessage(error)}
        </p>
      ) : null}
    </section>
  );
}
