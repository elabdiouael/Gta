export type GameState = 'title' | 'playing' | 'paused' | 'gameover';

export type TimeOfDay = 'golden' | 'noon' | 'sunset' | 'night';

export type WeaponId = 'unarmed' | 'pistol' | 'carbine';

export type VehicleKind = 'hypercar' | 'muscle' | 'suv' | 'sedan' | 'police' | 'helicopter';

export type VehicleBrand =
  | 'lamborghini'
  | 'ferrari'
  | 'porsche'
  | 'g63'
  | 'bugatti'
  | 'charger_police'
  | 'sedan'
  | 'h160_heli';

export type LocomotionState =
  | 'idle'
  | 'walk'
  | 'jog'
  | 'sprint'
  | 'jump'
  | 'fall'
  | 'land'
  | 'roll'
  | 'swim'
  | 'melee'
  | 'driving';

export interface GraphicsSettings {
  bloom: boolean;
  volumetricLight: boolean;
  interiorMapping: boolean;
  planarReflections: boolean;
  wetRoad: boolean;
  dof: boolean;
  motionBlur: boolean;
  exposure: number; // 0.85..1.45
}

export interface Vec2 {
  x: number;
  z: number;
}

export interface AABBCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
  kind: 'building' | 'prop' | 'wall' | 'water_edge';
}

export interface BuildingSpec {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  style: 'skyscraper' | 'artdeco' | 'residential' | 'warehouse' | 'landmark' | 'tower';
  colorHex: number;
  accentHex: number;
  district: string;
}

export interface StuntRampSpec {
  id: string;
  x: number;
  z: number;
  width: number;
  length: number;
  height: number;
  heading: number;
  name: string;
}

export interface VehicleSpawnSpec {
  id: string;
  name: string;
  kind: VehicleKind;
  brand: VehicleBrand;
  x: number;
  z: number;
  heading: number;
  colorHex: number;
  maxSpeed: number;
  accel: number;
  handling: number;
}

export interface DistrictInfo {
  id: string;
  name: string;
  subtitle: string;
  spawnX: number;
  spawnZ: number;
  spawnHeading: number;
}

export interface MissionDef {
  id: string;
  title: string;
  objective: string;
  type: 'race' | 'heist' | 'stunt' | 'recon';
  checkpoints: { x: number; y: number; z: number; radius: number }[];
  reward: number;
  wantedOnStart: number;
}

export interface MinimapBlip {
  x: number;
  z: number;
  kind: 'vehicle' | 'police' | 'mission' | 'helicopter' | 'ped' | 'ramp';
  heading?: number;
}

export interface HudSnapshot {
  gameState: GameState;
  timeOfDay: TimeOfDay;
  clockText: string;
  district: string;
  health: number;
  maxHealth: number;
  armor: number;
  stamina: number;
  cash: number;
  wantedStars: number;
  wantedFlashing: boolean;
  wantedCooldownRatio: number;
  weapon: WeaponId;
  ammo: number;
  maxAmmo: number;
  inVehicle: boolean;
  vehicleName: string;
  vehicleKind: VehicleKind | null;
  speedKmh: number;
  altitudeM: number;
  gear: string;
  nitroRatio: number;
  vehicleHealth: number;
  interactPrompt: string | null;
  missionTitle: string | null;
  missionObjective: string | null;
  missionDistanceM: number | null;
  bannerText: string | null;
  bannerSubtext: string | null;
  bannerTone: 'gold' | 'red' | 'cyan';
  muted: boolean;
  radioStation: string;
  cameraMode: 'chase' | 'cinematic' | 'hood';
  mouseAimLocked: boolean;
  mouseSensitivity: number;
  aimTargetZone: 'none' | 'body' | 'head';
  aimTargetHp: number | null;
  hitFeedback: { zone: 'body' | 'head'; damage: number; seq: number } | null;
  graphics: GraphicsSettings;
  playerX: number;
  playerZ: number;
  playerHeading: number;
  blips: MinimapBlip[];
  stats: {
    topSpeedKmh: number;
    distanceKm: number;
    missionsCleared: number;
    bestStuntM: number;
    maxWanted: number;
  };
}

export interface HumanoidPose {
  pelvisY: number;
  pelvisPitch: number;
  pelvisRoll: number;
  pelvisYaw: number;
  spinePitch: number;
  spineYaw: number;
  headYaw: number;
  headPitch: number;
  leftHipX: number;
  leftHipZ: number;
  leftKneeX: number;
  leftAnkleX: number;
  rightHipX: number;
  rightHipZ: number;
  rightKneeX: number;
  rightAnkleX: number;
  leftShoulderX: number;
  leftShoulderZ: number;
  leftElbowX: number;
  rightShoulderX: number;
  rightShoulderZ: number;
  rightElbowX: number;
  bodyScaleX: number;
  bodyScaleY: number;
}
