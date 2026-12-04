import { Component, Suspense, useEffect, useLayoutEffect, useMemo, type ReactNode } from "react";
import { Canvas, createPortal, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import {
  AnimationMixer, Quaternion, Vector3,
  type Group, type Material, type Mesh, type MeshStandardMaterial,
  type Object3D, type OrthographicCamera, type Skeleton, type SkinnedMesh,
} from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import type { BuddyFrame, BuddyModel } from "./buddy-models.ts";
import { responsiveViewHeight } from "./me-hero.ts";

const canvasResize = { scroll: false, offsetSize: true };

export type StageClothes = { outfit?: string; hat?: string; accessory?: string };
type StageProps = {
  model: BuddyModel;
  frame: BuddyFrame;
  elevation: number;
  clothes: StageClothes;
  active: boolean;
  onReady: () => void;
  onError: () => void;
};

class StageBoundary extends Component<{ children: ReactNode; onError: () => void }> {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}

function CameraFrame({ frame, elevation, active }: { frame: BuddyFrame; elevation: number; active: boolean }) {
  const camera = useThree((state) => state.camera);
  const width = useThree((state) => state.size.width);
  const height = useThree((state) => state.size.height);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    const ortho = camera as OrthographicCamera;
    if (!active || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return;
    ortho.zoom = height / responsiveViewHeight(frame, width, height);
    ortho.position.set(frame.target[0], frame.target[1] + 6 * Math.sin(elevation), frame.target[2] + 6 * Math.cos(elevation));
    ortho.lookAt(...frame.target);
    ortho.updateProjectionMatrix();
    invalidate();
  }, [camera, height, width, frame, elevation, active, invalidate]);
  return null;
}

function CanvasHealth({ onError }: { onError: () => void }) {
  const canvas = useThree((state) => state.gl.domElement);
  useEffect(() => {
    canvas.addEventListener("webglcontextlost", onError);
    return () => canvas.removeEventListener("webglcontextlost", onError);
  }, [canvas, onError]);
  return null;
}

function resolveAnchor(scene: Group, anchor: BuddyModel["anchors"]["headTop"]) {
  if (!anchor) return undefined;
  const node = scene.getObjectByName(anchor.node);
  if (!node) return undefined;
  return {
    node,
    position: node.worldToLocal(new Vector3(...anchor.position)),
    quaternion: node.getWorldQuaternion(new Quaternion()).invert(),
  };
}

function StaticBuddy({ model, clothes, active, onReady }: Pick<StageProps, "model" | "clothes" | "active" | "onReady">) {
  const { scene, animations } = useGLTF(model.url);
  const invalidate = useThree((state) => state.invalidate);
  const instance = useMemo(() => {
    const { pose } = model;
    const clip = pose.kind === "sample" ? animations.find((item) => item.name === pose.clip) : undefined;
    if (pose.kind === "sample" && !clip) throw new Error("Missing static buddy pose");
    const rig = clone(scene);
    if (pose.kind === "sample" && clip) {
      const mixer = new AnimationMixer(rig);
      mixer.clipAction(clip).play();
      mixer.setTime(pose.time);
      const transforms: { node: Object3D; position: Vector3; rotation: Quaternion; scale: Vector3 }[] = [];
      rig.traverse((node) => transforms.push({
        node, position: node.position.clone(), rotation: node.quaternion.clone(), scale: node.scale.clone(),
      }));
      mixer.stopAllAction();
      mixer.uncacheRoot(rig);
      // Stopping a mixer restores the original transforms. Put the sampled pose back once.
      for (const { node, position, rotation, scale } of transforms) {
        node.position.copy(position);
        node.quaternion.copy(rotation);
        node.scale.copy(scale);
      }
    }
    rig.updateMatrixWorld(true);
    const painted = new Map<Material, MeshStandardMaterial>();
    const skeletons = new Set<Skeleton>();
    rig.traverse((node) => {
      const skinned = node as SkinnedMesh;
      if (skinned.isSkinnedMesh) skeletons.add(skinned.skeleton);
      const mesh = node as Mesh;
      if (!mesh.isMesh) return;
      const paintable = (source: Material) => {
        const material = source as MeshStandardMaterial;
        if (!material.isMeshStandardMaterial || !model.recolour.outfitTop?.includes(material.name)) return source;
        let copy = painted.get(source);
        if (!copy) {
          copy = material.clone();
          painted.set(source, copy);
        }
        return copy;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(paintable) : paintable(mesh.material);
      // Bounds in the authored rest pose can cull skinned parts of the sampled pose.
      if (skinned.isSkinnedMesh) skinned.computeBoundingSphere();
    });
    return {
      rig, painted, skeletons,
      cap: resolveAnchor(rig, model.anchors.headTop),
      glasses: resolveAnchor(rig, model.anchors.face),
    };
  }, [scene, animations, model]);

  useLayoutEffect(() => {
    for (const [source, material] of instance.painted) {
      material.color.copy((source as MeshStandardMaterial).color);
      if (clothes.outfit) material.color.set(clothes.outfit);
    }
    if (active) invalidate();
  }, [instance, clothes.outfit, clothes.hat, clothes.accessory, active, invalidate]);
  useEffect(() => { onReady(); }, [instance, onReady]);
  useEffect(() => () => {
    instance.painted.forEach((material) => material.dispose());
    instance.skeletons.forEach((skeleton) => skeleton.dispose());
  }, [instance]);

  return (
    <group position={model.groundOffset} rotation={[0, model.yaw, 0]} scale={model.scale}>
      <primitive object={instance.rig} dispose={null} />
      {instance.cap && clothes.hat !== undefined && createPortal(
        <mesh position={instance.cap.position} quaternion={instance.cap.quaternion} scale={0.75}>
          <sphereGeometry args={[0.29, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={clothes.hat || "#D34463"} roughness={0.75} />
        </mesh>,
        instance.cap.node,
      )}
      {instance.glasses && clothes.accessory !== undefined && createPortal(
        <group position={instance.glasses.position} quaternion={instance.glasses.quaternion} scale={0.7}>
          {[-0.13, 0.13].map((x) => (
            <mesh key={x} position={[x, 0, 0]}>
              <boxGeometry args={[0.18, 0.1, 0.035]} />
              <meshStandardMaterial color={clothes.accessory || "#304249"} />
            </mesh>
          ))}
          <mesh>
            <boxGeometry args={[0.1, 0.025, 0.025]} />
            <meshStandardMaterial color={clothes.accessory || "#26323C"} />
          </mesh>
        </group>,
        instance.glasses.node,
      )}
    </group>
  );
}

export default function BuddyStageCanvas(props: StageProps) {
  return (
    <StageBoundary onError={props.onError}>
      <Canvas
        dpr={1}
        resize={canvasResize}
        orthographic
        camera={{ near: 0.1, far: 30 }}
        frameloop={props.active ? "demand" : "never"}
        gl={{ alpha: true, antialias: true, powerPreference: "low-power", preserveDrawingBuffer: false }}
      >
        <CanvasHealth onError={props.onError} />
        <CameraFrame frame={props.frame} elevation={props.elevation} active={props.active} />
        <ambientLight intensity={1.45} />
        <hemisphereLight intensity={0.55} />
        <directionalLight position={[-3, 5, 6]} intensity={1.7} />
        <Suspense fallback={null}>
          <StaticBuddy {...props} />
        </Suspense>
      </Canvas>
    </StageBoundary>
  );
}
