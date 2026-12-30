import { useEffect, useState } from 'react';
import { Car, Compass, Keyboard } from 'lucide-react';
import { DELIVERABLE_VEHICLES, DISTRICTS, MISSIONS } from '../game/worldData';
import { HudSnapshot, TimeOfDay } from '../game/types';

interface StatusModalProps {
  hud: HudSnapshot;
  initialTab?: 'gps' | 'mechanic' | 'controls';
  onResume: () => void;
  onRespawn: () => void;
  onReturnTitle: () => void;
  onTeleport: (districtId: string) => void;
  onStartMission: (missionIdx: number) => void;
  onSelectTimeOfDay: (tod: TimeOfDay) => void;
  onDeliverVehicle: (specId: string) => void;
}

const TIME_OPTS: { id: TimeOfDay; label: string }[] = [
  { id: 'golden', label: 'Golden Hour' },
  { id: 'noon', label: 'High Noon' },
  { id: 'sunset', label: 'Vice Sunset' },
  { id: 'night', label: 'Midnight' },
];

export function StatusModal({
  hud,
  initialTab,
  onResume,
  onRespawn,
  onReturnTitle,
  onTeleport,
  onStartMission,
  onSelectTimeOfDay,
  onDeliverVehicle,
}: StatusModalProps) {
  const [tab, setTab] = useState<'gps' | 'mechanic' | 'controls'>(initialTab ?? 'gps');

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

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
    <div className="fixed inset-0 z-30 bg-[#0b0e14]/86 flex items-center justify-center p-4 sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Solaris OS Command Center"
        className="w-full max-w-3xl bg-[#111621] border border-white/15 p-5 sm:p-7 shadow-[0_24px_60px_rgba(0,0,0,0.85)] max-h-[92vh] overflow-y-auto"
      >
        {/* Header + Live Balance & Telemetry */}
        <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-white/10 pb-4 mb-4">
          <div>
            <div className="text-xs font-semibold tracking-[0.2em] text-amber-400 uppercase">
              Solaris OS · Satellite Command &amp; Mechanic
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold italic text-white tracking-wide uppercase mt-0.5">
              {hud.district}
            </h2>
          </div>
          <div className="flex items-center gap-4 text-right">
            <div>
              <div className="text-[10px] text-slate-400 uppercase">Balance</div>
              <div className="font-mono-hud text-base font-bold text-emerald-400">${hud.cash.toLocaleString()}</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 uppercase">Top Speed</div>
              <div className="font-mono-hud text-sm font-bold text-white">{hud.stats.topSpeedKmh} km/h</div>
            </div>
            <div className="hidden sm:block">
              <div className="text-[10px] text-slate-400 uppercase">Best Jump</div>
              <div className="font-mono-hud text-sm font-bold text-amber-400">{hud.stats.bestStuntM}m</div>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1.5 mb-5 bg-[#0b0e14] p-1 border border-white/10">
          <button
            type="button"
            onClick={() => setTab('gps')}
            className={`flex-1 flex items-center justify-center gap-2 py-2 text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors ${
              tab === 'gps' ? 'bg-amber-500 text-[#0b0e14]' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Compass className="w-4 h-4" />
            <span>GPS &amp; Missions</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('mechanic')}
            className={`flex-1 flex items-center justify-center gap-2 py-2 text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors ${
              tab === 'mechanic' ? 'bg-amber-500 text-[#0b0e14]' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Car className="w-4 h-4" />
            <span>Mechanic Delivery</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('controls')}
            className={`flex-1 flex items-center justify-center gap-2 py-2 text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors ${
              tab === 'controls' ? 'bg-amber-500 text-[#0b0e14]' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Keyboard className="w-4 h-4" />
            <span>Controls &amp; Career</span>
          </button>
        </div>

        {/* TAB 1: GPS FAST TRAVEL & MISSIONS */}
        {tab === 'gps' && (
          <>
            <div className="mb-5">
              <div className="text-xs font-semibold tracking-wider text-slate-300 uppercase mb-2.5">
                Fast Travel Across 7 Solaris Districts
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

            <div className="mb-5">
              <div className="text-xs font-semibold tracking-wider text-slate-300 uppercase mb-2.5">
                Contracts &amp; Heist Missions
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                      className={`text-left px-3.5 py-2.5 border transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-500/15 border-amber-400 text-white'
                          : 'bg-[#1a2232] border-white/10 text-slate-200 hover:border-amber-400/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold">{m.title}</span>
                        <span className="text-[11px] font-mono-hud text-emerald-400">
                          +${m.reward.toLocaleString()}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 truncate">{m.objective}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
                Atmosphere &amp; Sky Lighting
              </span>
              <div className="inline-flex items-center gap-1 p-1 bg-[#0b0e14] border border-white/10">
                {TIME_OPTS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSelectTimeOfDay(opt.id)}
                    className={`px-3 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                      hud.timeOfDay === opt.id ? 'bg-amber-500 text-[#0b0e14]' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {/* TAB 2: SOLARIS MECHANIC VEHICLE DELIVERY APP */}
        {tab === 'mechanic' && (
          <div className="mb-6">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
                Instant Street-Side Fleet Delivery
              </span>
              <span className="text-xs text-sky-300">
                Tip: Drive into cyan Solaris Customs bays [B] for $500 repair &amp; respray
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {DELIVERABLE_VEHICLES.map((v) => {
                const canAfford = hud.cash >= v.price;
                const spdPct = Math.min(100, Math.round((v.maxSpeed / 80) * 100));
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onDeliverVehicle(v.id)}
                    className={`text-left p-3 border transition-colors cursor-pointer flex flex-col justify-between ${
                      canAfford
                        ? 'bg-[#172030] hover:border-amber-400 border-white/12'
                        : 'bg-[#131822] border-white/5 opacity-60'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="w-3 h-3 shrink-0 border border-white/30"
                          style={{ backgroundColor: `#${v.colorHex.toString(16).padStart(6, '0')}` }}
                        />
                        <span
                          className={`text-xs font-mono-hud font-bold ${
                            canAfford ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          ${v.price.toLocaleString()}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-white mt-1.5 leading-snug">{v.name}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{v.tag}</div>
                    </div>

                    <div className="mt-2.5">
                      <div className="flex items-center justify-between text-[10px] text-slate-400 mb-0.5">
                        <span>Performance</span>
                        <span className="font-mono-hud text-amber-300">{Math.round(v.maxSpeed * 3.6)} km/h</span>
                      </div>
                      <div className="h-1 bg-slate-800 overflow-hidden">
                        <div className="h-full bg-amber-400" style={{ width: `${spdPct}%` }} />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: CONTROLS & CAREER TELEMETRY */}
        {tab === 'controls' && (
          <div className="mb-6 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-[#0b0e14] p-3.5 border border-white/10">
              <div>
                <div className="text-[10px] text-slate-400 uppercase">Distance Traveled</div>
                <div className="font-mono-hud text-lg font-bold text-sky-300">{hud.stats.distanceKm.toFixed(2)} km</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400 uppercase">Missions Cleared</div>
                <div className="font-mono-hud text-lg font-bold text-amber-400">{hud.stats.missionsCleared}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400 uppercase">Max Wanted Survived</div>
                <div className="font-mono-hud text-lg font-bold text-red-400">{hud.stats.maxWanted} ★</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400 uppercase">Record Stunt Jump</div>
                <div className="font-mono-hud text-lg font-bold text-emerald-400">{hud.stats.bestStuntM}m</div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {[
                ['WASD / Arrows', '8-Way Strafe Footwork & Drive / Steer'],
                ['Shift', 'Explosive Sprint (On Foot) · Nitro Boost (Car)'],
                ['Ctrl / X', 'Toggle Stealth Crouch (Shrinks Police Sight 38%)'],
                ['C', 'Sprint Power-Slide (Fast) · 360° Combat Roll'],
                ['Space', 'Parkour Car-Hood Vault / Jump · Handbrake Drift'],
                ['1 / 2 / 3 / 4', '3-Hit Combo · Pistol · Carbine · 12G Shotgun'],
                ['J / Right-Click', 'Lock Mouse Aim · Drag Mouse Up = Headshot'],
                ['E', 'Enter / Carjack Supercar, Petit Taxi, SWAT or Heli'],
                ['H / L', 'Honk Horn or Toggle Police Siren · High-Beams'],
                ['B', 'Solaris Customs Repair, Respray & Clear Heat ($500)'],
              ].map(([key, desc]) => (
                <div key={key} className="flex items-center justify-between gap-3 bg-[#172030] px-3 py-2 border border-white/8">
                  <span className="font-mono-hud font-bold text-amber-400 shrink-0">{key}</span>
                  <span className="text-slate-200 text-right truncate">{desc}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Primary Modal Actions */}
        <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-white/10">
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
