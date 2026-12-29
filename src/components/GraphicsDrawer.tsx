import { Sliders, X } from 'lucide-react';
import { GraphicsSettings } from '../game/types';

interface GraphicsDrawerProps {
  open: boolean;
  graphics: GraphicsSettings;
  mouseSensitivity: number;
  mouseAimLocked: boolean;
  onClose: () => void;
  onUpdate: (patch: Partial<GraphicsSettings>) => void;
  onSetSensitivity: (value: number) => void;
  onToggleMouseAim: () => void;
}

const TOGGLES: { key: keyof Omit<GraphicsSettings, 'exposure'>; label: string; desc: string }[] = [
  { key: 'interiorMapping', label: '3D Interior Mapping', desc: 'Parallax virtual rooms inside skyscrapers' },
  { key: 'wetRoad', label: 'Wet Roughness Puddles', desc: 'Mirror-smooth puddle specular map' },
  { key: 'planarReflections', label: 'Planar Reflections', desc: 'Real-time mirror pools & wet boulevard' },
  { key: 'volumetricLight', label: 'Volumetric Light', desc: 'Sun god rays, chandeliers & beams' },
  { key: 'bloom', label: 'Unreal Emissive Bloom', desc: 'LED headlights, neon & chandeliers' },
  { key: 'dof', label: 'Cinema Depth of Field', desc: 'Optical background bokeh focus' },
  { key: 'motionBlur', label: 'Speed Motion Blur', desc: 'Radial velocity blur while racing' },
];

export function GraphicsDrawer({
  open,
  graphics,
  mouseSensitivity,
  mouseAimLocked,
  onClose,
  onUpdate,
  onSetSensitivity,
  onToggleMouseAim,
}: GraphicsDrawerProps) {
  if (!open) return null;

  return (
    <div
      data-testid="graphics-drawer"
      className="fixed top-16 right-4 sm:right-6 z-20 w-72 bg-[#0b0e14]/94 border border-amber-500/45 shadow-[0_14px_38px_rgba(0,0,0,0.82)] pointer-events-auto"
    >
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-white/12">
        <div className="flex items-center gap-2 text-xs font-bold tracking-wider uppercase text-amber-400">
          <Sliders className="w-3.5 h-3.5" />
          <span>Controls &amp; Realism FX</span>
        </div>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Close Realism FX drawer"
          onClick={(e) => {
            e.currentTarget.blur();
            onClose();
          }}
          className="text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-3 space-y-2">
        {/* Player Aim Sensitivity & [J] Mouse Screen Lock */}
        <div className="pb-2 border-b border-white/12 space-y-2">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMouseAim();
            }}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 bg-white/[0.05] hover:bg-white/[0.1] border border-white/12 text-left cursor-pointer transition-colors"
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white leading-tight">Mouse Screen Lock [J]</div>
              <div className="text-[10px] text-slate-400 truncate">Move mouse to aim · Drag up = Headshot</div>
            </div>
            <span
              className={`px-1.5 py-0.5 text-[10px] font-mono-hud font-bold uppercase shrink-0 ${
                mouseAimLocked ? 'bg-sky-400 text-[#0b0e14]' : 'bg-slate-800 text-slate-400'
              }`}
            >
              {mouseAimLocked ? 'ON' : 'OFF'}
            </span>
          </button>

          <div>
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-200 mb-1">
              <label htmlFor="mouse-sensitivity-slider">Aim Sensitivity</label>
              <span className="font-mono-hud text-amber-400">{mouseSensitivity.toFixed(2)}x</span>
            </div>
            <input
              id="mouse-sensitivity-slider"
              type="range"
              min={0.25}
              max={2.5}
              step={0.05}
              value={mouseSensitivity}
              onChange={(e) => onSetSensitivity(parseFloat(e.target.value))}
              className="w-full accent-amber-500 cursor-pointer"
            />
          </div>
        </div>

        {TOGGLES.map((t) => {
          const active = graphics[t.key];
          return (
            <button
              key={t.key}
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onUpdate({ [t.key]: !active });
              }}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-left cursor-pointer transition-colors"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white leading-tight">{t.label}</div>
                <div className="text-[10px] text-slate-400 truncate">{t.desc}</div>
              </div>
              <span
                className={`px-1.5 py-0.5 text-[10px] font-mono-hud font-bold uppercase shrink-0 ${
                  active ? 'bg-amber-500 text-[#0b0e14]' : 'bg-slate-800 text-slate-400'
                }`}
              >
                {active ? 'ON' : 'OFF'}
              </span>
            </button>
          );
        })}

        {/* ACES Filmic Tone Mapping Exposure Slider */}
        <div className="pt-1.5 border-t border-white/10">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-200 mb-1">
            <span>ACES Filmic Exposure</span>
            <span className="font-mono-hud text-amber-400">{graphics.exposure.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.85}
            max={1.45}
            step={0.05}
            value={graphics.exposure}
            onChange={(e) => onUpdate({ exposure: parseFloat(e.target.value) })}
            className="w-full accent-amber-500 cursor-pointer"
          />
        </div>
      </div>
    </div>
  );
}
