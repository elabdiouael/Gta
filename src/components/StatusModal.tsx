import { DISTRICTS, MISSIONS } from '../game/worldData';
import { HudSnapshot, TimeOfDay } from '../game/types';

interface StatusModalProps {
  hud: HudSnapshot;
  onResume: () => void;
  onRespawn: () => void;
  onReturnTitle: () => void;
  onTeleport: (districtId: string) => void;
  onStartMission: (missionIdx: number) => void;
  onSelectTimeOfDay: (tod: TimeOfDay) => void;
}

const TIME_OPTS: { id: TimeOfDay; label: string }[] = [
  { id: 'golden', label: 'Golden Hour' },
  { id: 'noon', label: 'High Noon' },
  { id: 'sunset', label: 'Vice Sunset' },
  { id: 'night', label: 'Midnight' },
];

export function StatusModal({
  hud,
  onResume,
  onRespawn,
  onReturnTitle,
  onTeleport,
  onStartMission,
  onSelectTimeOfDay,
}: StatusModalProps) {
  if (hud.gameState === 'gameover') {
    return (
      <div className="fixed inset-0 z-30 bg-[#0b0e14]/86 flex items-center justify-center p-6">
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Wasted"
          className="w-full max-w-md bg-[#111621] border border-red-500/40 p-7 shadow-[0_24px_60px_rgba(0,0,0,0.85)]"
        >
          <div className="text-xs font-semibold tracking-[0.22em] text-red-400 uppercase mb-1">
            Solaris Medical Center
          </div>
          <h2 className="font-display text-6xl font-extrabold italic text-red-500 tracking-wider leading-none mb-5">
            WASTED
          </h2>

          <div className="grid grid-cols-3 gap-3 border-y border-white/10 py-4 mb-6">
            <div>
              <div className="text-[11px] text-slate-400 uppercase">Cash</div>
              <div className="font-display text-2xl font-bold text-emerald-400 font-mono-hud">
                ${hud.cash.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400 uppercase">Top Speed</div>
              <div className="font-display text-2xl font-bold text-white font-mono-hud">
                {hud.stats.topSpeedKmh} km/h
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400 uppercase">Missions</div>
              <div className="font-display text-2xl font-bold text-amber-400 font-mono-hud">
                {hud.stats.missionsCleared}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              data-start="true"
              onClick={onRespawn}
              className="flex-1 py-3 bg-amber-500 hover:bg-amber-400 text-[#0b0e14] font-display text-xl font-extrabold tracking-wider uppercase cursor-pointer transition-colors"
            >
              Respawn
            </button>
            <button
              type="button"
              onClick={onReturnTitle}
              className="px-5 py-3 bg-white/10 hover:bg-white/15 text-white text-sm font-semibold cursor-pointer transition-colors"
            >
              Title
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (hud.gameState !== 'paused') return null;

  return (
    <div className="fixed inset-0 z-30 bg-[#0b0e14]/84 flex items-center justify-center p-4 sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Solaris Bay Pause and World Map"
        className="w-full max-w-2xl bg-[#111621] border border-white/15 p-6 sm:p-7 shadow-[0_24px_60px_rgba(0,0,0,0.85)] max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-baseline justify-between gap-4 border-b border-white/10 pb-4 mb-5">
          <div>
            <div className="text-xs font-semibold tracking-[0.2em] text-amber-400 uppercase">
              Solaris Bay Satellite GPS
            </div>
            <h2 className="font-display text-4xl font-extrabold italic text-white tracking-wide uppercase mt-0.5">
              Paused
            </h2>
          </div>
          <div className="flex items-center gap-4 text-right">
            <div>
              <div className="text-[10px] text-slate-400 uppercase">Top Speed</div>
              <div className="font-mono-hud text-sm font-bold text-white">{hud.stats.topSpeedKmh} km/h</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 uppercase">Best Jump</div>
              <div className="font-mono-hud text-sm font-bold text-amber-400">{hud.stats.bestStuntM}m</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 uppercase">Distance</div>
              <div className="font-mono-hud text-sm font-bold text-sky-300">
                {hud.stats.distanceKm.toFixed(1)} km
              </div>
            </div>
          </div>
        </div>

        {/* Fast Travel Across All 6 Districts */}
        <div className="mb-5">
          <div className="text-xs font-semibold tracking-wider text-slate-300 uppercase mb-2.5">
            Fast Travel Districts
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {DISTRICTS.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => onTeleport(d.id)}
                className="text-left px-3 py-2.5 bg-[#1a2232] hover:bg-amber-500 hover:text-[#0b0e14] border border-white/10 transition-colors cursor-pointer group"
              >
                <div className="text-sm font-bold leading-tight">{d.name}</div>
                <div className="text-[11px] text-slate-400 group-hover:text-[#0b0e14]/80 mt-0.5 truncate">
                  {d.subtitle}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Select Active Mission */}
        <div className="mb-5">
          <div className="text-xs font-semibold tracking-wider text-slate-300 uppercase mb-2.5">
            Active Missions
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {MISSIONS.map((m, idx) => {
              const active = hud.missionTitle === m.title;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    onStartMission(idx);
                    onResume();
                  }}
                  className={`text-left px-3 py-2.5 border transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-500/15 border-amber-400 text-white'
                      : 'bg-[#1a2232] border-white/10 text-slate-200 hover:border-amber-400/60'
                  }`}
                >
                  <div className="text-xs font-bold">{m.title}</div>
                  <div className="text-[11px] font-mono-hud text-emerald-400 mt-0.5">
                    Reward ${m.reward.toLocaleString()}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Atmosphere Selector */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
            Time of Day
          </span>
          <div className="inline-flex items-center gap-1 p-1 bg-[#0b0e14] border border-white/10">
            {TIME_OPTS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSelectTimeOfDay(opt.id)}
                className={`px-3 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                  hud.timeOfDay === opt.id
                    ? 'bg-amber-500 text-[#0b0e14]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Primary Modal Actions */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={onResume}
            className="px-7 py-2.5 bg-amber-500 hover:bg-amber-400 text-[#0b0e14] font-display text-xl font-extrabold tracking-wider uppercase cursor-pointer transition-colors"
          >
            Resume
          </button>
          <button
            type="button"
            onClick={onRespawn}
            className="px-5 py-2.5 bg-white/10 hover:bg-white/15 text-white text-sm font-semibold cursor-pointer transition-colors"
          >
            Reset Position
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="px-5 py-2.5 bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white text-sm font-semibold cursor-pointer transition-colors ml-auto"
          >
            Main Title
          </button>
        </div>
      </div>
    </div>
  );
}
