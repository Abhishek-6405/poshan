import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useCallback,
  lazy,
  Suspense,
  Component,
  type Ref,
  type ReactNode,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Camera, Download, Share2, UserRoundPlus, X } from "lucide-react";
import type {
  BuddyAppearance,
  BuddyRoomContext,
  WorldState,
} from "@poshan/shared";
import { api, useAuthStore } from "../../lib/api.ts";
import { t, useLocale } from "../../i18n/index.ts";
import { FoodIcon } from "../../components/FoodIcon.tsx";
import { BuddyCharacter } from "./BuddyCharacter.tsx";
import { useLocation } from "react-router-dom";
import {
  chooseBuddyLife,
  daylightAt,
  plantStage,
  roomSeason,
  type BuddyAction,
  type LifeChoice,
  type LifeEvent,
  type RoomSpot,
} from "./buddy-life.ts";
import "./buddy-room.css";
import {
  buddy3DFallbackReason,
  buddy3DModelFor,
  preview3DRequested,
  probeBuddyWebGL2,
  shouldUseBuddy3D,
} from "./buddy-3d-support.ts";

const OrangeBuddy3D = lazy(() => import("./OrangeBuddy3D.tsx"));

class Buddy3DErrorBoundary extends Component<
  {
    children: ReactNode;
    onError: (error: Error) => void;
  },
  { failed: boolean; diagnostic: string }
> {
  state = { failed: false, diagnostic: "" };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    this.setState({ diagnostic: `${error.name}: ${error.message}` });
    this.props.onError(error);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const SPOTS: Record<RoomSpot, { x: number; y: number }> = {
  centre: { x: 204, y: 145 },
  sofa: { x: 54, y: 137 },
  plant: { x: 264, y: 145 },
  window: { x: 208, y: 93 },
  bookshelf: { x: 321, y: 123 },
  bed: { x: 323, y: 176 },
  door: { x: -110, y: 120 },
};
const DEBUG_ACTIVITIES: { action: BuddyAction; label: string }[] = [
  { action: "idle", label: "Stand / idle" },
  { action: "walk", label: "Walk" },
  { action: "sit", label: "Sit" },
  { action: "sleep", label: "Sleep" },
  { action: "wave", label: "Wave" },
  { action: "high-five", label: "Clap / high-five" },
  { action: "dance", label: "Dance" },
  { action: "jump", label: "Jump" },
  { action: "eat", label: "Eat" },
  { action: "drink", label: "Drink" },
  { action: "stretch", label: "Stretch" },
  { action: "giggle", label: "Giggle" },
  { action: "water-plant", label: "Water plant" },
  { action: "read", label: "Read" },
  { action: "window", label: "Window" },
];
type SceneProps = {
  appearance: BuddyAppearance;
  items: WorldState["shop"];
  choice: LifeChoice;
  now: Date;
  reduced: boolean;
  plant: number;
  food?: { name: string; iconId: string | null };
  visitor?: BuddyAppearance | null;
  showAvatar?: boolean;
  modelVisitor?: boolean;
  onTap?: () => void;
  photo?: boolean;
  sceneRef?: Ref<SVGSVGElement>;
};

function RoomScene({
  appearance,
  items,
  choice,
  now,
  reduced,
  plant,
  food,
  visitor,
  showAvatar = true,
  modelVisitor = false,
  onTap,
  photo,
  sceneRef,
}: SceneProps) {
  const inSlot = (slot: string) =>
    items.find((item) => item.slot === slot && item.equipped);
  const phase = daylightAt(now);
  const night = phase === "night";
  const lit = night || phase === "evening";
  const season = roomSeason(now);
  const position = SPOTS[choice.spot];
  const label = t("{{value1}}'s room{{value2}}", {
    value1: appearance.buddyName,
    value2: photo
      ? ""
      : items
          .filter((item) => item.equipped)
          .map((item) => `, ${t(item.name)}`)
          .join(""),
  });
  return (
    <svg
      ref={sceneRef}
      viewBox="0 0 480 340"
      className="buddy-room-scene"
      role="img"
      aria-label={label}
      data-room-phase={phase}
      data-festival={season.festival ?? "none"}
    >
      <rect
        width="480"
        height="340"
        fill={night ? "#444A68" : (inSlot("wall")?.color ?? "#E6F3EE")}
      />
      <path
        d="M0 217H480V340H0Z"
        fill={night ? "#67617C" : (inSlot("floor")?.color ?? "#EBCDD1")}
      />
      <path
        d="M0 217H480M0 278H480M85 217V340M285 217V340"
        stroke={night ? "#7F7690" : "#D8ADB7"}
        strokeWidth="3"
      />
      <path
        d="M11 211V57Q11 46 23 46H69Q78 46 78 57V211Z"
        fill={night ? "#5C647C" : "#94BCAF"}
        stroke="#FAFCF4"
        strokeWidth="5"
      />
      <circle cx="64" cy="137" r="4" fill="#E5B54E" />
      <rect
        x="181"
        y="27"
        width="145"
        height="131"
        rx="8"
        fill={night ? "#343E68" : phase === "evening" ? "#F1BCC7" : "#B5E5EF"}
        stroke="#FEFEF6"
        strokeWidth="8"
      />
      {night ? (
        <>
          <path
            d="M280 47Q261 72 287 79Q252 84 257 59Q263 47 280 47Z"
            fill="#FCF5C4"
          />
          {[200, 231, 301].map((position) => (
            <circle
              key={position}
              cx={position}
              cy={(position % 65) + 44}
              r="2"
              fill="#FCF5C4"
            />
          ))}
        </>
      ) : (
        <circle cx="296" cy="56" r="18" fill="#FFE18B" />
      )}
      {phase === "morning" && (
        <path
          d="M190 157L326 80L418 266L186 266Z"
          fill="#FFF2B0"
          opacity=".23"
        />
      )}
      {season.rain && (
        <g stroke="#6B9BC1" strokeWidth="2" opacity=".7">
          {Array.from({ length: 10 }, (_, index) => (
            <motion.path
              key={index}
              d={`M${193 + index * 12} ${43 + (index % 3) * 28}l-5 15`}
              animate={
                !reduced ? { y: [0, 25], opacity: [0.8, 0.2] } : undefined
              }
              transition={{
                duration: 1.4,
                repeat: Infinity,
                delay: index * 0.12,
              }}
            />
          ))}
        </g>
      )}
      <path d="M253 27V158M181 95H326" stroke="#FEFEF6" strokeWidth="5" />
      <path
        d="M165 22H340M170 24V165M336 24V165"
        stroke={night ? "#9E8FAA" : "#EFA3B6"}
        strokeWidth="12"
        strokeLinecap="round"
      />
      <g
        data-room-furniture="bookshelf"
        fill={inSlot("bookshelf")?.color ?? "#B68D78"}
      >
        <rect x="376" y="74" width="78" height="148" rx="5" />
        <path d="M382 79H448V213H382Z" fill={night ? "#5C5367" : "#F1E9DC"} />
        <path
          d="M379 119H452M379 168H452"
          stroke={inSlot("bookshelf")?.color ?? "#B68D78"}
          strokeWidth="7"
        />
        {[0, 1, 2, 3].map((index) => (
          <g key={index}>
            <rect
              x={386 + index * 14}
              y={87 + (index % 2) * 4}
              width="10"
              height={28 - (index % 2) * 4}
              rx="2"
              fill={["#348E87", "#DA7187", "#E5B54E", "#7398C0"][index]}
            />
            <rect
              x={386 + index * 14}
              y={135}
              width="10"
              height="28"
              rx="2"
              fill={["#7398C0", "#E5B54E", "#348E87", "#DA7187"][index]}
            />
          </g>
        ))}
        <circle cx="416" cy="192" r="13" fill="#F2BA57" />
        <path d="M416 181V193L424 197" stroke="#FFFDF4" strokeWidth="3" />
      </g>
      <g data-room-furniture="sofa">
        <rect
          x="23"
          y="192"
          width="128"
          height="70"
          rx="12"
          fill={inSlot("sofa")?.color ?? "#66A69C"}
        />
        <rect x="35" y="232" width="102" height="19" rx="5" fill="#9AD0BA" />
        <path
          d="M26 223V254M146 223V254"
          stroke="#3D867E"
          strokeWidth="14"
          strokeLinecap="round"
        />
        <path d="M39 261V271M137 261V271" stroke="#605563" strokeWidth="7" />
        <rect x="43" y="201" width="30" height="29" rx="5" fill="#F3D770" />
      </g>
      <ellipse
        cx="237"
        cy="298"
        rx="105"
        ry="27"
        fill={inSlot("rug")?.color ?? "#EAD777"}
      />
      <ellipse
        cx="237"
        cy="298"
        rx="83"
        ry="19"
        fill="none"
        stroke="#FFF5C9"
        strokeWidth="3"
      />
      <g data-room-furniture="bed">
        <path d="M348 280V318M462 280V318" stroke="#8A7082" strokeWidth="7" />
        <rect
          x="346"
          y="268"
          width="120"
          height="41"
          rx="7"
          fill={inSlot("bed")?.color ?? "#7B9AC1"}
        />
        <rect x="351" y="273" width="39" height="23" rx="8" fill="#FBFAF1" />
        <path d="M396 269H465V302H396Z" fill="#B0CBE1" />
        <path d="M402 278H459M402 290H459" stroke="#83A8CC" strokeWidth="3" />
      </g>
      <g data-plant-stage={plant}>
        <path d="M328 232H359L354 261H333Z" fill="#C57E80" />
        <path
          d={`M344 233V${219 - plant * 13}`}
          stroke="#468C63"
          strokeWidth="4"
        />
        {Array.from({ length: plant + 1 }, (_, index) => (
          <g key={index} fill={inSlot("plant")?.color ?? "#5EA575"}>
            <path d={`M344 ${229 - index * 12}q-25 -1 -20 -15q20 -4 20 15`} />
            <path d={`M344 ${222 - index * 12}q25 -1 20 -15q-20 -4 -20 15`} />
          </g>
        ))}
        {plant >= 3 && (
          <circle cx="344" cy={212 - plant * 13} r="9" fill="#F5CD68" />
        )}
      </g>
      <g data-room-furniture="lamp">
        <path d="M169 202V252M155 253H184" stroke="#677480" strokeWidth="4" />
        <path
          d="M157 175H180L188 204H149Z"
          fill={inSlot("lamp")?.color ?? "#F4D071"}
        />
        {lit && (
          <ellipse
            cx="169"
            cy="214"
            rx="43"
            ry="57"
            fill="#FFE5A2"
            opacity=".22"
          />
        )}
      </g>
      {season.rain && (
        <g>
          <path d="M84 178Q106 145 129 178Z" fill="#8AA8D4" />
          <path
            d="M106 177V209Q106 218 98 213"
            fill="none"
            stroke="#62798E"
            strokeWidth="4"
          />
        </g>
      )}
      {season.festival === "diwali" && (
        <g>
          <ellipse cx="232" cy="300" rx="43" ry="16" fill="#D76892" />
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <circle
              key={index}
              cx={232 + Math.cos((index * Math.PI) / 3) * 28}
              cy={300 + Math.sin((index * Math.PI) / 3) * 10}
              r="5"
              fill="#F6D767"
            />
          ))}
          {[113, 310, 442].map((position) => (
            <g key={position}>
              <path d={`M${position - 8} 250q8 15 16 0Z`} fill="#B56F56" />
              <path
                d={`M${position} 249q-7 -8 0 -15q7 8 0 15`}
                fill="#FFC85B"
              />
            </g>
          ))}
        </g>
      )}
      {season.festival === "holi" && (
        <g opacity=".65">
          {["#EA7DA7", "#8EAAE2", "#E6CE50", "#68BC9A"].map((colour, index) => (
            <g key={colour} fill={colour}>
              <circle cx={105 + index * 83} cy={63 + (index % 2) * 45} r="13" />
              <circle cx={90 + index * 83} cy={52 + (index % 2) * 45} r="5" />
            </g>
          ))}
        </g>
      )}
      {season.festival === "navratri" && (
        <g>
          <path
            d="M94 30L148 63M148 30L94 63"
            stroke="#D26798"
            strokeWidth="8"
            strokeLinecap="round"
          />
          <path
            d="M97 32L110 40M132 53L145 61M145 32L132 40M110 53L97 61"
            stroke="#F2D067"
            strokeWidth="5"
          />
        </g>
      )}
      {season.festival === "ganpati" && (
        <g fill="#EDB17F">
          <path d="M98 108Q83 98 79 113Q75 132 95 132L121 132Q140 132 135 113Q132 99 118 108Z" />
          <circle cx="108" cy="109" r="15" />
          <path
            d="M106 113Q120 139 104 140"
            fill="none"
            stroke="#EDB17F"
            strokeWidth="10"
          />
          <path d="M97 98L108 83L119 98Z" fill="#E9C45B" />
          <rect x="81" y="143" width="54" height="7" rx="3" fill="#D27193" />
        </g>
      )}
      {season.festival && (
        <g>
          {Array.from({ length: 12 }, (_, index) => (
            <circle
              key={index}
              cx={85 + index * 29}
              cy={18 + Math.sin((index / 11) * Math.PI) * 8}
              r="4"
              fill={index % 2 ? "#E3B950" : "#D97587"}
            />
          ))}
        </g>
      )}
      {showAvatar && (
        <motion.g
          data-room-buddy
          initial={false}
          animate={{ x: position.x, y: position.y, opacity: 1 }}
          transition={{
            duration: reduced ? 0 : choice.action === "walk" ? 2 : 1.5,
            ease: "easeInOut",
          }}
        >
          <g transform="scale(.72)">
            <BuddyCharacter
              appearance={appearance}
              action={choice.action}
              reduced={reduced}
            />
          </g>
          {choice.action === "eat" && food && !photo && (
            <foreignObject x="-1" y="72" width="50" height="50">
              <FoodIcon food={food} size={44} label={food.name} />
            </foreignObject>
          )}
        </motion.g>
      )}
      {visitor && !(modelVisitor && buddy3DModelFor(visitor.buddyType)) && (
        <g data-room-visitor transform="translate(148 167) scale(.6)">
          <BuddyCharacter
            appearance={visitor}
            action="wave"
            reduced={reduced}
          />
        </g>
      )}
      {onTap && (
        <g
          role="button"
          tabIndex={0}
          aria-label={t("Play with {{name}}", { name: appearance.buddyName })}
          onClick={onTap}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              onTap();
            }
          }}
          className="buddy-tap-target"
        >
          <rect
            x={Math.max(0, position.x - 12)}
            y={Math.max(0, position.y - 12)}
            width="105"
            height="145"
            rx="8"
            fill="transparent"
          />
        </g>
      )}
    </svg>
  );
}

function rememberedEvents(userId: string): Set<string> {
  try {
    const values: unknown = JSON.parse(
      sessionStorage.getItem(`buddy-room:${userId}`) ?? "[]",
    );
    return new Set(
      Array.isArray(values)
        ? values.filter((value): value is string => typeof value === "string")
        : [],
    );
  } catch {
    return new Set();
  }
}

function subscribeMotion(listener: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}
const motionSnapshot = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function LivingBuddyRoom({ world }: { world: WorldState }) {
  useLocale();
  const location = useLocation();
  const me = useAuthStore((state) => state.me);
  const reduced = useSyncExternalStore(subscribeMotion, motionSnapshot);
  const userId = me?.user.id ?? "";
  const buddyType = me?.companion.buddyType ?? "MANGO";
  const nightAtOpen = daylightAt(new Date()) === "night";
  const modelPath = buddy3DModelFor(buddyType);
  const preview3d = preview3DRequested(import.meta.env.DEV, location.search);
  const [context, setContext] = useState<BuddyRoomContext | null>(null);
  const [choice, setChoice] = useState<LifeChoice>({
    action: nightAtOpen ? "sleep" : reduced ? "wave" : "walk",
    spot: nightAtOpen ? "bed" : "centre",
  });
  const [entryGreeting, setEntryGreeting] = useState(!nightAtOpen && !reduced);
  const [entryArrived, setEntryArrived] = useState(false);
  const greetingOpen = useRef(entryGreeting);
  const entranceWaved = useRef(false);
  const [debugAction, setDebugAction] = useState<BuddyAction | null>(null);
  const choiceBeforeDebug = useRef<LifeChoice | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [sleepyWake, setSleepyWake] = useState(false);
  const [visitor, setVisitor] = useState<BuddyAppearance | null>(null);
  const [visiting, setVisiting] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState("");
  const [visible, setVisible] = useState(!document.hidden);
  const [webgl] = useState(probeBuddyWebGL2);
  const [modelFile, setModelFile] = useState<{
    path: string;
    found: boolean;
  } | null>(null);
  const [readyModelPath, setReadyModelPath] = useState<string | null>(null);
  const [failedModelPath, setFailedModelPath] = useState<string | null>(null);
  const fileChecked = !modelPath || modelFile?.path === modelPath;
  const fileFound = Boolean(modelPath && fileChecked && modelFile?.found);
  const modelFailed = Boolean(modelPath && failedModelPath === modelPath);
  const webgl2 = shouldUseBuddy3D({
    reducedMotion: reduced,
    webgl2: webgl.available,
    softwareRenderer: webgl.softwareRenderer,
    forceSoftwarePreview: preview3d,
  });
  const modelReady = Boolean(
    modelPath && readyModelPath === modelPath && webgl2 && fileFound,
  );
  const room3DActive = modelReady && !reduced && !modelFailed;
  const debugAvailable = import.meta.env.DEV && modelReady && !reduced && !modelFailed;
  const debugPaused = debugAvailable && debugAction !== null;
  useEffect(() => {
    if (debugAvailable || debugAction === null) return;
    if (choiceBeforeDebug.current) setChoice(choiceBeforeDebug.current);
    choiceBeforeDebug.current = null;
    setDebugAction(null);
  }, [debugAvailable, debugAction]);
  const [modelDiagnostic, setModelDiagnostic] = useState("");
  const [modelLoadMs, setModelLoadMs] = useState<number | null>(null);
  const [modelCanvas, setModelCanvas] = useState<HTMLCanvasElement | null>(
    null,
  );
  const seen = useRef(rememberedEvents(userId));
  const manualUntil = useRef(0);
  const [openedAt] = useState(Date.now);
  const mounted = useRef(true);
  const photoScene = useRef<SVGSVGElement>(null);
  const liveScene = useRef<SVGSVGElement>(null);
  const [modelStarted] = useState(() => performance.now());
  const contextRef = useRef(context);
  useEffect(() => {
    if (!entryGreeting) return;
    const finishGreeting = window.setTimeout(
      () => {
        greetingOpen.current = false;
        setEntryGreeting(false);
        setChoice((current) =>
          current.spot === "centre" &&
          (current.action === "walk" || current.action === "wave")
            ? { action: "idle", spot: "centre" }
            : current,
        );
      },
      entryArrived ? 4500 : 6000,
    );
    return () => {
      window.clearTimeout(finishGreeting);
    };
  }, [entryGreeting, entryArrived]);
  const onModelArrived = useCallback((spot: RoomSpot) => {
    if (
      !mounted.current || !greetingOpen.current || entranceWaved.current ||
      !entryGreeting || reduced || modelFailed ||
      choice.action !== "walk" || spot !== "centre"
    ) return;
    entranceWaved.current = true;
    setEntryArrived(true);
    setChoice({ action: "wave", spot: "centre" });
  }, [entryGreeting, reduced, modelFailed, choice.action]);
  useEffect(() => {
    if (!modelPath) return;
    let active = true;
    void fetch(modelPath, { method: "HEAD", cache: "no-store" })
      .then((response) => {
        if (active) setModelFile({ path: modelPath, found: response.ok });
      })
      .catch(() => {
        if (active) setModelFile({ path: modelPath, found: false });
      });
    return () => {
      active = false;
    };
  }, [modelPath]);
  const onModelReady = useCallback(() => {
    setModelLoadMs(performance.now() - modelStarted);
    setReadyModelPath(modelPath);
  }, [modelPath, modelStarted]);
  const onModelCanvas = useCallback(
    (canvas: HTMLCanvasElement) => setModelCanvas(canvas),
    [],
  );
  const onModelError = useCallback(
    (failure: Error) => {
      setReadyModelPath(null);
      setFailedModelPath(modelPath);
      setModelDiagnostic(`${failure.name}: ${failure.message}`);
      setError(
        t("3D buddy is unavailable. Showing the illustrated buddy instead."),
      );
    },
    [modelPath],
  );
  useEffect(() => {
    contextRef.current = context;
  }, [context]);
  useEffect(() => {
    mounted.current = true;
    let active = true;
    const refresh = () => {
      if (!document.hidden)
        void api
          .getBuddyRoom()
          .then((value) => {
            if (active) {
              setContext(value);
              setError("");
            }
          })
          .catch(() => {
            if (active)
              setError(t("The room could not refresh. Try again shortly."));
          });
    };
    refresh();
    const focus = () => {
      setVisible(!document.hidden);
      refresh();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", focus);
    const poll = window.setInterval(refresh, 30000);
    return () => {
      active = false;
      mounted.current = false;
      window.clearInterval(poll);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", focus);
    };
  }, [world, userId]);
  useEffect(() => {
    if (!visiting && !photo) return;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setVisiting(false);
        setPhoto(null);
      }
      if (event.key === "Tab") {
        const dialog = document.querySelector<HTMLElement>(
          ".living-buddy-room [role=dialog]",
        );
        const controls =
          dialog?.querySelectorAll<HTMLElement>("button, a[href]");
        const first = controls?.[0],
          last = controls?.[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", keydown);
    return () => {
      document.removeEventListener("keydown", keydown);
      previous?.focus();
    };
  }, [visiting, photo]);
  useEffect(() => {
    if (debugPaused || (entryGreeting && !reduced)) return;
    const pending = new Set<number>();
    const tick = () => {
      if (document.hidden || Date.now() < manualUntil.current) return;
      const current = new Date();
      setNow(current);
      const room = contextRef.current;
      const events: LifeEvent[] = [
        ...(room?.meals.map((entry) => ({
          key: `meal:${entry.id}`,
          at: entry.at,
          action: "eat" as const,
        })) ?? []),
        ...(room?.water.map((entry) => ({
          key: `water:${entry.id}`,
          at: entry.at,
          action: "drink" as const,
        })) ?? []),
        ...(room?.walks.map((entry) => ({
          key: `walk:${entry.id}`,
          at: entry.at,
          action: "walk" as const,
        })) ?? []),
      ];
      let next = chooseBuddyLife({
        now: current,
        events,
        seen: seen.current,
        random: Date.now() - openedAt < 12000 ? 0 : Math.random(),
      });
      if (reduced)
        next = {
          ...next,
          action: next.action === "walk" ? "idle" : next.action,
          spot: next.action === "sleep" ? "bed" : "centre",
        };
      const settle = () => {
        if (Date.now() < manualUntil.current) return;
        if (next.eventKey) {
          seen.current.add(next.eventKey);
          try {
            sessionStorage.setItem(
              `buddy-room:${userId}`,
              JSON.stringify([...seen.current].slice(-100)),
            );
          } catch {}
        }
        setChoice(next);
      };
      if (!reduced && next.action !== "sleep") {
        setChoice({ ...next, action: "walk" });
        const timer = window.setTimeout(() => {
          pending.delete(timer);
          settle();
        }, 1600);
        pending.add(timer);
      } else settle();
      if (next.eventKey?.startsWith("walk:")) {
        const home = window.setTimeout(() => {
          pending.delete(home);
          if (Date.now() >= manualUntil.current)
            setChoice({ action: reduced ? "idle" : "walk", spot: "centre" });
        }, 4400);
        const rest = window.setTimeout(() => {
          pending.delete(rest);
          if (Date.now() >= manualUntil.current)
            setChoice({ action: "idle", spot: "centre" });
        }, 6400);
        pending.add(home);
        pending.add(rest);
      }
      setSleepyWake(false);
    };
    const entry = window.setTimeout(tick, 6000);
    const interval = window.setInterval(tick, 10000);
    return () => {
      window.clearTimeout(entry);
      window.clearInterval(interval);
      pending.forEach(window.clearTimeout);
    };
  }, [reduced, userId, openedAt, debugPaused, entryGreeting]);
  useEffect(() => {
    if (!visitor) return;
    const timer = window.setTimeout(() => setVisitor(null), 12000);
    return () => window.clearTimeout(timer);
  }, [visitor]);
  const appearance: BuddyAppearance = {
    buddyName: me?.companion.buddyName ?? "Mango ji",
    buddyType: me?.companion.buddyType ?? "MANGO",
    clothes: world.shop
      .filter(
        (item) =>
          item.equipped && ["outfit", "hat", "accessory"].includes(item.slot),
      )
      .map(({ code, slot, color }) => ({ code, slot, color })),
  };
  const food = context?.meals.find(
    (meal) => `meal:${meal.id}` === choice.eventKey,
  )?.food;
  const tap = () => {
    manualUntil.current = Date.now() + 7000;
    setSleepyWake(choice.action === "sleep");
    setChoice({
      action:
        choice.action === "sleep"
          ? "stretch"
          : (["giggle", "jump", "high-five"] as const)[
              Math.floor(Math.random() * 3)
            ],
      spot:
        choice.action === "sleep"
          ? "bed"
          : choice.spot === "door"
            ? "centre"
            : choice.spot,
    });
  };
  const capture = async () => {
    const source = room3DActive ? liveScene.current : photoScene.current;
    if (!source) return;
    setCapturing(true);
    setError("");
    let objectUrl = "";
    try {
      const clone = source.cloneNode(true) as SVGSVGElement;
      if (room3DActive) {
        Array.from(clone.children).forEach((child) => {
          if (!child.hasAttribute("data-room-visitor")) child.remove();
        });
      }
      clone
        .querySelectorAll("[data-room-buddy]")
        .forEach((buddy) => buddy.remove());
      clone.setAttribute("width", "960");
      clone.setAttribute("height", "680");
      objectUrl = URL.createObjectURL(
        new Blob([new XMLSerializer().serializeToString(clone)], {
          type: "image/svg+xml;charset=utf-8",
        }),
      );
      const image = new Image();
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = reject;
        image.src = objectUrl;
      });
      const canvas = document.createElement("canvas");
      canvas.width = 960;
      canvas.height = 680;
      const drawing = canvas.getContext("2d");
      if (!drawing) throw new Error("Canvas unavailable");
      if (room3DActive && modelCanvas)
        drawing.drawImage(modelCanvas, 0, 0, 960, 680);
      drawing.drawImage(image, 0, 0, 960, 680);
      if (mounted.current) setPhoto(canvas.toDataURL("image/png"));
    } catch {
      if (mounted.current)
        setError(t("The photo could not be saved. Please try again."));
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      if (mounted.current) setCapturing(false);
    }
  };
  const download = () => {
    if (!photo) return;
    const anchor = document.createElement("a");
    anchor.href = photo;
    anchor.download = "poshan-buddy-room.png";
    anchor.click();
  };
  const share = async () => {
    if (!photo) return;
    try {
      const file = new File(
        [await (await fetch(photo)).blob()],
        "poshan-buddy-room.png",
        { type: "image/png" },
      );
      if (navigator.canShare?.({ files: [file] }))
        await navigator.share({ files: [file], title: t("Buddy room photo") });
      else download();
    } catch (failure) {
      if (!(failure instanceof DOMException && failure.name === "AbortError"))
        download();
    }
  };
  const greeting = t("Hi, {{name}}!", {
    name: me?.profile.displayName ?? t("friend"),
  });
  const message = entryGreeting
    ? greeting
    : sleepyWake
    ? t("A cosy stretch, then back to my dreams!")
    : choice.action === "wave"
      ? greeting
      : choice.action === "eat"
        ? t("A little meal together!")
        : choice.action === "drink"
          ? t("Cheers to a little water break!")
          : choice.action === "walk"
            ? t("Off for a little stroll!")
            : choice.action === "sleep"
              ? t("Sweet dreams. Lovely to have you here.")
              : ["jump", "giggle", "high-five"].includes(choice.action)
                ? t("You make my day!")
                : t("Happy to share this little moment.");
  const fallbackReason = buddy3DFallbackReason({
    modelPath,
    fileChecked,
    fileFound,
    reducedMotion: reduced,
    webgl2: webgl.available,
    softwareRenderer: webgl.softwareRenderer,
    forceSoftwarePreview: preview3d,
    modelFailed,
  });
  const rendererStatus = modelReady
    ? t("3D active")
    : t("SVG fallback: {{reason}}", {
        reason: t(
          fallbackReason === "3D active" ? "Loading 3D model" : fallbackReason,
        ),
      });
  const modelFileLabel = !modelPath
    ? t("no")
    : !fileChecked
      ? t("checking")
      : t(fileFound ? "yes" : "no");
  return (
    <div
      className="living-buddy-room"
      data-action={choice.action}
      data-room-spot={choice.spot}
      data-motion={reduced ? "reduced" : "full"}
      data-renderer={modelReady && !reduced ? "3d" : "svg"}
      data-model-load-ms={modelReady ? modelLoadMs?.toFixed(1) : undefined}
      data-worn={
        appearance.clothes.find((item) => item.slot === "outfit")?.code ??
        "none"
      }
      data-hat={
        appearance.clothes.find((item) => item.slot === "hat")?.code ?? "none"
      }
      data-model-error={modelDiagnostic || undefined}
      data-buddy-id={buddyType}
    >
      <div className="buddy-room-stage" data-room-3d={room3DActive}>
        <RoomScene
          sceneRef={liveScene}
          appearance={appearance}
          items={world.shop}
          choice={choice}
          now={now}
          reduced={reduced || !visible}
          plant={plantStage(context?.streak ?? 0)}
          food={food}
          visitor={visitor}
          showAvatar={!modelReady || reduced || !webgl2 || !modelPath}
          modelVisitor={Boolean(modelReady && !reduced && webgl2 && modelPath)}
        />
        {webgl2 && !reduced && modelPath && fileFound && !modelFailed && (
          <Buddy3DErrorBoundary onError={onModelError}>
            <Suspense fallback={null}>
              <OrangeBuddy3D
                appearance={appearance}
                modelPath={modelPath}
                action={visible ? choice.action : "idle"}
                spot={visible ? choice.spot : "centre"}
                visitor={visitor}
                onReady={onModelReady}
                onCanvas={onModelCanvas}
                onArrived={onModelArrived}
                items={world.shop}
                now={now}
                food={!photo ? food : undefined}
              />
            </Suspense>
          </Buddy3DErrorBoundary>
        )}
        {modelReady && !reduced && webgl2 && modelPath && fileFound && !modelFailed && (
          <svg
            className="buddy-room-foreground"
            viewBox="0 0 480 340"
            aria-hidden="true"
            focusable="false"
          >
            {choice.action === "sit" && choice.spot === "sofa" && (
              // Clip the original shapes below the floor zone's top (y=245).
              <svg x="0" y="246" width="480" height="16" viewBox="0 246 480 16" overflow="hidden">
                <rect x="35" y="232" width="102" height="19" rx="5" fill="#9AD0BA" />
                <path
                  d="M146 223V254"
                  stroke="#3D867E"
                  strokeWidth="14"
                  strokeLinecap="round"
                />
              </svg>
            )}
            {choice.action === "sleep" && choice.spot === "bed" && (
              <svg x="0" y="302" width="480" height="7" viewBox="0 302 480 7" overflow="hidden">
                <rect
                  x="346"
                  y="268"
                  width="120"
                  height="41"
                  rx="7"
                  fill={world.shop.find((item) => item.slot === "bed" && item.equipped)?.color ?? "#7B9AC1"}
                />
              </svg>
            )}
          </svg>
        )}
        <button
          type="button"
          className="buddy-room-touch"
          aria-label={t("Play with {{name}}", { name: appearance.buddyName })}
          title={t("Play with {{name}}", { name: appearance.buddyName })}
          onClick={tap}
        />
        <div className="buddy-room-bubble" role="status" aria-live="polite">
          <AnimatePresence mode="wait">
            <motion.p
              key={message}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              {message}
            </motion.p>
          </AnimatePresence>
        </div>
      </div>
      <div className="buddy-room-tools">
        <button
          type="button"
          title={t("Photo mode")}
          aria-label={t("Photo mode")}
          disabled={capturing}
          onClick={() => void capture()}
        >
          <Camera size={21} />
        </button>
        <button
          type="button"
          title={t("Invite a buddy")}
          aria-label={t("Invite a buddy")}
          onClick={() => setVisiting(true)}
        >
          <UserRoundPlus size={21} />
        </button>
        {visitor && (
          <span>{t("{{name}} is visiting!", { name: visitor.buddyName })}</span>
        )}
      </div>
      {debugAvailable && (
        <div className="buddy-activity-debug" role="group" aria-label="3D activity testing">
          <p>
            {entryGreeting ? "Activity testing: waiting for entrance greeting." :
              debugAction ? `Activity testing: ${debugAction} (auto paused)` :
                "Activity testing: auto"}
          </p>
          {DEBUG_ACTIVITIES.map(({ action, label }) => (
            <button
              key={action}
              type="button"
              disabled={entryGreeting}
              aria-pressed={debugAction === action}
              onClick={() => {
                if (debugAction === null) choiceBeforeDebug.current = choice;
                setDebugAction(action);
                setSleepyWake(false);
                setChoice({
                  action,
                  spot: action === "sit" ? "sofa" : action === "sleep" ? "bed" :
                    action === "water-plant" ? "plant" : action === "read" ? "bookshelf" :
                      action === "window" ? "window" : "centre",
                });
              }}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            disabled={debugAction === null}
            onClick={() => {
              if (choiceBeforeDebug.current) setChoice(choiceBeforeDebug.current);
              choiceBeforeDebug.current = null;
              manualUntil.current = 0;
              setDebugAction(null);
            }}
          >
            Resume auto
          </button>
        </div>
      )}
      {import.meta.env.DEV && (
        <p className="buddy-3d-debug" data-testid="buddy-3d-debug">
          {t("Buddy ID: {{id}}", { id: buddyType })} ·{" "}
          {t("3D file found: {{found}}", { found: modelFileLabel })} ·{" "}
          {t("Renderer: {{name}}", { name: webgl.rendererName })} ·{" "}
          {rendererStatus}
        </p>
      )}
      {error && (
        <p role="alert" className="px-4 pb-3 text-sm">
          {error}
        </p>
      )}
      <div className="buddy-photo-source" aria-hidden="true">
        <RoomScene
          sceneRef={photoScene}
          appearance={appearance}
          items={world.shop}
          choice={{ action: "idle", spot: "centre" }}
          now={now}
          reduced
          plant={2}
          photo
        />
      </div>
      {visiting && (
        <div className="buddy-room-modal-backdrop">
          <section
            className="buddy-room-modal"
            role="dialog"
            aria-modal="true"
            aria-label={t("Invite a buddy")}
          >
            <header>
              <h2>{t("Invite a buddy")}</h2>
              <button
                autoFocus
                type="button"
                aria-label={t("Close")}
                onClick={() => setVisiting(false)}
              >
                <X size={20} />
              </button>
            </header>
            {context?.visitors.length ? (
              context.visitors.map((guest, index) => (
                <button
                  className="buddy-guest-choice"
                  key={`${guest.buddyName}:${index}`}
                  onClick={() => {
                    setVisitor(guest);
                    setVisiting(false);
                  }}
                >
                  <svg
                    width="55"
                    height="80"
                    viewBox="0 0 120 190"
                    aria-hidden="true"
                  >
                    <BuddyCharacter appearance={guest} action="wave" reduced />
                  </svg>
                  {guest.buddyName}
                </button>
              ))
            ) : (
              <a className="buddy-family-link" href="/parivaar">
                {t("Visit Parivaar")}
              </a>
            )}
          </section>
        </div>
      )}
      {photo && (
        <div className="buddy-room-modal-backdrop">
          <section
            className="buddy-room-modal"
            role="dialog"
            aria-modal="true"
            aria-label={t("Buddy room photo")}
          >
            <header>
              <h2>{t("Buddy room photo")}</h2>
              <button
                autoFocus
                type="button"
                aria-label={t("Close")}
                onClick={() => setPhoto(null)}
              >
                <X size={20} />
              </button>
            </header>
            <img src={photo} alt={t("Buddy room photo")} />
            <footer>
              <button
                type="button"
                title={t("Download")}
                aria-label={t("Download")}
                onClick={download}
              >
                <Download size={21} />
              </button>
              <button
                type="button"
                title={t("Share")}
                aria-label={t("Share")}
                onClick={() => void share()}
              >
                <Share2 size={21} />
              </button>
            </footer>
          </section>
        </div>
      )}
    </div>
  );
}
