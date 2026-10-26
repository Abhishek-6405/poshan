import type { ReactNode } from "react";
import type { IndianFoodIconId } from "@poshan/shared";

function Herbs() {
  return (
    <g fill="#3E9B5F">
      <path d="m100 47 5-3 1 5zM56 54l5-2v5zM77 46l5-3 2 5zM91 58l5-2-1 5z" />
    </g>
  );
}

function Plate({ children }: { children: ReactNode }) {
  return (
    <>
      <ellipse cx="80" cy="94" rx="64" ry="9" fill="#C9C0B2" opacity=".4" />
      <ellipse cx="80" cy="71" rx="71" ry="30" fill="#D5CDC0" />
      <ellipse cx="80" cy="67" rx="69" ry="28" fill="#E9E3D8" />
      <ellipse
        cx="80"
        cy="67"
        rx="56"
        ry="21"
        fill="#F8F4EB"
        stroke="#D8CBB6"
        strokeWidth="1.5"
      />
      {children}
    </>
  );
}

function Bowl({ icon }: { icon: "misal" | "poha" | "upma" }) {
  return (
    <>
      <path
        d="M62 30C56 22 68 18 62 8M82 28C76 20 88 16 82 6M102 30C96 22 108 18 102 8"
        fill="none"
        stroke="#D8CBB6"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <ellipse cx="80" cy="102" rx="28" ry="5" fill="#C9C0B2" opacity=".55" />
      <path
        d="M18 50H142C142 82 114 100 80 100C46 100 18 82 18 50Z"
        fill="#D5CDC0"
      />
      <path
        d="M131 58c-5 19-22 32-45 37 28-1 47-17 51-37"
        fill="#BDB3A5"
        opacity=".45"
      />
      <path
        d="M29 64c4 9 10 14 18 18"
        fill="none"
        stroke="#E9E3D8"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <ellipse cx="80" cy="50" rx="62" ry="12" fill="#E9E3D8" />
      <ellipse
        cx="80"
        cy="51"
        rx="54"
        ry={icon === "misal" ? 9 : 13}
        fill={
          icon === "misal" ? "#A75B35" : icon === "poha" ? "#E3C16B" : "#E8DBB0"
        }
      />
      {icon === "misal" ? (
        <g stroke="#E5B454" strokeWidth="2.2" strokeLinecap="round">
          <path d="m47 48 15 3m5-6 8 6m9-5 13 7m7-4 12 3m-52 4 15 3" />
          <circle cx="88" cy="51" r="3" fill="#EFE5D8" stroke="#C28F9F" />
        </g>
      ) : (
        <g fill={icon === "poha" ? "#B78043" : "#8B9B5F"}>
          <ellipse cx="57" cy="46" rx="4" ry="3" />
          <ellipse cx="96" cy="53" rx="4" ry="3" />
        </g>
      )}
      <Herbs />
    </>
  );
}

export function IndianFoodArtwork({ icon }: { icon: IndianFoodIconId }) {
  if (icon === "misal" || icon === "poha" || icon === "upma")
    return <Bowl icon={icon} />;
  return (
    <Plate>
      {icon === "dosa" ? (
        <g stroke="#BF8746" strokeWidth="2">
          <path d="m28 56 92-18 17 27-92 20Z" fill="#E5BD78" />
          <ellipse
            cx="130"
            cy="53"
            rx="10"
            ry="14"
            fill="#B98244"
            transform="rotate(-30 130 53)"
          />
          <path d="m46 60 64-14m-58 21 63-14" stroke="#F5DAA4" />
        </g>
      ) : icon === "idli" ? (
        <g fill="#FFF7E1" stroke="#D8CBB6" strokeWidth="1.8">
          <ellipse cx="57" cy="64" rx="23" ry="16" />
          <ellipse cx="99" cy="67" rx="23" ry="16" />
          <ellipse cx="79" cy="45" rx="22" ry="15" />
          <path
            d="M41 68q17 11 32 1m11 3q16 10 31 0"
            fill="none"
            stroke="#E9DFC8"
          />
        </g>
      ) : icon === "vada-pav" ? (
        <g stroke="#BF8746" strokeWidth="1.8">
          <path d="M36 65h88v16H36Z" fill="#E4BA78" />
          <path d="M37 62c0-34 84-34 86 0Z" fill="#DCA464" />
          <path
            d="M48 47c12-11 39-14 60-1"
            fill="none"
            stroke="#F2CE98"
            strokeWidth="4"
          />
          <path d="m36 65 13-6 18 5 17-5 19 6 21-4v11H36Z" fill="#A66C34" />
          <path
            d="m40 69 17 3 33-4 27 3"
            fill="none"
            stroke="#3E9B5F"
            strokeWidth="3"
          />
        </g>
      ) : icon === "pav-bhaji" ? (
        <>
          <ellipse cx="62" cy="64" rx="32" ry="21" fill="#C8753F" />
          <rect x="48" y="52" width="13" height="8" rx="2" fill="#F3D58C" />
          <path
            d="M99 49q23-11 29 11v19H95V59Z"
            fill="#DCAA6A"
            stroke="#BF8746"
            strokeWidth="2"
          />
          <Herbs />
        </>
      ) : icon === "dhokla" ? (
        <>
          <g fill="#E9C457" stroke="#D0A33E" strokeWidth="1.5">
            <path d="m36 48 35-10 5 31-35 11Z" />
            <path d="m80 48 35-5 8 31-35 7Z" />
          </g>
          <path d="m38 49 32 5m13-5 30 7" stroke="#F9E19A" strokeWidth="3" />
          <g fill="#70552C">
            <circle cx="53" cy="55" r="1.4" />
            <circle cx="66" cy="62" r="1.4" />
            <circle cx="98" cy="58" r="1.4" />
          </g>
          <Herbs />
        </>
      ) : (
        <>
          <ellipse
            cx="80"
            cy="64"
            rx="52"
            ry="26"
            fill="#E4C892"
            stroke="#BF8746"
            strokeWidth="2"
          />
          <Herbs />
          <g fill="#C56E4A">
            <path d="m48 56 7-3 4 5-8 3zM95 65l9-3 3 6-8 1z" />
            <circle cx="89" cy="51" r="3" />
          </g>
        </>
      )}
    </Plate>
  );
}
