import { OrthographicCamera } from "@react-three/drei";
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

function WindowAndDoor({ phase }: { phase: ReturnType<typeof daylightAt> }) {
  const night = phase === "night";
  const windowLeft = roomPointToWorld3D({ x: 181, y: 27 });
  const windowRight = roomPointToWorld3D({ x: 326, y: 158 });
  const windowWidth = windowRight[0] - windowLeft[0];
  const windowHeight = windowRight[2] - windowLeft[2];
  const windowX = (windowLeft[0] + windowRight[0]) / 2;
  const windowY = wallHeight - 0.35 - windowHeight / 2;
  const doorLeft = roomPointToWorld3D({ x: 11, y: 46 });
  const doorRight = roomPointToWorld3D({ x: 78, y: 211 });
  const doorWidth = doorRight[0] - doorLeft[0];
  const doorHeight = doorRight[2] - doorLeft[2];
  const doorX = (doorLeft[0] + doorRight[0]) / 2;
  const wallZ = back[2] + 0.015;
  return (
    <group>
      <Block color="#FEFEF6" size={[windowWidth + 0.09, windowHeight + 0.09, 0.04]}
        position={[windowX, windowY, wallZ]} unlit />
      <Block color={night ? "#343E68" : phase === "evening" ? "#F1BCC7" : "#B5E5EF"}
        size={[windowWidth, windowHeight, 0.025]} position={[windowX, windowY, wallZ + 0.03]} unlit />
      <Block color="#FEFEF6" size={[0.04, windowHeight, 0.025]}
        position={[windowX, windowY, wallZ + 0.055]} unlit />
      <Block color="#FEFEF6" size={[windowWidth, 0.04, 0.025]}
        position={[windowX, windowY, wallZ + 0.055]} unlit />
      {[-1, 1].map((side) => (
        <Block key={side} color={night ? "#9E8FAA" : "#EFA3B6"}
          size={[0.1, windowHeight + 0.16, 0.07]}
          position={[windowX + side * (windowWidth / 2 + 0.08), windowY, wallZ + 0.06]} unlit />
      ))}
      <Block color={night ? "#9E8FAA" : "#EFA3B6"} size={[windowWidth + 0.35, 0.08, 0.07]}
        position={[windowX, windowY + windowHeight / 2 + 0.12, wallZ + 0.06]} unlit />
      <mesh position={[windowX + windowWidth * 0.3, windowY + windowHeight * 0.25, wallZ + 0.055]}>
        <sphereGeometry args={[night ? 0.11 : 0.16, 12, 6]} />
        <meshBasicMaterial color={night ? "#FCF5C4" : "#FFE18B"} toneMapped={false} />
      </mesh>
      <Block color="#FAFCF4" size={[doorWidth + 0.08, doorHeight + 0.04, 0.04]}
        position={[doorX, doorHeight / 2 + 0.02, wallZ]} unlit />
      <Block color={night ? "#5C647C" : "#94BCAF"} size={[doorWidth, doorHeight, 0.03]}
        position={[doorX, doorHeight / 2 + 0.02, wallZ + 0.035]} unlit />
      <mesh position={[doorX + doorWidth * 0.3, doorHeight * 0.45, wallZ + 0.075]}>
        <sphereGeometry args={[0.035, 8, 6]} />
        <meshStandardMaterial color="#E5B54E" roughness={0.6} toneMapped={false} />
      </mesh>
    </group>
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
  const wallColor = night ? "#444A68" : equippedColor("wall", "#E6F3EE");
  const floorColor = night ? "#67617C" : equippedColor("floor", "#EBCDD1");
  const seamColor = night ? "#7F7690" : "#D8ADB7";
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
      <ambientLight color="#FFFFFF" intensity={night ? 0.8 : 1.3} />
      <hemisphereLight args={["#FFFFFF", "#FFFFFF", 0.45]} />
      <directionalLight position={[-3, 5, 6]} intensity={night ? 1 : 1.8} />
      <mesh position={[0, -0.03, floorCentreZ]}>
        <boxGeometry args={[width, 0.06, depth]} />
        <meshBasicMaterial color={floorColor} toneMapped={false} />
      </mesh>
      <mesh position={[0, wallHeight / 2, back[2] - 0.04]}>
        <boxGeometry args={[width, wallHeight, 0.08]} />
        <meshBasicMaterial color={wallColor} toneMapped={false} />
      </mesh>
      {[FLOOR_BACK, 278].map((y) => (
        <mesh key={`row-${y}`} position={[0, 0.002, roomPointToWorld3D({ x: 0, y })[2]]}>
          <boxGeometry args={[width, 0.004, 0.03]} />
          <meshBasicMaterial color={seamColor} toneMapped={false} />
        </mesh>
      ))}
      {[85, 285].map((x) => (
        <mesh key={`column-${x}`} position={[roomPointToWorld3D({ x, y: FLOOR_BACK })[0], 0.002, floorCentreZ]}>
          <boxGeometry args={[0.03, 0.004, depth]} />
          <meshBasicMaterial color={seamColor} toneMapped={false} />
        </mesh>
      ))}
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
      <WindowAndDoor phase={phase} />
    </>
  );
}
