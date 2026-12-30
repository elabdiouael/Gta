import * as THREE from 'three';
import { VehicleBrand } from './types';
import { ProceduralTextureSet } from './textures';
import { createVolumetricBeamMaterial } from './shaders';

export interface VehicleRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  driverSeat: THREE.Group;
  passengerSeat: THREE.Group;
  frontSteerPivots: THREE.Group[];
  wheels: THREE.Object3D[];
  paintMat: THREE.MeshPhysicalMaterial;
  brakeLightMat: THREE.MeshStandardMaterial;
  reverseLightMat: THREE.MeshStandardMaterial;
  blinkerLeftMat?: THREE.MeshStandardMaterial;
  blinkerRightMat?: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  headlightBeams: THREE.Mesh[];
  sirenRedMat?: THREE.MeshStandardMaterial;
  sirenBlueMat?: THREE.MeshStandardMaterial;
  searchlightCone?: THREE.Mesh;
  mainRotor?: THREE.Group;
  tailRotor?: THREE.Group;
  contactShadow: THREE.Mesh;
}

/**
 * Parametric longitudinal station for Blender-style 3D Sub-D Lofted Automotive Surfacing.
 * Stations run strictly from rear (-Z) to front (+Z).
 */
interface LoftStation {
  z: number;
  wBot: number;
  wLow: number;
  wMid: number;
  wShoulder: number;
  wHood: number;
  yBot: number;
  yLow: number;
  yMid: number;
  yShoulder: number;
  yHood: number;
  yCenter: number;
}

let sharedTireMat: THREE.MeshStandardMaterial | null = null;
let sharedGlassMat: THREE.MeshPhysicalMaterial | null = null;
let sharedEngineGlassMat: THREE.MeshPhysicalMaterial | null = null;
let sharedChromeMat: THREE.MeshStandardMaterial | null = null;
let sharedTitaniumMat: THREE.MeshStandardMaterial | null = null;
let sharedBrakeDiscMat: THREE.MeshStandardMaterial | null = null;
let sharedDarkTrimMat: THREE.MeshStandardMaterial | null = null;
let sharedInteriorMat: THREE.MeshStandardMaterial | null = null;
let sharedBeamMat: THREE.ShaderMaterial | null = null;

function initSharedMaterials() {
  if (sharedTireMat) return;
  sharedTireMat = new THREE.MeshStandardMaterial({
    color: 0x101318,
    roughness: 0.84,
    metalness: 0.08,
  });
  // High-gloss automotive crystal tinted glass (clearly shows seated drivers & interior while reflecting HDRI sky!)
  sharedGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0a1624,
    roughness: 0.04,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    reflectivity: 1.0,
    envMapIntensity: 2.0,
    transparent: true,
    opacity: 0.44,
  });
  // Clear polycarbonate engine bay deck glass (for mid-engine V12/V8/W16 supercars!)
  sharedEngineGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0d1520,
    roughness: 0.05,
    metalness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 1.9,
    transparent: true,
    opacity: 0.42,
  });
  sharedChromeMat = new THREE.MeshStandardMaterial({
    color: 0xeef3f9,
    roughness: 0.08,
    metalness: 0.98,
  });
  sharedTitaniumMat = new THREE.MeshStandardMaterial({
    color: 0x9aa4b4,
    roughness: 0.22,
    metalness: 0.92,
  });
  sharedBrakeDiscMat = new THREE.MeshStandardMaterial({
    color: 0x98a2b2,
    roughness: 0.28,
    metalness: 0.9,
  });
  sharedDarkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x0b0e14,
    roughness: 0.62,
    metalness: 0.28,
  });
  sharedInteriorMat = new THREE.MeshStandardMaterial({
    color: 0x1a1c22,
    roughness: 0.78,
    metalness: 0.08,
  });
  sharedBeamMat = createVolumetricBeamMaterial(0xfff1cc, 0.065);
}

/**
 * Catmull-Rom scalar interpolation across control points for silky Sub-D longitudinal loft curves.
 */
function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * Generates a Blender-grade 3D Multi-Station Lofted Surface BufferGeometry with verified
 * outward CCW triangle winding, Catmull-Rom longitudinal smoothing, and closed front/rear caps.
 */
function buildLoftedSurface(
  controlStations: LoftStation[],
  subdivisionsPerSpan = 3,
  capBulgeRear = 0.05,
  capBulgeFront = 0.06
): THREE.BufferGeometry {
  const stations: LoftStation[] = [];
  const nCtrl = controlStations.length;

  for (let i = 0; i < nCtrl - 1; i++) {
    const s0 = controlStations[Math.max(0, i - 1)];
    const s1 = controlStations[i];
    const s2 = controlStations[i + 1];
    const s3 = controlStations[Math.min(nCtrl - 1, i + 2)];
    const steps = i === nCtrl - 2 ? subdivisionsPerSpan : subdivisionsPerSpan;
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      stations.push({
        z: catmullRom(s0.z, s1.z, s2.z, s3.z, t),
        wBot: Math.max(0.05, catmullRom(s0.wBot, s1.wBot, s2.wBot, s3.wBot, t)),
        wLow: Math.max(0.05, catmullRom(s0.wLow, s1.wLow, s2.wLow, s3.wLow, t)),
        wMid: Math.max(0.05, catmullRom(s0.wMid, s1.wMid, s2.wMid, s3.wMid, t)),
        wShoulder: Math.max(0.05, catmullRom(s0.wShoulder, s1.wShoulder, s2.wShoulder, s3.wShoulder, t)),
        wHood: Math.max(0.04, catmullRom(s0.wHood, s1.wHood, s2.wHood, s3.wHood, t)),
        yBot: catmullRom(s0.yBot, s1.yBot, s2.yBot, s3.yBot, t),
        yLow: catmullRom(s0.yLow, s1.yLow, s2.yLow, s3.yLow, t),
        yMid: catmullRom(s0.yMid, s1.yMid, s2.yMid, s3.yMid, t),
        yShoulder: catmullRom(s0.yShoulder, s1.yShoulder, s2.yShoulder, s3.yShoulder, t),
        yHood: catmullRom(s0.yHood, s1.yHood, s2.yHood, s3.yHood, t),
        yCenter: catmullRom(s0.yCenter, s1.yCenter, s2.yCenter, s3.yCenter, t),
      });
    }
  }
  stations.push(controlStations[nCtrl - 1]);

  // 12-vertex symmetric CCW cross-section ring (viewed from +Z looking toward -Z)
  const RING_PTS = 12;
  const numSlices = stations.length;
  const zMin = stations[0].z;
  const zSpan = Math.max(0.001, stations[numSlices - 1].z - zMin);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < numSlices; i++) {
    const s = stations[i];
    const vCoord = (s.z - zMin) / zSpan;
    const ring: [number, number][] = [
      [0, s.yBot], // 0: bottom center
      [s.wBot, s.yBot + 0.015], // 1: right rocker
      [s.wLow, s.yLow], // 2: right lower sill
      [s.wMid, s.yMid], // 3: right mid-door / waist
      [s.wShoulder, s.yShoulder], // 4: right wide fender shoulder
      [s.wHood, s.yHood], // 5: right hood/deck crest
      [0, s.yCenter], // 6: top center spine
      [-s.wHood, s.yHood], // 7: left hood/deck crest
      [-s.wShoulder, s.yShoulder], // 8: left wide fender shoulder
      [-s.wMid, s.yMid], // 9: left mid-door / waist
      [-s.wLow, s.yLow], // 10: left lower sill
      [-s.wBot, s.yBot + 0.015], // 11: left rocker
    ];

    for (let j = 0; j < RING_PTS; j++) {
      positions.push(ring[j][0], ring[j][1], s.z);
      uvs.push(j / RING_PTS, vCoord * 2.0);
    }
  }

  // Side surface quads with verified outward CCW winding: (a, d, b) and (b, d, c)
  for (let i = 0; i < numSlices - 1; i++) {
    const rowA = i * RING_PTS;
    const rowB = (i + 1) * RING_PTS;
    for (let j = 0; j < RING_PTS; j++) {
      const jNext = (j + 1) % RING_PTS;
      const a = rowA + j;
      const b = rowB + j;
      const c = rowB + jNext;
      const d = rowA + jNext;
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  // Rear end-cap (outward normal -Z)
  const firstS = stations[0];
  const rearCenterIdx = positions.length / 3;
  const rearMidY = (firstS.yBot + firstS.yCenter) * 0.52;
  positions.push(0, rearMidY, firstS.z - capBulgeRear);
  uvs.push(0.5, 0);
  for (let j = 0; j < RING_PTS; j++) {
    const jNext = (j + 1) % RING_PTS;
    indices.push(rearCenterIdx, jNext, j);
  }

  // Front end-cap (outward normal +Z)
  const lastS = stations[numSlices - 1];
  const frontCenterIdx = positions.length / 3;
  const frontMidY = (lastS.yBot + lastS.yCenter) * 0.48;
  const lastRow = (numSlices - 1) * RING_PTS;
  positions.push(0, frontMidY, lastS.z + capBulgeFront);
  uvs.push(0.5, 1);
  for (let j = 0; j < RING_PTS; j++) {
    const jNext = (j + 1) % RING_PTS;
    indices.push(frontCenterIdx, lastRow + j, lastRow + jNext);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Helper for Airbus H160 curved extruded fuselage.
 */
function buildExtrudedSideProfile(
  shape: THREE.Shape,
  width: number,
  bevelSize = 0.11,
  bevelThickness = 0.14
): THREE.BufferGeometry {
  const innerDepth = Math.max(0.2, width - bevelThickness * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments: 4,
    curveSegments: 10,
  });
  geo.translate(0, 0, -innerDepth * 0.5);
  geo.rotateY(-Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Photorealistic Michelin-Style Lathe Tire + Deep-Dish Concave 10-Spoke Forged Alloy Wheel
 * + Cross-Drilled Rotor + Curved Brembo Caliper.
 */
function buildWheelAssembly(
  radius: number,
  width: number,
  rimColorHex: number,
  caliperColorHex: number,
  sideSign: number, // -1 for left wheel, +1 for right wheel (controls concave dish orientation!)
  castShadow: boolean
): { spinGroup: THREE.Group; caliperGroup: THREE.Group } {
  const spinGroup = new THREE.Group();
  const hw = width * 0.5;
  const rimR = radius * 0.69;

  // Rounded-shoulder Michelin tire profile via LatheGeometry (axis Y -> rotated to X!)
  const tirePts: THREE.Vector2[] = [
    new THREE.Vector2(rimR * 0.96, -hw * 0.92),
    new THREE.Vector2(radius * 0.87, -hw),
    new THREE.Vector2(radius * 0.97, -hw * 0.94),
    new THREE.Vector2(radius, -hw * 0.72),
    new THREE.Vector2(radius, 0),
    new THREE.Vector2(radius, hw * 0.72),
    new THREE.Vector2(radius * 0.97, hw * 0.94),
    new THREE.Vector2(radius * 0.87, hw),
    new THREE.Vector2(rimR * 0.96, hw * 0.92),
  ];
  const tireGeo = new THREE.LatheGeometry(tirePts, 24);
  tireGeo.rotateZ(-Math.PI * 0.5);
  const tire = new THREE.Mesh(tireGeo, sharedTireMat!);
  tire.castShadow = castShadow;
  tire.receiveShadow = true;
  spinGroup.add(tire);

  const rimMat = new THREE.MeshStandardMaterial({
    color: rimColorHex,
    roughness: 0.14,
    metalness: 0.94,
  });

  // Outer forged machined alloy lip ring
  const lipGeo = new THREE.TorusGeometry(rimR, radius * 0.048, 10, 24);
  lipGeo.rotateY(Math.PI * 0.5);
  const lipOut = new THREE.Mesh(lipGeo, rimMat);
  lipOut.position.x = sideSign * (hw * 0.88);
  const lipIn = lipOut.clone();
  lipIn.position.x = -sideSign * (hw * 0.88);
  spinGroup.add(lipOut, lipIn);

  // Inner dark recessed wheel barrel
  const barrelGeo = new THREE.CylinderGeometry(rimR * 0.94, rimR * 0.94, width * 0.84, 20, 1, true);
  barrelGeo.rotateZ(Math.PI * 0.5);
  const barrel = new THREE.Mesh(barrelGeo, sharedDarkTrimMat!);
  spinGroup.add(barrel);

  // Deep-Dish Concave 10-Spoke Forged Split-Y Rim (angled inward toward recessed center-lock hub!)
  const spokeLen = rimR * 0.94;
  const spokeGeo = new THREE.BoxGeometry(0.026, spokeLen, 0.036);
  const dishOffset = sideSign * (hw * 0.52);
  const spokeTilt = -sideSign * 0.24; // Concave slope from outer rim edge into center hub

  for (let i = 0; i < 5; i++) {
    const baseAngle = (i / 5) * Math.PI * 2;
    for (const pair of [-0.14, 0.14]) {
      const a = baseAngle + pair;
      const spokeWrap = new THREE.Group();
      spokeWrap.rotation.x = a;
      const sp = new THREE.Mesh(spokeGeo, rimMat);
      sp.position.set(dishOffset, spokeLen * 0.5, 0);
      sp.rotation.z = spokeTilt;
      spokeWrap.add(sp);
      spinGroup.add(spokeWrap);
    }
  }

  // Recessed Center-Lock Hub Cap + Metallic Center Nut
  const hubGeo = new THREE.CylinderGeometry(radius * 0.17, radius * 0.19, width * 0.45, 14);
  hubGeo.rotateZ(Math.PI * 0.5);
  const hub = new THREE.Mesh(hubGeo, rimMat);
  hub.position.x = sideSign * (hw * 0.28);
  spinGroup.add(hub);

  const nutGeo = new THREE.CylinderGeometry(radius * 0.08, radius * 0.08, width * 0.55, 6);
  nutGeo.rotateZ(Math.PI * 0.5);
  const nut = new THREE.Mesh(nutGeo, sharedChromeMat!);
  nut.position.x = sideSign * (hw * 0.34);
  spinGroup.add(nut);

  // Cross-drilled steel brake rotor disc (spins behind spokes)
  const discGeo = new THREE.CylinderGeometry(rimR * 0.78, rimR * 0.78, 0.04, 20);
  discGeo.rotateZ(Math.PI * 0.5);
  const disc = new THREE.Mesh(discGeo, sharedBrakeDiscMat!);
  disc.position.x = -sideSign * 0.02;
  spinGroup.add(disc);

  // Non-spinning curved Brembo brake caliper mounted behind spokes!
  const caliperGroup = new THREE.Group();
  const caliperMat = new THREE.MeshStandardMaterial({
    color: caliperColorHex,
    roughness: 0.22,
    metalness: 0.55,
  });
  const caliper = new THREE.Mesh(
    new THREE.TorusGeometry(rimR * 0.64, radius * 0.11, 8, 12, Math.PI * 0.42),
    caliperMat
  );
  caliper.rotation.y = Math.PI * 0.5;
  caliper.rotation.z = -Math.PI * 0.21;
  caliper.position.set(sideSign * 0.03, 0.02, 0);
  caliperGroup.add(caliper);

  return { spinGroup, caliperGroup };
}

/**
 * Adds a visible 3D dark leather cockpit (dashboard, tilted sport steering wheel, 2 bucket seats)
 * inside the tinted crystal glass cabin so close-up views reveal genuine 3D interior depth.
 */
function addCockpitInterior(
  bodyGroup: THREE.Group,
  seatZ: number,
  floorY: number,
  cabinW: number,
  accentHex: number,
  seatScale = 1.0
) {
  const accentMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.55, metalness: 0.15 });

  // Sculpted Dashboard cowl
  const dash = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.88, 0.18 * seatScale, 0.42), sharedInteriorMat!);
  dash.position.set(0, floorY + 0.28 * seatScale, seatZ + 0.66);
  bodyGroup.add(dash);

  // Sport Steering Wheel (recessed cleanly under windshield)
  const steerWheel = new THREE.Mesh(new THREE.TorusGeometry(0.125 * seatScale, 0.018, 8, 16), sharedDarkTrimMat!);
  steerWheel.position.set(cabinW * 0.24, floorY + 0.34 * seatScale, seatZ + 0.44);
  steerWheel.rotation.x = 0.38;
  bodyGroup.add(steerWheel);

  // 2 Bolstered Racing Bucket Seats cleanly tucked inside tinted greenhouse!
  for (const sx of [-cabinW * 0.23, cabinW * 0.23]) {
    const seatBase = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.1, 0.42), sharedInteriorMat!);
    seatBase.position.set(sx, floorY + 0.06, seatZ + 0.04);
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42 * seatScale, 0.1), sharedInteriorMat!);
    seatBack.position.set(sx, floorY + 0.28 * seatScale, seatZ - 0.16);
    seatBack.rotation.x = -0.26;
    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.13 * seatScale, 0.09), accentMat);
    headrest.position.set(sx, floorY + 0.51 * seatScale, seatZ - 0.24);
    bodyGroup.add(seatBase, seatBack, headrest);
  }
}

/**
 * Adds a 3D Sculpted V12 / V8 / W16 Mid-Engine Bay visible through clear polycarbonate louvers!
 */
function addMidEngineBay(
  bodyGroup: THREE.Group,
  zCenter: number,
  yBase: number,
  plenumColorHex: number,
  carbonMat: THREE.Material
) {
  const plenumMat = new THREE.MeshPhysicalMaterial({
    color: plenumColorHex,
    roughness: 0.26,
    metalness: 0.55,
    clearcoat: 0.85,
  });

  // Dark recessed engine bay tub
  const bayTub = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.22, 1.05), sharedDarkTrimMat!);
  bayTub.position.set(0, yBase - 0.04, zCenter);
  bodyGroup.add(bayTub);

  // Metallic central V-engine block
  const block = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.22, 0.86), sharedTitaniumMat!);
  block.position.set(0, yBase + 0.05, zCenter);
  bodyGroup.add(block);

  // Dual sculpted intake plenums (V-angle banks)
  for (const side of [-1, 1]) {
    const bank = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.12, 0.82), plenumMat);
    bank.position.set(side * 0.23, yBase + 0.15, zCenter);
    bank.rotation.z = -side * 0.24;
    bodyGroup.add(bank);

    // Individual runner pipes
    for (let r = -2; r <= 2; r++) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 6), sharedChromeMat!);
      pipe.rotation.z = Math.PI * 0.5;
      pipe.position.set(side * 0.11, yBase + 0.16, zCenter + r * 0.15);
      bodyGroup.add(pipe);
    }
  }

  // Carbon X-brace strut bars over the engine
  for (const s of [-1, 1]) {
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.03, 0.96), carbonMat);
    brace.position.set(0, yBase + 0.23, zCenter);
    brace.rotation.y = s * 0.52;
    bodyGroup.add(brace);
  }
}

/**
 * Adds aerodynamic side wing mirrors on angled stalks & a crisp rear license plate ("SOLARIS 7").
 */
function addMirrorsAndPlate(
  bodyGroup: THREE.Group,
  mirrorX: number,
  mirrorY: number,
  mirrorZ: number,
  plateY: number,
  plateZ: number,
  paintMat: THREE.Material,
  carbonMat: THREE.Material,
  licensePlateMap: THREE.Texture
) {
  for (const side of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.07), carbonMat);
    stalk.position.set(side * (mirrorX - 0.06), mirrorY - 0.03, mirrorZ);
    stalk.rotation.z = side * 0.35;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.085, 0.13), paintMat);
    cap.position.set(side * (mirrorX + 0.05), mirrorY + 0.02, mirrorZ - 0.02);
    cap.rotation.y = -side * 0.18;
    bodyGroup.add(stalk, cap);
  }

  const plateMat = new THREE.MeshStandardMaterial({
    map: licensePlateMap,
    roughness: 0.32,
    metalness: 0.18,
  });
  const plateMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.13), plateMat);
  plateMesh.rotation.y = Math.PI;
  plateMesh.position.set(0, plateY, plateZ);
  bodyGroup.add(plateMesh);
}

/**
 * Adds recessed dark wheel-arch housings & sculpted fender eyebrow flares hugging all 4 wheels.
 */
function addWheelArchFlares(
  bodyGroup: THREE.Group,
  trackX: number,
  axleFrontZ: number,
  axleRearZ: number,
  wheelR: number,
  flareMat: THREE.Material
) {
  const archGeo = new THREE.TorusGeometry(wheelR + 0.065, 0.055, 8, 18, Math.PI * 1.06);
  archGeo.rotateY(Math.PI * 0.5);
  archGeo.rotateX(-Math.PI * 0.03);

  const wellGeo = new THREE.CylinderGeometry(wheelR + 0.04, wheelR + 0.04, 0.34, 16, 1, false, 0, Math.PI);
  wellGeo.rotateZ(Math.PI * 0.5);
  wellGeo.rotateX(-Math.PI * 0.5);

  for (const az of [axleFrontZ, axleRearZ]) {
    for (const side of [-1, 1]) {
      const flare = new THREE.Mesh(archGeo, flareMat);
      flare.position.set(side * (trackX + 0.06), wheelR, az);
      bodyGroup.add(flare);

      const well = new THREE.Mesh(wellGeo, sharedDarkTrimMat!);
      well.position.set(side * (trackX - 0.11), wheelR, az);
      bodyGroup.add(well);
    }
  }
}

export function createVehicleRig(
  brand: VehicleBrand,
  colorHex: number,
  textures: ProceduralTextureSet,
  castShadow = true
): VehicleRig {
  initSharedMaterials();

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  const driverSeat = new THREE.Group();
  const passengerSeat = new THREE.Group();
  bodyGroup.add(driverSeat, passengerSeat);

  const carbonMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.carbonMap,
    normalMap: textures.carbonNormalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.26,
    metalness: 0.36,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });

  // Automotive metallic clearcoat paint tuned for crisp liquid HDRI reflections on lofted curves!
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    roughness: 0.11,
    metalness: 0.68,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    reflectivity: 1.0,
    envMapIntensity: 1.85,
  });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    emissive: 0xff1e2e,
    emissiveIntensity: 1.05,
    roughness: 0.15,
  });

  const reverseLightMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    emissive: 0xffffff,
    emissiveIntensity: 0.0,
    roughness: 0.14,
  });

  const blinkerLeftMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.08,
    roughness: 0.18,
  });

  const blinkerRightMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.08,
    roughness: 0.18,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xf4faff,
    emissiveIntensity: 2.4,
    roughness: 0.08,
  });

  const headlightBeams: THREE.Mesh[] = [];

  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });

  const isHeli = brand === 'h160_heli' || brand === 'police_heli';
  const isPoliceHeli = brand === 'police_heli';
  const shadowW = isHeli ? 5.8 : brand === 'petit_taxi' ? 2.95 : 3.45;
  const shadowL = isHeli ? 8.8 : brand === 'petit_taxi' ? 5.1 : 6.05;
  const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(shadowW, shadowL), shadowMat);
  contactShadow.rotation.x = -Math.PI * 0.5;
  contactShadow.position.y = 0.025;
  root.add(contactShadow);

  const setShadows = <T extends THREE.Mesh>(m: T): T => {
    m.castShadow = castShadow;
    m.receiveShadow = true;
    return m;
  };

  // =========================================================================
  // AIRBUS H160 SOLARIS VIP & SC-PD AIR ONE TACTICAL HELICOPTER
  // =========================================================================
  if (isHeli) {
    const accentMat = new THREE.MeshPhysicalMaterial({
      color: isPoliceHeli ? 0xf8fafc : 0xf59e0b,
      roughness: 0.2,
      metalness: isPoliceHeli ? 0.25 : 0.82,
      clearcoat: 0.9,
    });

    for (const sx of [-1.22, 1.22]) {
      const skid = setShadows(new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 4.6, 10), carbonMat));
      skid.rotation.x = Math.PI * 0.5;
      skid.position.set(sx, 0.07, 0.2);
      bodyGroup.add(skid);
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.6, 8), accentMat);
      tip.rotation.x = Math.PI * 0.25;
      tip.position.set(sx, 0.24, 2.65);
      bodyGroup.add(tip);
    }
    for (const sz of [-0.95, 1.15]) {
      for (const sx of [-1, 1]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.92, 8), carbonMat);
        strut.position.set(sx * 0.98, 0.48, sz);
        strut.rotation.z = sx * 0.36;
        bodyGroup.add(strut);
      }
    }

    const heliShape = new THREE.Shape();
    heliShape.moveTo(-2.1, 0.85);
    heliShape.lineTo(1.7, 0.78);
    heliShape.quadraticCurveTo(3.45, 0.88, 3.55, 1.45);
    heliShape.quadraticCurveTo(3.15, 2.35, 1.45, 2.62);
    heliShape.lineTo(-1.35, 2.62);
    heliShape.quadraticCurveTo(-2.25, 2.38, -2.35, 1.65);
    heliShape.closePath();

    const fuselageGeo = buildExtrudedSideProfile(heliShape, 2.18, 0.16, 0.22);
    const fuselage = setShadows(new THREE.Mesh(fuselageGeo, paintMat));
    bodyGroup.add(fuselage);

    const canopyShape = new THREE.Shape();
    canopyShape.moveTo(0.8, 1.32);
    canopyShape.lineTo(3.25, 1.32);
    canopyShape.quadraticCurveTo(3.1, 2.25, 1.45, 2.48);
    canopyShape.lineTo(0.8, 2.45);
    canopyShape.closePath();
    const canopyGeo = buildExtrudedSideProfile(canopyShape, 2.02, 0.08, 0.1);
    const canopy = new THREE.Mesh(canopyGeo, sharedGlassMat!);
    canopy.position.z = 0.06;
    bodyGroup.add(canopy);

    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(2.24, isPoliceHeli ? 0.38 : 0.16, 4.35),
      accentMat
    );
    stripe.position.set(0, 1.25, 0.25);
    bodyGroup.add(stripe);

    const cowling = setShadows(new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.52, 2.6), carbonMat));
    cowling.position.set(0, 2.75, -0.15);
    bodyGroup.add(cowling);

    const boom = setShadows(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.44, 5.1, 12), paintMat));
    boom.rotation.x = Math.PI * 0.5;
    boom.position.set(0, 1.85, -4.2);
    bodyGroup.add(boom);

    const shroud = setShadows(new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.14, 10, 24), accentMat));
    shroud.rotation.y = Math.PI * 0.5;
    shroud.position.set(0, 2.1, -6.55);
    bodyGroup.add(shroud);

    const finTop = setShadows(new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.35, 0.72), paintMat));
    finTop.position.set(0, 3.05, -6.78);
    finTop.rotation.x = -0.3;
    bodyGroup.add(finTop);

    const searchlight = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.26, 12), headlightMat);
    searchlight.rotation.x = Math.PI * 0.5;
    searchlight.position.set(0, 0.92, 3.38);
    bodyGroup.add(searchlight);

    let heliSirenRed: THREE.MeshStandardMaterial | undefined;
    let heliSirenBlue: THREE.MeshStandardMaterial | undefined;
    let searchlightCone: THREE.Mesh | undefined;

    if (isPoliceHeli) {
      heliSirenRed = new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xef4444,
        emissiveIntensity: 2.8,
        roughness: 0.12,
      });
      heliSirenBlue = new THREE.MeshStandardMaterial({
        color: 0x3b82f6,
        emissive: 0x3b82f6,
        emissiveIntensity: 2.8,
        roughness: 0.12,
      });
      const podR = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), heliSirenRed);
      podR.position.set(-0.78, 0.75, 0.6);
      const podB = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), heliSirenBlue);
      podB.position.set(0.78, 0.75, 0.6);
      bodyGroup.add(podR, podB);

      // Sweeping 40m Volumetric Downward Tactical Searchlight Cone!
      const coneGeo = new THREE.ConeGeometry(7.2, 42, 18, 1, true);
      coneGeo.translate(0, -21, 0); // Apex at origin (0,0,0), wide base 42m below!
      const coneMat = createVolumetricBeamMaterial(0xe0f2fe, 0.22);
      searchlightCone = new THREE.Mesh(coneGeo, coneMat);
      searchlightCone.position.set(0, 0.88, 3.25);
      searchlightCone.rotation.x = 0.22;
      bodyGroup.add(searchlightCone);
    }

    const mainRotor = new THREE.Group();
    mainRotor.position.set(0, 3.22, 0.15);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.55, 10), sharedChromeMat!);
    mast.position.y = -0.22;
    mainRotor.add(mast);

    const bladeGeo = new THREE.BoxGeometry(0.24, 0.035, 4.7);
    bladeGeo.translate(0, 0, 2.35);
    for (let b = 0; b < 5; b++) {
      const blade = new THREE.Mesh(bladeGeo, carbonMat);
      blade.rotation.y = (b / 5) * Math.PI * 2;
      mainRotor.add(blade);
    }
    bodyGroup.add(mainRotor);

    const tailRotor = new THREE.Group();
    tailRotor.position.set(0, 2.1, -6.55);
    const tBladeGeo = new THREE.BoxGeometry(0.04, 1.24, 0.11);
    for (let t = 0; t < 4; t++) {
      const tb = new THREE.Mesh(tBladeGeo, sharedChromeMat!);
      tb.rotation.x = (t / 4) * Math.PI;
      tailRotor.add(tb);
    }
    bodyGroup.add(tailRotor);

    driverSeat.position.set(0.36, 1.48, 1.42);
    passengerSeat.position.set(-0.36, 1.48, 1.42);

    return {
      root,
      bodyGroup,
      driverSeat,
      passengerSeat,
      frontSteerPivots: [],
      wheels: [],
      paintMat,
      brakeLightMat,
      reverseLightMat,
      blinkerLeftMat,
      blinkerRightMat,
      headlightMat,
      headlightBeams,
      sirenRedMat: heliSirenRed,
      sirenBlueMat: heliSirenBlue,
      searchlightCone,
      mainRotor,
      tailRotor,
      contactShadow,
    };
  }

  // =========================================================================
  // BLENDER-SCULPTED PARAMETRIC 3D LOFTED REAL-BRAND CARS
  // =========================================================================
  let bodyW = 2.14;
  let bodyL = 4.75;
  let axleFrontZ = 1.44;
  let axleRearZ = -1.42;
  let wheelR = 0.37;
  let wheelW = 0.32;
  let rimColor = 0xdbe3ee;
  let caliperColor = 0xef4444;

  let bodyStations: LoftStation[] = [];
  let glassStations: LoftStation[] = [];
  let sirenRedMat: THREE.MeshStandardMaterial | undefined;
  let sirenBlueMat: THREE.MeshStandardMaterial | undefined;

  if (brand === 'lamborghini') {
    // LAMBORGHINI REVUELTO V12 — Pinched wedge nose, deep waist air ducts, flared haunches!
    bodyW = 2.22;
    bodyL = 4.92;
    axleFrontZ = 1.48;
    axleRearZ = -1.44;
    wheelR = 0.375;
    wheelW = 0.36;
    rimColor = 0x1e222b;
    caliperColor = 0xff6b00;

    bodyStations = [
      { z: -2.42, wBot: 0.92, wLow: 1.0, wMid: 1.04, wShoulder: 0.98, wHood: 0.72, yBot: 0.25, yLow: 0.42, yMid: 0.68, yShoulder: 0.9, yHood: 0.94, yCenter: 0.91 },
      { z: -1.92, wBot: 1.02, wLow: 1.09, wMid: 1.13, wShoulder: 1.08, wHood: 0.78, yBot: 0.16, yLow: 0.38, yMid: 0.68, yShoulder: 0.92, yHood: 0.96, yCenter: 0.92 },
      { z: -1.44, wBot: 1.04, wLow: 1.12, wMid: 1.16, wShoulder: 1.12, wHood: 0.8, yBot: 0.16, yLow: 0.4, yMid: 0.72, yShoulder: 0.95, yHood: 0.98, yCenter: 0.92 },
      { z: -0.62, wBot: 0.96, wLow: 1.01, wMid: 0.95, wShoulder: 1.03, wHood: 0.76, yBot: 0.15, yLow: 0.36, yMid: 0.64, yShoulder: 0.88, yHood: 0.91, yCenter: 0.88 },
      { z: 0.25, wBot: 0.96, wLow: 1.0, wMid: 0.97, wShoulder: 1.01, wHood: 0.75, yBot: 0.15, yLow: 0.35, yMid: 0.61, yShoulder: 0.82, yHood: 0.85, yCenter: 0.81 },
      { z: 1.12, wBot: 0.99, wLow: 1.06, wMid: 1.1, wShoulder: 1.05, wHood: 0.76, yBot: 0.16, yLow: 0.37, yMid: 0.62, yShoulder: 0.8, yHood: 0.82, yCenter: 0.72 },
      { z: 1.62, wBot: 0.96, wLow: 1.04, wMid: 1.07, wShoulder: 1.01, wHood: 0.7, yBot: 0.16, yLow: 0.34, yMid: 0.56, yShoulder: 0.74, yHood: 0.75, yCenter: 0.65 },
      { z: 2.15, wBot: 0.84, wLow: 0.9, wMid: 0.9, wShoulder: 0.82, wHood: 0.52, yBot: 0.17, yLow: 0.29, yMid: 0.44, yShoulder: 0.56, yHood: 0.57, yCenter: 0.51 },
      { z: 2.46, wBot: 0.64, wLow: 0.68, wMid: 0.66, wShoulder: 0.56, wHood: 0.34, yBot: 0.18, yLow: 0.25, yMid: 0.35, yShoulder: 0.43, yHood: 0.44, yCenter: 0.41 },
    ];

    glassStations = [
      { z: -1.12, wBot: 0.68, wLow: 0.66, wMid: 0.63, wShoulder: 0.58, wHood: 0.44, yBot: 0.86, yLow: 0.92, yMid: 0.99, yShoulder: 1.06, yHood: 1.1, yCenter: 1.12 },
      { z: -0.52, wBot: 0.74, wLow: 0.73, wMid: 0.7, wShoulder: 0.63, wHood: 0.49, yBot: 0.84, yLow: 0.93, yMid: 1.04, yShoulder: 1.15, yHood: 1.2, yCenter: 1.22 },
      { z: 0.18, wBot: 0.75, wLow: 0.74, wMid: 0.71, wShoulder: 0.63, wHood: 0.48, yBot: 0.8, yLow: 0.9, yMid: 1.02, yShoulder: 1.14, yHood: 1.19, yCenter: 1.21 },
      { z: 0.88, wBot: 0.73, wLow: 0.72, wMid: 0.68, wShoulder: 0.6, wHood: 0.44, yBot: 0.75, yLow: 0.82, yMid: 0.91, yShoulder: 0.99, yHood: 1.03, yCenter: 1.05 },
      { z: 1.46, wBot: 0.66, wLow: 0.64, wMid: 0.6, wShoulder: 0.52, wHood: 0.36, yBot: 0.72, yLow: 0.74, yMid: 0.77, yShoulder: 0.8, yHood: 0.82, yCenter: 0.83 },
    ];
  } else if (brand === 'ferrari') {
    // FERRARI SF90 STRADALE — Sensuous sculpted Italian curves, rounded front haunches, cab-forward teardrop!
    bodyW = 2.12;
    bodyL = 4.74;
    axleFrontZ = 1.42;
    axleRearZ = -1.36;
    wheelR = 0.365;
    wheelW = 0.34;
    rimColor = 0xe4eaf2;
    caliperColor = 0xfacc15;

    bodyStations = [
      { z: -2.35, wBot: 0.88, wLow: 0.96, wMid: 1.0, wShoulder: 0.95, wHood: 0.7, yBot: 0.24, yLow: 0.42, yMid: 0.68, yShoulder: 0.88, yHood: 0.91, yCenter: 0.89 },
      { z: -1.85, wBot: 0.98, wLow: 1.05, wMid: 1.1, wShoulder: 1.06, wHood: 0.77, yBot: 0.16, yLow: 0.38, yMid: 0.7, yShoulder: 0.92, yHood: 0.95, yCenter: 0.91 },
      { z: -1.36, wBot: 1.0, wLow: 1.07, wMid: 1.12, wShoulder: 1.08, wHood: 0.78, yBot: 0.16, yLow: 0.4, yMid: 0.72, yShoulder: 0.95, yHood: 0.97, yCenter: 0.91 },
      { z: -0.45, wBot: 0.92, wLow: 0.96, wMid: 0.94, wShoulder: 0.99, wHood: 0.74, yBot: 0.16, yLow: 0.36, yMid: 0.64, yShoulder: 0.85, yHood: 0.88, yCenter: 0.85 },
      { z: 0.45, wBot: 0.93, wLow: 0.97, wMid: 0.96, wShoulder: 1.0, wHood: 0.74, yBot: 0.16, yLow: 0.36, yMid: 0.62, yShoulder: 0.81, yHood: 0.84, yCenter: 0.79 },
      { z: 1.25, wBot: 0.97, wLow: 1.04, wMid: 1.08, wShoulder: 1.04, wHood: 0.76, yBot: 0.17, yLow: 0.37, yMid: 0.64, yShoulder: 0.84, yHood: 0.86, yCenter: 0.73 },
      { z: 1.75, wBot: 0.92, wLow: 0.99, wMid: 1.02, wShoulder: 0.96, wHood: 0.66, yBot: 0.17, yLow: 0.35, yMid: 0.57, yShoulder: 0.74, yHood: 0.75, yCenter: 0.64 },
      { z: 2.18, wBot: 0.78, wLow: 0.84, wMid: 0.84, wShoulder: 0.76, wHood: 0.48, yBot: 0.18, yLow: 0.3, yMid: 0.45, yShoulder: 0.56, yHood: 0.57, yCenter: 0.52 },
      { z: 2.39, wBot: 0.58, wLow: 0.62, wMid: 0.6, wShoulder: 0.5, wHood: 0.3, yBot: 0.19, yLow: 0.27, yMid: 0.36, yShoulder: 0.43, yHood: 0.44, yCenter: 0.42 },
    ];

    glassStations = [
      { z: -0.95, wBot: 0.64, wLow: 0.62, wMid: 0.59, wShoulder: 0.54, wHood: 0.4, yBot: 0.85, yLow: 0.92, yMid: 1.0, yShoulder: 1.08, yHood: 1.12, yCenter: 1.14 },
      { z: -0.35, wBot: 0.71, wLow: 0.7, wMid: 0.67, wShoulder: 0.61, wHood: 0.47, yBot: 0.83, yLow: 0.93, yMid: 1.05, yShoulder: 1.17, yHood: 1.22, yCenter: 1.24 },
      { z: 0.3, wBot: 0.72, wLow: 0.71, wMid: 0.68, wShoulder: 0.61, wHood: 0.47, yBot: 0.8, yLow: 0.9, yMid: 1.03, yShoulder: 1.15, yHood: 1.2, yCenter: 1.22 },
      { z: 0.95, wBot: 0.69, wLow: 0.68, wMid: 0.64, wShoulder: 0.56, wHood: 0.42, yBot: 0.76, yLow: 0.83, yMid: 0.92, yShoulder: 1.0, yHood: 1.04, yCenter: 1.06 },
      { z: 1.4, wBot: 0.62, wLow: 0.6, wMid: 0.56, wShoulder: 0.48, wHood: 0.32, yBot: 0.73, yLow: 0.75, yMid: 0.78, yShoulder: 0.81, yHood: 0.82, yCenter: 0.83 },
    ];
  } else if (brand === 'porsche') {
    // PORSCHE 911 GT3 RS — Iconic frog-eye front fender arches, sweeping fastback roofline, wide rear hips!
    bodyW = 2.06;
    bodyL = 4.62;
    axleFrontZ = 1.38;
    axleRearZ = -1.32;
    wheelR = 0.36;
    wheelW = 0.34;
    rimColor = 0xc5a256; // Satin Neodyme Gold GT3 RS rims!
    caliperColor = 0xef4444;

    bodyStations = [
      { z: -2.28, wBot: 0.84, wLow: 0.92, wMid: 0.96, wShoulder: 0.92, wHood: 0.7, yBot: 0.24, yLow: 0.42, yMid: 0.68, yShoulder: 0.86, yHood: 0.9, yCenter: 0.89 },
      { z: -1.78, wBot: 0.96, wLow: 1.04, wMid: 1.08, wShoulder: 1.05, wHood: 0.78, yBot: 0.17, yLow: 0.4, yMid: 0.7, yShoulder: 0.91, yHood: 0.95, yCenter: 0.93 },
      { z: -1.25, wBot: 0.98, wLow: 1.06, wMid: 1.1, wShoulder: 1.06, wHood: 0.78, yBot: 0.17, yLow: 0.41, yMid: 0.72, yShoulder: 0.94, yHood: 0.97, yCenter: 0.95 },
      { z: -0.35, wBot: 0.91, wLow: 0.95, wMid: 0.96, wShoulder: 0.98, wHood: 0.76, yBot: 0.17, yLow: 0.38, yMid: 0.66, yShoulder: 0.87, yHood: 0.9, yCenter: 0.88 },
      { z: 0.55, wBot: 0.92, wLow: 0.96, wMid: 0.98, wShoulder: 0.99, wHood: 0.76, yBot: 0.17, yLow: 0.38, yMid: 0.65, yShoulder: 0.84, yHood: 0.87, yCenter: 0.81 },
      { z: 1.32, wBot: 0.95, wLow: 1.02, wMid: 1.05, wShoulder: 1.01, wHood: 0.75, yBot: 0.18, yLow: 0.39, yMid: 0.66, yShoulder: 0.85, yHood: 0.88, yCenter: 0.74 },
      { z: 1.85, wBot: 0.88, wLow: 0.94, wMid: 0.95, wShoulder: 0.89, wHood: 0.64, yBot: 0.18, yLow: 0.35, yMid: 0.58, yShoulder: 0.74, yHood: 0.75, yCenter: 0.64 },
      { z: 2.24, wBot: 0.72, wLow: 0.77, wMid: 0.76, wShoulder: 0.68, wHood: 0.44, yBot: 0.19, yLow: 0.31, yMid: 0.46, yShoulder: 0.56, yHood: 0.57, yCenter: 0.52 },
      { z: 2.34, wBot: 0.56, wLow: 0.6, wMid: 0.58, wShoulder: 0.48, wHood: 0.3, yBot: 0.2, yLow: 0.28, yMid: 0.38, yShoulder: 0.46, yHood: 0.47, yCenter: 0.44 },
    ];

    // Continuous iconic Porsche 911 sloping fastback roofline all the way to the rear!
    glassStations = [
      { z: -1.85, wBot: 0.64, wLow: 0.62, wMid: 0.58, wShoulder: 0.52, wHood: 0.38, yBot: 0.86, yLow: 0.9, yMid: 0.94, yShoulder: 0.98, yHood: 1.01, yCenter: 1.02 },
      { z: -1.15, wBot: 0.72, wLow: 0.7, wMid: 0.66, wShoulder: 0.59, wHood: 0.44, yBot: 0.88, yLow: 0.96, yMid: 1.05, yShoulder: 1.14, yHood: 1.19, yCenter: 1.21 },
      { z: -0.35, wBot: 0.75, wLow: 0.73, wMid: 0.7, wShoulder: 0.63, wHood: 0.49, yBot: 0.86, yLow: 0.98, yMid: 1.12, yShoulder: 1.25, yHood: 1.31, yCenter: 1.33 },
      { z: 0.35, wBot: 0.74, wLow: 0.72, wMid: 0.68, wShoulder: 0.61, wHood: 0.47, yBot: 0.82, yLow: 0.94, yMid: 1.08, yShoulder: 1.21, yHood: 1.27, yCenter: 1.29 },
      { z: 0.98, wBot: 0.69, wLow: 0.67, wMid: 0.63, wShoulder: 0.55, wHood: 0.4, yBot: 0.78, yLow: 0.84, yMid: 0.91, yShoulder: 0.97, yHood: 1.0, yCenter: 1.01 },
    ];
  } else if (brand === 'bugatti') {
    // BUGATTI CHIRON SUPER SPORT — Ultra-wide sculpted hypercar curves, tapered horseshoe nose, sweeping C-line!
    bodyW = 2.24;
    bodyL = 4.9;
    axleFrontZ = 1.46;
    axleRearZ = -1.42;
    wheelR = 0.38;
    wheelW = 0.37;
    rimColor = 0xe6edf5;
    caliperColor = 0x38bdf8;

    bodyStations = [
      { z: -2.42, wBot: 0.94, wLow: 1.02, wMid: 1.06, wShoulder: 1.01, wHood: 0.76, yBot: 0.23, yLow: 0.42, yMid: 0.7, yShoulder: 0.92, yHood: 0.96, yCenter: 0.94 },
      { z: -1.85, wBot: 1.03, wLow: 1.11, wMid: 1.16, wShoulder: 1.12, wHood: 0.82, yBot: 0.16, yLow: 0.4, yMid: 0.72, yShoulder: 0.96, yHood: 1.0, yCenter: 0.97 },
      { z: -1.35, wBot: 1.04, wLow: 1.12, wMid: 1.17, wShoulder: 1.13, wHood: 0.83, yBot: 0.16, yLow: 0.41, yMid: 0.73, yShoulder: 0.97, yHood: 1.01, yCenter: 0.97 },
      { z: -0.4, wBot: 0.97, wLow: 1.03, wMid: 1.05, wShoulder: 1.06, wHood: 0.79, yBot: 0.16, yLow: 0.38, yMid: 0.67, yShoulder: 0.91, yHood: 0.94, yCenter: 0.91 },
      { z: 0.52, wBot: 0.97, wLow: 1.02, wMid: 1.04, wShoulder: 1.04, wHood: 0.78, yBot: 0.16, yLow: 0.38, yMid: 0.65, yShoulder: 0.86, yHood: 0.89, yCenter: 0.84 },
      { z: 1.38, wBot: 0.99, wLow: 1.07, wMid: 1.11, wShoulder: 1.07, wHood: 0.78, yBot: 0.17, yLow: 0.39, yMid: 0.65, yShoulder: 0.84, yHood: 0.86, yCenter: 0.77 },
      { z: 1.98, wBot: 0.88, wLow: 0.95, wMid: 0.96, wShoulder: 0.9, wHood: 0.62, yBot: 0.17, yLow: 0.34, yMid: 0.55, yShoulder: 0.7, yHood: 0.72, yCenter: 0.65 },
      { z: 2.34, wBot: 0.7, wLow: 0.76, wMid: 0.75, wShoulder: 0.66, wHood: 0.44, yBot: 0.18, yLow: 0.3, yMid: 0.44, yShoulder: 0.54, yHood: 0.55, yCenter: 0.52 },
      { z: 2.48, wBot: 0.5, wLow: 0.54, wMid: 0.52, wShoulder: 0.44, wHood: 0.28, yBot: 0.19, yLow: 0.27, yMid: 0.36, yShoulder: 0.44, yHood: 0.45, yCenter: 0.43 },
    ];

    glassStations = [
      { z: -1.18, wBot: 0.7, wLow: 0.68, wMid: 0.64, wShoulder: 0.58, wHood: 0.44, yBot: 0.9, yLow: 0.96, yMid: 1.04, yShoulder: 1.12, yHood: 1.16, yCenter: 1.18 },
      { z: -0.45, wBot: 0.76, wLow: 0.75, wMid: 0.72, wShoulder: 0.65, wHood: 0.5, yBot: 0.88, yLow: 0.98, yMid: 1.1, yShoulder: 1.22, yHood: 1.27, yCenter: 1.29 },
      { z: 0.35, wBot: 0.76, wLow: 0.75, wMid: 0.71, wShoulder: 0.64, wHood: 0.49, yBot: 0.84, yLow: 0.95, yMid: 1.08, yShoulder: 1.2, yHood: 1.25, yCenter: 1.27 },
      { z: 1.05, wBot: 0.71, wLow: 0.69, wMid: 0.65, wShoulder: 0.57, wHood: 0.42, yBot: 0.78, yLow: 0.86, yMid: 0.95, yShoulder: 1.03, yHood: 1.07, yCenter: 1.08 },
      { z: 1.48, wBot: 0.64, wLow: 0.62, wMid: 0.58, wShoulder: 0.49, wHood: 0.34, yBot: 0.76, yLow: 0.79, yMid: 0.82, yShoulder: 0.85, yHood: 0.86, yCenter: 0.87 },
    ];
  } else if (brand === 'g63' || brand === 'swat_suv') {
    // MERCEDES-AMG G63 / SC-PD SWAT ARMORED TACTICAL G-UNIT!
    const isSwat = brand === 'swat_suv';
    bodyW = isSwat ? 2.24 : 2.16;
    bodyL = isSwat ? 4.98 : 4.86;
    axleFrontZ = isSwat ? 1.5 : 1.46;
    axleRearZ = isSwat ? -1.48 : -1.44;
    wheelR = isSwat ? 0.465 : 0.45;
    wheelW = isSwat ? 0.37 : 0.35;
    rimColor = 0x161920;
    caliperColor = isSwat ? 0x3b82f6 : 0xdc2626;
    if (isSwat) {
      paintMat.roughness = 0.36;
      paintMat.clearcoat = 0.45;
    }

    bodyStations = [
      { z: -2.4, wBot: 0.96, wLow: 1.02, wMid: 1.04, wShoulder: 1.01, wHood: 0.9, yBot: 0.34, yLow: 0.55, yMid: 0.9, yShoulder: 1.26, yHood: 1.32, yCenter: 1.33 },
      { z: -1.5, wBot: 1.0, wLow: 1.06, wMid: 1.08, wShoulder: 1.04, wHood: 0.92, yBot: 0.32, yLow: 0.55, yMid: 0.92, yShoulder: 1.28, yHood: 1.34, yCenter: 1.35 },
      { z: 0.85, wBot: 0.99, wLow: 1.05, wMid: 1.06, wShoulder: 1.03, wHood: 0.91, yBot: 0.32, yLow: 0.55, yMid: 0.92, yShoulder: 1.28, yHood: 1.34, yCenter: 1.36 },
      { z: 1.55, wBot: 0.98, wLow: 1.04, wMid: 1.06, wShoulder: 1.02, wHood: 0.85, yBot: 0.33, yLow: 0.56, yMid: 0.91, yShoulder: 1.24, yHood: 1.3, yCenter: 1.35 },
      { z: 2.28, wBot: 0.92, wLow: 0.98, wMid: 1.0, wShoulder: 0.95, wHood: 0.78, yBot: 0.34, yLow: 0.56, yMid: 0.89, yShoulder: 1.2, yHood: 1.25, yCenter: 1.29 },
      { z: 2.42, wBot: 0.86, wLow: 0.92, wMid: 0.93, wShoulder: 0.88, wHood: 0.72, yBot: 0.36, yLow: 0.56, yMid: 0.86, yShoulder: 1.15, yHood: 1.19, yCenter: 1.22 },
    ];

    glassStations = [
      { z: -2.32, wBot: 0.92, wLow: 0.91, wMid: 0.89, wShoulder: 0.86, wHood: 0.78, yBot: 1.28, yLow: 1.44, yMid: 1.66, yShoulder: 1.88, yHood: 1.94, yCenter: 1.96 },
      { z: -0.6, wBot: 0.94, wLow: 0.93, wMid: 0.91, wShoulder: 0.88, wHood: 0.8, yBot: 1.28, yLow: 1.45, yMid: 1.68, yShoulder: 1.92, yHood: 1.98, yCenter: 2.0 },
      { z: 0.72, wBot: 0.94, wLow: 0.93, wMid: 0.91, wShoulder: 0.88, wHood: 0.8, yBot: 1.28, yLow: 1.45, yMid: 1.68, yShoulder: 1.91, yHood: 1.97, yCenter: 1.99 },
      { z: 1.08, wBot: 0.92, wLow: 0.9, wMid: 0.87, wShoulder: 0.82, wHood: 0.74, yBot: 1.26, yLow: 1.32, yMid: 1.38, yShoulder: 1.42, yHood: 1.44, yCenter: 1.45 },
    ];
  } else if (brand === 'petit_taxi') {
    // PETIT TAXI SOLARIS (MOROCCAN CRIMSON CITY HATCHBACK ICON!) — Compact nimble 4-door hatchback!
    bodyW = 1.88;
    bodyL = 4.04;
    axleFrontZ = 1.24;
    axleRearZ = -1.24;
    wheelR = 0.33;
    wheelW = 0.25;
    rimColor = 0xe2e8f0;
    caliperColor = 0xf59e0b;

    bodyStations = [
      { z: -2.0, wBot: 0.78, wLow: 0.86, wMid: 0.9, wShoulder: 0.86, wHood: 0.72, yBot: 0.22, yLow: 0.4, yMid: 0.68, yShoulder: 0.94, yHood: 0.98, yCenter: 0.99 },
      { z: -1.42, wBot: 0.84, wLow: 0.91, wMid: 0.95, wShoulder: 0.91, wHood: 0.76, yBot: 0.19, yLow: 0.39, yMid: 0.7, yShoulder: 0.96, yHood: 1.0, yCenter: 1.0 },
      { z: 0.15, wBot: 0.84, wLow: 0.9, wMid: 0.93, wShoulder: 0.9, wHood: 0.75, yBot: 0.19, yLow: 0.39, yMid: 0.69, yShoulder: 0.94, yHood: 0.97, yCenter: 0.97 },
      { z: 1.08, wBot: 0.84, wLow: 0.91, wMid: 0.94, wShoulder: 0.9, wHood: 0.74, yBot: 0.2, yLow: 0.39, yMid: 0.67, yShoulder: 0.9, yHood: 0.93, yCenter: 0.94 },
      { z: 1.72, wBot: 0.78, wLow: 0.84, wMid: 0.86, wShoulder: 0.81, wHood: 0.64, yBot: 0.21, yLow: 0.36, yMid: 0.58, yShoulder: 0.78, yHood: 0.81, yCenter: 0.82 },
      { z: 2.02, wBot: 0.66, wLow: 0.72, wMid: 0.72, wShoulder: 0.65, wHood: 0.48, yBot: 0.23, yLow: 0.34, yMid: 0.5, yShoulder: 0.64, yHood: 0.66, yCenter: 0.67 },
    ];

    glassStations = [
      { z: -1.82, wBot: 0.74, wLow: 0.72, wMid: 0.68, wShoulder: 0.62, wHood: 0.52, yBot: 0.94, yLow: 1.08, yMid: 1.24, yShoulder: 1.4, yHood: 1.45, yCenter: 1.46 },
      { z: -0.95, wBot: 0.78, wLow: 0.76, wMid: 0.72, wShoulder: 0.66, wHood: 0.56, yBot: 0.95, yLow: 1.1, yMid: 1.28, yShoulder: 1.45, yHood: 1.5, yCenter: 1.52 },
      { z: 0.22, wBot: 0.78, wLow: 0.76, wMid: 0.72, wShoulder: 0.66, wHood: 0.56, yBot: 0.93, yLow: 1.09, yMid: 1.27, yShoulder: 1.44, yHood: 1.49, yCenter: 1.51 },
      { z: 0.96, wBot: 0.73, wLow: 0.71, wMid: 0.67, wShoulder: 0.6, wHood: 0.48, yBot: 0.89, yLow: 0.94, yMid: 0.99, yShoulder: 1.03, yHood: 1.05, yCenter: 1.06 },
    ];
  } else {
    // DODGE CHARGER SC-PD / EXECUTIVE MUSCLE SEDAN — Sculpted fastback 4-door with muscular rear haunches!
    bodyW = 2.04;
    bodyL = 4.92;
    axleFrontZ = 1.46;
    axleRearZ = -1.44;
    wheelR = 0.37;
    wheelW = 0.29;
    rimColor = brand === 'charger_police' ? 0x161a22 : 0xdbe3ee;
    caliperColor = 0xdc2626;

    bodyStations = [
      { z: -2.44, wBot: 0.86, wLow: 0.94, wMid: 0.98, wShoulder: 0.94, wHood: 0.76, yBot: 0.25, yLow: 0.44, yMid: 0.72, yShoulder: 0.96, yHood: 1.02, yCenter: 1.03 },
      { z: -1.8, wBot: 0.95, wLow: 1.02, wMid: 1.06, wShoulder: 1.02, wHood: 0.82, yBot: 0.19, yLow: 0.42, yMid: 0.74, yShoulder: 1.0, yHood: 1.04, yCenter: 1.04 },
      { z: -1.1, wBot: 0.95, wLow: 1.01, wMid: 1.04, wShoulder: 1.01, wHood: 0.82, yBot: 0.19, yLow: 0.42, yMid: 0.73, yShoulder: 0.99, yHood: 1.02, yCenter: 1.02 },
      { z: 0.2, wBot: 0.93, wLow: 0.98, wMid: 1.0, wShoulder: 0.99, wHood: 0.8, yBot: 0.19, yLow: 0.41, yMid: 0.7, yShoulder: 0.95, yHood: 0.98, yCenter: 0.98 },
      { z: 1.25, wBot: 0.95, wLow: 1.02, wMid: 1.05, wShoulder: 1.01, wHood: 0.8, yBot: 0.2, yLow: 0.42, yMid: 0.7, yShoulder: 0.92, yHood: 0.95, yCenter: 0.96 },
      { z: 1.98, wBot: 0.9, wLow: 0.96, wMid: 0.97, wShoulder: 0.91, wHood: 0.7, yBot: 0.2, yLow: 0.4, yMid: 0.64, yShoulder: 0.82, yHood: 0.85, yCenter: 0.86 },
      { z: 2.38, wBot: 0.78, wLow: 0.84, wMid: 0.84, wShoulder: 0.76, wHood: 0.56, yBot: 0.22, yLow: 0.36, yMid: 0.56, yShoulder: 0.7, yHood: 0.72, yCenter: 0.72 },
      { z: 2.48, wBot: 0.64, wLow: 0.68, wMid: 0.67, wShoulder: 0.58, wHood: 0.4, yBot: 0.24, yLow: 0.34, yMid: 0.49, yShoulder: 0.6, yHood: 0.61, yCenter: 0.61 },
    ];

    glassStations = [
      { z: -1.68, wBot: 0.76, wLow: 0.74, wMid: 0.7, wShoulder: 0.64, wHood: 0.5, yBot: 0.96, yLow: 1.02, yMid: 1.1, yShoulder: 1.18, yHood: 1.22, yCenter: 1.23 },
      { z: -0.95, wBot: 0.8, wLow: 0.79, wMid: 0.75, wShoulder: 0.68, wHood: 0.56, yBot: 0.96, yLow: 1.08, yMid: 1.25, yShoulder: 1.42, yHood: 1.48, yCenter: 1.5 },
      { z: 0.12, wBot: 0.81, wLow: 0.8, wMid: 0.76, wShoulder: 0.69, wHood: 0.56, yBot: 0.93, yLow: 1.07, yMid: 1.24, yShoulder: 1.42, yHood: 1.48, yCenter: 1.5 },
      { z: 0.88, wBot: 0.78, wLow: 0.76, wMid: 0.72, wShoulder: 0.64, wHood: 0.5, yBot: 0.9, yLow: 0.99, yMid: 1.1, yShoulder: 1.2, yHood: 1.24, yCenter: 1.25 },
      { z: 1.28, wBot: 0.74, wLow: 0.72, wMid: 0.68, wShoulder: 0.6, wHood: 0.44, yBot: 0.88, yLow: 0.91, yMid: 0.95, yShoulder: 0.98, yHood: 0.99, yCenter: 1.0 },
    ];
  }

  // 1. Build Primary Blender-Lofted Sculpted Metallic Clearcoat Body
  const bodyGeo = buildLoftedSurface(bodyStations, 3, 0.0, 0.05);
  const bodyMesh = setShadows(new THREE.Mesh(bodyGeo, paintMat));
  bodyGroup.add(bodyMesh);

  // 2. Build Lofted Curved Tinted Glass Greenhouse Canopy
  const glassGeo = buildLoftedSurface(glassStations, 3, 0.01, 0.01);
  const glassMesh = new THREE.Mesh(glassGeo, sharedGlassMat!);
  bodyGroup.add(glassMesh);

  // 3. Sculpted Painted Roof Cap over the Glass Greenhouse (Petit Taxi gets classic crisp white roof!)
  const taxiRoofMat =
    brand === 'petit_taxi'
      ? new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.16, metalness: 0.2, clearcoat: 1.0 })
      : null;
  const roofStations = glassStations.slice(1, Math.max(2, glassStations.length - 1)).map((st) => ({
    ...st,
    wBot: st.wShoulder * 0.98,
    wLow: st.wShoulder * 0.96,
    wMid: st.wHood * 1.06,
    wShoulder: st.wHood * 1.02,
    wHood: st.wHood * 0.82,
    yBot: st.yShoulder - 0.02,
    yLow: st.yShoulder,
    yMid: st.yHood + 0.015,
    yShoulder: st.yHood + 0.022,
    yHood: st.yCenter + 0.022,
    yCenter: st.yCenter + 0.026,
  }));
  if (roofStations.length >= 2) {
    const roofMatChoice =
      brand === 'lamborghini' ? carbonMat : brand === 'petit_taxi' ? taxiRoofMat! : paintMat;
    const roofCap = setShadows(new THREE.Mesh(buildLoftedSurface(roofStations, 2, 0.01, 0.01), roofMatChoice));
    bodyGroup.add(roofCap);
  }

  // 4. Visible 3D Interior Cockpit
  const isSuv = brand === 'g63' || brand === 'swat_suv';
  const isTaxi = brand === 'petit_taxi';
  const isSedan = brand === 'charger_police' || brand === 'sedan' || isTaxi;
  const cockpitZ = isSuv ? -0.15 : isTaxi ? -0.1 : isSedan ? -0.18 : -0.08;
  const cockpitFloorY = isSuv ? 1.12 : isSedan ? 0.66 : 0.44;
  const cockpitW = isSuv ? 1.48 : isTaxi ? 1.08 : 1.18;
  addCockpitInterior(
    bodyGroup,
    cockpitZ,
    cockpitFloorY,
    cockpitW,
    caliperColor,
    isSuv ? 1.05 : isSedan ? 0.92 : 0.84
  );

  const seatOffsetX = cockpitW * 0.24;
  const driverSeatY = isSuv ? 1.12 : isSedan ? 0.62 : 0.38;
  driverSeat.position.set(seatOffsetX, driverSeatY, cockpitZ - 0.04);
  passengerSeat.position.set(-seatOffsetX, driverSeatY, cockpitZ - 0.04);

  // 5. Recessed Dark Wheel Wells + Sculpted Fender Eyebrow Flares
  const trackX = bodyW * 0.5 - 0.08;
  addWheelArchFlares(bodyGroup, trackX, axleFrontZ, axleRearZ, wheelR, isSuv ? carbonMat : paintMat);

  // 6. Aerodynamic Carbon Underbody Sill Skirts + Multi-Fin Rear Diffuser (on performance models)
  if (!isSuv && !isTaxi) {
    const skirtL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.075, axleFrontZ - axleRearZ - 0.76), carbonMat);
    skirtL.position.set(bodyW * 0.48, 0.16, 0.02);
    const skirtR = skirtL.clone();
    skirtR.position.x = -bodyW * 0.48;
    bodyGroup.add(skirtL, skirtR);

    const diffBase = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.78, 0.18, 0.36), carbonMat);
    diffBase.position.set(0, 0.24, -bodyL * 0.48);
    bodyGroup.add(diffBase);
    for (let f = -3; f <= 3; f++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.22, 0.34), carbonMat);
      fin.position.set(f * (bodyW * 0.1), 0.22, -bodyL * 0.495);
      bodyGroup.add(fin);
    }
  }

  // =========================================================================
  // 7. BRAND-SPECIFIC PHOTOREALISTIC FASCIA, ENGINE BAY, LIGHTS & AERO
  // =========================================================================
  if (brand === 'lamborghini') {
    // Exposed V12 Hybrid Engine Bay with Orange Intake Plenums + Clear Glass Louvered Deck
    addMidEngineBay(bodyGroup, -1.52, 0.78, 0xff5a00, carbonMat);
    const engineDeckGlass = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.04, 1.05), sharedEngineGlassMat!);
    engineDeckGlass.position.set(0, 1.02, -1.52);
    engineDeckGlass.rotation.x = 0.06;
    bodyGroup.add(engineDeckGlass);

    // Sculpted Flying Rear Buttresses flanking the V12 Engine
    for (const side of [-1, 1]) {
      const buttress = setShadows(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 1.18), paintMat));
      buttress.position.set(side * 0.56, 0.99, -1.48);
      buttress.rotation.x = 0.11;
      bodyGroup.add(buttress);
    }

    // Aggressive Carbon Front Splitter + Vertical Aero Endplates + Recessed Hex Nose Intake
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.88, 0.055, 0.52), carbonMat);
    splitter.position.set(0, 0.15, 2.28);
    bodyGroup.add(splitter);
    const frontIntake = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.22, 0.12), sharedDarkTrimMat!);
    frontIntake.position.set(0, 0.29, 2.42);
    bodyGroup.add(frontIntake);

    for (const side of [-1, 1]) {
      // Carbon front winglets
      const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.19, 0.42), carbonMat);
      winglet.position.set(side * 0.94, 0.24, 2.15);
      bodyGroup.add(winglet);

      // Recessed dark Y-headlight pocket + Iconic Lamborghini Y-LED DRL blades!
      const hlBucket = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.28), sharedDarkTrimMat!);
      hlBucket.position.set(side * 0.64, 0.49, 2.16);
      hlBucket.rotation.y = -side * 0.34;
      const yStem = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.038, 0.05), headlightMat);
      yStem.position.set(side * 0.66, 0.5, 2.26);
      yStem.rotation.y = -side * 0.34;
      const yArm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.038, 0.05), headlightMat);
      yArm.position.set(side * 0.78, 0.46, 2.22);
      yArm.rotation.z = side * 0.62;
      bodyGroup.add(hlBucket, yStem, yArm);

      // Deep sculpted carbon side air-intake scoop ahead of rear wheel
      const sideScoop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.66), carbonMat);
      sideScoop.position.set(side * 0.98, 0.54, -0.78);
      sideScoop.rotation.y = side * 0.12;
      bodyGroup.add(sideScoop);

      // Rear Y-Shaped Crimson LED Taillights inside dark honeycomb fascia
      const tlMain = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.055, 0.07), brakeLightMat);
      tlMain.position.set(side * 0.68, 0.72, -2.45);
      const tlFork = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.045, 0.07), brakeLightMat);
      tlFork.position.set(side * 0.84, 0.78, -2.45);
      tlFork.rotation.z = -side * 0.5;
      bodyGroup.add(tlMain, tlFork);

      // High-mounted Dual Hexagonal Titanium Revuelto Exhausts
      const hexPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.095, 0.24, 6), sharedTitaniumMat!);
      hexPipe.rotation.x = Math.PI * 0.5;
      hexPipe.position.set(side * 0.19, 0.74, -2.44);
      const hexInner = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.26, 6), sharedDarkTrimMat!);
      hexInner.rotation.x = Math.PI * 0.5;
      hexInner.position.set(side * 0.19, 0.74, -2.45);
      bodyGroup.add(hexPipe, hexInner);

      // Twin-pylon Active Carbon GT Wing struts
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.28, 0.22), carbonMat);
      pylon.position.set(side * 0.48, 1.04, -2.18);
      pylon.rotation.x = -0.22;
      bodyGroup.add(pylon);
    }

    // Dark rear engine grille fascia
    const rearGrille = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.34, 0.08), sharedDarkTrimMat!);
    rearGrille.position.set(0, 0.66, -2.42);
    bodyGroup.add(rearGrille);

    // Sculpted Active Carbon Rear Aero Wing
    const wingBlade = setShadows(new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.055, 0.34), carbonMat));
    wingBlade.position.set(0, 1.18, -2.26);
    wingBlade.rotation.x = 0.09;
    bodyGroup.add(wingBlade);

    addMirrorsAndPlate(bodyGroup, 0.96, 0.94, 0.68, 0.46, -2.47, paintMat, carbonMat, textures.licensePlateMap);
  } else if (brand === 'ferrari') {
    // Exposed Twin-Turbo V8 Rosso Engine Bay beneath Clear Glass Deck
    addMidEngineBay(bodyGroup, -1.45, 0.78, 0xdc2626, carbonMat);
    const engineGlass = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.035, 0.96), sharedEngineGlassMat!);
    engineGlass.position.set(0, 1.01, -1.45);
    bodyGroup.add(engineGlass);

    // Iconic Ferrari Flying Buttresses
    for (const side of [-1, 1]) {
      const buttress = setShadows(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 1.12), paintMat));
      buttress.position.set(side * 0.56, 0.99, -1.35);
      buttress.rotation.x = 0.14;
      bodyGroup.add(buttress);
    }

    const fSplitter = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.84, 0.05, 0.42), carbonMat);
    fSplitter.position.set(0, 0.16, 2.2);
    const fIntake = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.2, 0.1), sharedDarkTrimMat!);
    fIntake.position.set(0, 0.29, 2.34);
    bodyGroup.add(fSplitter, fIntake);

    // Rear recessed dark mesh grille
    const rearMesh = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.28, 0.08), sharedDarkTrimMat!);
    rearMesh.position.set(0, 0.66, -2.36);
    bodyGroup.add(rearMesh);

    for (const side of [-1, 1]) {
      // C-shaped SF90 Matrix LED Headlights
      const hlPocket = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.22), sharedDarkTrimMat!);
      hlPocket.position.set(side * 0.64, 0.54, 2.08);
      hlPocket.rotation.y = -side * 0.3;
      const hlBar = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.045, 0.05), headlightMat);
      hlBar.position.set(side * 0.64, 0.55, 2.18);
      hlBar.rotation.y = -side * 0.3;
      bodyGroup.add(hlPocket, hlBar);

      // Iconic Quad Square-Ring SF90 Ferrari Taillights!
      for (const tx of [0.54, 0.78]) {
        const ring = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.07), brakeLightMat);
        ring.position.set(side * tx, 0.72, -2.38);
        const core = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.045, 0.08), sharedDarkTrimMat!);
        core.position.set(side * tx, 0.72, -2.39);
        bodyGroup.add(ring, core);
      }

      // High-center Dual Chrome Ferrari Exhausts
      const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.24, 14), sharedChromeMat!);
      exhaust.rotation.x = Math.PI * 0.5;
      exhaust.position.set(side * 0.16, 0.56, -2.38);
      const exInner = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.26, 12), sharedDarkTrimMat!);
      exInner.rotation.x = Math.PI * 0.5;
      exInner.position.set(side * 0.16, 0.56, -2.39);
      bodyGroup.add(exhaust, exInner);
    }

    // Active Rear Ducktail Spoiler Lip
    const ducktail = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.055, 0.24), paintMat);
    ducktail.position.set(0, 0.92, -2.28);
    ducktail.rotation.x = 0.2;
    bodyGroup.add(ducktail);

    addMirrorsAndPlate(bodyGroup, 0.92, 0.94, 0.62, 0.42, -2.4, paintMat, carbonMat, textures.licensePlateMap);
  } else if (brand === 'porsche') {
    // PORSCHE 911 GT3 RS — Oval Glass Frog-Eye Headlights, Full-Width LED Tailbar, Swan-Neck Carbon Wing!
    const fSplitter = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.88, 0.05, 0.42), carbonMat);
    fSplitter.position.set(0, 0.17, 2.15);
    const fRadiator = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.2, 0.1), sharedDarkTrimMat!);
    fRadiator.position.set(0, 0.31, 2.28);
    bodyGroup.add(fSplitter, fRadiator);

    for (const side of [-1, 1]) {
      // Sculpted Oval Porsche PDLS Glass Headlight Pods
      const hlRim = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), sharedDarkTrimMat!);
      hlRim.scale.set(0.95, 0.68, 1.35);
      hlRim.position.set(side * 0.64, 0.68, 1.94);
      const hlCore = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 10), headlightMat);
      hlCore.scale.set(0.9, 0.62, 1.25);
      hlCore.position.set(side * 0.64, 0.69, 1.98);
      bodyGroup.add(hlRim, hlCore);

      // GT3 RS Front Fender Carbon Aero Louvers
      const louver = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.025, 0.36), carbonMat);
      louver.position.set(side * 0.72, 0.86, 1.38);
      bodyGroup.add(louver);

      // Center-Dual Titanium GT3 Exhaust Tips
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.22, 12), sharedTitaniumMat!);
      pipe.rotation.x = Math.PI * 0.5;
      pipe.position.set(side * 0.11, 0.32, -2.32);
      bodyGroup.add(pipe);

      // Massive Swan-Neck GT3 RS Rear Wing Uprights
      const upright = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.44, 0.2), carbonMat);
      upright.position.set(side * 0.52, 1.12, -2.05);
      upright.rotation.x = -0.18;
      bodyGroup.add(upright);
    }

    // Iconic Full-Width Porsche 992 Crimson LED Lightbar
    const tailBarBg = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.12, 0.07), sharedDarkTrimMat!);
    tailBarBg.position.set(0, 0.74, -2.3);
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.05, 0.085), brakeLightMat);
    tailBar.position.set(0, 0.74, -2.31);
    bodyGroup.add(tailBarBg, tailBar);

    // Massive Swan-Neck GT3 RS Carbon Wing + Endplates
    const wing = setShadows(new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.055, 0.36), carbonMat));
    wing.position.set(0, 1.34, -2.14);
    wing.rotation.x = 0.07;
    for (const side of [-1, 1]) {
      const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.42), paintMat);
      endplate.position.set(side * 0.97, 1.32, -2.14);
      bodyGroup.add(endplate);
    }
    bodyGroup.add(wing);

    addMirrorsAndPlate(bodyGroup, 0.91, 0.98, 0.56, 0.48, -2.34, paintMat, carbonMat, textures.licensePlateMap);
  } else if (brand === 'bugatti') {
    // BUGATTI CHIRON SUPER SPORT — Iconic Horseshoe Grille, Quad-LED Blades, Chrome C-Line, Exposed W16!
    addMidEngineBay(bodyGroup, -1.42, 0.82, 0x2563eb, carbonMat);
    const w16Glass = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.035, 1.02), sharedEngineGlassMat!);
    w16Glass.position.set(0, 1.06, -1.42);
    bodyGroup.add(w16Glass);

    // Iconic Chrome Horseshoe Radiator Arch + Recessed Dark Grille
    const horseshoeRing = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.034, 10, 24), sharedChromeMat!);
    horseshoeRing.scale.set(0.92, 1.15, 1);
    horseshoeRing.position.set(0, 0.36, 2.48);
    const horseshoeFill = new THREE.Mesh(new THREE.CircleGeometry(0.24, 18), sharedDarkTrimMat!);
    horseshoeFill.scale.set(0.92, 1.15, 1);
    horseshoeFill.position.set(0, 0.36, 2.47);
    bodyGroup.add(horseshoeRing, horseshoeFill);

    // Center Dorsal Shark Spine along roof & rear deck
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.04, 2.4), sharedChromeMat!);
    spine.position.set(0, 1.18, -0.7);
    bodyGroup.add(spine);

    for (const side of [-1, 1]) {
      // Bugatti Signature Sweeping Chrome C-Line Side Arch
      const cArc = new THREE.Mesh(
        new THREE.TorusGeometry(0.56, 0.034, 8, 24, Math.PI * 1.18),
        sharedChromeMat!
      );
      cArc.rotation.y = Math.PI * 0.5;
      cArc.rotation.z = -0.22;
      cArc.position.set(side * 1.06, 0.68, -0.08);
      bodyGroup.add(cArc);

      // 4-Quad Horizontal LED Chiron Headlight Projectors inside recessed dark pocket
      const hlPocket = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.16), sharedDarkTrimMat!);
      hlPocket.position.set(side * 0.62, 0.52, 2.26);
      hlPocket.rotation.y = -side * 0.28;
      bodyGroup.add(hlPocket);
      for (let q = 0; q < 4; q++) {
        const dot = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.05, 0.05), headlightMat);
        dot.position.set(side * (0.48 + q * 0.095), 0.52, 2.34 - q * 0.024);
        bodyGroup.add(dot);
      }

      // Quad Stacked Titanium Super Sport Exhausts
      for (const ez of [0.38, 0.56]) {
        const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.22, 12), sharedTitaniumMat!);
        ex.rotation.x = Math.PI * 0.5;
        ex.position.set(side * ez, 0.34, -2.46);
        bodyGroup.add(ex);
      }
    }

    // Razor-Thin Full-Width Crimson LED Taillight Blade across open rear venturi
    const rearCavity = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.38, 0.1), sharedDarkTrimMat!);
    rearCavity.position.set(0, 0.68, -2.43);
    const tailBlade = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.045, 0.09), brakeLightMat);
    tailBlade.position.set(0, 0.72, -2.47);
    bodyGroup.add(rearCavity, tailBlade);

    addMirrorsAndPlate(bodyGroup, 0.98, 0.98, 0.66, 0.44, -2.48, paintMat, carbonMat, textures.licensePlateMap);
  } else if (brand === 'g63' || brand === 'swat_suv') {
    // MERCEDES-AMG G63 / SC-PD SWAT ARMORED TACTICAL G-UNIT!
    const isSwat = brand === 'swat_suv';
    const grilleBg = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.44, 0.1), sharedDarkTrimMat!);
    grilleBg.position.set(0, 0.92, 2.43);
    bodyGroup.add(grilleBg);
    for (let s = -4; s <= 4; s++) {
      const slat = new THREE.Mesh(
        new THREE.BoxGeometry(0.032, 0.38, 0.12),
        isSwat ? carbonMat : sharedChromeMat!
      );
      slat.position.set(s * 0.12, 0.92, 2.44);
      bodyGroup.add(slat);
    }
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.28, 0.24), carbonMat);
    bumper.position.set(0, 0.46, 2.44);
    bodyGroup.add(bumper);

    if (isSwat) {
      // Heavy Armored Battering-Ram Tactical Bullbar + White Tactical Flank Armor Plates + Roof Strobe Bar!
      const ramPlate = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.62, 0.22), carbonMat);
      ramPlate.position.set(0, 0.72, 2.58);
      const ramTop = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.12, 0.18), sharedTitaniumMat!);
      ramTop.position.set(0, 1.06, 2.56);
      bodyGroup.add(ramPlate, ramTop);

      const swatWhiteMat = new THREE.MeshPhysicalMaterial({
        color: 0xf1f5f9,
        roughness: 0.25,
        metalness: 0.2,
      });
      const flankBand = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.02, 0.44, 2.05), swatWhiteMat);
      flankBand.position.set(0, 0.94, -0.1);
      bodyGroup.add(flankBand);

      sirenRedMat = new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xef4444,
        emissiveIntensity: 0.7,
        roughness: 0.12,
      });
      sirenBlueMat = new THREE.MeshStandardMaterial({
        color: 0x3b82f6,
        emissive: 0x3b82f6,
        emissiveIntensity: 0.7,
        roughness: 0.12,
      });
      const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.07, 0.28), carbonMat);
      barBase.position.set(0, 2.03, 0.35);
      const redPod = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.15, 0.26), sirenRedMat);
      redPod.position.set(-0.36, 2.11, 0.35);
      const bluePod = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.15, 0.26), sirenBlueMat);
      bluePod.position.set(0.36, 2.11, 0.35);
      bodyGroup.add(barBase, redPod, bluePod);
    } else {
      const roofBar = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.085, 0.14), headlightMat);
      roofBar.position.set(0, 2.03, 0.68);
      bodyGroup.add(roofBar);
    }

    for (const side of [-1, 1]) {
      const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 18), sharedDarkTrimMat!);
      bucket.rotation.x = Math.PI * 0.5;
      bucket.position.set(side * 0.76, 0.92, 2.42);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.032, 10, 20), headlightMat);
      halo.position.set(side * 0.76, 0.92, 2.46);
      bodyGroup.add(bucket, halo);

      const blink = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.08, 0.16),
        side > 0 ? blinkerLeftMat : blinkerRightMat
      );
      blink.position.set(side * 0.86, 1.32, 2.02);
      bodyGroup.add(blink);

      for (const ez of [-0.4, -0.68]) {
        const sidePipe = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.34, 12), sharedChromeMat!);
        sidePipe.rotation.z = Math.PI * 0.5;
        sidePipe.position.set(side * 1.06, 0.38, ez);
        bodyGroup.add(sidePipe);
      }

      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.08), brakeLightMat);
      tl.position.set(side * 0.74, 0.92, -2.44);
      bodyGroup.add(tl);
    }

    const spareTire = setShadows(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 22), paintMat));
    spareTire.rotation.x = Math.PI * 0.5;
    spareTire.position.set(0, 1.15, -2.54);
    const spareRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.035, 10, 24), sharedChromeMat!);
    spareRing.position.set(0, 1.15, -2.54);
    bodyGroup.add(spareTire, spareRing);

    addMirrorsAndPlate(bodyGroup, 1.02, 1.38, 0.85, 0.6, -2.46, paintMat, carbonMat, textures.licensePlateMap);
  } else if (brand === 'petit_taxi') {
    // PETIT TAXI SOLARIS (MOROCCAN CITY CAB!) — Glowing "TAXI" Roof Lightbox, Chrome Grille & Round Headlights!
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.22, 0.09), sharedDarkTrimMat!);
    grille.position.set(0, 0.54, 2.02);
    const chromeStrip = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.045, 0.11), sharedChromeMat!);
    chromeStrip.position.set(0, 0.56, 2.03);
    bodyGroup.add(grille, chromeStrip);

    // Illuminated Cream-Amber "PETIT TAXI" Roof Sign Lightbox!
    const signBase = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.05, 0.26), sharedDarkTrimMat!);
    signBase.position.set(0, 1.54, 0.12);
    const signGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xfbbf24,
      emissiveIntensity: 2.1,
      roughness: 0.2,
    });
    const signBox = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.17, 0.2), signGlowMat);
    signBox.position.set(0, 1.64, 0.12);
    bodyGroup.add(signBase, signBox);

    for (const side of [-1, 1]) {
      const hlRim = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.07, 16), sharedChromeMat!);
      hlRim.rotation.x = Math.PI * 0.5;
      hlRim.position.set(side * 0.58, 0.58, 1.98);
      const hlLens = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.08, 14), headlightMat);
      hlLens.rotation.x = Math.PI * 0.5;
      hlLens.position.set(side * 0.58, 0.58, 2.0);
      bodyGroup.add(hlRim, hlLens);

      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.08), brakeLightMat);
      tl.position.set(side * 0.68, 0.82, -2.02);
      bodyGroup.add(tl);
    }

    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.2, 10), sharedChromeMat!);
    exhaust.rotation.x = Math.PI * 0.5;
    exhaust.position.set(-0.52, 0.26, -2.03);
    bodyGroup.add(exhaust);

    addMirrorsAndPlate(bodyGroup, 0.86, 1.02, 0.58, 0.48, -2.04, paintMat, carbonMat, textures.licensePlateMap);
  } else {
    // DODGE CHARGER SC-PD / EXECUTIVE MUSCLE SEDAN
    const frontGrille = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.22, 0.1), sharedDarkTrimMat!);
    frontGrille.position.set(0, 0.56, 2.46);
    bodyGroup.add(frontGrille);

    for (const side of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.1, 0.07), headlightMat);
      hl.position.set(side * 0.62, 0.61, 2.46);
      hl.rotation.y = -side * 0.18;
      bodyGroup.add(hl);

      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.22, 12), sharedChromeMat!);
      pipe.rotation.x = Math.PI * 0.5;
      pipe.position.set(side * 0.62, 0.28, -2.46);
      bodyGroup.add(pipe);
    }

    // Iconic Dodge Charger Full-Width Racetrack LED Taillight Bar!
    const tailBg = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.18, 0.08), sharedDarkTrimMat!);
    tailBg.position.set(0, 0.82, -2.46);
    const racetrackTail = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.09, 0.09), brakeLightMat);
    racetrackTail.position.set(0, 0.82, -2.47);
    bodyGroup.add(tailBg, racetrackTail);

    addMirrorsAndPlate(bodyGroup, 0.94, 1.04, 0.68, 0.5, -2.49, paintMat, carbonMat, textures.licensePlateMap);

    if (brand === 'charger_police') {
      const whiteMat = new THREE.MeshPhysicalMaterial({
        color: 0xf8fafc,
        roughness: 0.14,
        metalness: 0.25,
        clearcoat: 1.0,
      });
      const doorBand = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.02, 0.62, 1.92), whiteMat);
      doorBand.position.set(0, 0.66, -0.04);
      bodyGroup.add(doorBand);

      const pushBar = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.44, 0.24), carbonMat);
      pushBar.position.set(0, 0.54, 2.54);
      bodyGroup.add(pushBar);

      sirenRedMat = new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xef4444,
        emissiveIntensity: 0.65,
        roughness: 0.12,
      });
      sirenBlueMat = new THREE.MeshStandardMaterial({
        color: 0x3b82f6,
        emissive: 0x3b82f6,
        emissiveIntensity: 0.65,
        roughness: 0.12,
      });
      const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.055, 0.24), carbonMat);
      barBase.position.set(0, 1.54, -0.18);
      const redPod = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.13, 0.22), sirenRedMat);
      redPod.position.set(-0.31, 1.6, -0.18);
      const bluePod = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.13, 0.22), sirenBlueMat);
      bluePod.position.set(0.31, 1.6, -0.18);
      bodyGroup.add(barBase, redPod, bluePod);
    }
  }

  // Universal White Reverse Backup Lamps & Corner Amber Turn-Signal Blinkers across ALL Ground Vehicles!
  const rearZ = -bodyL * 0.5 - 0.01;
  const frontZ = bodyL * 0.5 - 0.08;
  const lampY = isSuv ? 0.82 : 0.66;
  for (const side of [-1, 1]) {
    const revLamp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.045, 0.05), reverseLightMat);
    revLamp.position.set(side * (bodyW * 0.26), lampY, rearZ);
    bodyGroup.add(revLamp);

    const bMat = side > 0 ? blinkerLeftMat : blinkerRightMat;
    const rearBlink = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.048, 0.05), bMat);
    rearBlink.position.set(side * (bodyW * 0.41), lampY + 0.05, rearZ + 0.02);
    const frontBlink = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.045, 0.06), bMat);
    frontBlink.position.set(side * (bodyW * 0.38), isSuv ? 0.84 : 0.5, frontZ);
    bodyGroup.add(rearBlink, frontBlink);
  }

  // Forward Volumetric Headlight Cones across ALL Cars (scaled dynamically by high-beam toggle!)
  const beamGeo = new THREE.ConeGeometry(0.82, 7.2, 14, 1, true);
  beamGeo.rotateX(Math.PI * 0.5);
  beamGeo.translate(0, 0, 3.6);
  for (const side of [-1, 1]) {
    const beam = new THREE.Mesh(beamGeo, sharedBeamMat!);
    beam.position.set(side * (isTaxi ? 0.58 : 0.66), isSuv ? 0.92 : 0.54, bodyL * 0.5);
    beam.rotation.x = 0.06;
    bodyGroup.add(beam);
    headlightBeams.push(beam);
  }

  // 8. 4 Articulated Deep-Dish Concave Forged Wheels + Rounded Michelin Tires + Curved Brembo Calipers
  const frontSteerPivots: THREE.Group[] = [];
  const wheels: THREE.Object3D[] = [];

  const wheelDefs = [
    { x: -trackX, z: axleFrontZ, front: true, sideSign: -1 },
    { x: trackX, z: axleFrontZ, front: true, sideSign: 1 },
    { x: -trackX, z: axleRearZ, front: false, sideSign: -1 },
    { x: trackX, z: axleRearZ, front: false, sideSign: 1 },
  ];

  for (const wd of wheelDefs) {
    const { spinGroup, caliperGroup } = buildWheelAssembly(
      wheelR,
      wheelW,
      rimColor,
      caliperColor,
      wd.sideSign,
      castShadow
    );
    wheels.push(spinGroup);

    const holder = new THREE.Group();
    holder.position.set(wd.x, wheelR, wd.z);
    holder.add(spinGroup, caliperGroup);
    root.add(holder);

    if (wd.front) {
      frontSteerPivots.push(holder);
    }
  }

  return {
    root,
    bodyGroup,
    driverSeat,
    passengerSeat,
    frontSteerPivots,
    wheels,
    paintMat,
    brakeLightMat,
    reverseLightMat,
    blinkerLeftMat,
    blinkerRightMat,
    headlightMat,
    headlightBeams,
    sirenRedMat,
    sirenBlueMat,
    contactShadow,
  };
}
