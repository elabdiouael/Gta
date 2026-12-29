import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphaltMap: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  skyscraperMap: THREE.CanvasTexture;
  skyscraperEmissive: THREE.CanvasTexture;
  artDecoMap: THREE.CanvasTexture;
  sidewalkMap: THREE.CanvasTexture;
  carbonMap: THREE.CanvasTexture;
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

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTextureSet {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  // 1. Photorealistic Asphalt Road Albedo (with curb AO darkening, aggregate grain, wear, double-amber & dashed lanes)
  const asphaltCanvas = document.createElement('canvas');
  asphaltCanvas.width = 512;
  asphaltCanvas.height = 512;
  const actx = asphaltCanvas.getContext('2d')!;
  actx.fillStyle = '#1f232c';
  actx.fillRect(0, 0, 512, 512);

  // Subtle tire-track oil sheen bands
  actx.fillStyle = 'rgba(11, 14, 20, 0.34)';
  actx.fillRect(88, 0, 74, 512);
  actx.fillRect(350, 0, 74, 512);

  // Micro-mineral aggregate grain + subtle tar cracks
  for (let i = 0; i < 9500; i++) {
    const x = (i * 73) % 512;
    const y = (i * 197 + ((i * 13) % 29)) % 512;
    const v = 24 + (i % 28);
    actx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    actx.fillRect(x, y, 2, 2);
  }
  actx.strokeStyle = 'rgba(10, 12, 16, 0.55)';
  actx.lineWidth = 1.5;
  for (let c = 0; c < 6; c++) {
    actx.beginPath();
    let cx = 60 + ((c * 83) % 390);
    let cy = (c * 91) % 512;
    actx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += ((c + s) % 2 === 0 ? 1 : -1) * 14;
      cy += 22;
      actx.lineTo(cx, cy);
    }
    actx.stroke();
  }

  // Baked Ambient Occlusion gutter darkening along both curbs
  const aoLeft = actx.createLinearGradient(0, 0, 38, 0);
  aoLeft.addColorStop(0, 'rgba(5, 7, 11, 0.72)');
  aoLeft.addColorStop(1, 'rgba(5, 7, 11, 0)');
  actx.fillStyle = aoLeft;
  actx.fillRect(0, 0, 38, 512);

  const aoRight = actx.createLinearGradient(512, 0, 474, 0);
  aoRight.addColorStop(0, 'rgba(5, 7, 11, 0.72)');
  aoRight.addColorStop(1, 'rgba(5, 7, 11, 0)');
  actx.fillStyle = aoRight;
  actx.fillRect(474, 0, 38, 512);

  // Edge solid crisp lines
  actx.fillStyle = 'rgba(232, 237, 244, 0.8)';
  actx.fillRect(26, 0, 7, 512);
  actx.fillRect(479, 0, 7, 512);

  // Double amber center divider
  actx.fillStyle = '#e5a324';
  actx.fillRect(246, 0, 6, 512);
  actx.fillRect(260, 0, 6, 512);

  // Dashed lane lines
  actx.fillStyle = 'rgba(241, 245, 249, 0.72)';
  for (let y = 16; y < 512; y += 96) {
    actx.fillRect(136, y, 5, 48);
    actx.fillRect(371, y, 5, 48);
  }

  // 2. Organic Wet-Asphalt Roughness Map (irregular damp reflection patches + glossy tire tracks, zero repeating circles!)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 512;
  roughCanvas.height = 512;
  const roctx = roughCanvas.getContext('2d')!;
  roctx.fillStyle = '#c8c8c8'; // Damp-dry coastal asphalt baseline (~0.78 roughness)
  roctx.fillRect(0, 0, 512, 512);

  // Subtle longitudinal glossy tire-worn lanes
  const trackGradL = roctx.createLinearGradient(72, 0, 178, 0);
  trackGradL.addColorStop(0, 'rgba(110,110,110,0)');
  trackGradL.addColorStop(0.5, 'rgba(62,62,62,0.75)');
  trackGradL.addColorStop(1, 'rgba(110,110,110,0)');
  roctx.fillStyle = trackGradL;
  roctx.fillRect(72, 0, 106, 512);

  const trackGradR = roctx.createLinearGradient(334, 0, 440, 0);
  trackGradR.addColorStop(0, 'rgba(110,110,110,0)');
  trackGradR.addColorStop(0.5, 'rgba(62,62,62,0.75)');
  trackGradR.addColorStop(1, 'rgba(110,110,110,0)');
  roctx.fillStyle = trackGradR;
  roctx.fillRect(334, 0, 106, 512);

  // Fine organic aggregate roughness micro-variation (no large circular polka dots!)
  for (let i = 0; i < 4200; i++) {
    const x = (i * 89 + ((i * 17) % 31)) % 512;
    const y = (i * 173 + ((i * 23) % 41)) % 512;
    const w = 6 + (i % 24);
    const h = 14 + (i % 44);
    const shade = i % 5 === 0 ? 58 : i % 3 === 0 ? 112 : 168;
    roctx.fillStyle = `rgba(${shade},${shade},${shade},0.16)`;
    roctx.fillRect(x, y, w, h);
  }

  // Asphalt micro-bump map
  const asphaltBumpCanvas = document.createElement('canvas');
  asphaltBumpCanvas.width = 256;
  asphaltBumpCanvas.height = 256;
  const abctx = asphaltBumpCanvas.getContext('2d')!;
  abctx.fillStyle = '#808080';
  abctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5500; i++) {
    const x = (i * 53) % 256;
    const y = (i * 131) % 256;
    const g = 90 + (i % 75);
    abctx.fillStyle = `rgb(${g},${g},${g})`;
    abctx.fillRect(x, y, 2, 2);
  }

  // 3. Skyscraper Curtain Wall + Emissive Window Grid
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

  // 4. Coastal Art-Deco Limestone Facade with Recessed AO Shadows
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
    // Subtle AO shadow below cornice ledge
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

  // 5. Textured Sidewalk Paver Tiles with Grout AO
  const sideCanvas = document.createElement('canvas');
  sideCanvas.width = 256;
  sideCanvas.height = 256;
  const sdctx = sideCanvas.getContext('2d')!;
  sdctx.fillStyle = '#aeb3bc';
  sdctx.fillRect(0, 0, 256, 256);
  sdctx.strokeStyle = 'rgba(42, 48, 60, 0.45)';
  sdctx.lineWidth = 2.5;
  for (let i = 0; i <= 256; i += 64) {
    sdctx.beginPath();
    sdctx.moveTo(i, 0);
    sdctx.lineTo(i, 256);
    sdctx.stroke();
    sdctx.beginPath();
    sdctx.moveTo(0, i);
    sdctx.lineTo(256, i);
    sdctx.stroke();
  }
  for (let i = 0; i < 2000; i++) {
    const x = (i * 41) % 256;
    const y = (i * 97) % 256;
    sdctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.07)';
    sdctx.fillRect(x, y, 2, 2);
  }

  // 6. Woven Carbon Fiber Texture (for supercar aero splitters, diffusers & wings)
  const carbonCanvas = document.createElement('canvas');
  carbonCanvas.width = 128;
  carbonCanvas.height = 128;
  const cctx = carbonCanvas.getContext('2d')!;
  cctx.fillStyle = '#12151c';
  cctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) {
    for (let x = 0; x < 128; x += 8) {
      const shift = (y / 8) % 2 === 0 ? 0 : 4;
      cctx.fillStyle = '#252b38';
      cctx.fillRect((x + shift) % 128, y, 4, 4);
      cctx.fillStyle = '#1a1f29';
      cctx.fillRect((x + shift + 4) % 128, y + 4, 4, 4);
    }
  }

  // 7. Moroccan-Andalusian Marble & Gilded Zellige Pattern (Grand Palais Solaris "l9a3a dl3rrassat")
  const palaceCanvas = document.createElement('canvas');
  palaceCanvas.width = 512;
  palaceCanvas.height = 512;
  const pctx = palaceCanvas.getContext('2d')!;
  pctx.fillStyle = '#f6efe4'; // Warm sculpted cream marble
  pctx.fillRect(0, 0, 512, 512);
  // Subtle marble veining
  pctx.strokeStyle = 'rgba(180, 160, 132, 0.28)';
  pctx.lineWidth = 2;
  for (let v = 0; v < 18; v++) {
    pctx.beginPath();
    pctx.moveTo(0, v * 30);
    pctx.bezierCurveTo(170, v * 30 + 25, 340, v * 30 - 20, 512, v * 30 + 10);
    pctx.stroke();
  }
  // Gilded ornamental horizontal frieze bands
  pctx.fillStyle = '#d4a13c';
  pctx.fillRect(0, 46, 512, 10);
  pctx.fillRect(0, 456, 512, 12);
  // Geometric zellige diamond inlay strip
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

  // 8. Vertical Architectural Ambient Occlusion Map (darkens building base where it meets ground)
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

  // 9. Soft Radial Contact Shadow Disc
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const shctx = shadowCanvas.getContext('2d')!;
  const grad = shctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(4, 7, 12, 0.8)');
  grad.addColorStop(0.55, 'rgba(4, 7, 12, 0.38)');
  grad.addColorStop(1, 'rgba(4, 7, 12, 0.0)');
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
  const asphaltRoughness = configureTexture(roughCanvas, maxAniso, false, 1, 1);
  const skyscraperMap = configureTexture(skyCanvas, maxAniso, true, 1, 2);
  const skyscraperEmissive = configureTexture(skyEmissiveCanvas, maxAniso, true, 1, 2);
  const artDecoMap = configureTexture(decoCanvas, maxAniso, true, 1, 1);
  const sidewalkMap = configureTexture(sideCanvas, maxAniso, true, 8, 8);
  const carbonMap = configureTexture(carbonCanvas, maxAniso, true, 6, 6);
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
    asphaltRoughness,
    skyscraperMap,
    skyscraperEmissive,
    artDecoMap,
    sidewalkMap,
    carbonMap,
    palaceMarbleMap,
    buildingAoMap,
    contactShadowMap,
    helipadMap,
    runwayMap,
    dispose: () => {
      asphaltMap.dispose();
      asphaltBump.dispose();
      asphaltRoughness.dispose();
      skyscraperMap.dispose();
      skyscraperEmissive.dispose();
      artDecoMap.dispose();
      sidewalkMap.dispose();
      carbonMap.dispose();
      palaceMarbleMap.dispose();
      buildingAoMap.dispose();
      contactShadowMap.dispose();
      helipadMap.dispose();
      runwayMap.dispose();
    },
  };
}
