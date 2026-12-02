import { OrthographicCamera } from "@react-three/drei";
import { useCallback } from "react";
import { BoxGeometry, CapsuleGeometry, Color, CylinderGeometry, Matrix4, SphereGeometry, type InstancedMesh } from "three";
import type { WorldState } from "@poshan/shared";
import { daylightAt } from "./buddy-life.ts";
import { FURNITURE_BOUNDS, ROOM_VIEWBOX, roomPointToWorld3D } from "./buddy-room-layout.ts";

const FLOOR_BACK = 217;
const back = roomPointToWorld3D({ x: 0, y: FLOOR_BACK });
const front = roomPointToWorld3D({ x: ROOM_VIEWBOX.width, y: ROOM_VIEWBOX.height });
const width = front[0] - back[0];
const depth = front[2] - back[2];
const floorCentreZ = (back[2] + front[2]) / 2;
const cameraTilt = (28 * Math.PI) / 180;
const cameraHalfWidth = width / 2;
const cameraHalfHeight = cameraHalfWidth * ROOM_VIEWBOX.height / ROOM_VIEWBOX.width;
// Align the front floor edge just beyond the frame; the back wall fills above it.
const cameraTargetY = (cameraHalfHeight - depth / 2 * Math.sin(cameraTilt)) /
  Math.cos(cameraTilt) - 0.005;
const wallHeight = (cameraHalfHeight + cameraTargetY * Math.cos(cameraTilt) -
  depth / 2 * Math.sin(cameraTilt)) / Math.cos(cameraTilt) + 0.05;

type Point3D = [number, number, number];
type Footprint = { x: number; z: number; width: number; depth: number; height: number };

function furnitureFootprint(name: keyof typeof FURNITURE_BOUNDS): Footprint {
  const bounds = FURNITURE_BOUNDS[name];
  const rear = Math.max(FLOOR_BACK, bounds.top);
  // Tall SVG objects include their height in the drawing bounds. Give their
  // ground footprint a minimum depth instead of putting them behind the wall.
  const near = roomPointToWorld3D({ x: bounds.left, y: rear });
  const far = roomPointToWorld3D({
    x: bounds.right,
    y: Math.max(bounds.bottom, rear + (bounds.right - bounds.left) * 0.3),
  });
  return {
    x: (near[0] + far[0]) / 2,
    z: (near[2] + far[2]) / 2,
    width: far[0] - near[0],
    depth: far[2] - near[2],
    height: roomPointToWorld3D({ x: bounds.left, y: bounds.bottom })[2] -
      roomPointToWorld3D({ x: bounds.left, y: bounds.top })[2],
  };
}

const sofa = furnitureFootprint("sofa");
const bed = furnitureFootprint("bed");
const lamp = furnitureFootprint("lamp");
const plant = furnitureFootprint("plant");
const bookshelf = furnitureFootprint("bookshelf");
export const SOFA_SEAT_HEIGHT = 0.48;
export const SOFA_SEAT_CENTRE: Point3D = [sofa.x, SOFA_SEAT_HEIGHT, sofa.z + 0.06];
export const BED_MATTRESS_HEIGHT = 0.46;
export const BED_MATTRESS_CENTRE: Point3D = [bed.x, BED_MATTRESS_HEIGHT, bed.z];

function Block({ position, size, color, unlit = false }: {
  position: Point3D; size: Point3D; color: string; unlit?: boolean;
}) {
  return (
    <mesh geometry={shellBox} position={position} scale={size}>
      {unlit ? <meshBasicMaterial color={color} toneMapped={false} /> :
        <meshStandardMaterial color={color} roughness={1} toneMapped={false} />}
    </mesh>
  );
}

// Keep these imports below Block: the layout test compiles the scene prelude as text.
import { useGLTF } from "@react-three/drei";
import { Component, Suspense, useEffect, useLayoutEffect, useMemo, type ReactNode } from "react";
import { Box3, Group, MeshStandardMaterial, Vector3, type Material, type Mesh } from "three";
import { roomModels, type RoomModel } from "./room-models.ts";

for (const model of Object.values(roomModels)) {
  if (model?.enabled) useGLTF.preload(model.path);
}

class RoomModelBoundary extends Component<{ fallback: ReactNode; children: ReactNode }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function RoomModelAsset({ model, anchor, colors, lit }: {
  model: RoomModel;
  anchor: Point3D;
  colors: Readonly<Record<string, string>>;
  lit: boolean;
}) {
  const { scene } = useGLTF(model.path);
  const asset = useMemo(() => {
    const root = new Group();
    const object = scene.clone(true);
    root.add(object);
    // Use a parent transform so the exported scene orientation stays intact.
    root.position.set(...model.offset);
    root.rotation.y = model.yaw;
    root.scale.setScalar(model.scale);

    const bounds = new Box3().setFromObject(root, true);
    if (bounds.isEmpty()) return null;
    const size = bounds.getSize(new Vector3());
    const centre = bounds.getCenter(new Vector3());
    const { width, height, depth } = model.target;
    const within = (value: number, target: number) =>
      Number.isFinite(value) && Math.abs(value - target) <= target * 0.12;
    if (!within(size.x, width) || !within(size.y, height) || !within(size.z, depth) ||
      Math.abs(bounds.min.y) > 0.025 || Math.abs(centre.x) > width * 0.08 ||
      Math.abs(centre.z) > depth * 0.08) return null;

    const materials = new Map<Material, Material>();
    const cloneMaterial = (source: Material) => {
      let owned = materials.get(source);
      if (!owned) {
        owned = source.clone();
        materials.set(source, owned);
      }
      return owned;
    };
    object.traverse((node) => {
      const mesh = node as Mesh;
      if (!mesh.isMesh) return;
      mesh.material = Array.isArray(mesh.material)
        ? mesh.material.map(cloneMaterial) : cloneMaterial(mesh.material);
    });
    return { root, materials };
  }, [scene, model]);

  useLayoutEffect(() => {
    if (!asset) return;
    for (const [source, material] of asset.materials) {
      if (!(material instanceof MeshStandardMaterial) || !(source instanceof MeshStandardMaterial)) continue;
      const channel = model.materialSlots[source.name];
      const color = channel && colors[channel];
      if (color) material.color.set(color);
      if (source.name === "lamp_diffuser") {
        material.emissive.set("#FFE5A2");
        material.emissiveIntensity = lit ? 0.55 : 0.12;
      }
    }
  }, [asset, model, colors, lit]);

  useEffect(() => () => {
    // Geometries and textures are shared with useGLTF's cache.
    asset?.materials.forEach((material) => material.dispose());
  }, [asset]);

  if (!asset) throw new Error(`Unexpected bounds for room model ${model.path}`);
  return <group position={anchor}><primitive object={asset.root} dispose={null} /></group>;
}

function ModelFurniture({ modelKey, anchor, colors, lit = false, children }: {
  modelKey: string;
  anchor: Point3D;
  colors: Readonly<Record<string, string>>;
  lit?: boolean;
  children: ReactNode;
}) {
  const model = roomModels[modelKey];
  if (!model?.enabled) return children;
  return (
    <RoomModelBoundary key={model.path} fallback={children}>
      <Suspense fallback={children}>
        <RoomModelAsset model={model} anchor={anchor} colors={colors} lit={lit} />
      </Suspense>
    </RoomModelBoundary>
  );
}

function BlobShadow({ footprint }: { footprint: Footprint }) {
  return (
    <group position={[footprint.x, 0.006, footprint.z]}>
      {[1, 0.8].map((radius, index) => (
        <mesh key={radius} position={[0, index * 0.002, 0]}
          scale={[footprint.width * 0.55 * radius, 1, footprint.depth * 0.55 * radius]}>
          <primitive object={blobGeometry} attach="geometry" />
          <meshBasicMaterial color="#302422" transparent opacity={0.035}
            depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

type FurnitureSize = Pick<Footprint, "width" | "depth" | "height">;
type FurnitureProps<Colors> = { anchor: Point3D; size: FurnitureSize; colors: Colors };

const cylinder = new CylinderGeometry(1, 1, 1, 12);
const shadeGeometry = new CylinderGeometry(0.55, 1, 1, 12);
const potGeometry = new CylinderGeometry(1, 0.75, 1, 10);
const leafGeometry = new SphereGeometry(1, 8, 4);
const armCap = new CapsuleGeometry(1, 2, 4, 8);
const blobGeometry = new CylinderGeometry(1, 1, 0.002, 16);
const bookColors = ["#348E87", "#DA7187", "#E5B54E", "#7398C0"].map((color) => new Color(color));

const sideTableAnchor = roomPointToWorld3D({ x: 185, y: 293 });
const sideTableSize = { width: 0.31, depth: 0.31, height: 0.42 };
const rugAnchor = roomPointToWorld3D({ x: 258, y: 280.5 });
const rugSize = { width: 112 / 96, depth: 87 / 96, height: 0.016 };

const furniturePeriods = {
  morning: { sofa: "#83B9B2", bed: "#A6BCE0", metal: "#7C909C", plant: "#6FA689",
    shade: "#F3E7CD", lampShell: "#ADC3C5", rug: "#C9C4E7" },
  day: { sofa: "#8FC6BF", bed: "#B0C7E9", metal: "#8196A1", plant: "#78B293",
    shade: "#F8EDD7", lampShell: "#B7CDCF", rug: "#D0CBEF" },
  evening: { sofa: "#7FAEAC", bed: "#9DADD2", metal: "#758793", plant: "#689982",
    shade: "#F9DFAE", lampShell: "#A6B8C4", rug: "#BEB5DD" },
  night: { sofa: "#689096", bed: "#798AB4", metal: "#6D7897", plant: "#5D847E",
    shade: "#EED3A5", lampShell: "#8A9DB8", rug: "#8E83B7" },
};

function furnitureAnchor(footprint: Footprint): Point3D {
  return [footprint.x, 0, footprint.z];
}

// The protected surfaces are authored in world coordinates. Offset their
// group so each surface can still mount at the component's named anchor.
function surfaceOffset(anchor: Point3D, surface: Point3D, original: Point3D): Point3D {
  return [
    surface[0] - original[0] - anchor[0],
    surface[1] - original[1] - anchor[1],
    surface[2] - original[2] - anchor[2],
  ];
}

function Sofa({ anchor, size, colors, seat }: FurnitureProps<{
  body: string; arm: string; cap: string; feet: string;
}> & { seat: Point3D }) {
  const seatDepth = sofa.depth - 0.12;
  return (
    <group position={anchor}>
      {[-1, 1].flatMap((x) => [-1, 1].map((z) => (
        <Block key={`${x}:${z}`} color={colors.feet} size={[0.055, 0.16, 0.055]}
          position={[x * (size.width / 2 - 0.13), 0.08, z * (size.depth / 2 - 0.08)]} />
      )))}
      <Block color={colors.body} size={[size.width, 0.2, size.depth]} position={[0, 0.26, 0]} />
      <Block color={colors.body} size={[size.width, 0.68, 0.12]}
        position={[0, size.height - 0.34, -size.depth / 2 + 0.06]} />
      <group position={surfaceOffset(anchor, seat, SOFA_SEAT_CENTRE)}>
      <Block color="#9AD0BA" size={[sofa.width - 0.26, 0.12, seatDepth]}
        position={[SOFA_SEAT_CENTRE[0], SOFA_SEAT_HEIGHT - 0.06, SOFA_SEAT_CENTRE[2]]} />
      </group>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * (size.width / 2 - 0.065), 0, 0]}>
          <Block color={colors.arm} size={[0.13, 0.39, size.depth]} position={[0, 0.435, 0]} />
          <mesh geometry={armCap} position={[0, 0.618, 0]} rotation={[Math.PI / 2, 0, 0]}
            scale={[0.064, size.depth / 4, 0.042]}>
            <meshStandardMaterial color={colors.cap} roughness={1} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Bed({ anchor, size, colors, mattress }: FurnitureProps<{
  frame: string; feet: string;
}> & { mattress: Point3D }) {
  return (
    <group position={anchor}>
      {[-1, 1].flatMap((x) => [-1, 1].map((z) => (
        <Block key={`${x}:${z}`} color={colors.feet} size={[0.055, 0.18, 0.055]}
          position={[x * (size.width / 2 - 0.08), 0.09, z * (size.depth / 2 - 0.08)]} />
      )))}
      <Block color={colors.frame} size={[size.width, 0.14, size.depth]} position={[0, 0.25, 0]} />
      <group position={surfaceOffset(anchor, mattress, BED_MATTRESS_CENTRE)}>
      <Block color="#FBFAF1" size={[bed.width - 0.08, 0.14, bed.depth - 0.05]}
        position={[BED_MATTRESS_CENTRE[0], BED_MATTRESS_HEIGHT - 0.07, BED_MATTRESS_CENTRE[2]]} />
      </group>
      <Block color={colors.frame} size={[0.07, size.height, size.depth]}
        position={[-size.width / 2 + 0.035, size.height / 2, 0]} />
      <Block color={colors.frame} size={[0.07, 0.43, size.depth]}
        position={[size.width / 2 - 0.035, 0.215, 0]} />
    </group>
  );
}

function Lamp({ anchor, size, colors, lit }: FurnitureProps<{
  shell: string; metal: string; shade: string; diffuser: string;
}> & { lit: boolean }) {
  const height = size.height;
  return (
    <group position={anchor}>
      <mesh geometry={cylinder} position={[0, 0.03, 0]} scale={[0.15, 0.06, 0.15]}>
        <meshStandardMaterial color={colors.shell} roughness={1} toneMapped={false} />
      </mesh>
      <mesh geometry={cylinder} position={[0, height * 0.4, 0]} scale={[0.018, height * 0.74, 0.018]}>
        <meshStandardMaterial color={colors.metal} roughness={1} toneMapped={false} />
      </mesh>
      <mesh geometry={shadeGeometry} position={[0, height * 0.84, 0]} scale={[0.20, height * 0.32, 0.20]}>
        <meshStandardMaterial color={colors.shade} roughness={1} toneMapped={false} />
      </mesh>
      <mesh geometry={cylinder} position={[0, height * 0.68 - 0.004, 0]} scale={[0.17, 0.012, 0.17]}>
        <meshStandardMaterial color={colors.diffuser} emissive={lit ? colors.diffuser : "#000000"}
          emissiveIntensity={0.30} roughness={1} toneMapped={false} />
      </mesh>
    </group>
  );
}

function Plant({ anchor, size, colors }: FurnitureProps<{
  pot: string; stem: string; foliage: string;
}>) {
  return (
    <group position={anchor}>
      <mesh geometry={potGeometry} position={[0, 0.11, 0]} scale={[0.16, 0.22, 0.16]}>
        <meshStandardMaterial color={colors.pot} roughness={1} toneMapped={false} />
      </mesh>
      <mesh geometry={cylinder} position={[0, (size.height + 0.20) / 2, 0]}
        scale={[0.014, size.height - 0.20, 0.014]}>
        <meshStandardMaterial color={colors.stem} roughness={1} toneMapped={false} />
      </mesh>
      {[0, 1, 2].flatMap((level) => [-1, 1].map((side) => (
        <mesh key={`${level}:${side}`} geometry={leafGeometry}
          position={[side * 0.10, size.height - 0.33 + level * 0.12, 0]}
          rotation={[0, side * 0.3, side * 0.35]} scale={[0.13, 0.055, 0.075]}>
          <meshStandardMaterial color={colors.foliage} roughness={1} toneMapped={false} />
        </mesh>
      )))}
    </group>
  );
}

function Bookshelf({ anchor, size, colors }: FurnitureProps<{ frame: string; back: string }>) {
  const { width, depth, height } = size;
  const placeBooks = useCallback((mesh: InstancedMesh | null) => {
    if (!mesh) return;
    const matrix = new Matrix4();
    for (const row of [1, 2]) {
      bookColors.forEach((color, index) => {
        const instance = (row - 1) * bookColors.length + index;
        const bookHeight = 0.24 + (index % 2) * 0.04;
        matrix.makeScale(0.09, bookHeight, depth * 0.6);
        matrix.setPosition(-width * 0.3 + index * 0.15,
          0.06 + row * (height - 0.06) / 3 + bookHeight / 2, 0.02);
        mesh.setMatrixAt(instance, matrix);
        mesh.setColorAt(instance, color);
      });
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [width, depth, height]);

  return (
    <group position={anchor}>
      <Block color={colors.back} size={[width, height, 0.04]}
        position={[0, height / 2, -depth / 2 + 0.02]} />
      {[-1, 1].map((side) => (
        <Block key={side} color={colors.frame} size={[0.06, height, depth]}
          position={[side * (width / 2 - 0.03), height / 2, 0]} />
      ))}
      {[0, 1, 2, 3].map((row) => (
        <Block key={row} color={colors.frame} size={[width, 0.06, depth]}
          position={[0, 0.03 + row * (height - 0.06) / 3, 0]} />
      ))}
      <instancedMesh ref={placeBooks} args={[shellBox, undefined, 8]}>
        <meshStandardMaterial roughness={1} toneMapped={false} />
      </instancedMesh>
      <mesh geometry={cylinder} position={[0, 0.27, depth / 2]} rotation={[Math.PI / 2, 0, 0]}
        scale={[0.11, 0.025, 0.11]}>
        <meshBasicMaterial color="#F2BA57" toneMapped={false} />
      </mesh>
      <Block color="#FFFDF4" size={[0.013, 0.08, 0.008]}
        position={[0, 0.3, depth / 2 + 0.018]} unlit />
      <Block color="#FFFDF4" size={[0.065, 0.013, 0.008]}
        position={[0.026, 0.27, depth / 2 + 0.018]} unlit />
    </group>
  );
}

function SideTable({ anchor, size, colors }: FurnitureProps<{ top: string; legs: string; ring: string }>) {
  const topThickness = 0.055;
  const legHeight = size.height - topThickness;
  return (
    <group position={anchor}>
      <mesh geometry={cylinder} position={[0, size.height - topThickness / 2, 0]}
        scale={[size.width / 2, topThickness, size.depth / 2]}>
        <meshStandardMaterial color={colors.top} roughness={1} toneMapped={false} />
      </mesh>
      {[0, 1, 2].map((leg) => (
        <group key={leg} rotation={[0, leg * 2 * Math.PI / 3, 0]}>
          <mesh geometry={cylinder} position={[0.102, legHeight / 2 + 0.003, 0]}
            rotation={[0, 0, 0.14]} scale={[0.016, legHeight, 0.016]}>
            <meshStandardMaterial color={colors.legs} roughness={1} toneMapped={false} />
          </mesh>
        </group>
      ))}
      <mesh geometry={cylinder} position={[0, legHeight - 0.012, 0]} scale={[0.091, 0.025, 0.091]}>
        <meshStandardMaterial color={colors.ring} roughness={1} toneMapped={false} />
      </mesh>
    </group>
  );
}

function Rug({ anchor, size, colors }: FurnitureProps<{ body: string; border: string; inset: string }>) {
  return (
    <group position={anchor}>
      <Block color={colors.body} position={[0, 0.006, 0]} size={[size.width, 0.012, size.depth]} unlit />
      <Block color={colors.border} position={[0, 0.013, 0]}
        size={[size.width - 0.056, 0.002, size.depth - 0.056]} unlit />
      <Block color={colors.inset} position={[0, size.height - 0.001, 0]}
        size={[size.width - 0.085, 0.002, size.depth - 0.085]} unlit />
    </group>
  );
}

const shellPeriods = {
  morning: {
    wall: "#E4F1EB", accent: "#BFDCD9", floor: "#EADFCF", frame: "#F6F7F1",
    sky: "#B9E3EE", wood: "#D8B99A", celestial: "#FFE2A3", celestialY: -0.22,
    patch: "#FFF1CE", patchOpacity: 0.24,
    ambient: ["#FFF5E9", 1.05], hemisphere: ["#E8F5FF", "#E5D8CC", 0.45],
    directional: ["#FFF0D9", 1.45],
  },
  day: {
    wall: "#E7F3EF", accent: "#C5E1E2", floor: "#F1E7D9", frame: "#FBFBF5",
    sky: "#A9DDF2", wood: "#E1C5A8", celestial: "#FFF3B6", celestialY: 0.36,
    patch: "#FFFAEA", patchOpacity: 0.18,
    ambient: ["#FFFFFF", 1.15], hemisphere: ["#E9F7FF", "#E6DFD4", 0.50],
    directional: ["#FFF9EF", 1.65],
  },
  evening: {
    wall: "#DFE9EC", accent: "#B8C9DA", floor: "#DDCCBD", frame: "#EDEDF3",
    sky: "#CCB9DE", wood: "#CCAA91", celestial: "#FFBB9E", celestialY: -0.42,
    patch: "#FFD7CE", patchOpacity: 0.13,
    ambient: ["#FFF0EB", 0.95], hemisphere: ["#DFE7FF", "#DFC9BC", 0.42],
    directional: ["#FFDEC4", 1.20],
  },
  night: {
    wall: "#9FAED0", accent: "#8799BE", floor: "#A49DB3", frame: "#C1CBE2",
    sky: "#353F69", wood: "#A08C9C", celestial: "#FCF5C4", celestialY: 0.32,
    patch: "#FFFFFF", patchOpacity: 0,
    ambient: ["#E9EEFF", 0.80], hemisphere: ["#C7D6FF", "#B7A8C7", 0.40],
    directional: ["#DCE6FF", 0.95],
  },
} satisfies Record<ReturnType<typeof daylightAt>, {
  wall: string; accent: string; floor: string; frame: string; sky: string; wood: string;
  celestial: string; celestialY: number; patch: string; patchOpacity: number;
  ambient: [string, number]; hemisphere: [string, string, number]; directional: [string, number];
}>;

const shellBox = new BoxGeometry(1, 1, 1);
const shellOrb = new SphereGeometry(1, 12, 6);
const roomX = (x: number) => roomPointToWorld3D({ x, y: FLOOR_BACK })[0];
const doorLeft = roomX(11);
const doorRight = roomX(78);
const doorWidth = doorRight - doorLeft;
const doorHeight = 165 / 96;
const doorX = (doorLeft + doorRight) / 2;
const wallFaceZ = back[2];
const windowWidth = roomX(326) - roomX(181);
const windowHeight = 131 / 96;
const windowX = (roomX(181) + roomX(326)) / 2;
const windowY = wallHeight - 0.35 - windowHeight / 2;
const starPositions: Point3D[] = [
  [-0.53, 0.38, 0.046], [-0.22, 0.21, 0.046],
  [0.22, -0.18, 0.046], [0.58, -0.40, 0.046],
];

function ShellBox({ color, position, size, opacity }: {
  color: string; position: Point3D; size: Point3D; opacity?: number;
}) {
  return (
    <mesh geometry={shellBox} position={position} scale={size}>
      <meshBasicMaterial color={color} toneMapped={false}
        transparent={opacity !== undefined} opacity={opacity ?? 1}
        depthWrite={opacity === undefined} />
    </mesh>
  );
}

function blendShopColor(swatch: string, equipped: string | null | undefined, weight: number) {
  if (!equipped || !/^#[0-9a-f]{6}$/i.test(equipped)) return swatch;
  return new Color(swatch).lerp(new Color(equipped), weight);
}

function RoomShell({ phase, wallColor, floorColor }: {
  phase: ReturnType<typeof daylightAt>; wallColor: string | Color; floorColor: string | Color;
}) {
  const palette = shellPeriods[phase];
  const night = phase === "night";
  const celestialRadius = night ? 0.11 : 0.15;
  const trim = 0.045;
  const baseboardRuns = [[-width / 2, doorLeft - trim], [doorRight + trim, width / 2]];
  // The patch stops at room y=243, behind the walk zone (y=245 and forward).
  const patchZ = roomPointToWorld3D({ x: 254, y: 231 })[2];

  return (
    <>
      <mesh geometry={shellBox} position={[0, -0.03, floorCentreZ]} scale={[width, 0.06, depth]}>
        <meshBasicMaterial color={floorColor} toneMapped={false} />
      </mesh>
      <mesh geometry={shellBox} position={[0, wallHeight / 2, wallFaceZ - 0.04]}
        scale={[width, wallHeight, 0.08]}>
        <meshBasicMaterial color={wallColor} toneMapped={false} />
      </mesh>
      <ShellBox color={palette.accent} position={[0.33, 0.62, wallFaceZ + 0.005]}
        size={[3.56, 1.04, 0.01]} />
      {baseboardRuns.map(([left, right]) => (
        <ShellBox key={left} color={palette.wood} position={[(left + right) / 2, 0.05, wallFaceZ + 0.019]}
          size={[right - left, 0.10, 0.028]} />
      ))}
      <group position={[doorX, 0, wallFaceZ]}>
        <ShellBox color={palette.accent} position={[0, doorHeight / 2 + 0.02, 0.049]}
          size={[doorWidth, doorHeight, 0.03]} />
        {[-1, 1].map((side) => (
          <ShellBox key={side} color={palette.frame}
            position={[side * (doorWidth + trim) / 2, (doorHeight + 0.02) / 2, 0.036]}
            size={[trim, doorHeight + 0.02, 0.06]} />
        ))}
        <ShellBox color={palette.frame} position={[0, doorHeight + 0.02 + trim / 2, 0.036]}
          size={[doorWidth + trim * 2, trim, 0.06]} />
        <mesh geometry={shellOrb} position={[doorWidth * 0.3, doorHeight * 0.45, 0.09]} scale={0.035}>
          <meshStandardMaterial color="#7C909C" roughness={0.6} toneMapped={false} />
        </mesh>
      </group>
      <group position={[windowX, windowY, wallFaceZ]}>
        <ShellBox color={palette.sky} position={[0, 0, 0.02]} size={[windowWidth, windowHeight, 0.02]} />
        {[-1, 1].map((side) => (
          <group key={side}>
            <ShellBox color={palette.frame} position={[side * (windowWidth + trim) / 2, 0, 0.044]}
              size={[trim, windowHeight, 0.065]} />
            <ShellBox color={palette.frame} position={[0, side * (windowHeight + trim) / 2, 0.044]}
              size={[windowWidth + trim * 2, trim, 0.065]} />
          </group>
        ))}
        <ShellBox color={palette.frame} position={[0, 0, 0.045]} size={[0.032, windowHeight, 0.03]} />
        {[-1, 1].map((side) => (
          <ShellBox key={side} color={palette.frame} position={[side * (windowWidth + 0.032) / 4, 0, 0.045]}
            size={[(windowWidth - 0.032) / 2, 0.032, 0.03]} />
        ))}
        <ShellBox color={palette.frame} position={[0, -windowHeight / 2 - 0.054, 0.075]}
          size={[windowWidth + 0.16, 0.06, 0.15]} />
        <mesh geometry={shellOrb} position={[phase === "morning" ? -0.39 : 0.38, palette.celestialY, 0.044]}
          scale={[celestialRadius, celestialRadius, 0.01]}>
          <meshBasicMaterial color={palette.celestial} toneMapped={false} />
        </mesh>
        {night && starPositions.map(([x, y, z]) => (
          <mesh key={x} geometry={shellOrb} position={[x, y, z]} scale={0.017}>
            <meshBasicMaterial color="#F8EFDB" toneMapped={false} />
          </mesh>
        ))}
      </group>
      {palette.patchOpacity > 0 && (
        <>
          <ShellBox color={palette.patch} position={[roomX(254), 0.002, patchZ]}
            size={[1.17, 0.001, 0.25]} opacity={palette.patchOpacity * 0.55} />
          <ShellBox color={palette.patch} position={[roomX(254), 0.004, patchZ]}
            size={[0.95, 0.001, 0.19]} opacity={palette.patchOpacity} />
        </>
      )}
    </>
  );
}

export default function RoomScene3D({ items, now }: {
  items: WorldState["shop"];
  now: Date;
}) {
  const phase = daylightAt(now);
  const night = phase === "night";
  const equippedColor = (slot: string, fallback: string) =>
    items.find((item) => item.slot === slot && item.equipped)?.color ?? fallback;
  const palette = shellPeriods[phase];
  const wallColor = blendShopColor(palette.wall, equippedColor("wall", ""), night ? 0.35 : 0.65);
  const floorColor = blendShopColor(palette.floor, equippedColor("floor", ""), night ? 0.45 : 0.75);
  const furniture = furniturePeriods[phase];
  const furnitureColor = (slot: string, fallback: string) => {
    const equipped = equippedColor(slot, fallback);
    return /^#[0-9a-f]{6}$/i.test(equipped) ? equipped : fallback;
  };
  const tint = (base: string, toward: string, weight: number) =>
    `#${new Color(base).lerp(new Color(toward), weight).getHexString()}`;
  const sofaColor = furnitureColor("sofa", furniture.sofa);
  const bedColor = furnitureColor("bed", furniture.bed);
  const rugColor = furnitureColor("rug", furniture.rug);
  const foliage = furnitureColor("plant", furniture.plant);
  const lampLit = night || phase === "evening";
  const sofaAnchor = furnitureAnchor(sofa);
  const bedAnchor = furnitureAnchor(bed);
  const lampAnchor = furnitureAnchor(lamp);
  const plantAnchor = furnitureAnchor(plant);
  const bookshelfAnchor = furnitureAnchor(bookshelf);
  const rugColors = {
    body: rugColor, border: tint(rugColor, "#F8F4EE", 0.58), inset: tint(rugColor, "#F8F4EE", 0.16),
  };
  const sofaColors = {
    body: sofaColor, arm: tint(sofaColor, "#314C55", 0.22),
    cap: tint(sofaColor, "#F5F8F4", 0.16), feet: palette.wood,
  };
  const bedColors = { frame: bedColor, feet: tint(bedColor, "#35485D", 0.28) };
  const lampColors = {
    shade: furnitureColor("lamp", furniture.shade), shell: furniture.lampShell,
    metal: furniture.metal, diffuser: lampLit ? "#FFE5A2" : "#F8EBD2",
  };
  const plantColors = { pot: palette.frame, foliage, stem: tint(foliage, "#355E55", 0.28) };
  const bookshelfColors = { frame: furnitureColor("bookshelf", palette.wood), back: palette.accent };
  const tableColors = { top: palette.wood, legs: palette.wood, ring: tint(palette.wood, "#806B69", 0.20) };
  return (
    <>
      <color attach="background" args={[wallColor]} />
      <OrthographicCamera
        makeDefault
        manual
        left={-cameraHalfWidth}
        right={cameraHalfWidth}
        top={cameraHalfHeight}
        bottom={-cameraHalfHeight}
        near={0.1}
        far={50}
        position={[0, cameraTargetY + Math.sin(cameraTilt) * 12, floorCentreZ + Math.cos(cameraTilt) * 12]}
        rotation={[-cameraTilt, 0, 0]}
      />
      <ambientLight color={palette.ambient[0]} intensity={palette.ambient[1]} />
      <hemisphereLight args={palette.hemisphere} />
      <directionalLight position={[-3, 5, 6]} color={palette.directional[0]} intensity={palette.directional[1]} />
      <RoomShell phase={phase} wallColor={wallColor} floorColor={floorColor} />
      <ModelFurniture modelKey="rug" anchor={rugAnchor} colors={rugColors}>
        <Rug anchor={rugAnchor} size={rugSize} colors={rugColors} />
      </ModelFurniture>
      <BlobShadow footprint={sofa} />
      <ModelFurniture modelKey="sofa" anchor={sofaAnchor} colors={sofaColors}>
        <Sofa anchor={sofaAnchor} size={{ ...sofa, height: 0.94 }} seat={SOFA_SEAT_CENTRE} colors={sofaColors} />
      </ModelFurniture>
      <BlobShadow footprint={bed} />
      <ModelFurniture modelKey="bed" anchor={bedAnchor} colors={bedColors}>
        <Bed anchor={bedAnchor} size={{ ...bed, height: 0.68 }} mattress={BED_MATTRESS_CENTRE} colors={bedColors} />
      </ModelFurniture>
      <BlobShadow footprint={lamp} />
      <ModelFurniture modelKey="lamp" anchor={lampAnchor} colors={lampColors} lit={lampLit}>
        <Lamp anchor={lampAnchor} size={lamp} lit={lampLit} colors={lampColors} />
      </ModelFurniture>
      <BlobShadow footprint={plant} />
      <ModelFurniture modelKey="plant" anchor={plantAnchor} colors={plantColors}>
        <Plant anchor={plantAnchor} size={{ ...plant, height: 0.68 }} colors={plantColors} />
      </ModelFurniture>
      <BlobShadow footprint={bookshelf} />
      <ModelFurniture modelKey="bookshelf" anchor={bookshelfAnchor} colors={bookshelfColors}>
        <Bookshelf anchor={bookshelfAnchor} size={bookshelf} colors={bookshelfColors} />
      </ModelFurniture>
      <ModelFurniture modelKey="sideTable" anchor={sideTableAnchor} colors={tableColors}>
        <SideTable anchor={sideTableAnchor} size={sideTableSize} colors={tableColors} />
      </ModelFurniture>
    </>
  );
}
