import { useEffect, useState } from 'react';
import { Crosshair, Gamepad2, Pause, Phone, Sliders, Sun, Volume2, VolumeX } from 'lucide-react';
import { GraphicsSettings, HudSnapshot, WeaponId } from '../game/types';
import { MinimapRadar } from './MinimapRadar';
import { GraphicsDrawer } from './GraphicsDrawer';

interface GameHudProps {
  hud: HudSnapshot;
  graphicsOpen: boolean;
  onToggleGraphics: () => void;
  onUpdateGraphics: (patch: Partial<GraphicsSettings>) => void;
  onPause: () => void;
  onOpenMechanic: () => void;
  onToggleMute: () => void;
  onCycleTime: () => void;
  onSelectWeapon: (weapon: WeaponId) => void;
  onCycleCamera: () => void;
  onCycleRadio: () => void;
  onToggleMouseAim: () => void;
  onSetSensitivity: (value: number) => void;
  onTriggerAction: (
    action: 'enter' | 'attack' | 'jump_drift' | 'sprint_nitro' | 'crouch' | 'roll' | 'horn' | 'customs',
    active?: boolean
  ) => void;
  onVirtualMove: (x: number, y: number) => void;
}

const WEAPON_OPTIONS: { id: WeaponId; key: string; label: string }[] = [
  { id: 'unarmed', key: '1', label: 'Combo' },
  { id: 'pistol', key: '2', label: 'Pistol' },
  { id: 'carbine', key: '3', label: 'Carbine' },
  { id: 'shotgun', key: '4', label: 'Shotgun' },
];

export function GameHud({
  hud,
  graphicsOpen,
  onToggleGraphics,
  onUpdateGraphics,
  onPause,
  onOpenMechanic,
  onToggleMute,
  onCycleTime,
  onSelectWeapon,
  onCycleCamera,
  onCycleRadio,
  onToggleMouseAim,
  onSetSensitivity,
  onTriggerAction,
  onVirtualMove,
}: GameHudProps) {
  const lowHp = hud.health > 0 && hud.health < 30;
  const [touchPadOpen, setTouchPadOpen] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0)) {
      setTouchPadOpen(true);
    }
  }, []);

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 sm:p-6">
      {lowHp && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: 'inset 0 0 95px rgba(220, 38, 38, 0.55)',
          }}
        />
      )}

      {/* TOP ROW: Mission Strip (Top-Left) + GTA Classic Cash / Wanted / Police Dispatch / Utility (Top-Right) */}
      <div className="flex items-start justify-between gap-2 sm:gap-4 w-full min-w-0">
        <div className="min-w-0 flex-1 max-w-[175px] sm:max-w-sm space-y-1.5">
          {hud.missionTitle && (
            <div className="bg-[#0b0e14]/82 px-2.5 sm:px-3.5 py-1.5 sm:py-2 border-b-2 border-amber-500">
              <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-semibold tracking-wider text-amber-400 uppercase truncate">
                <span className="truncate">{hud.missionTitle}</span>
                {hud.missionDistanceM !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-hud text-white shrink-0">{hud.missionDistanceM}m</span>
                  </>
                )}
              </div>
              <div className="hidden sm:block text-xs text-slate-200 mt-0.5 leading-snug">
                {hud.missionObjective}
              </div>
            </div>
          )}

          {/* Live Police Tactical Scanner Ticker when Wanted */}
          {hud.wantedStars > 0 && hud.policeDispatchText && (
            <div
              data-testid="police-dispatch-ticker"
              className={`bg-[#0b0e14]/88 px-2.5 sm:px-3 py-1.5 border-l-2 ${
                hud.policeEvading ? 'border-sky-400 text-sky-300' : 'border-red-500 text-red-300'
              }`}
            >
              <div className="text-[10px] font-mono-hud font-bold tracking-wider uppercase truncate">
                {hud.policeDispatchText}
              </div>
            </div>
          )}
        </div>

        {/* Top-Right: Utility Controls, Wanted Stars, Cash, District & 4-Slot Arsenal */}
        <div className="flex flex-col items-end gap-1 sm:gap-1.5 shrink-0">
          <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              tabIndex={-1}
              aria-label="Open Solaris Mechanic & GPS Phone"
              title="Mechanic Delivery & Map [P]"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenMechanic();
              }}
              className="h-8 px-2 flex items-center gap-1 bg-[#0b0e14]/82 hover:bg-amber-500 hover:text-[#0b0e14] text-amber-300 border border-white/15 cursor-pointer transition-colors text-[11px] font-bold uppercase"
            >
              <Phone className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Mechanic</span>
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Toggle on-screen touch gamepad"
              title="On-Screen Controls"
              onClick={(e) => {
                e.currentTarget.blur();
                setTouchPadOpen((p) => !p);
              }}
              className={`w-8 h-8 flex items-center justify-center border cursor-pointer transition-colors ${
                touchPadOpen
                  ? 'bg-emerald-400 text-[#0b0e14] border-emerald-300'
                  : 'bg-[#0b0e14]/82 hover:bg-[#1a2232] text-slate-200 border-white/15'
              }`}
            >
              <Gamepad2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label={hud.mouseAimLocked ? 'Unlock mouse aim' : 'Lock mouse aim to screen'}
              title="Mouse Screen Lock [J]"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMouseAim();
              }}
              className={`w-8 h-8 flex items-center justify-center border cursor-pointer transition-colors ${
                hud.mouseAimLocked
                  ? 'bg-sky-400 text-[#0b0e14] border-sky-300'
                  : 'bg-[#0b0e14]/82 hover:bg-[#1a2232] text-sky-300 border-white/15'
              }`}
            >
              <Crosshair className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Realism and Filmic FX settings"
              title="Controls & Realism FX [G]"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleGraphics();
              }}
              className={`w-8 h-8 flex items-center justify-center border cursor-pointer transition-colors ${
                graphicsOpen
                  ? 'bg-amber-500 text-[#0b0e14] border-amber-400'
                  : 'bg-[#0b0e14]/82 hover:bg-[#1a2232] text-amber-300 border-white/15'
              }`}
            >
              <Sliders className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Cycle time of day"
              title="Time of Day [T]"
              onClick={(e) => {
                e.currentTarget.blur();
                onCycleTime();
              }}
              className="w-8 h-8 flex items-center justify-center bg-[#0b0e14]/82 hover:bg-[#1a2232] text-amber-300 border border-white/15 cursor-pointer transition-colors"
            >
              <Sun className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
              title="Mute [M]"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className="w-8 h-8 flex items-center justify-center bg-[#0b0e14]/82 hover:bg-[#1a2232] text-slate-200 border border-white/15 cursor-pointer transition-colors"
            >
              {hud.muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Pause game and open map"
              title="Pause / Map [P]"
              onClick={(e) => {
                e.currentTarget.blur();
                onPause();
              }}
              className="w-8 h-8 flex items-center justify-center bg-[#0b0e14]/82 hover:bg-[#1a2232] text-white border border-white/15 cursor-pointer transition-colors"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>

          {/* 5 Wanted Stars (Flashing Red/Blue Police Strobe Effect) */}
          <div className="flex items-center gap-0.5 sm:gap-1 mt-0.5" aria-label={`Wanted level ${hud.wantedStars} of 5`}>
            {[1, 2, 3, 4, 5].map((starIdx) => {
              const active = starIdx <= hud.wantedStars;
              const fill = !active
                ? 'rgba(11, 14, 20, 0.72)'
                : hud.policeEvading
                ? '#38bdf8'
                : hud.wantedFlashing
                ? '#ef4444'
                : '#f59e0b';
              const stroke = active ? '#0b0e14' : 'rgba(226, 232, 240, 0.55)';
              return (
                <svg key={starIdx} viewBox="0 0 24 24" className="w-4 h-4 sm:w-5 sm:h-5 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
                  <polygon
                    points="12,2 15.1,8.3 22,9.3 17,14.1 18.2,21 12,17.7 5.8,21 7,14.1 2,9.3 8.9,8.3"
                    fill={fill}
                    stroke={stroke}
                    strokeWidth="1.6"
                  />
                </svg>
              );
            })}
          </div>

          <div
            data-testid="hud-cash"
            className="font-display text-2xl sm:text-4xl font-extrabold tracking-wide text-emerald-400 hud-num-stroke leading-none"
          >
            ${hud.cash.toLocaleString()}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs font-medium text-slate-100 hud-text-stroke">
            <span>{hud.district}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-hud text-amber-300">{hud.clockText}</span>
          </div>

          {/* 4-Slot On-Foot Arsenal */}
          {!hud.inVehicle && (
            <div className="pointer-events-auto flex items-center gap-0.5 sm:gap-1 mt-1 bg-[#0b0e14]/84 p-0.5 sm:p-1 border border-white/12">
              {WEAPON_OPTIONS.map((opt) => {
                const selected = hud.weapon === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectWeapon(opt.id);
                    }}
                    className={`px-1.5 sm:px-2 py-1 text-[10px] sm:text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      selected ? 'bg-amber-500 text-[#0b0e14]' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    [{opt.key}] {opt.label}
                  </button>
                );
              })}
              {hud.weapon !== 'unarmed' && (
                <span className="hidden sm:inline px-2 text-[11px] font-mono-hud text-amber-300">
                  {hud.ammo}/{hud.maxAmmo}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* CENTER OVERLAYS: Dynamic Crosshair + Hitmarkers */}
      {!hud.inVehicle && (hud.weapon !== 'unarmed' || hud.mouseAimLocked) && (
        <div
          data-testid="aim-crosshair"
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center"
        >
          <div className="relative flex items-center justify-center">
            <svg viewBox="0 0 28 28" className="w-7 h-7">
              {(() => {
                const color =
                  hud.aimTargetZone === 'head'
                    ? '#ef4444'
                    : hud.aimTargetZone === 'body'
                    ? '#f59e0b'
                    : hud.crouching
                    ? '#38bdf8'
                    : '#ffffff';
                return (
                  <>
                    <circle cx="14" cy="14" r="2.2" fill={color} stroke="#0b0e14" strokeWidth="1.2" />
                    <line x1="14" y1="3" x2="14" y2="8.5" stroke={color} strokeWidth="1.4" />
                    <line x1="14" y1="19.5" x2="14" y2="25" stroke={color} strokeWidth="1.4" />
                    <line x1="3" y1="14" x2="8.5" y2="14" stroke={color} strokeWidth="1.4" />
                    <line x1="19.5" y1="14" x2="25" y2="14" stroke={color} strokeWidth="1.4" />
                  </>
                );
              })()}
              {hud.hitFeedback && (
                <g stroke={hud.hitFeedback.zone === 'head' ? '#ef4444' : '#fbbf24'} strokeWidth="2.1">
                  <line x1="6" y1="6" x2="10.5" y2="10.5" />
                  <line x1="22" y1="6" x2="17.5" y2="10.5" />
                  <line x1="6" y1="22" x2="10.5" y2="17.5" />
                  <line x1="22" y1="22" x2="17.5" y2="17.5" />
                </g>
              )}
            </svg>

            {hud.hitFeedback && (
              <div
                key={hud.hitFeedback.seq}
                data-testid="hit-damage-callout"
                className={`absolute left-8 top-1/2 -translate-y-1/2 whitespace-nowrap font-display font-extrabold tracking-wide hud-num-stroke ${
                  hud.hitFeedback.zone === 'head' ? 'text-red-500 text-lg' : 'text-amber-300 text-sm'
                }`}
              >
                {hud.hitFeedback.zone === 'head' ? `HEAD -${hud.hitFeedback.damage}` : `-${hud.hitFeedback.damage}`}
              </div>
            )}
          </div>

          {hud.aimTargetHp !== null && (
            <div className="mt-1.5 w-12 bg-[#0b0e14]/85 border border-white/25 p-[1px]">
              <div
                className={`h-1 transition-all duration-100 ${
                  hud.aimTargetZone === 'head' ? 'bg-red-500' : 'bg-amber-400'
                }`}
                style={{ width: `${Math.max(0, Math.min(100, hud.aimTargetHp))}%` }}
              />
            </div>
          )}
        </div>
      )}

      {hud.bannerText && (
        <div className="fixed top-36 sm:top-20 left-1/2 -translate-x-1/2 w-[90vw] max-w-md text-center pointer-events-none">
          <div
            className={`font-display text-2xl sm:text-4xl font-extrabold italic tracking-wider uppercase hud-num-stroke ${
              hud.bannerTone === 'red'
                ? 'text-red-400'
                : hud.bannerTone === 'cyan'
                ? 'text-sky-300'
                : 'text-amber-400'
            }`}
          >
            {hud.bannerText}
          </div>
          {hud.bannerSubtext && (
            <div className="text-xs sm:text-sm font-semibold text-white hud-text-stroke mt-0.5">
              {hud.bannerSubtext}
            </div>
          )}
        </div>
      )}

      {/* OPTIONAL TOUCH / ON-SCREEN VIRTUAL GAMEPAD OVERLAY */}
      {touchPadOpen && (
        <div className="fixed inset-x-4 bottom-44 sm:bottom-48 z-20 flex items-end justify-between pointer-events-none">
          {/* Virtual D-Pad */}
          <div className="pointer-events-auto grid grid-cols-3 gap-1 w-28 h-28 bg-[#0b0e14]/65 p-1.5 border border-white/15">
            <div />
            <button
              type="button"
              onPointerDown={() => onVirtualMove(0, -1)}
              onPointerUp={() => onVirtualMove(0, 0)}
              onPointerLeave={() => onVirtualMove(0, 0)}
              className="bg-white/15 active:bg-amber-500 text-white font-bold text-xs flex items-center justify-center"
            >
              ▲
            </button>
            <div />
            <button
              type="button"
              onPointerDown={() => onVirtualMove(-1, 0)}
              onPointerUp={() => onVirtualMove(0, 0)}
              onPointerLeave={() => onVirtualMove(0, 0)}
              className="bg-white/15 active:bg-amber-500 text-white font-bold text-xs flex items-center justify-center"
            >
              ◀
            </button>
            <button
              type="button"
              onClick={() => onTriggerAction(hud.inVehicle ? 'horn' : 'crouch')}
              className="bg-sky-500/25 active:bg-sky-400 text-sky-200 font-bold text-[9px] uppercase flex items-center justify-center"
            >
              {hud.inVehicle ? 'HORN' : 'STLTH'}
            </button>
            <button
              type="button"
              onPointerDown={() => onVirtualMove(1, 0)}
              onPointerUp={() => onVirtualMove(0, 0)}
              onPointerLeave={() => onVirtualMove(0, 0)}
              className="bg-white/15 active:bg-amber-500 text-white font-bold text-xs flex items-center justify-center"
            >
              ▶
            </button>
            <div />
            <button
              type="button"
              onPointerDown={() => onVirtualMove(0, 1)}
              onPointerUp={() => onVirtualMove(0, 0)}
              onPointerLeave={() => onVirtualMove(0, 0)}
              className="bg-white/15 active:bg-amber-500 text-white font-bold text-xs flex items-center justify-center"
            >
              ▼
            </button>
            <div />
          </div>

          {/* Virtual Action Cluster */}
          <div className="pointer-events-auto grid grid-cols-2 gap-1.5 w-36">
            <button
              type="button"
              onClick={() => onTriggerAction('enter')}
              className="py-2.5 bg-amber-500/90 active:bg-amber-400 text-[#0b0e14] font-display font-extrabold text-xs uppercase tracking-wider"
            >
              {hud.inVehicle ? 'Exit [E]' : 'Drive [E]'}
            </button>
            <button
              type="button"
              onPointerDown={() => onTriggerAction('sprint_nitro', true)}
              onPointerUp={() => onTriggerAction('sprint_nitro', false)}
              onPointerLeave={() => onTriggerAction('sprint_nitro', false)}
              className="py-2.5 bg-sky-500/85 active:bg-sky-400 text-[#0b0e14] font-display font-extrabold text-xs uppercase tracking-wider"
            >
              {hud.inVehicle ? 'Nitro' : 'Sprint'}
            </button>
            <button
              type="button"
              onPointerDown={() => onTriggerAction('jump_drift', true)}
              onPointerUp={() => onTriggerAction('jump_drift', false)}
              onPointerLeave={() => onTriggerAction('jump_drift', false)}
              className="py-2.5 bg-white/20 active:bg-white/35 text-white font-display font-extrabold text-xs uppercase tracking-wider border border-white/20"
            >
              {hud.inVehicle ? 'Drift' : 'Vault'}
            </button>
            <button
              type="button"
              onPointerDown={() =>
                hud.inVehicle ? onTriggerAction('horn', true) : onTriggerAction('attack', true)
              }
              onPointerUp={() => !hud.inVehicle && onTriggerAction('attack', false)}
              onPointerLeave={() => !hud.inVehicle && onTriggerAction('attack', false)}
              className="py-2.5 bg-red-500/85 active:bg-red-400 text-white font-display font-extrabold text-xs uppercase tracking-wider"
            >
              {hud.inVehicle ? (hud.vehicleKind === 'police' || hud.vehicleKind === 'swat' ? 'Siren' : 'Horn') : 'Fire'}
            </button>
          </div>
        </div>
      )}

      {/* BOTTOM ROW: Minimap Radar (Left) · Busted / Customs / Interact Prompts (Center) · Speedometer & RPM (Right) */}
      <div className="flex items-end justify-between gap-4">
        <MinimapRadar hud={hud} onOpenMap={onPause} />

        <div className="mb-3 flex flex-col items-center gap-1.5">
          {/* GTA Busted Arrest Warning Bar */}
          {hud.bustedProgress > 0.04 && (
            <div className="w-60 sm:w-72 bg-[#0b0e14]/92 border border-red-500 px-3 py-2 shadow-[0_8px_24px_rgba(220,38,38,0.45)]">
              <div className="flex items-center justify-between text-[11px] font-bold tracking-wider uppercase text-red-400 mb-1">
                <span>SC-PD Arresting!</span>
                <span>{hud.inVehicle ? 'Gas Out!' : 'Sprint / Roll!'}</span>
              </div>
              <div className="h-2 bg-slate-900 overflow-hidden">
                <div
                  className="h-full bg-red-500 transition-all duration-75"
                  style={{ width: `${Math.min(100, hud.bustedProgress * 100)}%` }}
                />
              </div>
            </div>
          )}

          {/* Solaris Customs Interactive Tuning Prompt */}
          {hud.customsPrompt && (
            <button
              type="button"
              onClick={() => onTriggerAction('customs')}
              className="pointer-events-auto bg-[#0b0e14]/92 hover:bg-sky-400 hover:text-[#0b0e14] border border-sky-400 px-4 py-1.5 text-xs sm:text-sm font-bold text-sky-300 shadow-[0_6px_18px_rgba(0,0,0,0.65)] cursor-pointer transition-colors"
            >
              {hud.customsPrompt}
            </button>
          )}

          {hud.interactPrompt && (
            <button
              type="button"
              onClick={() => onTriggerAction('enter')}
              data-testid="interact-prompt"
              className="pointer-events-auto bg-[#0b0e14]/88 hover:bg-amber-500 hover:text-[#0b0e14] border border-amber-400/70 px-4 py-1.5 text-sm font-semibold text-white shadow-[0_6px_18px_rgba(0,0,0,0.65)] cursor-pointer transition-colors"
            >
              {hud.interactPrompt}
            </button>
          )}
        </div>

        {/* Bottom-Right Vehicle Speedometer + Live RPM Tachometer + Chassis Integrity */}
        <div className="flex flex-col items-end gap-1.5 min-w-[175px]">
          {hud.inVehicle ? (
            <div
              data-testid="vehicle-hud"
              className="bg-[#0b0e14]/86 border-b-2 border-amber-500 px-4 py-2.5 text-right shadow-[0_6px_22px_rgba(0,0,0,0.65)] min-w-[195px]"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold tracking-wider text-amber-400 uppercase">
                <span className="truncate max-w-[135px]">{hud.vehicleName}</span>
                <span className="font-mono-hud text-[10px] text-slate-300">{hud.vehicleHealth}% HP</span>
              </div>

              <div className="flex items-baseline justify-end gap-2 mt-0.5">
                <span className="font-display text-5xl font-extrabold text-white font-mono-hud leading-none">
                  {hud.speedKmh}
                </span>
                <div className="flex flex-col items-start">
                  <span className="text-[10px] font-bold text-slate-300 uppercase">KM/H</span>
                  <span className="text-xs font-mono-hud font-bold text-amber-400">
                    {hud.vehicleKind === 'helicopter' ? `ALT ${hud.altitudeM}M` : `G${hud.gear}`}
                  </span>
                </div>
              </div>

              {/* Segmented Live RPM Tachometer Strip */}
              <div className="grid grid-cols-12 gap-0.5 mt-1.5" aria-label="Engine RPM">
                {Array.from({ length: 12 }).map((_, idx) => {
                  const lit = hud.rpmRatio * 12 >= idx + 1;
                  const segColor =
                    idx >= 9 ? 'bg-red-500' : idx >= 6 ? 'bg-amber-400' : 'bg-emerald-400';
                  return (
                    <div
                      key={idx}
                      className={`h-1.5 transition-colors duration-75 ${lit ? segColor : 'bg-white/10'}`}
                    />
                  );
                })}
              </div>

              <div className="pointer-events-auto flex items-center justify-end gap-2 mt-1.5 text-[11px] text-slate-300">
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onTriggerAction('horn');
                  }}
                  className={`cursor-pointer font-semibold ${
                    hud.sirenActive ? 'text-red-400' : 'hover:text-white'
                  }`}
                >
                  [H] {hud.vehicleKind === 'police' || hud.vehicleKind === 'swat' ? (hud.sirenActive ? 'Siren ON' : 'Siren') : 'Horn'}
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onCycleCamera();
                  }}
                  className="hover:text-white cursor-pointer"
                >
                  [V] {hud.cameraMode}
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onCycleRadio();
                  }}
                  className="hover:text-white cursor-pointer truncate max-w-[85px]"
                >
                  [R] {hud.radioStation.split('·')[0].trim()}
                </button>
              </div>
            </div>
          ) : (
            <div className="text-right text-[11px] text-slate-200/85 hud-text-stroke hidden sm:block">
              [Ctrl] Crouch · [C] Slide/Roll · [Space] Hood Vault · [1-4] Weapons · [E] Drive · [P] Mechanic
            </div>
          )}
        </div>
      </div>

      <GraphicsDrawer
        open={graphicsOpen}
        graphics={hud.graphics}
        mouseSensitivity={hud.mouseSensitivity}
        mouseAimLocked={hud.mouseAimLocked}
        onClose={onToggleGraphics}
        onUpdate={onUpdateGraphics}
        onSetSensitivity={onSetSensitivity}
        onToggleMouseAim={onToggleMouseAim}
      />
    </div>
  );
}
