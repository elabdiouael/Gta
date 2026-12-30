import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphaltMap: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  asphaltNormalMap: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  intersectionMap: THREE.CanvasTexture;
  skyscraperMap: THREE.CanvasTexture;
  skyscraperEmissive: THREE.CanvasTexture;
  artDecoMap: THREE.CanvasTexture;
  sidewalkMap: THREE.CanvasTexture;
  sidewalkNormalMap: THREE.CanvasTexture;
  carbonMap: THREE.CanvasTexture;
  carbonNormalMap: THREE.CanvasTexture;
  licensePlateMap: THREE.CanvasTexture;
  palaceMarbleMap: THREE.CanvasTexture;
  buildingAoMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  helipadMap: THREE.CanvasTexture;
  runwayMap: THREE.CanvasTexture;
  dispose: () => void;
}

function configureTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Deterministic 2D smooth value noise for seamless organic rain puddles & asphalt micro-variation.
 */
function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function tileableValueNoise(u: number, v: number, periodX: number, periodY: number): number {
  const gx = u * periodX;
  const gy = v * periodY;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const ix0 = ((x0 % periodX) + periodX) % periodX;
  const iy0 = ((y0 % periodY) + periodY) % periodY;
  const ix1 = (ix0 + 1) % periodX;
  const iy1 = (iy0 + 1) % periodY;

  const n00 = hash2(ix0, iy0);
  const n10 = hash2(ix1, iy0);
  const n01 = hash2(ix0, iy1);
  const n11 = hash2(ix1, iy1);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

/**
 * Generates a seamless tangent-space RGB Normal Map from a grayscale height canvas via 3x3 Sobel filter.
 */
function createNormalMapFromHeight(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d', { willReadFrequently: true })!;
  const src = hCtx.getImageData(0, 0, w, h).data;

  const normCanvas = document.createElement('canvas');
  normCanvas.width = w;
  normCanvas.height = h;
  const nCtx = normCanvas.getContext('2d')!;
  const outImg = nCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = tr + 2 * r + br - (tl + 2 * l + bl);
      const dY = bl + 2 * b + br - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  nCtx.putImageData(outImg, 0, 0);
  return configureTexture(normCanvas, maxAnisotropy, false, repeatX, repeatY);
}

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTextureSet {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  // =========================================================================
  // 1. 1024x1024 PHOTOREALISTIC ASPHALT ROAD SUITE (Albedo + Normal + Wet Puddle Roughness)
  // =========================================================================
  const ASPHALT_SZ = 1024;
  const asphaltCanvas = document.createElement('canvas');
  asphaltCanvas.width = ASPHALT_SZ;
  asphaltCanvas.height = ASPHALT_SZ;
  const actx = asphaltCanvas.getContext('2d', { willReadFrequently: true })!;

  const asphaltHeightCanvas = document.createElement('canvas');
  asphaltHeightCanvas.width = 512;
  asphaltHeightCanvas.height = 512;
  const ahctx = asphaltHeightCanvas.getContext('2d', { willReadFrequently: true })!;

  // Base weathered dark slate bitumen
  actx.fillStyle = '#1d2129';
  actx.fillRect(0, 0, ASPHALT_SZ, ASPHALT_SZ);
  ahctx.fillStyle = '#808080';
  ahctx.fillRect(0, 0, 512, 512);

  // Fine smooth tarmac micro-aggregate heightfield (NO big cobblestone blobs!)
  const aImg = actx.getImageData(0, 0, ASPHALT_SZ, ASPHALT_SZ);
  const aData = aImg.data;
  const hImg = ahctx.getImageData(0, 0, 512, 512);
  const hData = hImg.data;

  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const u = x / 512;
      const v = y / 512;
      const microRoll = tileableValueNoise(u, v, 8, 8) * 0.08;
      const fineGrit = hash2(x * 1.13, y * 1.71) * 0.28 + hash2(x * 2.7, y * 3.1) * 0.14;
      const hVal = Math.max(0, Math.min(255, Math.round((0.35 + microRoll + fineGrit) * 255)));
      const idx = (y * 512 + x) * 4;
      hData[idx] = hVal;
      hData[idx + 1] = hVal;
      hData[idx + 2] = hVal;
      hData[idx + 3] = 255;
    }
  }
  ahctx.putImageData(hImg, 0, 0);

  // Populate crisp 1024px mineral stone aggregate & rich dark satin macadam colour
  for (let y = 0; y < ASPHALT_SZ; y++) {
    const v = y / ASPHALT_SZ;
    for (let x = 0; x < ASPHALT_SZ; x++) {
      const u = x / ASPHALT_SZ;
      const nMacro = tileableValueNoise(u, v, 6, 6);
      const nFine = hash2(x * 0.91, y * 1.37);
      const pebble = nFine > 0.94 ? 11 : nFine < 0.06 ? -6 : (nFine - 0.5) * 9;
      const base = 22 + (nMacro - 0.5) * 7 + pebble;
      const idx = (y * ASPHALT_SZ + x) * 4;
      aData[idx] = Math.max(11, Math.min(48, base));
      aData[idx + 1] = Math.max(13, Math.min(52, base + 2));
      aData[idx + 2] = Math.max(16, Math.min(58, base + 5));
      aData[idx + 3] = 255;
    }
  }
  actx.putImageData(aImg, 0, 0);

  // Longitudinal tire-track oil sheen darkening (4 realistic wheel tracks across 2 lanes)
  const wheelTracks = [165, 315, 705, 855];
  for (const tx of wheelTracks) {
    const g = actx.createLinearGradient(tx - 58, 0, tx + 58, 0);
    g.addColorStop(0, 'rgba(7, 9, 14, 0)');
    g.addColorStop(0.5, 'rgba(7, 9, 14, 0.36)');
    g.addColorStop(1, 'rgba(7, 9, 14, 0)');
    actx.fillStyle = g;
    actx.fillRect(tx - 58, 0, 116, ASPHALT_SZ);
  }

  // Realistic jagged bitumen tar-sealant cracks (drawn into BOTH albedo and heightfield!)
  actx.strokeStyle = 'rgba(7, 8, 12, 0.78)';
  actx.lineWidth = 2.4;
  ahctx.strokeStyle = 'rgba(22, 22, 22, 0.9)';
  ahctx.lineWidth = 1.6;
  for (let c = 0; c < 11; c++) {
    let cx = 90 + ((c * 149) % 840);
    let cy = (c * 173) % ASPHALT_SZ;
    actx.beginPath();
    ahctx.beginPath();
    actx.moveTo(cx, cy);
    ahctx.moveTo(cx * 0.5, cy * 0.5);
    for (let s = 0; s < 8; s++) {
      cx += (hash2(c + s * 3.1, s * 7.7) - 0.5) * 44;
      cy += 24 + hash2(s * 2.3, c * 5.9) * 30;
      actx.lineTo(cx, cy);
      ahctx.lineTo(cx * 0.5, cy * 0.5);
    }
    actx.stroke();
    ahctx.stroke();
  }

  // Gutter curb Ambient Occlusion + subtle concrete dust runoff at road shoulders
  const aoLeft = actx.createLinearGradient(0, 0, 92, 0);
  aoLeft.addColorStop(0, 'rgba(6, 8, 12, 0.85)');
  aoLeft.addColorStop(0.45, 'rgba(28, 30, 34, 0.35)');
  aoLeft.addColorStop(1, 'rgba(6, 8, 12, 0)');
  actx.fillStyle = aoLeft;
  actx.fillRect(0, 0, 92, ASPHALT_SZ);

  const aoRight = actx.createLinearGradient(ASPHALT_SZ, 0, ASPHALT_SZ - 92, 0);
  aoRight.addColorStop(0, 'rgba(6, 8, 12, 0.85)');
  aoRight.addColorStop(0.45, 'rgba(28, 30, 34, 0.35)');
  aoRight.addColorStop(1, 'rgba(6, 8, 12, 0)');
  actx.fillStyle = aoRight;
  actx.fillRect(ASPHALT_SZ - 92, 0, 92, ASPHALT_SZ);

  // Concrete storm-gutter lip strip along road edges
  actx.fillStyle = 'rgba(130, 134, 140, 0.32)';
  actx.fillRect(0, 0, 26, ASPHALT_SZ);
  actx.fillRect(ASPHALT_SZ - 26, 0, 26, ASPHALT_SZ);

  // Weathered Thermoplastic Road Markings (subtle chipped asphalt specks over paint so it looks real, never flat!)
  const drawWeatheredStripe = (x: number, y: number, w: number, h: number, color: string) => {
    actx.fillStyle = color;
    actx.fillRect(x, y, w, h);
    // Slight height bump for thick thermoplastic paint
    ahctx.fillStyle = 'rgba(220, 220, 220, 0.42)';
    ahctx.fillRect(x * 0.5, y * 0.5, Math.max(1, w * 0.5), h * 0.5);
    // Weathering chips
    actx.fillStyle = 'rgba(24, 28, 36, 0.48)';
    for (let i = 0; i < Math.floor((w * h) / 140); i++) {
      const rx = x + hash2(x + i * 1.9, y + i * 0.7) * w;
      const ry = y + hash2(y + i * 2.7, x + i * 1.3) * h;
      actx.fillRect(rx, ry, 2.5, 4);
    }
  };

  // Solid edge shoulder lines
  drawWeatheredStripe(54, 0, 12, ASPHALT_SZ, 'rgba(232, 237, 244, 0.86)');
  drawWeatheredStripe(ASPHALT_SZ - 66, 0, 12, ASPHALT_SZ, 'rgba(232, 237, 244, 0.86)');

  // Double warm-amber median divider lines
  drawWeatheredStripe(494, 0, 12, ASPHALT_SZ, '#e29e21');
  drawWeatheredStripe(518, 0, 12, ASPHALT_SZ, '#e29e21');

  // Dashed lane separators + Crisp Cat's-Eye Reflector Studs
  for (let y = 24; y < ASPHALT_SZ; y += 192) {
    drawWeatheredStripe(272, y, 10, 96, 'rgba(238, 242, 247, 0.84)');
    drawWeatheredStripe(742, y, 10, 96, 'rgba(238, 242, 247, 0.84)');

    // Cat's-eye metallic road reflector studs between dashes & along center median
    actx.fillStyle = '#fef08a';
    actx.fillRect(509, y + 42, 6, 10);
    actx.fillStyle = '#e2e8f0';
    actx.fillRect(274, y + 136, 6, 9);
    actx.fillRect(744, y + 136, 6, 9);
  }

  // Recessed Cast-Iron Storm Drain Grates along outer road gutters
  for (const gx of [30, ASPHALT_SZ - 50]) {
    for (const gy of [210, 720]) {
      actx.fillStyle = '#0c0f15';
      actx.fillRect(gx, gy, 20, 44);
      actx.fillStyle = '#384152';
      for (let slot = 4; slot < 40; slot += 7) {
        actx.fillRect(gx + 2, gy + slot, 16, 3);
      }
    }
  }

  // Subtle Weathered Thermoplastic Directional Lane Arrows (right-hand traffic flow)
  const drawLaneArrow = (cx: number, cy: number, dirSign: 1 | -1) => {
    actx.save();
    actx.translate(cx, cy);
    if (dirSign < 0) actx.rotate(Math.PI);
    actx.fillStyle = 'rgba(226, 232, 240, 0.34)';
    // Arrow shaft
    actx.fillRect(-7, -18, 14, 42);
    // Arrow head pointing toward -Y (forward along lane)
    actx.beginPath();
    actx.moveTo(0, -44);
    actx.lineTo(22, -14);
    actx.lineTo(-22, -14);
    actx.closePath();
    actx.fill();
    actx.restore();
  };
  drawLaneArrow(168, 512, 1);
  drawLaneArrow(392, 512, 1);
  drawLaneArrow(632, 512, -1);
  drawLaneArrow(856, 512, -1);

  // 2. Organic Multi-Octave Wet-Asphalt Puddle Roughness Map (Zero repeating polka-dots!)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 512;
  roughCanvas.height = 512;
  const roctx = roughCanvas.getContext('2d')!;
  const rImg = roctx.createImageData(512, 512);
  const rData = rImg.data;

  for (let y = 0; y < 512; y++) {
    const v = y / 512;
    for (let x = 0; x < 512; x++) {
      const u = x / 512;
      // Seamless multi-octave warped puddle mask
      const warpX = tileableValueNoise(u, v, 3, 4) * 0.18;
      const warpY = tileableValueNoise(u + 0.37, v + 0.61, 3, 4) * 0.18;
      const fbm =
        tileableValueNoise(u + warpX, v + warpY, 3, 5) * 0.56 +
        tileableValueNoise(u - warpY * 0.5, v + warpX * 0.5, 7, 10) * 0.3 +
        tileableValueNoise(u, v, 18, 24) * 0.14;

      // Smooth, subtle coastal damp satin sheen (no harsh blotchy white/grey spots!)
      let rough = 0.84;
      if (fbm < 0.36) {
        const t = Math.max(0, Math.min(1, (0.36 - fbm) / 0.16));
        rough = 0.8 - t * 0.48; // Smooth damp reflections down to ~0.32
      } else {
        rough = 0.78 + (fbm - 0.36) * 0.22;
      }

      // Glossy subtle tire-worn tracks
      const distL = Math.min(Math.abs(u - 0.16), Math.abs(u - 0.31));
      const distR = Math.min(Math.abs(u - 0.69), Math.abs(u - 0.84));
      const trackD = Math.min(distL, distR);
      if (trackD < 0.065) {
        const tr = 1 - trackD / 0.065;
        rough = Math.min(rough, 0.62 - tr * 0.18);
      }

      // Subtle damp gutter sheen along road curb edges
      const edgeDist = Math.min(u, 1 - u);
      if (edgeDist < 0.05) {
        rough *= 0.72 + (edgeDist / 0.05) * 0.28;
      }

      const byte = Math.max(64, Math.min(238, Math.round(rough * 255)));
      const idx = (y * 512 + x) * 4;
      rData[idx] = byte;
      rData[idx + 1] = byte;
      rData[idx + 2] = byte;
      rData[idx + 3] = 255;
    }
  }
  roctx.putImageData(rImg, 0, 0);

  // 2B. Dedicated Seamless Intersection Asphalt Pad (eliminates overlapping NS/EW yellow lines!)
  const interCanvas = document.createElement('canvas');
  interCanvas.width = 512;
  interCanvas.height = 512;
  const ictx = interCanvas.getContext('2d')!;
  const iImg = ictx.createImageData(512, 512);
  const iData = iImg.data;
  for (let y = 0; y < 512; y++) {
    const v = y / 512;
    for (let x = 0; x < 512; x++) {
      const u = x / 512;
      const nMacro = tileableValueNoise(u, v, 5, 5);
      const nFine = hash2(x * 1.19, y * 0.83);
      const base = 27 + (nMacro - 0.5) * 12 + (nFine - 0.5) * 14;
      const idx = (y * 512 + x) * 4;
      iData[idx] = Math.max(12, Math.min(68, base));
      iData[idx + 1] = Math.max(14, Math.min(72, base + 2));
      iData[idx + 2] = Math.max(17, Math.min(80, base + 6));
      iData[idx + 3] = 255;
    }
  }
  ictx.putImageData(iImg, 0, 0);

  // Curved dark rubber turning scuffs inside intersection
  ictx.strokeStyle = 'rgba(8, 10, 14, 0.34)';
  ictx.lineWidth = 22;
  const corners = [
    [0, 0],
    [512, 0],
    [0, 512],
    [512, 512],
  ];
  for (const [cx, cy] of corners) {
    ictx.beginPath();
    ictx.arc(cx, cy, 170, 0, Math.PI * 2);
    ictx.stroke();
    ictx.beginPath();
    ictx.arc(cx, cy, 225, 0, Math.PI * 2);
    ictx.stroke();
  }
  // Subtle paving seam box + stop-bar perimeter fade
  ictx.strokeStyle = 'rgba(10, 12, 16, 0.55)';
  ictx.lineWidth = 3;
  ictx.strokeRect(4, 4, 504, 504);

  // Asphalt bump canvas (reused for ocean shimmer & subtle micro-bump)
  const asphaltBumpCanvas = document.createElement('canvas');
  asphaltBumpCanvas.width = 256;
  asphaltBumpCanvas.height = 256;
  const abctx = asphaltBumpCanvas.getContext('2d')!;
  abctx.fillStyle = '#808080';
  abctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6500; i++) {
    const x = (i * 53) % 256;
    const y = (i * 131) % 256;
    const g = 88 + (i % 80);
    abctx.fillStyle = `rgb(${g},${g},${g})`;
    abctx.fillRect(x, y, 2, 2);
  }

  // =========================================================================
  // 3. Skyscraper Curtain Wall + Emissive Window Grid
  // =========================================================================
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 512;
  skyCanvas.height = 512;
  const sctx = skyCanvas.getContext('2d')!;
  sctx.fillStyle = '#1b2736';
  sctx.fillRect(0, 0, 512, 512);

  const skyEmissiveCanvas = document.createElement('canvas');
  skyEmissiveCanvas.width = 512;
  skyEmissiveCanvas.height = 512;
  const sectx = skyEmissiveCanvas.getContext('2d')!;
  sectx.fillStyle = '#000000';
  sectx.fillRect(0, 0, 512, 512);

  const cols = 8;
  const rows = 16;
  const cw = 512 / cols;
  const ch = 512 / rows;

  for (let r = 0; r < rows; r++) {
    sctx.fillStyle = '#141e2b';
    sctx.fillRect(0, r * ch, 512, 7);
    for (let c = 0; c < cols; c++) {
      const hash = ((r * 37 + c * 71) * 19) % 100;
      const wx = c * cw + 5;
      const wy = r * ch + 9;
      const ww = cw - 10;
      const wh = ch - 12;

      const shade = hash < 35 ? '#2f4966' : hash < 70 ? '#243c54' : '#3a5978';
      sctx.fillStyle = shade;
      sctx.fillRect(wx, wy, ww, wh);
      sctx.fillStyle = 'rgba(205, 228, 250, 0.18)';
      sctx.fillRect(wx, wy, ww, wh * 0.42);

      if (hash > 54) {
        const warm = hash % 3 !== 0;
        sectx.fillStyle = warm ? '#ffd18a' : '#a8deff';
        sectx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
      }
    }
  }

  // =========================================================================
  // 4. Coastal Art-Deco Limestone Facade with Recessed AO Shadows
  // =========================================================================
  const decoCanvas = document.createElement('canvas');
  decoCanvas.width = 512;
  decoCanvas.height = 512;
  const dctx = decoCanvas.getContext('2d')!;
  dctx.fillStyle = '#eee3d3';
  dctx.fillRect(0, 0, 512, 512);

  for (let r = 0; r < 10; r++) {
    const y = r * 51.2;
    dctx.fillStyle = '#cfc0ac';
    dctx.fillRect(0, y, 512, 8);
    dctx.fillStyle = 'rgba(20, 15, 10, 0.18)';
    dctx.fillRect(0, y + 8, 512, 5);
    for (let c = 0; c < 6; c++) {
      const x = c * 85.3 + 12;
      dctx.fillStyle = '#243445';
      dctx.fillRect(x, y + 14, 58, 28);
      dctx.strokeStyle = '#f8f2e9';
      dctx.lineWidth = 3;
      dctx.strokeRect(x, y + 14, 58, 28);
    }
  }

  // =========================================================================
  // 5. Architectural Granite Sidewalk Paver Tiles + Beveled Grout Normal Map
  // =========================================================================
  const sideCanvas = document.createElement('canvas');
  sideCanvas.width = 512;
  sideCanvas.height = 512;
  const sdctx = sideCanvas.getContext('2d')!;

  const sideHeightCanvas = document.createElement('canvas');
  sideHeightCanvas.width = 256;
  sideHeightCanvas.height = 256;
  const sdhctx = sideHeightCanvas.getContext('2d')!;
  sdhctx.fillStyle = '#d8d8d8';
  sdhctx.fillRect(0, 0, 256, 256);

  // Subtle tonal stone slab variation (warm architectural sandstone-concrete blocks)
  const tileSz = 128;
  for (let ty = 0; ty < 4; ty++) {
    for (let tx = 0; tx < 4; tx++) {
      const tone = Math.round(176 + (hash2(tx * 3.7, ty * 5.3) - 0.5) * 10);
      sdctx.fillStyle = `rgb(${tone + 4}, ${tone + 1}, ${tone - 3})`;
      sdctx.fillRect(tx * tileSz, ty * tileSz, tileSz, tileSz);
    }
  }
  // Fine stone mineral speckle
  for (let i = 0; i < 5500; i++) {
    const x = (i * 67) % 512;
    const y = (i * 151) % 512;
    sdctx.fillStyle = i % 2 === 0 ? 'rgba(255,252,245,0.06)' : 'rgba(28,32,40,0.05)';
    sdctx.fillRect(x, y, 2, 2);
  }
  // Crisp understated architectural expansion joints
  sdctx.strokeStyle = 'rgba(72, 76, 84, 0.34)';
  sdctx.lineWidth = 2.5;
  sdhctx.strokeStyle = '#787878';
  sdhctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += tileSz) {
    sdctx.beginPath();
    sdctx.moveTo(i, 0);
    sdctx.lineTo(i, 512);
    sdctx.stroke();
    sdctx.beginPath();
    sdctx.moveTo(0, i);
    sdctx.lineTo(512, i);
    sdctx.stroke();

    const hi = i * 0.5;
    sdhctx.beginPath();
    sdhctx.moveTo(hi, 0);
    sdhctx.lineTo(hi, 256);
    sdhctx.stroke();
    sdhctx.beginPath();
    sdhctx.moveTo(0, hi);
    sdhctx.lineTo(256, hi);
    sdhctx.stroke();
  }

  // =========================================================================
  // 6. Woven Carbon Fiber Albedo + Normal Map (supercar aero splitters & diffusers)
  // =========================================================================
  const carbonCanvas = document.createElement('canvas');
  carbonCanvas.width = 128;
  carbonCanvas.height = 128;
  const cctx = carbonCanvas.getContext('2d')!;
  const carbonHeight = document.createElement('canvas');
  carbonHeight.width = 128;
  carbonHeight.height = 128;
  const chctx = carbonHeight.getContext('2d')!;

  cctx.fillStyle = '#11141a';
  cctx.fillRect(0, 0, 128, 128);
  chctx.fillStyle = '#606060';
  chctx.fillRect(0, 0, 128, 128);

  for (let y = 0; y < 128; y += 8) {
    for (let x = 0; x < 128; x += 8) {
      const shift = (y / 8) % 2 === 0 ? 0 : 4;
      cctx.fillStyle = '#272e3b';
      cctx.fillRect((x + shift) % 128, y, 4, 4);
      cctx.fillStyle = '#191e27';
      cctx.fillRect((x + shift + 4) % 128, y + 4, 4, 4);

      chctx.fillStyle = '#c8c8c8';
      chctx.fillRect((x + shift) % 128, y, 4, 4);
      chctx.fillStyle = '#929292';
      chctx.fillRect((x + shift + 4) % 128, y + 4, 4, 4);
    }
  }

  // 6B. Luxury Solaris Vehicle License Plate Texture ("SOLARIS · 07")
  const plateCanvas = document.createElement('canvas');
  plateCanvas.width = 256;
  plateCanvas.height = 64;
  const plctx = plateCanvas.getContext('2d')!;
  plctx.fillStyle = '#f4f6fa';
  plctx.fillRect(0, 0, 256, 64);
  // Blue euro/royal strip on left
  plctx.fillStyle = '#1d4ed8';
  plctx.fillRect(0, 0, 32, 64);
  plctx.fillStyle = '#fbbf24';
  plctx.font = 'bold 13px sans-serif';
  plctx.fillText('MA', 6, 46);
  // Dark plate frame & embossed characters
  plctx.strokeStyle = '#0f172a';
  plctx.lineWidth = 4;
  plctx.strokeRect(2, 2, 252, 60);
  plctx.fillStyle = '#0f172a';
  plctx.font = '900 34px monospace';
  plctx.textAlign = 'center';
  plctx.fillText('SOLARIS 7', 142, 44);

  // =========================================================================
  // 7. Moroccan-Andalusian Marble & Gilded Zellige Pattern (Grand Palais Solaris)
  // =========================================================================
  const palaceCanvas = document.createElement('canvas');
  palaceCanvas.width = 512;
  palaceCanvas.height = 512;
  const pctx = palaceCanvas.getContext('2d')!;
  pctx.fillStyle = '#f6efe4';
  pctx.fillRect(0, 0, 512, 512);
  pctx.strokeStyle = 'rgba(180, 160, 132, 0.28)';
  pctx.lineWidth = 2;
  for (let v = 0; v < 18; v++) {
    pctx.beginPath();
    pctx.moveTo(0, v * 30);
    pctx.bezierCurveTo(170, v * 30 + 25, 340, v * 30 - 20, 512, v * 30 + 10);
    pctx.stroke();
  }
  pctx.fillStyle = '#d4a13c';
  pctx.fillRect(0, 46, 512, 10);
  pctx.fillRect(0, 456, 512, 12);
  pctx.strokeStyle = '#c58d26';
  pctx.lineWidth = 2.5;
  for (let x = 0; x < 512; x += 32) {
    pctx.beginPath();
    pctx.moveTo(x + 16, 64);
    pctx.lineTo(x + 30, 80);
    pctx.lineTo(x + 16, 96);
    pctx.lineTo(x + 2, 80);
    pctx.closePath();
    pctx.stroke();
  }

  // 8. Vertical Architectural Ambient Occlusion Map
  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = 64;
  aoCanvas.height = 256;
  const aog = aoCanvas.getContext('2d')!;
  const aoGrad = aog.createLinearGradient(0, 0, 0, 256);
  aoGrad.addColorStop(0, '#ffffff');
  aoGrad.addColorStop(0.75, '#f2f2f2');
  aoGrad.addColorStop(0.94, '#a8a8a8');
  aoGrad.addColorStop(1, '#585858');
  aog.fillStyle = aoGrad;
  aog.fillRect(0, 0, 64, 256);

  // 9. Soft Radial Contact Shadow Disc (grounded tight dark core + soft penumbra)
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const shctx = shadowCanvas.getContext('2d')!;
  const grad = shctx.createRadialGradient(64, 64, 12, 64, 64, 62);
  grad.addColorStop(0, 'rgba(3, 5, 9, 0.88)');
  grad.addColorStop(0.55, 'rgba(3, 5, 9, 0.45)');
  grad.addColorStop(1, 'rgba(3, 5, 9, 0.0)');
  shctx.fillStyle = grad;
  shctx.fillRect(0, 0, 128, 128);

  // 10. Helipad Landing Pad Texture
  const heliCanvas = document.createElement('canvas');
  heliCanvas.width = 512;
  heliCanvas.height = 512;
  const hctx = heliCanvas.getContext('2d')!;
  hctx.fillStyle = '#262b35';
  hctx.fillRect(0, 0, 512, 512);
  hctx.strokeStyle = '#f59e0b';
  hctx.lineWidth = 22;
  hctx.beginPath();
  hctx.arc(256, 256, 210, 0, Math.PI * 2);
  hctx.stroke();
  hctx.fillStyle = '#f8fafc';
  hctx.fillRect(156, 124, 42, 264);
  hctx.fillRect(314, 124, 42, 264);
  hctx.fillRect(156, 235, 200, 42);

  // 11. Airfield Runway Texture
  const runCanvas = document.createElement('canvas');
  runCanvas.width = 512;
  runCanvas.height = 512;
  const rctx = runCanvas.getContext('2d')!;
  rctx.fillStyle = '#232830';
  rctx.fillRect(0, 0, 512, 512);
  rctx.fillStyle = '#e2e8f0';
  rctx.fillRect(18, 0, 10, 512);
  rctx.fillRect(484, 0, 10, 512);
  for (let y = 24; y < 512; y += 128) {
    rctx.fillRect(246, y, 20, 68);
  }

  const asphaltMap = configureTexture(asphaltCanvas, maxAniso, true, 1, 1);
  const asphaltBump = configureTexture(asphaltBumpCanvas, maxAniso, false, 4, 4);
  const asphaltNormalMap = createNormalMapFromHeight(asphaltHeightCanvas, 0.72, maxAniso, 1, 1);
  const asphaltRoughness = configureTexture(roughCanvas, maxAniso, false, 1, 1);
  const intersectionMap = configureTexture(interCanvas, maxAniso, true, 1, 1);
  const skyscraperMap = configureTexture(skyCanvas, maxAniso, true, 1, 2);
  const skyscraperEmissive = configureTexture(skyEmissiveCanvas, maxAniso, true, 1, 2);
  const artDecoMap = configureTexture(decoCanvas, maxAniso, true, 1, 1);
  const sidewalkMap = configureTexture(sideCanvas, maxAniso, true, 8, 8);
  const sidewalkNormalMap = createNormalMapFromHeight(sideHeightCanvas, 1.45, maxAniso, 8, 8);
  const carbonMap = configureTexture(carbonCanvas, maxAniso, true, 6, 6);
  const carbonNormalMap = createNormalMapFromHeight(carbonHeight, 1.1, maxAniso, 6, 6);
  const licensePlateMap = configureTexture(plateCanvas, maxAniso, true, 1, 1);
  licensePlateMap.wrapS = THREE.ClampToEdgeWrapping;
  licensePlateMap.wrapT = THREE.ClampToEdgeWrapping;
  const palaceMarbleMap = configureTexture(palaceCanvas, maxAniso, true, 2, 1);
  const buildingAoMap = configureTexture(aoCanvas, maxAniso, false, 1, 1);
  buildingAoMap.wrapS = THREE.ClampToEdgeWrapping;
  buildingAoMap.wrapT = THREE.ClampToEdgeWrapping;
  const contactShadowMap = configureTexture(shadowCanvas, maxAniso, true, 1, 1);
  contactShadowMap.wrapS = THREE.ClampToEdgeWrapping;
  contactShadowMap.wrapT = THREE.ClampToEdgeWrapping;
  const helipadMap = configureTexture(heliCanvas, maxAniso, true, 1, 1);
  helipadMap.wrapS = THREE.ClampToEdgeWrapping;
  helipadMap.wrapT = THREE.ClampToEdgeWrapping;
  const runwayMap = configureTexture(runCanvas, maxAniso, true, 1, 8);

  return {
    asphaltMap,
    asphaltBump,
    asphaltNormalMap,
    asphaltRoughness,
    intersectionMap,
    skyscraperMap,
    skyscraperEmissive,
    artDecoMap,
    sidewalkMap,
    sidewalkNormalMap,
    carbonMap,
    carbonNormalMap,
    licensePlateMap,
    palaceMarbleMap,
    buildingAoMap,
    contactShadowMap,
    helipadMap,
    runwayMap,
    dispose: () => {
      asphaltMap.dispose();
      asphaltBump.dispose();
      asphaltNormalMap.dispose();
      asphaltRoughness.dispose();
      intersectionMap.dispose();
      skyscraperMap.dispose();
      skyscraperEmissive.dispose();
      artDecoMap.dispose();
      sidewalkMap.dispose();
      sidewalkNormalMap.dispose();
      carbonMap.dispose();
      carbonNormalMap.dispose();
      licensePlateMap.dispose();
      palaceMarbleMap.dispose();
      buildingAoMap.dispose();
      contactShadowMap.dispose();
      helipadMap.dispose();
      runwayMap.dispose();
    },
  };
}
