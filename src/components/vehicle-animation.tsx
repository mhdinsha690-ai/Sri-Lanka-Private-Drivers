// Animated vehicle for the guest tracking page. animation_key comes from vehicle_types.

const BODY: Record<string, { w: number; h: number; path: string; windows: string }> = {
  car: {
    w: 120,
    h: 44,
    path: 'M8 30 Q8 22 18 21 L34 20 L48 8 Q52 5 58 5 L82 5 Q88 5 92 10 L102 20 L110 22 Q118 24 118 31 L118 34 L8 34 Z',
    windows: 'M50 10 L58 9 L72 9 L72 20 L40 20 Z M76 9 L86 9 Q89 9 91 12 L97 20 L76 20 Z',
  },
  suv: {
    w: 124,
    h: 48,
    path: 'M8 34 L8 22 Q8 17 14 16 L30 15 L40 5 Q42 3 46 3 L98 3 Q104 3 106 8 L112 18 Q120 20 120 28 L120 38 L8 38 Z',
    windows: 'M44 7 L64 7 L64 17 L34 17 Z M68 7 L90 7 L90 17 L68 17 Z M94 7 L101 7 L106 17 L94 17 Z',
  },
  minivan: {
    w: 128,
    h: 52,
    path: 'M8 38 L8 14 Q8 4 18 4 L100 4 Q108 4 112 10 L122 26 Q124 30 124 34 L124 42 L8 42 Z',
    windows: 'M16 9 L40 9 L40 22 L16 22 Z M44 9 L70 9 L70 22 L44 22 Z M74 9 L98 9 Q103 9 106 13 L112 22 L74 22 Z',
  },
  van: {
    w: 136,
    h: 54,
    path: 'M6 40 L6 8 Q6 3 12 3 L108 3 Q116 3 120 9 L130 26 Q132 30 132 34 L132 44 L6 44 Z',
    windows: 'M12 8 L36 8 L36 22 L12 22 Z M40 8 L64 8 L64 22 L40 22 Z M68 8 L92 8 L92 22 L68 22 Z M96 8 L108 8 Q113 8 116 12 L122 22 L96 22 Z',
  },
  minibus: {
    w: 150,
    h: 58,
    path: 'M6 44 L6 8 Q6 2 12 2 L130 2 Q138 2 141 10 L146 30 L146 48 L6 48 Z',
    windows: 'M12 8 L32 8 L32 24 L12 24 Z M36 8 L56 8 L56 24 L36 24 Z M60 8 L80 8 L80 24 L60 24 Z M84 8 L104 8 L104 24 L84 24 Z M108 8 L128 8 L128 24 L108 24 Z M131 8 L136 8 L141 24 L131 24 Z',
  },
  bus: {
    w: 168,
    h: 62,
    path: 'M6 48 L6 6 Q6 2 10 2 L156 2 Q162 2 163 8 L164 52 L6 52 Z',
    windows: 'M12 8 L32 8 L32 26 L12 26 Z M36 8 L56 8 L56 26 L36 26 Z M60 8 L80 8 L80 26 L60 26 Z M84 8 L104 8 L104 26 L84 26 Z M108 8 L128 8 L128 26 L108 26 Z M132 8 L158 8 L158 30 L132 30 Z',
  },
}

export function VehicleAnimation({ animationKey, label }: { animationKey?: string | null; label?: string }) {
  const v = BODY[animationKey ?? 'car'] ?? BODY.car!
  const wheelY = v.h - 6
  return (
    <div className="relative h-28 w-full overflow-hidden rounded-xl bg-gradient-to-b from-gold-light/60 to-white ring-1 ring-gold/30" aria-label={label ?? 'Vehicle'}>
      {/* palm trees and hills */}
      <svg className="absolute inset-x-0 bottom-6 h-16 w-full" viewBox="0 0 400 60" preserveAspectRatio="none" aria-hidden>
        <path d="M0 60 Q60 20 120 40 T240 35 T400 40 L400 60 Z" fill="#0B1F3A" opacity="0.06" />
        <path d="M0 60 Q80 35 160 48 T320 45 T400 50 L400 60 Z" fill="#C9A227" opacity="0.12" />
      </svg>
      {/* road */}
      <svg className="absolute inset-x-0 bottom-0 h-7 w-full" viewBox="0 0 400 28" preserveAspectRatio="none" aria-hidden>
        <rect width="400" height="28" fill="#0B1F3A" />
        <line x1="0" y1="14" x2="400" y2="14" stroke="#C9A227" strokeWidth="2" strokeDasharray="20 20" className="ea-road" />
      </svg>
      <div className="ea-drive absolute bottom-5 left-0">
        <svg width={v.w} height={v.h + 4} viewBox={`0 0 ${v.w} ${v.h + 4}`} className="ea-bounce" aria-hidden>
          <path d={v.path} fill="#FFFFFF" stroke="#0B1F3A" strokeWidth="2.5" strokeLinejoin="round" />
          <path d={v.windows} fill="#16345C" opacity="0.85" />
          <rect x="6" y={v.h - 18} width={v.w - 12} height="3" fill="#C9A227" />
          {[0.2, 0.78].map((f) => (
            <g key={f}>
              <circle cx={v.w * f} cy={wheelY} r="8" fill="#0B1F3A" />
              <circle cx={v.w * f} cy={wheelY} r="3.5" fill="#D1D5DB" />
            </g>
          ))}
        </svg>
      </div>
    </div>
  )
}
