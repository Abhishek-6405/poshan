import { useEffect, useMemo, useRef } from "react";
import { Suspense } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Html, useAnimations, useGLTF } from "@react-three/drei";
import {
  LoopOnce,
  LoopRepeat,
  MathUtils,
  CanvasTexture,
  SRGBColorSpace,
  Mesh,
  SkinnedMesh,
  type AnimationAction,
  type Group,
  type Material,
  type Skeleton,
  type Object3D,
} from "three";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import type { BuddyAppearance, WorldState } from "@poshan/shared";
import { FoodIcon } from "../../components/FoodIcon.tsx";
import RoomScene3D, { BED_MATTRESS_CENTRE } from "./RoomScene3D.tsx";
import type { BuddyAction, RoomSpot } from "./buddy-life.ts";
import { buddy3DModelFor } from "./buddy-3d-support.ts";
import {
  floorExitPoint,
  isFloorWalkPoint,
  roomPointToWorld3D,
  roomSpotPoint,
  roomWalkRoute,
  worldPointToRoom,
} from "./buddy-room-layout.ts";

const CLIP_FOR_ACTION: Record<BuddyAction, string> = {
  idle: "idle",
  wave: "wave",
  walk: "walk",
  sit: "sit",
  dance: "dance",
  stretch: "idle",
  sleep: "sleep",
  eat: "eat",
  drink: "drink",
  giggle: "jump",
  jump: "jump",
  "high-five": "clap",
  "water-plant": "idle",
  read: "sit",
  window: "idle",
};
// The sleep clip rolls around an offset origin. Centre its measured envelope
// over the mattress and keep its length inside the bed without resizing idle.
const SLEEP_POSE_SCALE = 0.6;
const SLEEP_POSE_OFFSET: [number, number, number] = [
  0.07 * SLEEP_POSE_SCALE,
  0.22 * SLEEP_POSE_SCALE,
  -0.065 * SLEEP_POSE_SCALE,
];
function prepareAction(action: AnimationAction): void {
  action.enabled = true;
  action.clampWhenFinished = false;
  action.setLoop(LoopRepeat, Infinity);
  // The reverse stand-up sets timeScale -1; always restore forward playback.
  action.timeScale = 1;
  action.reset();
}

function SharedModel({
  appearance,
  modelPath,
  action,
  spot,
  onLoaded,
  onArrived,
  food,
  isVisitor = false,
}: {
  appearance: BuddyAppearance;
  modelPath: string;
  action: BuddyAction;
  spot: RoomSpot;
  onLoaded?: () => void;
  onArrived?: (spot: RoomSpot) => void;
  food?: { name: string; iconId: string | null };
  isVisitor?: boolean;
}) {
  const root = useRef<Group>(null);
  const shadow = useRef<Mesh>(null);
  const gltf = useGLTF(modelPath);
  const outfitColor = appearance.clothes.find(
    (item) => item.slot === "outfit",
  )?.color;
  const model = useMemo(() => {
    const clone = SkeletonUtils.clone(gltf.scene);
    clone.traverse((object: Object3D) => {
      if (!(object as Object3D & { isMesh?: boolean }).isMesh) return;
      const mesh = object as Object3D & {
        material: import("three").Material | import("three").Material[];
        castShadow: boolean;
        receiveShadow: boolean;
      };
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const materials = Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material];
      const painted = materials.map((material) => {
        const copy = material.clone();
        if (
          outfitColor &&
          /Hoodie_(Fleece|Rib)/i.test(copy.name) &&
          "color" in copy
        ) {
          (copy as import("three").MeshStandardMaterial).color.set(outfitColor);
          copy.needsUpdate = true;
        }
        return copy;
      });
      mesh.material = Array.isArray(mesh.material) ? painted : painted[0];
    });
    return clone;
  }, [gltf.scene, outfitColor]);
  useEffect(() => {
    const materials = new Set<Material>();
    const skeletons = new Set<Skeleton>();
    model.traverse((object) => {
      if (object instanceof Mesh) {
        const meshMaterials = Array.isArray(object.material) ? object.material : [object.material];
        meshMaterials.forEach((material) => materials.add(material));
      }
      if (object instanceof SkinnedMesh) skeletons.add(object.skeleton);
    });
    return () => {
      materials.forEach((material) => material.dispose());
      skeletons.forEach((skeleton) => skeleton.dispose());
    };
  }, [model]);
  const animations = useMemo(() => gltf.animations.map((clip) => {
    if (clip.name !== "eat" && clip.name !== "sleep") return clip;
    const inPlace = clip.clone();
    const hips = inPlace.tracks.find((track) => track.name === "mixamorigHips.position");
    if (hips) {
      // This rig rotates local X/Y into world X/Z. Preserve vertical animation
      // and joint motion while removing the clips' baked travel across the room.
      for (let index = 0; index < hips.values.length; index += 3) {
        hips.values[index] = hips.values[0];
        hips.values[index + 1] = hips.values[1];
      }
    }
    return inPlace;
  }), [gltf.animations]);
  const { actions, mixer } = useAnimations(animations, root);
  const previous = useRef<AnimationAction | null>(null);
  const route = useRef<[number, number, number][]>([]);
  const routeIndex = useRef(0);
  const risingFromSeat = useRef(false);
  const arrivalCallback = useRef(onArrived);
  const arrivalReported = useRef(false);
  const arrivalMounted = useRef(false);
  useEffect(() => {
    arrivalCallback.current = onArrived;
  });
  useEffect(() => {
    arrivalMounted.current = true;
    return () => {
      arrivalMounted.current = false;
    };
  }, []);
  useEffect(() => {
    arrivalReported.current = false;
  }, [action, spot]);
  const sleeping = !isVisitor && action === "sleep" && spot === "bed";
  const wasSleeping = useRef(false);
  const target = sleeping ? BED_MATTRESS_CENTRE : roomPointToWorld3D(roomSpotPoint(spot, action));
  // The main buddy enters at the door and walks in; visitors appear at centre.
  const initialPosition = roomPointToWorld3D(
    roomSpotPoint(isVisitor ? "centre" : "door", "idle"),
  );
  const shadowTexture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext("2d");
    if (context) {
      const gradient = context.createRadialGradient(32, 32, 2, 32, 32, 31);
      gradient.addColorStop(0, "rgba(48, 36, 34, 0.3)");
      gradient.addColorStop(0.55, "rgba(48, 36, 34, 0.13)");
      gradient.addColorStop(1, "rgba(48, 36, 34, 0)");
      context.fillStyle = gradient;
      context.fillRect(0, 0, 64, 64);
    }
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return texture;
  }, []);
  useEffect(() => () => shadowTexture.dispose(), [shadowTexture]);

  useEffect(() => {
    onLoaded?.();
  }, [onLoaded]);

  useEffect(() => {
    if (!root.current) return;
    // Leaving the sofa plays the stand-up first; its finished handler places
    // the buddy on the mattress, so skip the immediate teleport here.
    const exitingSofa =
      previous.current === actions.sit && Boolean(actions.standToSit);
    if (sleeping) {
      if (!exitingSofa) root.current.position.set(...BED_MATTRESS_CENTRE);
    } else if (wasSleeping.current) {
      const exit = floorExitPoint(worldPointToRoom([
        root.current.position.x, -root.current.position.z,
      ]));
      const floor = roomPointToWorld3D(exit);
      root.current.position.set(floor[0], 0.025, floor[2]);
    }
    wasSleeping.current = sleeping;
  }, [sleeping]);

  useEffect(() => {
    const play = (clipName: string, from?: AnimationAction | null) => {
      const next = actions[clipName];
      if (!next) return null;
      prepareAction(next);
      if (from && from !== next) next.crossFadeFrom(from, 0.28, true);
      next.fadeIn(from ? 0.28 : 0.12).play();
      previous.current = next;
      return next;
    };
    const isOneShot =
      action === "wave" ||
      action === "jump" ||
      action === "giggle" ||
      action === "high-five";
    const targetClip = CLIP_FOR_ACTION[action];
    // A stand-up already in progress (e.g. the room's settle timer changed
    // the action mid-clip) must finish before anything else plays.
    const midStand = Boolean(
      actions.standToSit &&
        previous.current === actions.standToSit &&
        actions.standToSit.timeScale < 0 &&
        actions.standToSit.isRunning(),
    );
    // Any exit from the sofa must stand up before the next activity plays.
    const exitingSit =
      action !== "sit" &&
      previous.current === actions.sit &&
      Boolean(actions.standToSit);
    const oneShot =
      isOneShot && !exitingSit && !midStand
        ? play(targetClip, previous.current)
        : null;
    if (oneShot) {
      oneShot.setLoop(LoopOnce, 1);
      oneShot.clampWhenFinished = true;
    } else if (
      action === "walk" &&
      (previous.current === actions.sit || midStand) &&
      actions.standToSit
    ) {
      return undefined;
    } else if (
      action === "sit" &&
      previous.current !== actions.sit &&
      actions.standToSit
    ) {
      const transition = play("standToSit", previous.current);
      if (transition) {
        transition.setLoop(LoopOnce, 1);
        transition.clampWhenFinished = true;
        const onFinished = (event: { action: AnimationAction }) => {
          if (event.action !== transition) return;
          mixer.removeEventListener("finished", onFinished);
          play("sit", transition);
        };
        mixer.addEventListener("finished", onFinished);
        return () => mixer.removeEventListener("finished", onFinished);
      }
    } else if ((exitingSit || midStand) && actions.standToSit) {
      // Stand up from the sofa, land on a valid spot, then start the
      // deferred activity. The sit -> walk case is handled above. A stand-up
      // already in progress keeps playing to its end instead of restarting.
      const stand = actions.standToSit;
      risingFromSeat.current = true;
      if (!midStand) {
        stand.enabled = true;
        stand.reset();
        stand.setLoop(LoopOnce, 1);
        stand.time = stand.getClip().duration;
        stand.timeScale = -1;
        stand.clampWhenFinished = true;
        if (actions.sit) stand.crossFadeFrom(actions.sit, 0.22, true);
        stand.play();
        previous.current = stand;
      }
      let followUp: AnimationAction | null = null;
      const onStood = (event: { action: AnimationAction }) => {
        if (followUp && event.action === followUp) {
          mixer.removeEventListener("finished", onStood);
          play("idle", followUp);
          return;
        }
        if (event.action !== stand) return;
        risingFromSeat.current = false;
        if (root.current) {
          if (sleeping) {
            root.current.position.set(...BED_MATTRESS_CENTRE);
          } else {
            const exit = floorExitPoint(worldPointToRoom([
              root.current.position.x, -root.current.position.z,
            ]));
            const floor = roomPointToWorld3D(exit);
            root.current.position.set(floor[0], 0.025, floor[2]);
          }
        }
        const settled = play(targetClip, stand);
        if (settled && isOneShot) {
          settled.setLoop(LoopOnce, 1);
          settled.clampWhenFinished = true;
          followUp = settled;
        } else {
          mixer.removeEventListener("finished", onStood);
        }
      };
      mixer.addEventListener("finished", onStood);
      return () => {
        mixer.removeEventListener("finished", onStood);
        risingFromSeat.current = false;
      };
    } else {
      play(targetClip, previous.current);
    }
    if (oneShot) {
      const onFinished = (event: { action: AnimationAction }) => {
        if (event.action !== oneShot) return;
        mixer.removeEventListener("finished", onFinished);
        play("idle", oneShot);
      };
      mixer.addEventListener("finished", onFinished);
      return () => mixer.removeEventListener("finished", onFinished);
    }
    return undefined;
  }, [action, actions, mixer]);

  useEffect(() => {
    routeIndex.current = 0;
    if (action !== "walk") {
      route.current = [];
      return;
    }
    const current = root.current
      ? worldPointToRoom([root.current.position.x, -root.current.position.z])
      : roomSpotPoint("centre", "idle");
    // A walk requested mid-stand-up waits for the clip instead of teleporting.
    const midStand = Boolean(
      actions.standToSit &&
        previous.current === actions.standToSit &&
        actions.standToSit.timeScale < 0 &&
        actions.standToSit.isRunning(),
    );
    if ((previous.current === actions.sit || midStand) && actions.standToSit) {
      risingFromSeat.current = true;
      const stand = actions.standToSit;
      if (!midStand) {
        stand.enabled = true;
        stand.reset();
        stand.setLoop(LoopOnce, 1);
        stand.time = stand.getClip().duration;
        stand.timeScale = -1;
        stand.clampWhenFinished = true;
        stand.crossFadeFrom(actions.sit!, 0.22, true).play();
        previous.current = stand;
      }
      const onFinished = (event: { action: AnimationAction }) => {
        if (event.action !== stand) return;
        mixer.removeEventListener("finished", onFinished);
        const origin = root.current
          ? worldPointToRoom([root.current.position.x, -root.current.position.z])
          : current;
        const exit = floorExitPoint(origin);
        const worldExit = roomPointToWorld3D(exit);
        root.current?.position.set(worldExit[0], 0.025, worldExit[2]);
        route.current = roomWalkRoute(exit, spot).map(roomPointToWorld3D);
        routeIndex.current = 0;
        risingFromSeat.current = false;
        const walk = actions.walk;
        if (walk) {
          prepareAction(walk);
          walk.crossFadeFrom(stand, 0.25, true).play();
          previous.current = walk;
        }
      };
      mixer.addEventListener("finished", onFinished);
      return () => {
        mixer.removeEventListener("finished", onFinished);
        risingFromSeat.current = false;
      };
    }
    const start = isFloorWalkPoint(current) ? current : floorExitPoint(current);
    if (!isFloorWalkPoint(current) && root.current) {
      const worldStart = roomPointToWorld3D(start);
      root.current.position.set(worldStart[0], 0.025, worldStart[2]);
    }
    route.current = roomWalkRoute(start, spot).map(roomPointToWorld3D);
  }, [action, actions, mixer, spot]);

  useFrame((_, delta) => {
    if (!root.current) return;
    if (risingFromSeat.current) return;
    const speed = action === "walk" ? 4.5 : 2.2;
    const waypoint =
      action === "walk" && route.current.length
        ? route.current[Math.min(routeIndex.current, route.current.length - 1)]
        : target;
    root.current.position.x = MathUtils.damp(
      root.current.position.x,
      waypoint[0],
      speed,
      delta,
    );
    root.current.position.z = MathUtils.damp(
      root.current.position.z,
      waypoint[2],
      speed,
      delta,
    );
    if (
      action === "walk" &&
      Math.hypot(
        root.current.position.x - waypoint[0],
        root.current.position.z - waypoint[2],
      ) < 0.06 &&
      routeIndex.current < route.current.length - 1
    )
      routeIndex.current += 1;
    if (shadow.current) {
      shadow.current.position.x = root.current.position.x;
      shadow.current.position.z = root.current.position.z;
      const material = shadow.current.material as import("three").MeshBasicMaterial;
      material.opacity = action === "jump" || action === "giggle" ? 0.07 : 0.22;
    }
    const scale = isVisitor ? 0.34 : 1.3;
    root.current.scale.setScalar(scale);
    if (
      arrivalMounted.current &&
      !isVisitor &&
      action === "walk" &&
      !arrivalReported.current &&
      route.current.length > 0 &&
      routeIndex.current === route.current.length - 1 &&
      Math.hypot(
        root.current.position.x - target[0],
        root.current.position.z - target[2],
      ) < 0.06
    ) {
      arrivalReported.current = true;
      arrivalCallback.current?.(spot);
    }
  });

  const hat = appearance.clothes.some((item) => item.slot === "hat");
  const glasses = appearance.clothes.some((item) => item.slot === "accessory");
  const hatColor =
    appearance.clothes.find((item) => item.slot === "hat")?.color ?? "#D34463";
  const glassesColor =
    appearance.clothes.find((item) => item.slot === "accessory")?.color ??
    "#304249";
  return (
    <group>
      <mesh
        ref={shadow}
        position={[initialPosition[0], 0.02, initialPosition[2]]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[0.72, 0.26, 1]}
        renderOrder={1}
      >
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={shadowTexture}
          transparent
          opacity={action === "jump" || action === "giggle" ? 0.07 : 0.22}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <group
        ref={root}
        position={[initialPosition[0], 0.025, initialPosition[2]]}
        rotation={[0, 0, 0]}
        scale={isVisitor ? 0.34 : 1.3}
      >
        <group position={sleeping ? SLEEP_POSE_OFFSET : [0, 0, 0]}
          scale={sleeping ? SLEEP_POSE_SCALE : 1}>
        <primitive object={model} />
      {action === "eat" && food && (
        <Html position={[0, 0.6, 0.3]} center style={{ pointerEvents: "none" }}>
          <span className="buddy-food-plate">
            <FoodIcon food={food} size={36} label={food.name} />
          </span>
        </Html>
      )}
      {hat && (
        <mesh position={[0, 0, 1.37]} castShadow>
          <sphereGeometry
            args={[0.29, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]}
          />
          <meshStandardMaterial color={hatColor} roughness={0.75} />
        </mesh>
      )}
      {glasses && (
        <group position={[0, -0.22, 1.16]}>
          <mesh position={[-0.13, 0, 0]}>
            <boxGeometry args={[0.18, 0.035, 0.1]} />
            <meshStandardMaterial color={glassesColor} />
          </mesh>
          <mesh position={[0.13, 0, 0]}>
            <boxGeometry args={[0.18, 0.035, 0.1]} />
            <meshStandardMaterial color={glassesColor} />
          </mesh>
          <mesh>
            <boxGeometry args={[0.1, 0.025, 0.025]} />
            <meshStandardMaterial color="#26323C" />
          </mesh>
        </group>
      )}
      {action === "eat" && (
        <group position={[0, 0.55, 0.25]}>
          <mesh>
            <cylinderGeometry args={[0.23, 0.18, 0.035, 32]} />
            <meshStandardMaterial color="#FFF9E8" roughness={0.28} />
          </mesh>
          <mesh position={[0, 0.021, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.18, 0.012, 8, 32]} />
            <meshStandardMaterial color="#CD6D79" />
          </mesh>
        </group>
      )}
        </group>
      </group>
    </group>
  );
}

export default function OrangeBuddy3D({
  appearance,
  modelPath,
  action,
  spot,
  visitor,
  onReady,
  onCanvas,
  onArrived,
  items,
  now,
  food,
}: {
  appearance: BuddyAppearance;
  modelPath: string;
  action: BuddyAction;
  spot: RoomSpot;
  visitor?: BuddyAppearance | null;
  onReady: () => void;
  onCanvas: (canvas: HTMLCanvasElement) => void;
  onArrived?: (spot: RoomSpot) => void;
  items: WorldState["shop"];
  now: Date;
  food?: { name: string; iconId: string | null };
}) {
  return (
    <Canvas
      className="buddy-3d-canvas"
      dpr={1}
      gl={{
        alpha: true,
        antialias: true,
        powerPreference: "low-power",
        preserveDrawingBuffer: true,
      }}
      onCreated={({ gl }) => onCanvas(gl.domElement)}
    >
      <RoomScene3D items={items} now={now} />
      <Suspense fallback={null}>
        <SharedModel
          appearance={appearance}
          modelPath={modelPath}
          action={action}
          spot={spot}
          onLoaded={onReady}
          onArrived={onArrived}
          food={food}
        />
        {visitor && buddy3DModelFor(visitor.buddyType) && (
          <SharedModel
            appearance={visitor}
            modelPath={buddy3DModelFor(visitor.buddyType)!}
            action="wave"
            spot="sofa"
            isVisitor
          />
        )}
      </Suspense>
    </Canvas>
  );
}
