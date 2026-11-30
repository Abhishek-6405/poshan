import { OrthographicCamera } from "@react-three/drei";
import { BoxGeometry, Color, SphereGeometry } from "three";
import type { WorldState } from "@poshan/shared";
import { daylightAt } from "./buddy-life.ts";
import { FURNITURE_BOUNDS, ROOM_VIEWBOX, roomPointToWorld3D } from "./buddy-room-layout.ts";

const FLOOR_BACK = 217;
const back = roomPointToWorld3D({ x: 0, y: FLOOR_BACK });
const front = roomPointToWorld3D({ x: ROOM_VIEWBOX.width, y: ROOM_VIEWBOX.height });
const width = front[0] - back[0];
const depth = front[2] - back[2];
const floorCentreZ = (back[2] + front[2]) / 2;
const rug = roomPointToWorld3D({ x: 237, y: 298 });
const rugEdge = roomPointToWorld3D({ x: 342, y: 325 });
const rugBorder = roomPointToWorld3D({ x: 323, y: 320 });
const rugInside = roomPointToWorld3D({ x: 320, y: 317 });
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
    <mesh position={position}>
      <boxGeometry args={size} />
      {unlit ? <meshBasicMaterial color={color} toneMapped={false} /> :
        <meshStandardMaterial color={color} roughness={1} toneMapped={false} />}
    </mesh>
  );
}

function BlobShadow({ footprint }: { footprint: Footprint }) {
  return (
    <group position={[footprint.x, 0.006, footprint.z]}>
      {[1, 0.8].map((radius, index) => (
        <mesh key={radius} position={[0, index * 0.002, 0]}
          scale={[footprint.width * 0.55 * radius, 1, footprint.depth * 0.55 * radius]}>
          <cylinderGeometry args={[1, 1, 0.002, 16]} />
          <meshBasicMaterial color="#302422" transparent opacity={0.035}
            depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

function Sofa({ color }: { color: string }) {
  const seatDepth = sofa.depth - 0.12;
  return (
    <group>
      <BlobShadow footprint={sofa} />
      {[-1, 1].flatMap((x) => [-1, 1].map((z) => (
        <Block key={`${x}:${z}`} color="#605563" size={[0.07, 0.16, 0.07]}
          position={[sofa.x + x * (sofa.width / 2 - 0.13), 0.08, sofa.z + z * (sofa.depth / 2 - 0.08)]} />
      )))}
      <Block color={color} size={[sofa.width, 0.2, sofa.depth]} position={[sofa.x, 0.26, sofa.z]} />
      <Block color={color} size={[sofa.width, 0.68, 0.12]}
        position={[sofa.x, 0.6, sofa.z - sofa.depth / 2 + 0.06]} />
      <Block color="#9AD0BA" size={[sofa.width - 0.26, 0.12, seatDepth]}
        position={[SOFA_SEAT_CENTRE[0], SOFA_SEAT_HEIGHT - 0.06, SOFA_SEAT_CENTRE[2]]} />
      {[-1, 1].map((side) => (
        <Block key={side} color="#3D867E" size={[0.13, 0.42, sofa.depth]}
          position={[sofa.x + side * (sofa.width / 2 - 0.065), 0.45, sofa.z]} />
      ))}
      <Block color="#F3D770" size={[0.28, 0.25, 0.1]}
        position={[sofa.x - sofa.width * 0.23, 0.63, SOFA_SEAT_CENTRE[2] - seatDepth / 2 + 0.07]} />
    </group>
  );
}

function Bed({ color }: { color: string }) {
  return (
    <group>
      <BlobShadow footprint={bed} />
      {[-1, 1].flatMap((x) => [-1, 1].map((z) => (
        <Block key={`${x}:${z}`} color="#8A7082" size={[0.07, 0.18, 0.07]}
          position={[bed.x + x * (bed.width / 2 - 0.08), 0.09, bed.z + z * (bed.depth / 2 - 0.08)]} />
      )))}
      <Block color={color} size={[bed.width, 0.14, bed.depth]} position={[bed.x, 0.25, bed.z]} />
      <Block color="#FBFAF1" size={[bed.width - 0.08, 0.14, bed.depth - 0.05]}
        position={[BED_MATTRESS_CENTRE[0], BED_MATTRESS_HEIGHT - 0.07, BED_MATTRESS_CENTRE[2]]} />
      <Block color={color} size={[0.07, 0.68, bed.depth]}
        position={[bed.x - bed.width / 2 + 0.035, 0.34, bed.z]} />
      <Block color={color} size={[0.07, 0.43, bed.depth]}
        position={[bed.x + bed.width / 2 - 0.035, 0.215, bed.z]} />
      <Block color="#FBFAF1" size={[bed.width * 0.23, 0.07, bed.depth * 0.72]}
        position={[bed.x - bed.width * 0.3, BED_MATTRESS_HEIGHT + 0.035, bed.z]} />
      <Block color="#B0CBE1" size={[bed.width * 0.58, 0.008, bed.depth - 0.055]}
        position={[bed.x + bed.width * 0.16, BED_MATTRESS_HEIGHT + 0.004, bed.z]} />
      {[-0.22, 0.22].map((offset) => (
        <Block key={offset} color="#83A8CC" size={[bed.width * 0.54, 0.003, 0.018]}
          position={[bed.x + bed.width * 0.16, BED_MATTRESS_HEIGHT + 0.01, bed.z + bed.depth * offset]} />
      ))}
    </group>
  );
}

function Lamp({ color, lit }: { color: string; lit: boolean }) {
  const height = lamp.height;
  return (
    <group position={[lamp.x, 0, lamp.z]}>
      <mesh position={[0, 0.03, 0]}>
        <cylinderGeometry args={[0.15, 0.17, 0.06, 12]} />
        <meshStandardMaterial color="#677480" roughness={1} toneMapped={false} />
      </mesh>
      <mesh position={[0, height * 0.4, 0]}>
        <cylinderGeometry args={[0.018, 0.018, height * 0.72, 8]} />
        <meshStandardMaterial color="#677480" roughness={1} toneMapped={false} />
      </mesh>
      <mesh position={[0, height * 0.84, 0]}>
        <cylinderGeometry args={[0.11, 0.2, height * 0.32, 12]} />
        <meshStandardMaterial color={color} emissive={lit ? "#FFE5A2" : "#000000"}
          emissiveIntensity={0.25} roughness={1} toneMapped={false} />
      </mesh>
    </group>
  );
}

function Plant({ color }: { color: string }) {
  return (
    <group position={[plant.x, 0, plant.z]}>
      <mesh position={[0, 0.115, 0]}>
        <cylinderGeometry args={[0.16, 0.12, 0.23, 10]} />
        <meshStandardMaterial color="#C57E80" roughness={1} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.44, 0]}>
        <cylinderGeometry args={[0.012, 0.016, 0.48, 6]} />
        <meshStandardMaterial color="#468C63" roughness={1} toneMapped={false} />
      </mesh>
      {[0, 1, 2].flatMap((level) => [-1, 1].map((side) => (
        <mesh key={`${level}:${side}`} position={[side * 0.1, 0.35 + level * 0.12, 0]}
          rotation={[0, side * 0.3, side * 0.35]} scale={[0.15, 0.055, 0.075]}>
          <sphereGeometry args={[1, 8, 4]} />
          <meshStandardMaterial color={color} roughness={1} toneMapped={false} />
        </mesh>
      )))}
    </group>
  );
}

function Bookshelf({ color, night }: { color: string; night: boolean }) {
  const shelfHeight = bookshelf.height;
  return (
    <group position={[bookshelf.x, 0, bookshelf.z]}>
      <Block color={night ? "#5C5367" : "#F1E9DC"}
        size={[bookshelf.width, shelfHeight, 0.04]}
        position={[0, shelfHeight / 2, -bookshelf.depth / 2 + 0.02]} />
      {[-1, 1].map((side) => (
        <Block key={side} color={color} size={[0.06, shelfHeight, bookshelf.depth]}
          position={[side * (bookshelf.width / 2 - 0.03), shelfHeight / 2, 0]} />
      ))}
      {[0, 1, 2, 3].map((row) => (
        <Block key={row} color={color} size={[bookshelf.width, 0.06, bookshelf.depth]}
          position={[0, 0.03 + row * (shelfHeight - 0.06) / 3, 0]} />
      ))}
      {[1, 2].flatMap((row) => ["#348E87", "#DA7187", "#E5B54E", "#7398C0"].map((bookColor, index) => (
        <Block key={`${row}:${index}`} color={bookColor}
          size={[0.09, 0.24 + (index % 2) * 0.04, bookshelf.depth * 0.6]}
          position={[-bookshelf.width * 0.3 + index * 0.15,
            0.06 + row * (shelfHeight - 0.06) / 3 + 0.12 + (index % 2) * 0.02, 0.02]} />
      )))}
      <mesh position={[0, 0.27, bookshelf.depth / 2]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.11, 0.11, 0.025, 12]} />
        <meshBasicMaterial color="#F2BA57" toneMapped={false} />
      </mesh>
      <Block color="#FFFDF4" size={[0.013, 0.08, 0.008]}
        position={[0, 0.3, bookshelf.depth / 2 + 0.018]} unlit />
      <Block color="#FFFDF4" size={[0.065, 0.013, 0.008]}
        position={[0.026, 0.27, bookshelf.depth / 2 + 0.018]} unlit />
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
  const rugColor = equippedColor("rug", "#EAD777");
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
      <mesh position={[rug[0], 0.008, rug[2]]} scale={[rugEdge[0] - rug[0], 1, rugEdge[2] - rug[2]]}>
        <cylinderGeometry args={[1, 1, 0.008, 40]} />
        <meshBasicMaterial color={rugColor} toneMapped={false} />
      </mesh>
      <mesh position={[rug[0], 0.013, rug[2]]} scale={[rugBorder[0] - rug[0], 1, rugBorder[2] - rug[2]]}>
        <cylinderGeometry args={[1, 1, 0.002, 40]} />
        <meshBasicMaterial color="#FFF5C9" toneMapped={false} />
      </mesh>
      <mesh position={[rug[0], 0.015, rug[2]]} scale={[rugInside[0] - rug[0], 1, rugInside[2] - rug[2]]}>
        <cylinderGeometry args={[1, 1, 0.002, 40]} />
        <meshBasicMaterial color={rugColor} toneMapped={false} />
      </mesh>
      <Sofa color={equippedColor("sofa", "#66A69C")} />
      <Bed color={equippedColor("bed", "#7B9AC1")} />
      <BlobShadow footprint={lamp} />
      <Lamp color={equippedColor("lamp", "#F4D071")} lit={night || phase === "evening"} />
      <BlobShadow footprint={plant} />
      <Plant color={equippedColor("plant", "#5EA575")} />
      <BlobShadow footprint={bookshelf} />
      <Bookshelf color={equippedColor("bookshelf", "#B68D78")} night={night} />
    </>
  );
}
