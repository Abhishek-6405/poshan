import { OrthographicCamera } from "@react-three/drei";
import type { WorldState } from "@poshan/shared";
import { daylightAt } from "./buddy-life.ts";
import { ROOM_VIEWBOX, roomPointToWorld3D } from "./buddy-room-layout.ts";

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
const cameraTargetY = 0.85;
const cameraHalfWidth = width / 2 + 0.3;
const cameraHalfHeight = cameraHalfWidth * ROOM_VIEWBOX.height / ROOM_VIEWBOX.width;

export default function RoomScene3D({ items, now }: {
  items: WorldState["shop"];
  now: Date;
}) {
  const night = daylightAt(now) === "night";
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
      <ambientLight intensity={night ? 0.8 : 1.3} />
      <hemisphereLight args={["#FFF1D8", "#627062", 0.7]} />
      <directionalLight position={[-3, 5, 6]} intensity={night ? 1 : 1.8} />
      <mesh position={[0, -0.03, floorCentreZ]}>
        <boxGeometry args={[width, 0.06, depth]} />
        <meshStandardMaterial color={floorColor} roughness={1} />
      </mesh>
      <mesh position={[0, 1.2, back[2] - 0.04]}>
        <boxGeometry args={[width, 2.4, 0.08]} />
        <meshStandardMaterial color={wallColor} roughness={1} />
      </mesh>
      {[FLOOR_BACK, 278].map((y) => (
        <mesh key={`row-${y}`} position={[0, 0.002, roomPointToWorld3D({ x: 0, y })[2]]}>
          <boxGeometry args={[width, 0.004, 0.03]} />
          <meshBasicMaterial color={seamColor} />
        </mesh>
      ))}
      {[85, 285].map((x) => (
        <mesh key={`column-${x}`} position={[roomPointToWorld3D({ x, y: FLOOR_BACK })[0], 0.002, floorCentreZ]}>
          <boxGeometry args={[0.03, 0.004, depth]} />
          <meshBasicMaterial color={seamColor} />
        </mesh>
      ))}
      <mesh position={[rug[0], 0.008, rug[2]]} scale={[rugEdge[0] - rug[0], 1, rugEdge[2] - rug[2]]}>
        <cylinderGeometry args={[1, 1, 0.008, 40]} />
        <meshStandardMaterial color={rugColor} roughness={1} />
      </mesh>
      <mesh position={[rug[0], 0.013, rug[2]]} scale={[rugBorder[0] - rug[0], 1, rugBorder[2] - rug[2]]}>
        <cylinderGeometry args={[1, 1, 0.002, 40]} />
        <meshStandardMaterial color="#FFF5C9" roughness={1} />
      </mesh>
      <mesh position={[rug[0], 0.015, rug[2]]} scale={[rugInside[0] - rug[0], 1, rugInside[2] - rug[2]]}>
        <cylinderGeometry args={[1, 1, 0.002, 40]} />
        <meshStandardMaterial color={rugColor} roughness={1} />
      </mesh>
    </>
  );
}
