import { useEffect, useRef } from 'react';
import { HudSnapshot } from '../game/types';

interface MinimapRadarProps {
  hud: HudSnapshot;
  onOpenMap: () => void;
}

const NS_ROADS = [-352, -264, -88, 0, 88, 176, 264];
const EW_ROADS = [-176, -88, 0, 88, 176, 264];

export function MinimapRadar({ hud, onOpenMap }: MinimapRadarProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const trailingHealthRef = useRef(hud.health);

  useEffect(() => {
    // Smooth trailing damage ghost bar
    if (hud.health < trailingHealthRef.current) {
      const id = window.setTimeout(() => {
        trailingHealthRef.current = hud.health;
      }, 360);
      return () => clearTimeout(id);
    }
    trailingHealthRef.current = hud.health;
  }, [hud.health]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.56;
    const scale = 0.42; // pixels per meter (~260m radius view)

    // Ocean base background
    ctx.fillStyle = '#0e283b';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(cx, cy);
    // Rotate map so player camera forward is always UP on radar!
    ctx.rotate(hud.playerHeading - Math.PI);

    const toScreenX = (wx: number) => (wx - hud.playerX) * scale;
    const toScreenY = (wz: number) => (wz - hud.playerZ) * scale;

    // Landmass footprint (City + Canyon + Airfield)
    ctx.fillStyle = '#252e3a';
    ctx.fillRect(toScreenX(-470), toScreenY(-540), 795 * scale, 860 * scale);

    // Northern Red Rock Ridge tint
    ctx.fillStyle = '#473128';
    ctx.fillRect(toScreenX(-470), toScreenY(-540), 795 * scale, 290 * scale);

    // Vice Beach Golden Sand Coastline strip
    ctx.fillStyle = '#807051';
    ctx.fillRect(toScreenX(-160), toScreenY(280), 485 * scale, 45 * scale);
    ctx.fillRect(toScreenX(285), toScreenY(-220), 45 * scale, 540 * scale);

    // Western Atlas Channel water strip
    ctx.fillStyle = '#0e283b';
    ctx.fillRect(toScreenX(-214), toScreenY(-240), 44 * scale, 500 * scale);

    // Solaris Central Park green block
    ctx.fillStyle = '#284a33';
    ctx.fillRect(toScreenX(-79), toScreenY(9), 70 * scale, 70 * scale);

    // Airfield Runway
    ctx.fillStyle = '#3f4856';
    ctx.fillRect(toScreenX(-373), toScreenY(200), 42 * scale, 310 * scale);

    // Road Grid (NS & EW)
    ctx.strokeStyle = '#626f82';
    ctx.lineWidth = Math.max(3, 16 * scale);
    ctx.beginPath();
    for (const rx of NS_ROADS) {
      ctx.moveTo(toScreenX(rx), toScreenY(-254));
      ctx.lineTo(toScreenX(rx), toScreenY(286));
    }
    for (const rz of EW_ROADS) {
      ctx.moveTo(toScreenX(-364), toScreenY(rz));
      ctx.lineTo(toScreenX(276), toScreenY(rz));
    }
    // Canyon Road to Observatory
    ctx.moveTo(toScreenX(0), toScreenY(-245));
    ctx.lineTo(toScreenX(0), toScreenY(-480));
    ctx.stroke();

    // Render world blips
    for (const blip of hud.blips) {
      const bx = toScreenX(blip.x);
      const by = toScreenY(blip.z);
      if (blip.kind === 'mission') {
        // Clamp golden mission marker to radar perimeter if outside view
        const maxR = Math.min(w, h) * 0.44;
        const dist = Math.hypot(bx, by);
        const px = dist > maxR ? (bx / dist) * maxR : bx;
        const py = dist > maxR ? (by / dist) * maxR : by;
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(px, py, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0b0e14';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else if (blip.kind === 'police') {
        ctx.fillStyle = hud.wantedFlashing ? '#ef4444' : '#3b82f6';
        ctx.beginPath();
        ctx.arc(bx, by, 3.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (blip.kind === 'helicopter') {
        ctx.fillStyle = '#22d3ee';
        ctx.fillRect(bx - 3.5, by - 3.5, 7, 7);
      } else if (blip.kind === 'ramp') {
        ctx.fillStyle = 'rgba(251, 191, 36, 0.55)';
        ctx.fillRect(bx - 2, by - 2, 4, 4);
      } else if (blip.kind === 'vehicle') {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.65)';
        ctx.beginPath();
        ctx.arc(bx, by, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();

    // Subtle radar inner frame border
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(1, 1, w - 2, h - 2);

    // Player Forward Directional Chevron at center
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#090d14';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [hud.playerX, hud.playerZ, hud.playerHeading, hud.blips, hud.wantedFlashing]);

  const hpPct = Math.max(0, Math.min(100, (hud.health / hud.maxHealth) * 100));
  const ghostPct = Math.max(hpPct, Math.min(100, (trailingHealthRef.current / hud.maxHealth) * 100));
  const armorPct = Math.max(0, Math.min(100, hud.armor));
  const energyPct = Math.max(0, Math.min(100, hud.inVehicle ? hud.nitroRatio * 100 : hud.stamina));

  return (
    <div className="pointer-events-auto flex flex-col gap-1.5 w-[212px] sm:w-[232px]">
      <button
        type="button"
        tabIndex={-1}
        onClick={(e) => {
          e.currentTarget.blur();
          onOpenMap();
        }}
        aria-label="Open Solaris Bay map and fast travel"
        className="relative overflow-hidden border-2 border-[#0b0e14] bg-[#0e283b] shadow-[0_6px_22px_rgba(0,0,0,0.65)] cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
      >
        <canvas ref={canvasRef} width={232} height={138} className="block w-full h-[126px] sm:h-[138px]" />
        <span className="absolute top-1.5 left-2 text-[10px] font-semibold tracking-wider text-white/85 uppercase hud-text-stroke">
          N · GPS
        </span>
      </button>

      {/* Classic GTA Integrated Vitality Bars flush beneath Minimap */}
      <div className="grid grid-cols-12 gap-1 bg-[#0b0e14]/90 p-1 shadow-[0_4px_14px_rgba(0,0,0,0.6)]">
        {/* Health Bar with trailing ghost damage indicator */}
        <div className="col-span-6 relative h-2.5 bg-[#1e2620] overflow-hidden" aria-label={`Health ${hud.health}%`}>
          <div
            className="absolute inset-y-0 left-0 bg-red-500/75 transition-all duration-300"
            style={{ width: `${ghostPct}%` }}
          />
          <div
            className={`absolute inset-y-0 left-0 transition-all duration-100 ${
              hpPct < 30 ? 'bg-red-500' : 'bg-emerald-500'
            }`}
            style={{ width: `${hpPct}%` }}
          />
        </div>
        {/* Armor Bar */}
        <div className="col-span-3 relative h-2.5 bg-[#16222c] overflow-hidden" aria-label={`Armor ${hud.armor}%`}>
          <div className="absolute inset-y-0 left-0 bg-sky-400 transition-all duration-100" style={{ width: `${armorPct}%` }} />
        </div>
        {/* Stamina / Nitro Bar */}
        <div
          className="col-span-3 relative h-2.5 bg-[#292316] overflow-hidden"
          aria-label={hud.inVehicle ? 'Nitro boost' : 'Stamina'}
        >
          <div className="absolute inset-y-0 left-0 bg-amber-400 transition-all duration-100" style={{ width: `${energyPct}%` }} />
        </div>
      </div>
    </div>
  );
}
