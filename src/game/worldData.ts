import {
  AABBCollider,
  BuildingSpec,
  CustomsGarageSpec,
  DeliverableVehicleSpec,
  DistrictInfo,
  MissionDef,
  StuntRampSpec,
  VehicleBrand,
  VehicleKind,
  VehicleSpawnSpec,
} from './types';

export const WORLD_HALF = 760;
export const WATER_LEVEL = -1.6;
export const ROAD_STEP = 88;
export const ROAD_WIDTH = 18;
export const SIDEWALK_WIDTH = 5;

export const NS_ROAD_COORDS = [-352, -264, -88, 0, 88, 176, 264];
export const EW_ROAD_COORDS = [-176, -88, 0, 88, 176, 264];

export const PLAYER_SPAWN = {
  x: 0,
  z: 28,
  heading: Math.PI, // Facing North (-Z) straight toward Solaris Spire & Downtown skyline
};

export const CUSTOMS_GARAGES: CustomsGarageSpec[] = [
  {
    id: 'customs_downtown',
    name: 'Solaris Customs · Downtown',
    x: 112,
    z: 28,
    heading: -Math.PI * 0.5,
  },
  {
    id: 'customs_westside',
    name: 'Solaris Customs · Westside',
    x: -112,
    z: -28,
    heading: Math.PI * 0.5,
  },
];

export const DELIVERABLE_VEHICLES: DeliverableVehicleSpec[] = [
  {
    id: 'del_taxi',
    name: 'Petit Taxi Solaris (MA)',
    brand: 'petit_taxi',
    kind: 'taxi',
    price: 1500,
    colorHex: 0xd91b24,
    maxSpeed: 56,
    accel: 25,
    handling: 3.35,
    tag: 'Agile Moroccan City Icon',
  },
  {
    id: 'del_g63',
    name: 'Mercedes-AMG G63',
    brand: 'g63',
    kind: 'suv',
    price: 8500,
    colorHex: 0x11151e,
    maxSpeed: 56,
    accel: 24,
    handling: 2.6,
    tag: 'Biturbo V8 Luxury Off-Road',
  },
  {
    id: 'del_police',
    name: 'Dodge Charger SC-PD',
    brand: 'charger_police',
    kind: 'police',
    price: 12000,
    colorHex: 0x0f172a,
    maxSpeed: 62,
    accel: 28,
    handling: 2.85,
    tag: 'Interceptor + Working Siren',
  },
  {
    id: 'del_porsche',
    name: 'Porsche 911 GT3 RS',
    brand: 'porsche',
    kind: 'hypercar',
    price: 15000,
    colorHex: 0xdce3eb,
    maxSpeed: 66,
    accel: 29,
    handling: 3.35,
    tag: 'Track Aero Precision',
  },
  {
    id: 'del_swat',
    name: 'SC-PD SWAT Tactical G-Unit',
    brand: 'swat_suv',
    kind: 'swat',
    price: 18000,
    colorHex: 0x141a24,
    maxSpeed: 58,
    accel: 26,
    handling: 2.7,
    tag: 'Armored Heavy Rammer',
  },
  {
    id: 'del_ferrari',
    name: 'Ferrari SF90 Stradale',
    brand: 'ferrari',
    kind: 'hypercar',
    price: 22000,
    colorHex: 0xd9141e,
    maxSpeed: 71,
    accel: 31,
    handling: 3.15,
    tag: '1000HP V8 Hybrid',
  },
  {
    id: 'del_lambo',
    name: 'Lamborghini Revuelto V12',
    brand: 'lamborghini',
    kind: 'hypercar',
    price: 25000,
    colorHex: 0xff5a00,
    maxSpeed: 72,
    accel: 32,
    handling: 3.05,
    tag: 'Flagship V12 Hypercar',
  },
  {
    id: 'del_heli',
    name: 'Airbus H160 Solaris VIP',
    brand: 'h160_heli',
    kind: 'helicopter',
    price: 28000,
    colorHex: 0x121c2e,
    maxSpeed: 62,
    accel: 20,
    handling: 2.35,
    tag: 'Executive Twin-Turbine',
  },
  {
    id: 'del_bugatti',
    name: 'Bugatti Chiron Super Sport',
    brand: 'bugatti',
    kind: 'hypercar',
    price: 35000,
    colorHex: 0x0e54c4,
    maxSpeed: 78,
    accel: 35,
    handling: 3.0,
    tag: 'Quad-Turbo W16 · 280+ KM/H',
  },
];

export const DISTRICTS: DistrictInfo[] = [
  {
    id: 'downtown',
    name: 'Downtown Solaris',
    subtitle: 'Financial Core & Spire Plaza',
    spawnX: 0,
    spawnZ: 28,
    spawnHeading: Math.PI,
  },
  {
    id: 'palais',
    name: 'Grand Palais Solaris',
    subtitle: 'Royal Gala Hall & Supercar Forecourt',
    spawnX: -18,
    spawnZ: 44,
    spawnHeading: -Math.PI * 0.5,
  },
  {
    id: 'beach',
    name: 'Vice Promenade',
    subtitle: 'Oceanfront Boardwalk & Bay',
    spawnX: 88,
    spawnZ: 264,
    spawnHeading: -Math.PI * 0.5,
  },
  {
    id: 'neon',
    name: 'Neon Boulevard',
    subtitle: 'Nightlife & Supercar Row',
    spawnX: 176,
    spawnZ: 0,
    spawnHeading: Math.PI,
  },
  {
    id: 'harbor',
    name: 'Atlas Harbor',
    subtitle: 'Suspension Bridge & Container Docks',
    spawnX: -264,
    spawnZ: 0,
    spawnHeading: Math.PI * 0.5,
  },
  {
    id: 'canyon',
    name: 'Observatory Ridge',
    subtitle: 'Red Rock Mesas & Mountain Highway',
    spawnX: 0,
    spawnZ: -380,
    spawnHeading: 0,
  },
  {
    id: 'airfield',
    name: 'Solaris Airfield',
    subtitle: 'Runway, Helipads & Stunt Park',
    spawnX: -352,
    spawnZ: 264,
    spawnHeading: -Math.PI * 0.5,
  },
];

export const STUNT_RAMPS: StuntRampSpec[] = [
  {
    id: 'ramp_boulevard',
    x: 0,
    z: 146,
    width: 11,
    length: 22,
    height: 5.2,
    heading: 0,
    name: 'Spire Launch Ramp',
  },
  {
    id: 'ramp_airfield',
    x: -352,
    z: 350,
    width: 14,
    length: 28,
    height: 7.4,
    heading: Math.PI,
    name: 'Runway Mega Jump',
  },
  {
    id: 'ramp_harbor',
    x: -264,
    z: -95,
    width: 10,
    length: 20,
    height: 5.5,
    heading: Math.PI * 0.5,
    name: 'Harbor Crane Leap',
  },
  {
    id: 'ramp_beach',
    x: 245,
    z: 264,
    width: 11,
    length: 22,
    height: 5.6,
    heading: Math.PI,
    name: 'Vice Pier Jump',
  },
];

export const MISSIONS: MissionDef[] = [
  {
    id: 'grand_prix',
    title: 'Solaris Midnight Sprint',
    objective: 'Race through all 5 coastal boulevard checkpoints',
    type: 'race',
    checkpoints: [
      { x: 0, y: 0, z: -88, radius: 14 },
      { x: 176, y: 0, z: -88, radius: 14 },
      { x: 176, y: 0, z: 176, radius: 14 },
      { x: 0, y: 0, z: 264, radius: 14 },
      { x: -176, y: 0, z: 88, radius: 14 },
    ],
    reward: 25000,
    wantedOnStart: 0,
  },
  {
    id: 'harbor_heist',
    title: 'Atlas Dockside Heist',
    objective: 'Grab the vault payload at Atlas Harbor and escape up Observatory Highway',
    type: 'heist',
    checkpoints: [
      { x: -264, y: 0, z: -44, radius: 12 },
      { x: -88, y: 0, z: -176, radius: 15 },
      { x: 0, y: 28, z: -420, radius: 18 },
    ],
    reward: 65000,
    wantedOnStart: 2,
  },
  {
    id: 'skyline_recon',
    title: 'Airbus H160 Skyline Run',
    objective: 'Fly the Airbus H160 VIP helicopter through 4 high-altitude skyline rings',
    type: 'recon',
    checkpoints: [
      { x: 0, y: 42, z: -90, radius: 22 },
      { x: 200, y: 36, z: 140, radius: 22 },
      { x: -264, y: 38, z: 0, radius: 22 },
      { x: -352, y: 22, z: 264, radius: 24 },
    ],
    reward: 50000,
    wantedOnStart: 0,
  },
  {
    id: 'swat_gauntlet',
    title: 'Grand Palais VIP Extraction',
    objective: 'Break through SC-PD Tactical blockade from Grand Palais to Solaris Airfield',
    type: 'heist',
    checkpoints: [
      { x: -28, y: 0, z: 44, radius: 13 },
      { x: 88, y: 0, z: 176, radius: 15 },
      { x: -88, y: 0, z: 264, radius: 15 },
      { x: -352, y: 0, z: 264, radius: 18 },
    ],
    reward: 85000,
    wantedOnStart: 3,
  },
];

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getDistrictAt(x: number, z: number): DistrictInfo {
  if (x >= -78 && x <= -12 && z >= 12 && z <= 76) return DISTRICTS[1]; // Grand Palais Solaris
  if (z < -250) return DISTRICTS[5]; // Observatory Ridge
  if (x < -215 && z > 175) return DISTRICTS[6]; // Solaris Airfield
  if (x < -195) return DISTRICTS[4]; // Atlas Harbor
  if (z > 215 || x > 280) return DISTRICTS[2]; // Vice Promenade
  if (x > 110 && z > -210 && z <= 215) return DISTRICTS[3]; // Neon Boulevard
  return DISTRICTS[0]; // Downtown Solaris
}

export function isOnRoad(x: number, z: number): boolean {
  const inCityX = x >= -396 && x <= 308;
  const inCityZ = z >= -264 && z <= 290;

  if (inCityX && inCityZ) {
    const modX = Math.abs((((x % ROAD_STEP) + ROAD_STEP) % ROAD_STEP) - ROAD_STEP * 0.5);
    const modZ = Math.abs((((z % ROAD_STEP) + ROAD_STEP) % ROAD_STEP) - ROAD_STEP * 0.5);
    const distToRoadX = Math.abs(ROAD_STEP * 0.5 - modX);
    const distToRoadZ = Math.abs(ROAD_STEP * 0.5 - modZ);
    if (distToRoadX < ROAD_WIDTH * 0.55 || distToRoadZ < ROAD_WIDTH * 0.55) {
      return true;
    }
  }

  if (z <= -240 && z >= -480 && Math.abs(x) < 16) return true;
  if (x >= -382 && x <= -322 && z >= 190 && z <= 510) return true;

  return false;
}

export function getRampHeightAt(x: number, z: number): { height: number; ramp: StuntRampSpec | null } {
  for (let i = 0; i < STUNT_RAMPS.length; i++) {
    const r = STUNT_RAMPS[i];
    const dx = x - r.x;
    const dz = z - r.z;
    const sinH = Math.sin(r.heading);
    const cosH = Math.cos(r.heading);
    const localZ = dx * sinH + dz * cosH;
    const localX = dx * cosH - dz * sinH;
    const halfW = r.width * 0.52;
    const halfL = r.length * 0.5;
    if (Math.abs(localX) <= halfW && localZ >= -halfL && localZ <= halfL) {
      const t = (localZ + halfL) / r.length;
      return { height: t * r.height, ramp: r };
    }
  }
  return { height: 0, ramp: null };
}

export function groundHeightAt(x: number, z: number): number {
  let base = 0;

  const southShore = 318 + Math.sin(x * 0.012) * 18;
  const eastShore = 335 + Math.cos(z * 0.014) * 16;

  if (z > southShore) {
    const t = Math.min(1, (z - southShore) / 56);
    base = Math.min(base, -2.8 * t);
  }
  if (x > eastShore) {
    const t = Math.min(1, (x - eastShore) / 56);
    base = Math.min(base, -2.8 * t);
  }

  const onNorthBridge = Math.abs(z) < 14 || Math.abs(z - 88) < 14;
  if (!onNorthBridge && x < -170 && x > -216 && z > -240 && z < 260) {
    const distCenter = Math.abs(x - -193);
    const t = Math.max(0, 1 - distCenter / 23);
    base = Math.min(base, -2.4 * t);
  }

  if (z < -245) {
    const northDist = -245 - z;
    const roadBlend = Math.min(1, Math.max(0, (Math.abs(x) - 14) / 65));
    const ridgeRise = Math.min(34, northDist * 0.145);
    const mesaNoise =
      (Math.sin(x * 0.022) * Math.cos(z * 0.02) * 7 + Math.sin(x * 0.05 + z * 0.03) * 3.5) *
      roadBlend;
    const obsDist = Math.hypot(x, z + 465);
    if (obsDist < 55) {
      base = 28;
    } else if (obsDist < 95) {
      const f = (obsDist - 55) / 40;
      base = 28 * (1 - f) + Math.max(0, ridgeRise + mesaNoise) * f;
    } else {
      base = Math.max(0, ridgeRise + mesaNoise);
    }
  }

  if (x < -460 && z < 160) {
    const westRise = Math.min(40, (-460 - x) * 0.16);
    base = Math.max(base, westRise + Math.sin(z * 0.03) * 4);
  }

  const rampCheck = getRampHeightAt(x, z);
  if (rampCheck.height > 0) {
    base = Math.max(base, base + rampCheck.height);
  }

  return base;
}

export interface WorldLayout {
  buildings: BuildingSpec[];
  colliders: AABBCollider[];
  vehicles: VehicleSpawnSpec[];
  palms: { x: number; z: number; scale: number; rot: number }[];
  streetlamps: { x: number; z: number; rot: number }[];
  busStops: { x: number; z: number; rot: number }[];
  hydrants: { x: number; z: number }[];
  benches: { x: number; z: number; rot: number }[];
  containers: { x: number; z: number; y: number; rot: number; colorHex: number }[];
  customsGarages: CustomsGarageSpec[];
  roadCoords: number[];
}

export function generateWorldLayout(): WorldLayout {
  const rand = mulberry32(202607);
  const buildings: BuildingSpec[] = [];
  const colliders: AABBCollider[] = [];
  const palms: { x: number; z: number; scale: number; rot: number }[] = [];
  const streetlamps: { x: number; z: number; rot: number }[] = [];
  const busStops: { x: number; z: number; rot: number }[] = [];
  const hydrants: { x: number; z: number }[] = [];
  const benches: { x: number; z: number; rot: number }[] = [];
  const containers: { x: number; z: number; y: number; rot: number; colorHex: number }[] = [];

  const roadCoords = [-352, -264, -176, -88, 0, 88, 176, 264];

  const addBuilding = (b: BuildingSpec) => {
    buildings.push(b);
    colliders.push({
      id: b.id,
      minX: b.x - b.w * 0.5,
      maxX: b.x + b.w * 0.5,
      minZ: b.z - b.d * 0.5,
      maxZ: b.z + b.d * 0.5,
      maxY: b.h,
      kind: 'building',
    });
  };

  // Grand Palais Solaris ("l9a3a dl3rrassat") Main Gala Pavilion Colliders
  colliders.push({
    id: 'grand_palais_hall',
    minX: -74,
    maxX: -56,
    minZ: 18,
    maxZ: 70,
    maxY: 16,
    kind: 'building',
  });
  colliders.push({
    id: 'grand_palais_north_wing',
    minX: -56,
    maxX: -34,
    minZ: 16,
    maxZ: 24,
    maxY: 12,
    kind: 'building',
  });
  colliders.push({
    id: 'grand_palais_south_wing',
    minX: -56,
    maxX: -34,
    minZ: 64,
    maxZ: 72,
    maxY: 12,
    kind: 'building',
  });

  // Solaris Customs Garage Back/Side Wall Colliders (open front toward road!)
  for (const cg of CUSTOMS_GARAGES) {
    const facingWest = cg.heading < 0;
    colliders.push({
      id: `${cg.id}_back`,
      minX: facingWest ? cg.x + 6.5 : cg.x - 8.5,
      maxX: facingWest ? cg.x + 8.5 : cg.x - 6.5,
      minZ: cg.z - 6.5,
      maxZ: cg.z + 6.5,
      maxY: 7,
      kind: 'building',
    });
  }

  // 1. Iconic Landmark: Solaris Spire
  addBuilding({
    id: 'solaris_spire',
    x: 44,
    z: -132,
    w: 36,
    d: 36,
    h: 142,
    style: 'landmark',
    colorHex: 0x1d2b3a,
    accentHex: 0xf59e0b,
    district: 'Downtown Solaris',
  });

  addBuilding({
    id: 'solaris_east_tower',
    x: -44,
    z: -132,
    w: 32,
    d: 32,
    h: 112,
    style: 'landmark',
    colorHex: 0x223344,
    accentHex: 0x38bdf8,
    district: 'Downtown Solaris',
  });

  // Airfield Control Tower & Hangars
  addBuilding({
    id: 'airfield_tower',
    x: -292,
    z: 310,
    w: 16,
    d: 16,
    h: 34,
    style: 'tower',
    colorHex: 0xd8dce3,
    accentHex: 0xef4444,
    district: 'Solaris Airfield',
  });
  addBuilding({
    id: 'hangar_1',
    x: -420,
    z: 270,
    w: 44,
    d: 30,
    h: 15,
    style: 'warehouse',
    colorHex: 0x64748b,
    accentHex: 0xf59e0b,
    district: 'Solaris Airfield',
  });
  addBuilding({
    id: 'hangar_2',
    x: -420,
    z: 350,
    w: 44,
    d: 30,
    h: 15,
    style: 'warehouse',
    colorHex: 0x475569,
    accentHex: 0x38bdf8,
    district: 'Solaris Airfield',
  });

  // Observatory Dome Base on North Ridge
  addBuilding({
    id: 'solaris_observatory',
    x: 0,
    z: -485,
    w: 34,
    d: 26,
    h: 18,
    style: 'artdeco',
    colorHex: 0xe7dfd5,
    accentHex: 0xd97706,
    district: 'Observatory Ridge',
  });

  // 2. City Block Buildings across Downtown, Neon Blvd, Vice Promenade, and Atlas Harbor
  const downtownPalette = [0x263447, 0x334155, 0x1e293b, 0x3b4d63, 0x475569, 0x2c3e50];
  const artDecoPalette = [0xf2e7d5, 0xf8d7c4, 0xdce8e6, 0xebd9c5, 0xd9e4ec];
  const warehousePalette = [0x57534e, 0x64748b, 0x78716c, 0x475569];
  const accentPalette = [0xf59e0b, 0x06b6d4, 0xf43f5e, 0x10b981, 0x38bdf8];

  const blockCentersX = [-308, -220, -132, -44, 44, 132, 220];
  const blockCentersZ = [-220, -132, -44, 44, 132, 220];

  let bIdx = 0;
  for (const bx of blockCentersX) {
    for (const bz of blockCentersZ) {
      if (bx === -220 && bz > -200 && bz < 240) continue;
      if ((bx === 44 || bx === -44) && bz === -132) continue;
      if (bx === 44 && bz === -44) continue; // Downtown Helipad Plaza
      if (bx === -44 && bz === 44) continue; // Grand Palais Solaris ("l9a3a dl3rrassat")!
      if (bx <= -264 && bz >= 180) continue;

      const dist = getDistrictAt(bx, bz);
      const isHarbor = dist.id === 'harbor';
      const isBeach = dist.id === 'beach' || bz >= 220;
      const isNeon = dist.id === 'neon';

      const subOffsets = [
        { ox: -16, oz: -16 },
        { ox: 16, oz: -16 },
        { ox: -16, oz: 16 },
        { ox: 16, oz: 16 },
      ];

      for (const sub of subOffsets) {
        const cx = bx + sub.ox;
        const cz = bz + sub.oz;
        // Reserve clean drive-in sub-lots for Solaris Customs Garages!
        if ((cx === 116 && cz === 28) || (cx === -116 && cz === -28)) {
          rand(); // keep RNG stream deterministic
          continue;
        }
        if (rand() < 0.14) continue;
        if (groundHeightAt(cx, cz) < -0.2) continue;

        const w = 18 + Math.floor(rand() * 10);
        const d = 18 + Math.floor(rand() * 10);
        let h: number;
        let style: BuildingSpec['style'];
        let colorHex: number;

        if (isHarbor) {
          h = 10 + Math.floor(rand() * 12);
          style = 'warehouse';
          colorHex = warehousePalette[Math.floor(rand() * warehousePalette.length)];
        } else if (isBeach) {
          h = 14 + Math.floor(rand() * 24);
          style = 'artdeco';
          colorHex = artDecoPalette[Math.floor(rand() * artDecoPalette.length)];
        } else if (isNeon) {
          h = 26 + Math.floor(rand() * 48);
          style = rand() > 0.35 ? 'skyscraper' : 'artdeco';
          colorHex = downtownPalette[Math.floor(rand() * downtownPalette.length)];
        } else {
          const distFromCenter = Math.hypot(cx, cz + 44);
          const heightFactor = Math.max(0.4, 1 - distFromCenter / 260);
          h = Math.round((24 + rand() * 72) * heightFactor);
          style = h > 36 ? 'skyscraper' : 'residential';
          colorHex = downtownPalette[Math.floor(rand() * downtownPalette.length)];
        }

        addBuilding({
          id: `b_${bIdx++}`,
          x: cx,
          z: cz,
          w,
          d,
          h,
          style,
          colorHex,
          accentHex: accentPalette[Math.floor(rand() * accentPalette.length)],
          district: dist.name,
        });
      }
    }
  }

  // 3. Palm Trees along boulevards, beach boardwalk, and Grand Palais royal promenade
  for (let x = -150; x <= 290; x += 26) {
    palms.push({ x, z: 286 + (rand() - 0.5) * 6, scale: 0.9 + rand() * 0.35, rot: rand() * Math.PI * 2 });
    palms.push({ x: x + 12, z: 306 + (rand() - 0.5) * 8, scale: 0.85 + rand() * 0.35, rot: rand() * Math.PI * 2 });
  }
  for (let z = -220; z <= 260; z += 32) {
    if (Math.abs(z % ROAD_STEP) > 15) {
      if (z < 22 || z > 66) {
        palms.push({ x: -13, z, scale: 0.95 + rand() * 0.25, rot: rand() * Math.PI * 2 });
      }
      palms.push({ x: 13, z, scale: 0.95 + rand() * 0.25, rot: rand() * Math.PI * 2 });
      palms.push({ x: 163, z, scale: 0.9 + rand() * 0.3, rot: rand() * Math.PI * 2 });
      palms.push({ x: 189, z, scale: 0.9 + rand() * 0.3, rot: rand() * Math.PI * 2 });
    }
  }
  const palaisPalms = [
    { x: -15, z: 22 },
    { x: -15, z: 66 },
    { x: -28, z: 20 },
    { x: -28, z: 68 },
    { x: -72, z: 16 },
    { x: -72, z: 72 },
  ];
  for (const pp of palaisPalms) {
    palms.push({ x: pp.x, z: pp.z, scale: 1.05, rot: rand() * Math.PI * 2 });
  }

  // 4. Streetlamps across major NS & EW avenues + Coastal Promenade
  const lampAvenuesX = [-264, -88, 0, 88, 176, 264];
  for (const ax of lampAvenuesX) {
    for (let z = -220; z <= 240; z += 44) {
      if (Math.abs(z % ROAD_STEP) < 13) continue;
      if (ax === 0 && z >= 22 && z <= 66) {
        streetlamps.push({ x: ax + 10.5, z, rot: -Math.PI * 0.5 });
        continue;
      }
      if (ax === 88 && z >= 18 && z <= 38) continue; // Customs driveway
      if (ax === -88 && z >= -38 && z <= -18) continue;
      streetlamps.push({ x: ax - 10.5, z, rot: Math.PI * 0.5 });
      streetlamps.push({ x: ax + 10.5, z, rot: -Math.PI * 0.5 });
    }
  }

  // 4B. Urban Street Furniture: Transit Bus Shelters, Fire Hydrants & Promenade Benches!
  const shelterSpots = [
    { x: 11.4, z: -42, rot: -Math.PI * 0.5 },
    { x: -11.4, z: 128, rot: Math.PI * 0.5 },
    { x: 99.4, z: -42, rot: -Math.PI * 0.5 },
    { x: 76.6, z: 42, rot: Math.PI * 0.5 },
    { x: 187.4, z: 42, rot: -Math.PI * 0.5 },
    { x: -76.6, z: 42, rot: -Math.PI * 0.5 },
    { x: 42, z: 275.4, rot: Math.PI },
    { x: 132, z: 252.6, rot: 0 },
  ];
  busStops.push(...shelterSpots);

  for (const rx of [-88, 0, 88, 176]) {
    for (const rz of [-148, -60, 28, 116, 204]) {
      if (rx === 0 && rz === 28) {
        hydrants.push({ x: 10.3, z: rz });
      } else if (!(rx === 88 && rz === 28)) {
        hydrants.push({ x: rx - 10.3, z: rz });
        hydrants.push({ x: rx + 10.3, z: rz + 30 });
      }
    }
  }

  for (let bx = -120; bx <= 240; bx += 44) {
    if (Math.abs(bx % 88) < 16) continue;
    benches.push({ x: bx, z: 276.5, rot: 0 });
  }
  for (const bz of [-132, -44, 132]) {
    benches.push({ x: 11.8, z: bz, rot: -Math.PI * 0.5 });
    benches.push({ x: 187.8, z: bz, rot: -Math.PI * 0.5 });
  }

  // 5. Atlas Harbor Cargo Containers
  const containerColors = [0xc2410c, 0x0369a1, 0x15803d, 0xb91c1c, 0xd97706];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 5; col++) {
      const cx = -325 + col * 15;
      const cz = -150 + row * 18;
      containers.push({
        x: cx,
        z: cz,
        y: 0,
        rot: 0,
        colorHex: containerColors[(row + col) % containerColors.length],
      });
      if ((row + col) % 2 === 0) {
        containers.push({
          x: cx,
          z: cz,
          y: 3.1,
          rot: 0,
          colorHex: containerColors[(row + col + 2) % containerColors.length],
        });
      }
    }
  }

  // 6. Real-Brand Sculpted Supercar, Moroccan Petit Taxi, Police & Tactical Fleet
  const vehicles: VehicleSpawnSpec[] = [
    {
      id: 'hero_lamborghini',
      name: 'Lamborghini Revuelto',
      kind: 'hypercar',
      brand: 'lamborghini',
      x: 5.2,
      z: 22.5,
      heading: Math.PI,
      colorHex: 0xff5a00,
      maxSpeed: 72,
      accel: 32,
      handling: 3.05,
    },
    {
      id: 'hero_ferrari',
      name: 'Ferrari SF90 Stradale',
      kind: 'hypercar',
      brand: 'ferrari',
      x: -5.2,
      z: 14.0,
      heading: Math.PI,
      colorHex: 0xd9141e,
      maxSpeed: 71,
      accel: 31,
      handling: 3.15,
    },
    {
      id: 'hero_petit_taxi',
      name: 'Petit Taxi Solaris',
      kind: 'taxi',
      brand: 'petit_taxi',
      x: 5.4,
      z: 37.5,
      heading: Math.PI,
      colorHex: 0xd91b24,
      maxSpeed: 56,
      accel: 25,
      handling: 3.35,
    },
    // Grand Palais Solaris VIP Supercar Forecourt
    {
      id: 'palais_bugatti',
      name: 'Bugatti Chiron Super Sport',
      kind: 'hypercar',
      brand: 'bugatti',
      x: -36,
      z: 44,
      heading: Math.PI * 0.5,
      colorHex: 0x0e54c4,
      maxSpeed: 78,
      accel: 35,
      handling: 3.0,
    },
    {
      id: 'palais_porsche',
      name: 'Porsche 911 GT3 RS',
      kind: 'hypercar',
      brand: 'porsche',
      x: -24,
      z: 33,
      heading: Math.PI * 0.36,
      colorHex: 0xdce3eb,
      maxSpeed: 66,
      accel: 29,
      handling: 3.35,
    },
    {
      id: 'palais_g63',
      name: 'Mercedes-AMG G63',
      kind: 'suv',
      brand: 'g63',
      x: -24,
      z: 55,
      heading: Math.PI * 0.64,
      colorHex: 0x11151e,
      maxSpeed: 56,
      accel: 24,
      handling: 2.6,
    },
    {
      id: 'downtown_heli',
      name: 'Airbus H160 Solaris VIP',
      kind: 'helicopter',
      brand: 'h160_heli',
      x: 44,
      z: -44,
      heading: 0,
      colorHex: 0x121c2e,
      maxSpeed: 62,
      accel: 20,
      handling: 2.35,
    },
    {
      id: 'airfield_heli',
      name: 'Airbus H160 Recon',
      kind: 'helicopter',
      brand: 'h160_heli',
      x: -352,
      z: 240,
      heading: Math.PI,
      colorHex: 0x1e3a5f,
      maxSpeed: 62,
      accel: 20,
      handling: 2.35,
    },
    {
      id: 'neon_lambo',
      name: 'Lamborghini Revuelto Verde',
      kind: 'hypercar',
      brand: 'lamborghini',
      x: 171,
      z: 24,
      heading: Math.PI,
      colorHex: 0x22c55e,
      maxSpeed: 72,
      accel: 32,
      handling: 3.05,
    },
    {
      id: 'beach_g63',
      name: 'Mercedes-AMG G63 Pearl',
      kind: 'suv',
      brand: 'g63',
      x: 88,
      z: 258,
      heading: Math.PI * 0.5,
      colorHex: 0xf4f6fa,
      maxSpeed: 56,
      accel: 24,
      handling: 2.6,
    },
    {
      id: 'canyon_g63',
      name: 'Mercedes-AMG G63 Desert',
      kind: 'suv',
      brand: 'g63',
      x: 0,
      z: -330,
      heading: Math.PI,
      colorHex: 0xb45309,
      maxSpeed: 56,
      accel: 24,
      handling: 2.6,
    },
    // SC-PD Police Interceptors & SWAT Tactical Units
    {
      id: 'police_patrol_1',
      name: 'Dodge Charger SC-PD',
      kind: 'police',
      brand: 'charger_police',
      x: -83.6,
      z: 40,
      heading: 0,
      colorHex: 0x0f172a,
      maxSpeed: 62,
      accel: 28,
      handling: 2.85,
    },
    {
      id: 'police_patrol_2',
      name: 'Dodge Charger SC-PD',
      kind: 'police',
      brand: 'charger_police',
      x: 83.6,
      z: -40,
      heading: Math.PI,
      colorHex: 0x0f172a,
      maxSpeed: 62,
      accel: 28,
      handling: 2.85,
    },
    {
      id: 'police_patrol_3',
      name: 'Dodge Charger SC-PD',
      kind: 'police',
      brand: 'charger_police',
      x: 180.4,
      z: 125,
      heading: 0,
      colorHex: 0x0f172a,
      maxSpeed: 62,
      accel: 28,
      handling: 2.85,
    },
    {
      id: 'police_patrol_4',
      name: 'Dodge Charger SC-PD',
      kind: 'police',
      brand: 'charger_police',
      x: -44,
      z: -83.6,
      heading: -Math.PI * 0.5,
      colorHex: 0x0f172a,
      maxSpeed: 62,
      accel: 28,
      handling: 2.85,
    },
    {
      id: 'police_swat_1',
      name: 'SC-PD SWAT Tactical G-Unit',
      kind: 'swat',
      brand: 'swat_suv',
      x: 92.4,
      z: -132,
      heading: 0,
      colorHex: 0x111620,
      maxSpeed: 58,
      accel: 26,
      handling: 2.7,
    },
    {
      id: 'police_swat_2',
      name: 'SC-PD SWAT Tactical G-Unit',
      kind: 'swat',
      brand: 'swat_suv',
      x: -92.4,
      z: 132,
      heading: Math.PI,
      colorHex: 0x111620,
      maxSpeed: 58,
      accel: 26,
      handling: 2.7,
    },
  ];

  // Smart Right-Hand Lane Traffic Cars (heading 0 = +Z uses rx - 4.4; heading PI = -Z uses rx + 4.4;
  // heading PI/2 = +X uses rz + 4.4; heading -PI/2 = -X uses rz - 4.4!)
  const trafficColors = [0xe2e8f0, 0x334155, 0x2563eb, 0x059669, 0x94a3b8, 0xd97706, 0x1e293b, 0x7c2d12];
  const trafficLanes = [
    { x: -4.4, z: -152, h: 0 },
    { x: 4.4, z: 125, h: Math.PI },
    { x: -4.4, z: -55, h: 0 },
    { x: 83.6, z: -120, h: 0 },
    { x: 92.4, z: 136, h: Math.PI },
    { x: -92.4, z: -135, h: 0 },
    { x: -83.6, z: 155, h: Math.PI },
    { x: 171.6, z: -62, h: 0 },
    { x: 180.4, z: 112, h: Math.PI },
    { x: 259.6, z: -40, h: 0 },
    { x: 268.4, z: 140, h: Math.PI },
    { x: -126, z: 4.4, h: Math.PI * 0.5 },
    { x: 124, z: -4.4, h: -Math.PI * 0.5 },
    { x: 36, z: 4.4, h: Math.PI * 0.5 },
    { x: -140, z: 92.4, h: Math.PI * 0.5 },
    { x: 132, z: 83.6, h: -Math.PI * 0.5 },
    { x: -115, z: -83.6, h: Math.PI * 0.5 },
    { x: 142, z: -92.4, h: -Math.PI * 0.5 },
    { x: 30, z: 180.4, h: Math.PI * 0.5 },
    { x: -42, z: 171.6, h: -Math.PI * 0.5 },
    { x: 40, z: 268.4, h: Math.PI * 0.5 },
    { x: 205, z: 259.6, h: -Math.PI * 0.5 },
  ];

  trafficLanes.forEach((lane, idx) => {
    const isTaxi = idx % 4 === 1;
    const kind: VehicleKind = isTaxi ? 'taxi' : idx % 5 === 0 ? 'suv' : idx % 4 === 0 ? 'muscle' : 'sedan';
    const brand: VehicleBrand = isTaxi
      ? 'petit_taxi'
      : kind === 'suv'
      ? 'g63'
      : kind === 'muscle'
      ? 'porsche'
      : 'sedan';
    const name =
      brand === 'petit_taxi'
        ? 'Petit Taxi Solaris'
        : brand === 'g63'
        ? 'Mercedes-AMG G63'
        : brand === 'porsche'
        ? 'Porsche 911 Carrera'
        : 'BMW M5 Touring';
    vehicles.push({
      id: `traffic_${idx}`,
      name,
      kind,
      brand,
      x: lane.x,
      z: lane.z,
      heading: lane.h,
      colorHex: isTaxi ? 0xd91b24 : trafficColors[idx % trafficColors.length],
      maxSpeed: kind === 'muscle' ? 56 : isTaxi ? 54 : 48,
      accel: isTaxi ? 23 : 19,
      handling: isTaxi ? 3.2 : 2.5,
    });
  });

  return {
    buildings,
    colliders,
    vehicles,
    palms,
    streetlamps,
    busStops,
    hydrants,
    benches,
    containers,
    customsGarages: CUSTOMS_GARAGES,
    roadCoords,
  };
}
