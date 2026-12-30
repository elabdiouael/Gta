import { TimeOfDay } from '../game/types';

interface TitleScreenProps {
  timeOfDay: TimeOfDay;
  onStart: () => void;
  onSelectTimeOfDay: (tod: TimeOfDay) => void;
}

const TIME_PRESETS: { id: TimeOfDay; label: string }[] = [
  { id: 'golden', label: 'Golden Hour' },
  { id: 'noon', label: 'High Noon' },
  { id: 'sunset', label: 'Vice Sunset' },
  { id: 'night', label: 'Midnight' },
];

export function TitleScreen({ timeOfDay, onStart, onSelectTimeOfDay }: TitleScreenProps) {
  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between">
      {/* Measured left-third contrast scrim preserving 65%+ bright open 3D world flyover */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(95deg, rgba(8,11,18,0.84) 0%, rgba(8,11,18,0.52) 38%, rgba(8,11,18,0.06) 68%, rgba(8,11,18,0.18) 100%)',
        }}
      />

      {/* Top-Left Minimal World Signature */}
      <div className="relative z-10 px-8 pt-8 sm:px-14 sm:pt-12 flex items-center justify-between">
        <div className="text-xs font-medium tracking-[0.22em] text-amber-300/90 uppercase hud-text-stroke">
          Solaris Bay Open World · 7 Districts
        </div>
      </div>

      {/* Left-Third Focal Title Emblem & Primary Start CTA */}
      <main className="relative z-10 px-8 sm:px-14 max-w-xl pointer-events-auto">
        {/* Custom Inline SVG GTA VII Solaris Emblem */}
        <svg
          viewBox="0 0 540 210"
          className="w-full max-w-[460px] h-auto mb-6 drop-shadow-[0_10px_28px_rgba(0,0,0,0.8)]"
          role="img"
          aria-label="Grand Theft Auto VII Solaris"
        >
          {/* Architectural gold horizon accent bar */}
          <rect x="4" y="12" width="68" height="4" fill="#f59e0b" />
          <text
            x="4"
            y="62"
            fill="#f8fafc"
            fontFamily="Barlow Condensed, sans-serif"
            fontWeight="800"
            fontStyle="italic"
            fontSize="44"
            letterSpacing="3"
          >
            GRAND THEFT AUTO
          </text>

          {/* Bold Roman Numeral VII Lockup + SOLARIS */}
          <g transform="translate(2, 74)">
            <polygon points="0,0 132,0 116,94 0,94" fill="#f59e0b" />
            <polygon points="6,6 124,6 110,88 6,88" fill="#0b0e14" />
            <text
              x="61"
              y="71"
              textAnchor="middle"
              fill="#f8fafc"
              fontFamily="Barlow Condensed, sans-serif"
              fontWeight="800"
              fontStyle="italic"
              fontSize="74"
              letterSpacing="2"
            >
              VII
            </text>
            <text
              x="146"
              y="56"
              fill="#fef3c7"
              fontFamily="Barlow Condensed, sans-serif"
              fontWeight="800"
              fontSize="58"
              letterSpacing="6"
            >
              SOLARIS
            </text>
            <text
              x="148"
              y="84"
              fill="#cbd5e1"
              fontFamily="Plus Jakarta Sans, sans-serif"
              fontWeight="600"
              fontSize="14"
              letterSpacing="4.2"
            >
              COASTAL METROPOLIS SANDBOX
            </text>
          </g>
        </svg>

        {/* Primary Action CTA */}
        <div className="flex flex-wrap items-center gap-4 mb-6">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="px-9 py-3.5 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-[#0b0e14] font-display text-2xl font-extrabold tracking-[0.12em] uppercase transition-colors duration-150 cursor-pointer shadow-[0_8px_28px_rgba(245,158,11,0.38)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white whitespace-nowrap shrink-0"
          >
            Enter Solaris
          </button>
        </div>

        {/* Interactive Atmosphere Preview Selector (updates live 3D city flyover immediately) */}
        <div className="inline-flex items-center gap-1 p-1 bg-[#0b0e14]/85 border border-white/15">
          {TIME_PRESETS.map((preset) => {
            const active = timeOfDay === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectTimeOfDay(preset.id)}
                className={`px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-amber-500 text-[#0b0e14]'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </main>

      {/* Bottom Safe-Margin Single Flat Control Hint Line */}
      <footer className="relative z-10 px-8 pb-6 sm:px-14 sm:pb-8 flex items-center justify-between text-xs text-slate-200/85 hud-text-stroke">
        <div className="truncate">
          WASD 8-Way Move · Shift Sprint/Nitro · Ctrl Crouch · C Slide/Roll · Space Hood Vault/Drift · 1-4 Arsenal · H Horn/Siren · B Customs · P Mechanic
        </div>
      </footer>
    </div>
  );
}
