import { Crosshair, Pause, Sliders, Sun, Volume2, VolumeX } from 'lucide-react';
import { GraphicsSettings, HudSnapshot, WeaponId } from '../game/types';
import { MinimapRadar } from './MinimapRadar';
import { GraphicsDrawer } from './GraphicsDrawer';

interface GameHudProps {
  hud: HudSnapshot;
  graphicsOpen: boolean;
  onToggleGraphics: () => void;
  onUpdateGraphics: (patch: Partial<GraphicsSettings>) => void;
  onPause: () => void;
  onToggleMute: () => void;
  onCycleTime: () => void;
  onSelectWeapon: (weapon: WeaponId) => void;
  onCycleCamera: () => void;
  onCycleRadio: () => void;
  onToggleMouseAim: () => void;
  onSetSensitivity: (value: number) => void;
}

const WEAPON_OPTIONS: { id: WeaponId; key: string; label: string }[] = [
  { id: 'unarmed', key: '1', label: 'Melee' },
  { id: 'pistol', key: '2', label: 'Pistol' },
  { id: 'carbine', key: '3', label: 'Carbine' },
];

export function GameHud({
  hud,
  graphicsOpen,
  onToggleGraphics,
  onUpdateGraphics,
  onPause,
  onToggleMute,
  onCycleTime,
  onSelectWeapon,
  onCycleCamera,
  onCycleRadio,
  onToggleMouseAim,
  onSetSensitivity,
}: GameHudProps) {
  const lowHp = hud.health > 0 && hud.health < 30;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 sm:p-6">
      {/* Subtle critical-HP red edge vignette */}
      {lowHp && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: 'inset 0 0 95px rgba(220, 38, 38, 0.55)',
          }}
        />
      )}

      {/* TOP ROW: Mission Strip (Top-Left) + GTA Classic Cash / Wanted / Utility (Top-Right) */}
      <div className="flex items-start justify-between gap-2 sm:gap-4 w-full min-w-0">
        {/* Top-Left: Quiet Active Mission Waypoint Info (zero pill boxes!) */}
        <div className="min-w-0 flex-1 max-w-[165px] sm:max-w-sm">
          {hud.missionTitle && (
            <div className="bg-[#0b0e14]/78 px-2.5 sm:px-3.5 py-1.5 sm:py-2 border-b-2 border-amber-500">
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
        </div>

        {/* Top-Right: Wanted Stars, Cash, Weapon, District + Compact Utility Buttons */}
        <div className="flex flex-col items-end gap-1 sm:gap-1.5 shrink-0">
          {/* Utility Icon Buttons Row */}
          <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5">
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

          {/* 5 Wanted Stars (Custom SVG hollow vs active stars) */}
          <div className="flex items-center gap-0.5 sm:gap-1 mt-0.5" aria-label={`Wanted level ${hud.wantedStars} of 5`}>
            {[1, 2, 3, 4, 5].map((starIdx) => {
              const active = starIdx <= hud.wantedStars;
              const fill = !active
                ? 'rgba(11, 14, 20, 0.72)'
                : hud.wantedFlashing
                ? '#f8fafc'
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

          {/* Cash Readout (Hero tabular numerals) */}
          <div
            data-testid="hud-cash"
            className="font-display text-2xl sm:text-4xl font-extrabold tracking-wide text-emerald-400 hud-num-stroke leading-none"
          >
            ${hud.cash.toLocaleString()}
          </div>

          {/* District & Clock clean unboxed typography */}
          <div className="flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs font-medium text-slate-100 hud-text-stroke">
            <span>{hud.district}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-hud text-amber-300">{hud.clockText}</span>
          </div>

          {/* Weapon Slots (On-foot quick switch) */}
          {!hud.inVehicle && (
            <div className="pointer-events-auto flex items-center gap-0.5 sm:gap-1 mt-1 bg-[#0b0e14]/82 p-0.5 sm:p-1 border border-white/12">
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

      {/* CENTER OVERLAYS: Dynamic Drag-Headshot Crosshair + Target HP Bar + Damage Hitmarker */}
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
                  hud.hitFeedback.zone === 'head'
                    ? 'text-red-500 text-lg'
                    : 'text-amber-300 text-sm'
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

      {/* BOTTOM ROW: Minimap Radar (Left) · Contextual Prompt (Center) · Speedometer (Right) */}
      <div className="flex items-end justify-between gap-4">
        <MinimapRadar hud={hud} onOpenMap={onPause} />

        {/* Contextual Interaction Prompt (Only visible when near a vehicle!) */}
        <div className="mb-3 flex flex-col items-center gap-1.5">
          {hud.interactPrompt && (
            <div
              data-testid="interact-prompt"
              className="bg-[#0b0e14]/88 border border-amber-400/70 px-4 py-1.5 text-sm font-semibold text-white shadow-[0_6px_18px_rgba(0,0,0,0.65)]"
            >
              {hud.interactPrompt}
            </div>
          )}
        </div>

        {/* Bottom-Right Vehicle Speedometer / Helicopter Altimeter */}
        <div className="flex flex-col items-end gap-1.5 min-w-[165px]">
          {hud.inVehicle ? (
            <div
              data-testid="vehicle-hud"
              className="bg-[#0b0e14]/84 border-b-2 border-amber-500 px-4 py-2.5 text-right shadow-[0_6px_22px_rgba(0,0,0,0.65)]"
            >
              <div className="text-[11px] font-semibold tracking-wider text-amber-400 uppercase">
                {hud.vehicleName}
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
              <div className="pointer-events-auto flex items-center justify-end gap-2 mt-1.5 text-[11px] text-slate-300">
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onCycleCamera();
                  }}
                  className="hover:text-white cursor-pointer"
                >
                  Cam [V]: {hud.cameraMode}
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onCycleRadio();
                  }}
                  className="hover:text-white cursor-pointer truncate max-w-[115px]"
                >
                  [R] {hud.radioStation.split('·')[0].trim()}
                </button>
              </div>
            </div>
          ) : (
            <div className="text-right text-[11px] text-slate-200/80 hud-text-stroke hidden sm:block">
              [J] Mouse Aim · [E] Supercar · [G] Sens &amp; FX · [T] Sky · [C] Roll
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
