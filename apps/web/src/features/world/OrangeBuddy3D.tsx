import { useEffect, useMemo, useRef } from "react";
import { Suspense } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrthographicCamera, useAnimations, useGLTF } from "@react-three/drei";
import {
  LoopOnce,
  LoopRepeat,
  MathUtils,
  CanvasTexture,
  SRGBColorSpace,
  type AnimationAction,
  type Group,
  type Mesh,
  type Object3D,
} from "three";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import type { BuddyAppearance } from "@poshan/shared";
import type { BuddyAction, RoomSpot } from "./buddy-life.ts";
import { buddy3DModelFor } from "./buddy-3d-support.ts";
import {
  floorExitPoint,
  isFloorWalkPoint,
  roomPointToWorld,
  roomSpotPoint,
  roomWalkRoute,
  worldPointToRoom,
  type WorldPoint,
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
function prepareAction(action: AnimationAction): void {
  action.enabled = true;
  action.clampWhenFinished = false;
  action.setLoop(LoopRepeat, Infinity);
  action.reset();
}

function SharedModel({
  appearance,
  modelPath,
  action,
  spot,
  onLoaded,
  onArrived,
  isVisitor = false,
}: {
  appearance: BuddyAppearance;
  modelPath: string;
  action: BuddyAction;
  spot: RoomSpot;
  onLoaded?: () => void;
  onArrived?: (spot: RoomSpot) => void;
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
  const { actions, mixer } = useAnimations(gltf.animations, root);
  const previous = useRef<AnimationAction | null>(null);
  const route = useRef<WorldPoint[]>([]);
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
  const target = roomPointToWorld(roomSpotPoint(spot, action));
  const initialPosition = roomPointToWorld(roomSpotPoint("centre", "idle"));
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

  useEffect(() => {
    onLoaded?.();
  }, [onLoaded]);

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
    const oneShot = isOneShot ? play(targetClip, previous.current) : null;
    if (oneShot) {
      oneShot.setLoop(LoopOnce, 1);
      oneShot.clampWhenFinished = true;
    } else if (
      action === "walk" &&
      previous.current === actions.sit &&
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
      ? worldPointToRoom([root.current.position.x, root.current.position.y])
      : roomSpotPoint("centre", "idle");
    if (previous.current === actions.sit && actions.standToSit) {
      risingFromSeat.current = true;
      const stand = actions.standToSit;
      stand.enabled = true;
      stand.reset();
      stand.setLoop(LoopOnce, 1);
      stand.time = stand.getClip().duration;
      stand.timeScale = -1;
      stand.clampWhenFinished = true;
      stand.crossFadeFrom(actions.sit, 0.22, true).play();
      previous.current = stand;
      const onFinished = (event: { action: AnimationAction }) => {
        if (event.action !== stand) return;
        mixer.removeEventListener("finished", onFinished);
        const origin = root.current
          ? worldPointToRoom([root.current.position.x, root.current.position.y])
          : current;
        const exit = floorExitPoint(origin);
        const worldExit = roomPointToWorld(exit);
        root.current?.position.set(worldExit[0], worldExit[1], 0);
        route.current = roomWalkRoute(exit, spot).map(roomPointToWorld);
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
      const worldStart = roomPointToWorld(start);
      root.current.position.set(worldStart[0], worldStart[1], 0);
    }
    route.current = roomWalkRoute(start, spot).map(roomPointToWorld);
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
    root.current.position.y = MathUtils.damp(
      root.current.position.y,
      waypoint[1],
      speed,
      delta,
    );
    if (
      action === "walk" &&
      Math.hypot(
        root.current.position.x - waypoint[0],
        root.current.position.y - waypoint[1],
      ) < 0.06 &&
      routeIndex.current < route.current.length - 1
    )
      routeIndex.current += 1;
    if (shadow.current) {
      shadow.current.position.x = root.current.position.x;
      shadow.current.position.y = root.current.position.y - 0.03;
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
        root.current.position.y - target[1],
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
        position={[initialPosition[0], initialPosition[1] - 0.03, -0.15]}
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
        position={[initialPosition[0], initialPosition[1], isVisitor ? 0.3 : 0]}
        rotation={[0, 0, 0]}
        scale={isVisitor ? 0.34 : 1.3}
      >
        <primitive object={model} />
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
        <group position={[0, -0.34, 0.57]}>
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
}: {
  appearance: BuddyAppearance;
  modelPath: string;
  action: BuddyAction;
  spot: RoomSpot;
  visitor?: BuddyAppearance | null;
  onReady: () => void;
  onCanvas: (canvas: HTMLCanvasElement) => void;
  onArrived?: (spot: RoomSpot) => void;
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
      <OrthographicCamera
        makeDefault
        left={-3.4}
        right={3.4}
        top={2.4}
        bottom={-2.4}
        near={0.1}
        far={50}
        position={[0, 0, 12]}
        zoom={1.36}
      />
      <ambientLight intensity={1.65} />
      <hemisphereLight args={["#FFF1D8", "#627062", 0.7]} />
      <directionalLight position={[-3, 5, 6]} intensity={2.2} />
      <Suspense fallback={null}>
        <SharedModel
          appearance={appearance}
          modelPath={modelPath}
          action={action}
          spot={spot}
          onLoaded={onReady}
          onArrived={onArrived}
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
