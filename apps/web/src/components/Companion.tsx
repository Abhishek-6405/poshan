import { useId } from 'react'

type CompanionMood = 'happy' | 'excited' | 'thinking' | 'proud' | 'sleepy'

type CompanionProps = {
  message?: string
  mood?: CompanionMood
  size?: number
}

/** "Mango": Poshan's original round mango-blob companion, drawn in SVG. */
export function Companion({ message, mood = 'happy', size = 112 }: CompanionProps) {
  const gradientId = `mango-body-${useId()}`
  const beaming = mood === 'excited' || mood === 'proud'
  const mouth = beaming
    ? 'M40 66 Q50 80 60 66 Z'
    : mood === 'thinking'
      ? 'M43 70 Q50 67 57 70'
      : mood === 'sleepy'
        ? 'M45 70 Q50 73 55 70'
        : 'M41 66 Q50 76 59 66'

  return (
    <div className="flex items-end gap-3">
      <svg
        className="poshan-bob shrink-0 drop-shadow-sm"
        width={size}
        height={size}
        viewBox="0 0 100 100"
        role="img"
        aria-label="Mango, your Poshan companion"
      >
        <defs>
          <radialGradient id={gradientId} cx="38%" cy="32%" r="75%">
            <stop offset="0%" stopColor="#fde68a" />
            <stop offset="55%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#f97316" />
          </radialGradient>
        </defs>
        {/* Leaf and stem */}
        <path d="M52 16 Q66 4 78 12 Q68 24 52 20 Z" fill="#34d399" />
        <path d="M50 22 Q51 16 53 13" stroke="#7c5a2b" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        {/* Body: slightly lopsided mango shape */}
        <path
          d="M50 20 C74 20 90 40 88 62 C86 84 68 94 48 92 C28 90 12 78 12 58 C12 36 28 20 50 20 Z"
          fill={`url(#${gradientId})`}
        />
        <ellipse cx="34" cy="38" rx="8" ry="5" fill="#fff7ed" opacity="0.55" />
        {/* Eyes */}
        {mood === 'sleepy' ? (
          <g stroke="#1c1917" strokeWidth="2.5" strokeLinecap="round" fill="none">
            <path d="M33 57 Q38 60 43 57" />
            <path d="M57 57 Q62 60 67 57" />
            <text x="74" y="34" fontSize="12" fill="#78716c" stroke="none" fontWeight="700">
              z
            </text>
          </g>
        ) : (
          <g className="poshan-blink">
            <ellipse cx="38" cy="56" rx="4" ry="5.5" fill="#1c1917" />
            <ellipse cx="62" cy="56" rx="4" ry="5.5" fill="#1c1917" />
            <circle cx="39.5" cy="54" r="1.4" fill="#fff" />
            <circle cx="63.5" cy="54" r="1.4" fill="#fff" />
          </g>
        )}
        {mood === 'proud' ? (
          <path d="M84 22 l2.5 5 5 2.5 -5 2.5 -2.5 5 -2.5 -5 -5 -2.5 5 -2.5 z" fill="#facc15" />
        ) : null}
        {/* Cheeks */}
        <ellipse cx="29" cy="65" rx="5" ry="3" fill="#fb7185" opacity="0.45" />
        <ellipse cx="71" cy="65" rx="5" ry="3" fill="#fb7185" opacity="0.45" />
        <path
          d={mouth}
          stroke="#1c1917"
          strokeWidth="2.5"
          strokeLinecap="round"
          fill={beaming ? '#9f1239' : 'none'}
        />
      </svg>
      {message ? (
        <div
          className="relative mb-6 rounded-3xl rounded-bl-md bg-white px-4 py-3 text-base text-stone-800 shadow-sm ring-1 ring-amber-100"
          aria-live="polite"
        >
          {message}
        </div>
      ) : null}
    </div>
  )
}
