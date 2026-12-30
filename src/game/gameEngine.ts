import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  CustomsGarageSpec,
  GameState,
  GraphicsSettings,
  HudSnapshot,
  LocomotionState,
  MinimapBlip,
  MissionDef,
  TimeOfDay,
  VehicleBrand,
  VehicleKind,
  WeaponId,
} from './types';
import { MotionBlurSpeedShader, buildHDRIEnvironment } from './shaders';
import {
  CUSTOMS_GARAGES,
  DELIVERABLE_VEHICLES,
  DISTRICTS,
  EW_ROAD_COORDS,
  MISSIONS,
  NS_ROAD_COORDS,
  PLAYER_SPAWN,
  STUNT_RAMPS,
  WATER_LEVEL,
  WORLD_HALF,
  generateWorldLayout,
  getDistrictAt,
  groundHeightAt,
} from './worldData';
import {
  WantedState,
  addWantedHeat,
  computeCarjackOutcome,
  computeHumanoidPose,
  computePolicePursuitSteering,
  resolveCircleAABB,
  resolveShotHitbox,
  resolveVehicleOBBCollision,
  shouldPoliceExitVehicle,
  stepPlayerLocomotion,
  stepVehicleRigidDrive,
  stepWantedSystem,
} from './physics';
import { createProceduralTextures } from './textures';
import {
  HumanoidHairStyle,
  HumanoidOutfitStyle,
  HumanoidRig,
  createHumanoidRig,
} from './humanoidRig';
import { VehicleRig, createVehicleRig } from './vehicleModels';
import { buildOpenWorld } from './worldBuilder';
import { SoundEngine } from './audio';

interface VehicleEntity {
  id: string;
  name: string;
  kind: VehicleKind;
  brand: VehicleBrand;
  rig: VehicleRig;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number;
  angularVel: number;
  speed: number;
  steerAngle: number;
  wheelSpin: number;
  bodyPitch: number;
  bodyRoll: number;
  rotorRpm: number;
  gear: number;
  rpmRatio: number;
  halfW: number;
  halfL: number;
  mass: number;
  maxSpeed: number;
  accel: number;
  handling: number;
  health: number;
  destroyed: boolean;
  isTraffic: boolean;
  isPolice: boolean;
  isSwat: boolean;
  hasDriver: boolean;
  occupantsInCar: number;
  driverRig: HumanoidRig | null;
  passengerRig: HumanoidRig | null;
  policeRole: 'pursuer' | 'flanker' | 'interceptor' | 'roadblock';
  aiTargetHeading: number;
  aiTurnCooldown: number;
  aiTurnDir: -1 | 0 | 1;
  crashCooldown: number;
  stunTimer: number;
  smokeTimer: number;
  grounded: boolean;
}

interface PedEntity {
  id: string;
  rig: HumanoidRig;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  stridePhase: number;
  isPolice: boolean;
  isSwat: boolean;
  fleeing: boolean;
  hp: number;
  maxHp: number;
  koTimer: number;
  knockdownProgress: number;
  telegraphTimer: number;
  fireCooldown: number;
  strafeSign: number;
  laserLine?: THREE.Line;
}

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
}

interface PickupEntity {
  mesh: THREE.Mesh;
  kind: 'cash' | 'armor' | 'health';
  x: number;
  y: number;
  z: number;
  amount: number;
  active: boolean;
  life: number;
}

const STORAGE_KEY = 'gta7_solaris_save_v1';

const CUSTOMS_RESPRAY_PALETTE = [
  0xff5a00, // Arancio Borealis
  0x0ea5e9, // Miami Cyan Metallic
  0xd9141e, // Rosso Corsa
  0x22c55e, // Verde Mantis
  0xfacc15, // Giallo Modena
  0xf8fafc, // Pearl Diamond White
  0x0f172a, // Midnight Obsidian
  0xd97706, // Sahara Gold Metallic
];

// Pre-allocated scratch math helpers (zero GC inside render loop!)
const _v1 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();

export class Gta7GameEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private sound = new SoundEngine();

  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private elapsed = 0;
  private hudEmitTimer = 0;
  private hitstopTimer = 0;

  // Game state
  private gameState: GameState = 'title';
  private timeOfDay: TimeOfDay = 'golden';
  private worldClockMinutes = 17 * 60 + 20;
  private cameraMode: 'chase' | 'cinematic' | 'hood' = 'chase';
  private graphics: GraphicsSettings = {
    bloom: true,
    volumetricLight: true,
    interiorMapping: true,
    planarReflections: true,
    wetRoad: true,
    dof: true,
    motionBlur: true,
    exposure: 1.15,
  };
  private envTexture: THREE.Texture | null = null;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private bokehPass: BokehPass | null = null;
  private motionBlurPass: ShaderPass | null = null;

  // Player state & upgraded locomotion
  private playerRig: HumanoidRig;
  private px = PLAYER_SPAWN.x;
  private py = 0;
  private pz = PLAYER_SPAWN.z;
  private pvx = 0;
  private pvy = 0;
  private pvz = 0;
  private pHeading = PLAYER_SPAWN.heading;
  private pGrounded = true;
  private pCrouching = false;
  private pLocomotion: LocomotionState = 'idle';
  private pCoyoteTimer = 0;
  private pJumpBuffer = 0;
  private pStridePhase = 0;
  private pLastFootStep = 0;
  private pLandCompression = 0;
  private pRollTimer = 0;
  private pSlideTimer = 0;
  private pVaultTimer = 0;
  private pMeleeTimer = 0;
  private pMeleeCombo = 0;
  private pRecoil = 0;
  private pFireCooldown = 0;
  private pHealth = 100;
  private pMaxHealth = 100;
  private pArmor = 100;
  private pStamina = 100;
  private pCash = 15000;
  private pWeapon: WeaponId = 'pistol';
  private pAmmo: Record<WeaponId, number> = {
    unarmed: 0,
    pistol: 96,
    carbine: 210,
    shotgun: 48,
  };
  private pMaxAmmo: Record<WeaponId, number> = {
    unarmed: 0,
    pistol: 120,
    carbine: 240,
    shotgun: 64,
  };

  // Vehicle / Stunt / Siren / Customs state
  private activeVehicle: VehicleEntity | null = null;
  private playerSirenActive = false;
  private headlightsHigh = false;
  private resprayColorCursor = 0;
  private nitroRatio = 1;
  private stuntAirTimer = 0;
  private stuntStartX = 0;
  private stuntStartZ = 0;

  // Camera rig state
  private camYaw = PLAYER_SPAWN.heading;
  private camPitch = 0.24;
  private camPos = new THREE.Vector3(0, 12, 42);
  private camLook = new THREE.Vector3(0, 2, 0);
  private camTrauma = 0;
  private pointerLocked = false;
  private mouseAimLocked = false;
  private mouseSensitivity = 1.0;
  private mouseDragUp = 0;
  private mouseDragging = false;
  private lastMouseX = -1;
  private lastMouseY = -1;
  private aimTargetZone: 'none' | 'body' | 'head' = 'none';
  private aimTargetHp: number | null = null;
  private hitFeedback: { zone: 'body' | 'head'; damage: number; seq: number } | null = null;
  private hitFeedbackTimer = 0;
  private hitSeq = 0;

  // World entities
  private layout = generateWorldLayout();
  private world: ReturnType<typeof buildOpenWorld>;
  private textures: ReturnType<typeof createProceduralTextures>;
  private vehicles: VehicleEntity[] = [];
  private peds: PedEntity[] = [];
  private policeHeli: VehicleEntity | null = null;
  private pickups: PickupEntity[] = [];

  // Wanted, Police Dispatch, Busted & Missions
  private wanted: WantedState = { stars: 0, heat: 0, cooldownTimer: 0, spotted: false };
  private lastAnnouncedStars = 0;
  private policeDispatchTimer = 0;
  private roadblockCooldown = 0;
  private policeDispatchText: string | null = null;
  private bustedProgress = 0;

  private activeMissionIndex = 0;
  private activeMission: MissionDef | null = MISSIONS[0];
  private checkpointIndex = 0;
  private bannerText: string | null = null;
  private bannerSubtext: string | null = null;
  private bannerTone: 'gold' | 'red' | 'cyan' = 'gold';
  private bannerTimer = 0;

  // Run stats
  private stats = {
    topSpeedKmh: 0,
    distanceKm: 0,
    missionsCleared: 0,
    bestStuntM: 0,
    maxWanted: 0,
  };

  // Pooled particle system (zero-GC InstancedMesh)
  private particleCount = 200;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;
  private particleMesh: THREE.InstancedMesh;

  // Pooled tire skidmark ribbon decals on asphalt (zero-GC InstancedMesh!)
  private skidMax = 220;
  private skidCursor = 0;
  private skidMesh: THREE.InstancedMesh;
  private skidEmitAccum = 0;

  // Tracer line pool for gunfire feedback
  private tracerLine: THREE.Line;
  private tracerTimer = 0;

  // Unified input state + Mobile/Virtual controls support
  private keys = new Set<string>();
  private justPressed = new Set<string>();
  private mouseDown = false;
  private rightMouseDown = false;
  private virtualMoveX = 0;
  private virtualMoveY = 0;

  // Bound event listeners
  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onMouseDownBound: (e: MouseEvent) => void;
  private onMouseUpBound: (e: MouseEvent) => void;
  private onMouseMoveBound: (e: MouseEvent) => void;
  private onContextMenuBound: (e: MouseEvent) => void;
  private onPointerLockChangeBound: () => void;
  private onBlurBound: () => void;
  private onResizeBound: () => void;

  constructor(container: HTMLElement, onHudUpdate: (snapshot: HudSnapshot) => void, autostart: boolean) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;

    this.loadSavedProgress();

    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    this.envTexture = buildHDRIEnvironment(this.renderer, this.timeOfDay);
    this.scene.environment = this.envTexture;

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(60, w / h, 0.3, 2400);

    this.textures = createProceduralTextures(this.renderer);
    this.world = buildOpenWorld(this.scene, this.layout, this.textures, this.isSoftwareGl);
    this.world.applyGraphicsSettings(this.graphics);
    this.renderer.toneMappingExposure = this.graphics.exposure;

    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));

      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.34, 0.45, 0.85);
      this.composer.addPass(this.bloomPass);

      this.bokehPass = new BokehPass(this.scene, this.camera, {
        focus: 14.0,
        aperture: 0.00014,
        maxblur: 0.0055,
      });
      this.composer.addPass(this.bokehPass);

      this.motionBlurPass = new ShaderPass(MotionBlurSpeedShader);
      this.composer.addPass(this.motionBlurPass);

      this.composer.addPass(new OutputPass());
    }

    // Build Protagonist Articulated Rig (Kael Vance — Obsidian Leather Bomber, Gold Chain, Beard & Shades!)
    this.playerRig = createHumanoidRig(
      {
        jacketColor: 0x182232,
        shirtColor: 0xf8fafc,
        pantsColor: 0x222b38,
        skinColor: 0xdba782,
        hairColor: 0x1c1917,
        shoeColor: 0xf59e0b,
        accentColor: 0xfbbf24,
        outfitStyle: 'bomber',
        hairStyle: 'quiff',
        hasBeard: true,
        hasChain: true,
        hasSunglasses: true,
        isProtagonist: true,
      },
      this.textures.contactShadowMap,
      !this.isSoftwareGl
    );
    this.playerRig.setWeapon(this.pWeapon);
    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.y = this.pHeading;
    this.scene.add(this.playerRig.root);

    // Spawn all Vehicles + Dedicated 5-Star SC-PD Air One Police Helicopter
    this.spawnVehicles();
    this.spawnPoliceHelicopter();

    // Spawn Diverse Articulated Pedestrians, Patrol Officers & SWAT Units
    this.spawnPedestrians();

    // Build Pooled Particle Ring Buffer
    const pGeo = new THREE.DodecahedronGeometry(0.35, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.78 });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, this.particleCount);
    this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);
    for (let i = 0; i < this.particleCount; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        size: 0.3,
        color: new THREE.Color(0xffffff),
      });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
    }

    // Build Pooled Asphalt Tire Skidmark Decal Ring Buffer!
    const skidGeo = new THREE.PlaneGeometry(0.32, 1.45);
    skidGeo.rotateX(-Math.PI * 0.5);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x090b10,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, this.skidMax);
    this.skidMesh.frustumCulled = false;
    for (let i = 0; i < this.skidMax; i++) {
      _mat4.makeScale(0, 0, 0);
      this.skidMesh.setMatrixAt(i, _mat4);
    }
    this.scene.add(this.skidMesh);

    // Build Pooled Street Loot Drops (Cash Bundles, Kevlar Armor, Medkits)
    this.initPickupPool();

    // Bullet tracer line
    const tracerGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(0, 0, 1),
    ]);
    this.tracerLine = new THREE.Line(
      tracerGeo,
      new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.92 })
    );
    this.tracerLine.visible = false;
    this.scene.add(this.tracerLine);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind listeners
    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onMouseDownBound = this.handleMouseDown.bind(this);
    this.onMouseUpBound = this.handleMouseUp.bind(this);
    this.onMouseMoveBound = this.handleMouseMove.bind(this);
    this.onContextMenuBound = (e: MouseEvent) => e.preventDefault();
    this.onPointerLockChangeBound = () => {
      const wasLocked = this.pointerLocked;
      this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
      if (this.pointerLocked) {
        this.mouseAimLocked = true;
        this.renderer.domElement.style.cursor = 'none';
        this.emitHud();
      } else if (wasLocked && this.mouseAimLocked) {
        this.mouseAimLocked = false;
        this.renderer.domElement.style.cursor = 'default';
        this.emitHud();
      }
    };
    this.onBlurBound = () => {
      this.keys.clear();
      this.justPressed.clear();
      this.mouseDown = false;
      this.rightMouseDown = false;
      this.mouseDragging = false;
      this.mouseDragUp = 0;
      this.virtualMoveX = 0;
      this.virtualMoveY = 0;
      this.lastMouseX = -1;
      this.lastMouseY = -1;
    };
    this.onResizeBound = this.handleResize.bind(this);

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenuBound);
    document.addEventListener('pointerlockchange', this.onPointerLockChangeBound);
    window.addEventListener('blur', this.onBlurBound);
    window.addEventListener('resize', this.onResizeBound);

    if (autostart) {
      this.startGame();
    } else {
      document.body.dataset.state = 'title';
      this.emitHud();
    }

    this.lastTime = performance.now();
    this.tick();
  }

  private loadSavedProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (typeof parsed.cash === 'number' && Number.isFinite(parsed.cash)) {
        this.pCash = Math.max(15000, parsed.cash);
      }
      if (typeof parsed.mouseSensitivity === 'number' && Number.isFinite(parsed.mouseSensitivity)) {
        this.mouseSensitivity = Math.max(0.25, Math.min(2.5, parsed.mouseSensitivity));
      }
      if (parsed.stats) {
        this.stats.topSpeedKmh = parsed.stats.topSpeedKmh || 0;
        this.stats.missionsCleared = parsed.stats.missionsCleared || 0;
        this.stats.bestStuntM = parsed.stats.bestStuntM || 0;
        this.stats.maxWanted = parsed.stats.maxWanted || 0;
      }
    } catch {
      // ignore storage errors
    }
  }

  private saveProgress() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          cash: Math.round(this.pCash),
          mouseSensitivity: Number(this.mouseSensitivity.toFixed(2)),
          stats: this.stats,
        })
      );
    } catch {
      // ignore storage errors
    }
  }

  private initPickupPool() {
    const geo = new THREE.BoxGeometry(0.46, 0.24, 0.34);
    for (let i = 0; i < 12; i++) {
      const kind: 'cash' | 'armor' | 'health' = i % 3 === 0 ? 'armor' : i % 3 === 1 ? 'health' : 'cash';
      const col = kind === 'cash' ? 0x10b981 : kind === 'armor' ? 0x38bdf8 : 0xef4444;
      const mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 1.6,
        roughness: 0.25,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.pickups.push({
        mesh,
        kind,
        x: 0,
        y: -50,
        z: 0,
        amount: kind === 'cash' ? 450 : 35,
        active: false,
        life: 0,
      });
    }
  }

  private spawnLootDrop(x: number, y: number, z: number, isPolice: boolean) {
    const slot = this.pickups.find((p) => !p.active) ?? this.pickups[0];
    slot.kind = isPolice ? (Math.random() < 0.55 ? 'armor' : 'cash') : Math.random() < 0.3 ? 'health' : 'cash';
    const col = slot.kind === 'cash' ? 0x10b981 : slot.kind === 'armor' ? 0x38bdf8 : 0xef4444;
    const mat = slot.mesh.material as THREE.MeshStandardMaterial;
    mat.color.setHex(col);
    mat.emissive.setHex(col);
    slot.x = x;
    slot.y = y + 0.32;
    slot.z = z;
    slot.amount = slot.kind === 'cash' ? (isPolice ? 650 : 320) : 35;
    slot.active = true;
    slot.life = 22;
    slot.mesh.position.set(slot.x, slot.y, slot.z);
    slot.mesh.visible = true;
  }

  private createLawOfficerRig(isSwat: boolean, skinHex: number): HumanoidRig {
    const rig = createHumanoidRig(
      {
        jacketColor: isSwat ? 0x111622 : 0x0f172a,
        shirtColor: isSwat ? 0x1e293b : 0x1e3a8a,
        pantsColor: isSwat ? 0x111622 : 0x0f172a,
        skinColor: skinHex,
        hairColor: 0x111827,
        shoeColor: 0x0b0e14,
        isPolice: true,
        isSwat,
      },
      this.textures.contactShadowMap,
      false
    );
    return rig;
  }

  private populatePoliceOccupants(v: VehicleEntity) {
    const skins = [0xe8b896, 0xc68b67, 0xf2c9ac, 0x8d5a3b];
    if (!v.driverRig) {
      v.driverRig = this.createLawOfficerRig(v.isSwat, skins[0]);
      v.driverRig.setSeatedPose(0);
      v.rig.driverSeat.add(v.driverRig.root);
    }
    if (!v.passengerRig) {
      v.passengerRig = this.createLawOfficerRig(v.isSwat, skins[1]);
      v.passengerRig.setSeatedPose(0);
      v.rig.passengerSeat.add(v.passengerRig.root);
    }
    v.hasDriver = true;
    v.occupantsInCar = 2;
    v.health = 100;
    v.destroyed = false;
  }

  private spawnVehicles() {
    const civJackets = [0xc2410c, 0x0f766e, 0x1d4ed8, 0xb45309, 0x334155, 0xbe185d];
    const skins = [0xe8b896, 0xc68b67, 0xf2c9ac, 0x8d5a3b];
    let trafficIdx = 0;

    for (const v of this.layout.vehicles) {
      const rig = createVehicleRig(v.brand, v.colorHex, this.textures, !this.isSoftwareGl);
      const gy = groundHeightAt(v.x, v.z);
      rig.root.position.set(v.x, gy, v.z);
      rig.root.rotation.y = v.heading;
      this.scene.add(rig.root);

      const isTraffic = v.id.startsWith('traffic_');
      const isSwat = v.kind === 'swat';
      const isPolice = v.kind === 'police' || isSwat;
      const initSpeed = isTraffic || isPolice ? 11.5 : 0;
      const halfW =
        v.kind === 'helicopter'
          ? 1.4
          : v.kind === 'taxi'
          ? 0.94
          : v.kind === 'swat'
          ? 1.14
          : v.kind === 'hypercar' || v.kind === 'suv'
          ? 1.08
          : 1.03;
      const halfL =
        v.kind === 'helicopter'
          ? 3.5
          : v.kind === 'taxi'
          ? 2.02
          : v.kind === 'swat'
          ? 2.5
          : v.kind === 'police'
          ? 2.44
          : 2.41;
      const mass =
        v.kind === 'helicopter'
          ? 3200
          : v.kind === 'swat'
          ? 3350
          : v.kind === 'suv'
          ? 2650
          : v.kind === 'police'
          ? 2100
          : v.kind === 'taxi'
          ? 1350
          : v.kind === 'hypercar'
          ? 1650
          : 1780;

      let driverRig: HumanoidRig | null = null;
      let passengerRig: HumanoidRig | null = null;
      let hasDriver = false;
      let occupantsInCar = 0;

      if (isPolice) {
        driverRig = this.createLawOfficerRig(isSwat, skins[trafficIdx % skins.length]);
        driverRig.setSeatedPose(0);
        rig.driverSeat.add(driverRig.root);

        passengerRig = this.createLawOfficerRig(isSwat, skins[(trafficIdx + 1) % skins.length]);
        passengerRig.setSeatedPose(0);
        rig.passengerSeat.add(passengerRig.root);
        hasDriver = true;
        occupantsInCar = 2;
        trafficIdx++;
      } else if (isTraffic) {
        driverRig = createHumanoidRig(
          {
            jacketColor: v.kind === 'taxi' ? 0x1e293b : civJackets[trafficIdx % civJackets.length],
            shirtColor: 0xf1f5f9,
            pantsColor: 0x1e293b,
            skinColor: skins[trafficIdx % skins.length],
            hairColor: trafficIdx % 2 === 0 ? 0x111827 : 0x451a03,
            shoeColor: 0xe2e8f0,
            hairStyle: v.kind === 'taxi' ? 'cap' : 'fade',
          },
          this.textures.contactShadowMap,
          false
        );
        driverRig.setSeatedPose(0);
        rig.driverSeat.add(driverRig.root);
        hasDriver = true;
        occupantsInCar = 1;
        trafficIdx++;
      }

      const roleOrder: Array<'pursuer' | 'flanker' | 'interceptor'> = ['pursuer', 'flanker', 'interceptor'];
      const policeRole = isSwat ? 'interceptor' : roleOrder[trafficIdx % roleOrder.length];

      this.vehicles.push({
        id: v.id,
        name: v.name,
        kind: v.kind,
        brand: v.brand,
        rig,
        x: v.x,
        y: gy,
        z: v.z,
        vx: Math.sin(v.heading) * initSpeed,
        vy: 0,
        vz: Math.cos(v.heading) * initSpeed,
        heading: v.heading,
        angularVel: 0,
        speed: initSpeed,
        steerAngle: 0,
        wheelSpin: 0,
        bodyPitch: 0,
        bodyRoll: 0,
        rotorRpm: 0,
        gear: 1,
        rpmRatio: 0.25,
        halfW,
        halfL,
        mass,
        maxSpeed: v.maxSpeed,
        accel: v.accel,
        handling: v.handling,
        health: 100,
        destroyed: false,
        isTraffic,
        isPolice,
        isSwat,
        hasDriver,
        occupantsInCar,
        driverRig,
        passengerRig,
        policeRole,
        aiTargetHeading: v.heading,
        aiTurnCooldown: 0,
        aiTurnDir: 0,
        crashCooldown: 0,
        stunTimer: 0,
        smokeTimer: 0,
        grounded: true,
      });
    }
  }

  private spawnPoliceHelicopter() {
    const rig = createVehicleRig('police_heli', 0x0f172a, this.textures, false);
    rig.root.position.set(0, 260, -500);
    rig.root.visible = false;
    this.scene.add(rig.root);

    this.policeHeli = {
      id: 'scpd_air_one',
      name: 'SC-PD Air One Chopper',
      kind: 'helicopter',
      brand: 'police_heli',
      rig,
      x: 0,
      y: 260,
      z: -500,
      vx: 0,
      vy: 0,
      vz: 0,
      heading: 0,
      angularVel: 0,
      speed: 0,
      steerAngle: 0,
      wheelSpin: 0,
      bodyPitch: 0,
      bodyRoll: 0,
      rotorRpm: 1,
      gear: 1,
      rpmRatio: 0.8,
      halfW: 1.5,
      halfL: 3.5,
      mass: 3200,
      maxSpeed: 65,
      accel: 24,
      handling: 2.5,
      health: 100,
      destroyed: false,
      isTraffic: false,
      isPolice: true,
      isSwat: false,
      hasDriver: true,
      occupantsInCar: 2,
      driverRig: null,
      passengerRig: null,
      policeRole: 'pursuer',
      aiTargetHeading: 0,
      aiTurnCooldown: 0,
      aiTurnDir: 0,
      crashCooldown: 1.5,
      stunTimer: 0,
      smokeTimer: 0,
      grounded: false,
    };
  }

  private spawnPedestrians() {
    const jacketColors = [
      0xc2410c, 0x0f766e, 0x1d4ed8, 0xb45309, 0x1e293b, 0xbe185d, 0x15803d, 0x334155, 0xd97706, 0x0369a1,
    ];
    const skinColors = [0xe8b896, 0xc68b67, 0xf2c9ac, 0x8d5a3b];
    const hairStyles: HumanoidHairStyle[] = ['quiff', 'fade', 'afro', 'ponytail', 'cap', 'fade'];
    const outfitStyles: HumanoidOutfitStyle[] = ['hoodie', 'suit', 'sport', 'bomber', 'hoodie', 'suit'];

    const sidewalkSpots = [
      { x: -11.2, z: -20 },
      { x: 11.2, z: -45 },
      { x: -11.2, z: 60 },
      { x: 11.2, z: 105 },
      { x: 11.2, z: 18 },
      { x: 76.8, z: -15 },
      { x: 99.2, z: 50 },
      { x: 76.8, z: 115 },
      { x: -76.8, z: -30 },
      { x: -99.2, z: 70 },
      { x: 164.8, z: -25 },
      { x: 187.2, z: 40 },
      { x: 164.8, z: 110 },
      { x: 45, z: 252.5 },
      { x: 120, z: 275.5 },
      { x: 195, z: 275.5 },
      { x: -35, z: 32 },
      { x: -55, z: 52 },
      { x: -24, z: 62 },
      { x: 252.8, z: 35 },
      { x: -252.8, z: -25 },
      { x: 35, z: -76.8 },
    ];

    sidewalkSpots.forEach((spot, idx) => {
      const outfit = spot.x < -15 && spot.x > -65 && spot.z > 20 && spot.z < 68 ? 'suit' : outfitStyles[idx % outfitStyles.length];
      const rig = createHumanoidRig(
        {
          jacketColor: jacketColors[idx % jacketColors.length],
          shirtColor: idx % 3 === 0 ? 0xfef3c7 : 0xf1f5f9,
          pantsColor: idx % 2 === 0 ? 0x1e293b : 0x334155,
          skinColor: skinColors[idx % skinColors.length],
          hairColor: idx % 3 === 0 ? 0x451a03 : 0x111827,
          shoeColor: idx % 4 === 0 ? 0xf59e0b : 0xe2e8f0,
          hairStyle: hairStyles[idx % hairStyles.length],
          outfitStyle: outfit,
          hasSunglasses: spot.z > 240 || idx % 4 === 0,
          hasBeard: idx % 3 === 1,
          hasChain: outfit === 'hoodie' && idx % 2 === 0,
          hasBackpack: idx % 5 === 0,
          heightScale: 0.94 + (idx % 5) * 0.03,
        },
        this.textures.contactShadowMap,
        false
      );
      const gy = groundHeightAt(spot.x, spot.z);
      rig.root.position.set(spot.x, gy, spot.z);
      this.scene.add(rig.root);

      this.peds.push({
        id: `ped_${idx}`,
        rig,
        x: spot.x,
        y: gy,
        z: spot.z,
        heading: idx % 2 === 0 ? 0 : Math.PI,
        speed: 1.75 + (idx % 4) * 0.22,
        stridePhase: idx * 1.1,
        isPolice: false,
        isSwat: false,
        fleeing: false,
        hp: 100,
        maxHp: 100,
        koTimer: 0,
        knockdownProgress: 0,
        telegraphTimer: 0,
        fireCooldown: 0,
        strafeSign: idx % 2 === 0 ? 1 : -1,
      });
    });

    // 3 On-Foot SC-PD Beat Patrol Officers across Downtown & Neon Blvd
    const officerSpots = [
      { x: -88, z: -72 },
      { x: 88, z: -72 },
      { x: 164.8, z: 12 },
    ];
    officerSpots.forEach((sp, i) => {
      const rig = this.createLawOfficerRig(false, skinColors[i % skinColors.length]);
      rig.setWeapon('pistol');
      rig.root.position.set(sp.x, 0, sp.z);
      this.scene.add(rig.root);

      const lGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(0, 0, 1),
      ]);
      const laserLine = new THREE.Line(
        lGeo,
        new THREE.LineBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.85 })
      );
      laserLine.visible = false;
      this.scene.add(laserLine);

      this.peds.push({
        id: `officer_${i}`,
        rig,
        x: sp.x,
        y: 0,
        z: sp.z,
        heading: i % 2 === 0 ? 0 : Math.PI,
        speed: 4.6,
        stridePhase: i * 0.9,
        isPolice: true,
        isSwat: false,
        fleeing: false,
        hp: 100,
        maxHp: 100,
        koTimer: 0,
        knockdownProgress: 0,
        telegraphTimer: 0,
        fireCooldown: 1.4,
        strafeSign: i % 2 === 0 ? 1 : -1,
        laserLine,
      });
    });
  }

  // --- PUBLIC CONTROLS FOR REACT HUD & TOUCH / DELIVERY APP ---

  public startGame() {
    this.sound.unlock();
    this.gameState = 'playing';
    document.body.dataset.state = 'playing';
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.keys.clear();
    this.justPressed.clear();
    this.mouseDown = false;
    this.camYaw = this.pHeading;
    this.camPitch = 0.22;
    this.snapGameplayCamera();
    this.showBanner('SOLARIS BAY', 'WASD Move · [Ctrl] Crouch · [C] Slide/Roll · [E] Drive', 'gold', 3.5);
    this.emitHud();
  }

  public pauseGame() {
    if (this.gameState !== 'playing') return;
    this.gameState = 'paused';
    document.body.dataset.state = 'paused';
    this.mouseAimLocked = false;
    this.renderer.domElement.style.cursor = 'default';
    document.exitPointerLock?.();
    this.keys.clear();
    this.mouseDown = false;
    this.virtualMoveX = 0;
    this.virtualMoveY = 0;
    this.emitHud();
  }

  public resumeGame() {
    if (this.gameState !== 'paused') return;
    this.gameState = 'playing';
    document.body.dataset.state = 'playing';
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.keys.clear();
    this.emitHud();
  }

  public returnToTitle() {
    this.gameState = 'title';
    document.body.dataset.state = 'title';
    this.mouseAimLocked = false;
    this.renderer.domElement.style.cursor = 'default';
    document.exitPointerLock?.();
    this.keys.clear();
    this.emitHud();
  }

  public respawnPlayer(busted = false) {
    this.sound.unlock();
    if (this.activeVehicle) {
      this.dismountPlayerRig();
      this.activeVehicle = null;
    }
    this.playerSirenActive = false;
    this.px = PLAYER_SPAWN.x;
    this.pz = PLAYER_SPAWN.z;
    this.py = groundHeightAt(this.px, this.pz);
    this.pvx = 0;
    this.pvy = 0;
    this.pvz = 0;
    this.pCrouching = false;
    this.pHeading = PLAYER_SPAWN.heading;
    this.camYaw = this.pHeading;
    this.pHealth = 100;
    this.pArmor = busted ? 50 : 100;
    this.pStamina = 100;
    this.bustedProgress = 0;
    this.wanted = { stars: 0, heat: 0, cooldownTimer: 0, spotted: false };
    this.lastAnnouncedStars = 0;
    this.policeDispatchText = null;
    if (this.policeHeli) this.policeHeli.rig.root.visible = false;
    this.gameState = 'playing';
    document.body.dataset.state = 'playing';
    this.keys.clear();
    this.snapGameplayCamera();
    if (busted) {
      this.showBanner('BUSTED · RELEASED ON BAIL', '-$1,000 SC-PD Precinct Bail Fee', 'red', 3.4);
    } else {
      this.showBanner('SOLARIS MEDICAL', 'Respawned · Full Health & Armor Restored', 'cyan', 3.0);
    }
    this.emitHud();
  }

  public deliverVehicle(specId: string): boolean {
    const spec = DELIVERABLE_VEHICLES.find((d) => d.id === specId);
    if (!spec) return false;
    if (this.pCash < spec.price) {
      this.resumeGame();
      this.showBanner('INSUFFICIENT FUNDS', `Need $${spec.price.toLocaleString()} for ${spec.name}`, 'red', 2.6);
      return false;
    }

    this.pCash -= spec.price;
    this.saveProgress();

    const baseX = this.activeVehicle ? this.activeVehicle.x : this.px;
    const baseZ = this.activeVehicle ? this.activeVehicle.z : this.pz;
    const baseH = this.activeVehicle ? this.activeVehicle.heading : this.pHeading;

    const spawnX = Math.max(-WORLD_HALF + 20, Math.min(WORLD_HALF - 20, baseX + Math.sin(baseH) * 8.5));
    const spawnZ = Math.max(-WORLD_HALF + 20, Math.min(WORLD_HALF - 20, baseZ + Math.cos(baseH) * 8.5));
    const clean = resolveCircleAABB(spawnX, spawnZ, 2.4, this.layout.colliders);
    const gy = Math.max(0, groundHeightAt(clean.x, clean.z));

    const rig = createVehicleRig(spec.brand, spec.colorHex, this.textures, !this.isSoftwareGl);
    rig.root.position.set(clean.x, gy, clean.z);
    rig.root.rotation.y = baseH;
    this.scene.add(rig.root);

    const newV: VehicleEntity = {
      id: `delivered_${Date.now()}`,
      name: spec.name,
      kind: spec.kind,
      brand: spec.brand,
      rig,
      x: clean.x,
      y: gy,
      z: clean.z,
      vx: 0,
      vy: 0,
      vz: 0,
      heading: baseH,
      angularVel: 0,
      speed: 0,
      steerAngle: 0,
      wheelSpin: 0,
      bodyPitch: 0,
      bodyRoll: 0,
      rotorRpm: 0,
      gear: 1,
      rpmRatio: 0.22,
      halfW: spec.kind === 'helicopter' ? 1.4 : spec.kind === 'taxi' ? 0.94 : 1.08,
      halfL: spec.kind === 'helicopter' ? 3.5 : spec.kind === 'taxi' ? 2.02 : 2.42,
      mass: spec.kind === 'helicopter' ? 3200 : spec.kind === 'swat' ? 3350 : spec.kind === 'suv' ? 2650 : 1680,
      maxSpeed: spec.maxSpeed,
      accel: spec.accel,
      handling: spec.handling,
      health: 100,
      destroyed: false,
      isTraffic: false,
      isPolice: spec.kind === 'police' || spec.kind === 'swat',
      isSwat: spec.kind === 'swat',
      hasDriver: false,
      occupantsInCar: 0,
      driverRig: null,
      passengerRig: null,
      policeRole: 'pursuer',
      aiTargetHeading: baseH,
      aiTurnCooldown: 0,
      aiTurnDir: 0,
      crashCooldown: 0,
      stunTimer: 0,
      smokeTimer: 0,
      grounded: true,
    };
    this.vehicles.push(newV);

    this.resumeGame();
    this.sound.playChime('mission');
    this.showBanner('SOLARIS MECHANIC DELIVERY', `${spec.name} Delivered Ahead (-$${spec.price.toLocaleString()})`, 'cyan', 3.2);
    this.emitHud();
    return true;
  }

  public triggerVirtualAction(
    action: 'enter' | 'attack' | 'jump_drift' | 'sprint_nitro' | 'crouch' | 'roll' | 'horn' | 'customs',
    active = true
  ) {
    this.sound.unlock();
    if (action === 'enter' && active) this.handleVehicleToggle();
    else if (action === 'attack') this.mouseDown = active;
    else if (action === 'jump_drift') {
      if (active) {
        this.justPressed.add('Space');
        this.keys.add('Space');
      } else {
        this.keys.delete('Space');
      }
    } else if (action === 'sprint_nitro') {
      if (active) this.keys.add('ShiftLeft');
      else this.keys.delete('ShiftLeft');
    } else if (action === 'crouch' && active) {
      this.pCrouching = !this.pCrouching;
    } else if (action === 'roll' && active) {
      this.justPressed.add('KeyC');
    } else if (action === 'horn' && active) {
      this.triggerHornOrSiren();
    } else if (action === 'customs' && active) {
      this.tryUseCustomsGarage();
    }
  }

  public setVirtualMove(x: number, y: number) {
    this.virtualMoveX = Math.max(-1, Math.min(1, x));
    this.virtualMoveY = Math.max(-1, Math.min(1, y));
  }

  public setTimeOfDay(tod: TimeOfDay) {
    this.timeOfDay = tod;
    this.world.applyTimeOfDay(tod, this.scene);
    const nextEnv = buildHDRIEnvironment(this.renderer, tod);
    if (this.envTexture) this.envTexture.dispose();
    this.envTexture = nextEnv;
    this.scene.environment = nextEnv;
    this.worldClockMinutes =
      tod === 'golden' ? 17 * 60 + 20 : tod === 'noon' ? 12 * 60 + 30 : tod === 'sunset' ? 19 * 60 + 45 : 23 * 60 + 15;
    this.emitHud();
  }

  public updateGraphics(patch: Partial<GraphicsSettings>) {
    this.graphics = { ...this.graphics, ...patch };
    this.renderer.toneMappingExposure = this.graphics.exposure;
    this.world.applyGraphicsSettings(this.graphics);
    for (const v of this.vehicles) {
      for (const beam of v.rig.headlightBeams) {
        beam.visible = this.graphics.volumetricLight;
      }
    }
    this.emitHud();
  }

  public cycleTimeOfDay() {
    const order: TimeOfDay[] = ['golden', 'noon', 'sunset', 'night'];
    const next = order[(order.indexOf(this.timeOfDay) + 1) % order.length];
    this.setTimeOfDay(next);
  }

  public teleportToDistrict(districtId: string) {
    const d = DISTRICTS.find((x) => x.id === districtId);
    if (!d) return;
    if (this.activeVehicle) {
      this.activeVehicle.x = d.spawnX;
      this.activeVehicle.z = d.spawnZ;
      this.activeVehicle.y = groundHeightAt(d.spawnX, d.spawnZ) + (this.activeVehicle.kind === 'helicopter' ? 12 : 0.2);
      this.activeVehicle.speed = 0;
      this.activeVehicle.vx = 0;
      this.activeVehicle.vz = 0;
      this.activeVehicle.angularVel = 0;
      this.activeVehicle.heading = d.spawnHeading;
    } else {
      this.px = d.spawnX;
      this.pz = d.spawnZ;
      this.py = groundHeightAt(d.spawnX, d.spawnZ);
      this.pHeading = d.spawnHeading;
    }
    this.camYaw = d.spawnHeading;
    this.resumeGame();
    this.snapGameplayCamera();
    this.showBanner(d.name.toUpperCase(), d.subtitle, 'gold', 2.8);
  }

  public startMissionByIndex(index: number) {
    const m = MISSIONS[index % MISSIONS.length];
    this.activeMissionIndex = index % MISSIONS.length;
    this.activeMission = m;
    this.checkpointIndex = 0;
    if (m.wantedOnStart > 0) {
      this.wanted = addWantedHeat(this.wanted, m.wantedOnStart * 65);
    }
    this.showBanner(m.title.toUpperCase(), m.objective, 'gold', 3.4);
    this.sound.playChime('checkpoint');
    this.emitHud();
  }

  public toggleMute() {
    this.sound.unlock();
    this.sound.setMuted(!this.sound.isMuted());
    this.emitHud();
  }

  public cycleRadio() {
    this.sound.unlock();
    const st = this.sound.cycleRadio();
    this.showBanner(st.toUpperCase(), 'Solaris Car & Personal Audio', 'cyan', 2.0);
    this.emitHud();
  }

  public cycleCamera() {
    const order: Array<'chase' | 'cinematic' | 'hood'> = ['chase', 'cinematic', 'hood'];
    this.cameraMode = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.emitHud();
  }

  public selectWeapon(weapon: WeaponId) {
    this.pWeapon = weapon;
    this.playerRig.setWeapon(weapon);
    this.emitHud();
  }

  public toggleMouseAimLock() {
    this.mouseAimLocked = !this.mouseAimLocked;
    this.lastMouseX = -1;
    this.lastMouseY = -1;
    this.mouseDragUp = 0;

    if (this.mouseAimLocked) {
      this.renderer.domElement.style.cursor = 'none';
      try {
        const res = this.renderer.domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Software mouse-screen-lock handles camera seamlessly
      }
      this.showBanner('MOUSE AIM LOCKED [J]', '8-Way Strafe Footwork · Drag Up = Headshot', 'cyan', 2.4);
    } else {
      this.renderer.domElement.style.cursor = 'default';
      if (this.pointerLocked) {
        document.exitPointerLock?.();
      }
      this.showBanner('MOUSE AIM FREE', 'Press [J] anytime to lock mouse to screen', 'gold', 1.8);
    }
    this.emitHud();
  }

  public setMouseSensitivity(value: number) {
    this.mouseSensitivity = Math.max(0.25, Math.min(2.5, value));
    this.saveProgress();
    this.emitHud();
  }

  private showBanner(text: string, subtext: string, tone: 'gold' | 'red' | 'cyan', duration = 3.0) {
    this.bannerText = text;
    this.bannerSubtext = subtext;
    this.bannerTone = tone;
    this.bannerTimer = duration;
  }

  private snapGameplayCamera() {
    const tx = this.activeVehicle ? this.activeVehicle.x : this.px;
    const ty = this.activeVehicle ? this.activeVehicle.y + 1.8 : this.py + 1.55;
    const tz = this.activeVehicle ? this.activeVehicle.z : this.pz;
    const dist = this.activeVehicle ? (this.activeVehicle.kind === 'helicopter' ? 14 : 8.5) : 5.4;
    this.camPos.set(tx - Math.sin(this.camYaw) * dist, ty + 2.6, tz - Math.cos(this.camYaw) * dist);
    this.camLook.set(tx, ty, tz);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  // --- INPUT HANDLERS ---

  private handleKeyDown(e: KeyboardEvent) {
    const code = e.code;

    if (this.gameState === 'title') {
      if (code === 'Enter' || code === 'Space') {
        e.preventDefault();
        this.startGame();
      }
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      e.preventDefault();
      if (this.gameState === 'playing') this.pauseGame();
      else if (this.gameState === 'paused') this.resumeGame();
      return;
    }

    if (this.gameState !== 'playing') return;

    const firstPress = !this.keys.has(code);
    if (firstPress) {
      this.justPressed.add(code);
    }
    this.keys.add(code);

    if (code === 'Space' || code === 'ArrowUp' || code === 'ArrowDown') {
      e.preventDefault();
    }

    if (!firstPress) return;

    if (code === 'KeyT') this.cycleTimeOfDay();
    if (code === 'KeyM') this.toggleMute();
    if (code === 'KeyR') this.cycleRadio();
    if (code === 'KeyV') this.cycleCamera();
    if (code === 'KeyJ') this.toggleMouseAimLock();
    if (code === 'Digit1') this.selectWeapon('unarmed');
    if (code === 'Digit2') this.selectWeapon('pistol');
    if (code === 'Digit3') this.selectWeapon('carbine');
    if (code === 'Digit4') this.selectWeapon('shotgun');
    if (code === 'KeyN') this.startMissionByIndex(this.activeMissionIndex + 1);
    if (code === 'ControlLeft' || code === 'ControlRight' || code === 'KeyX') {
      if (!this.activeVehicle) {
        this.pCrouching = !this.pCrouching;
        this.emitHud();
      }
    }
    if (code === 'KeyH') this.triggerHornOrSiren();
    if (code === 'KeyL') this.toggleHighBeams();
    if (code === 'KeyB') this.tryUseCustomsGarage();
  }

  private handleKeyUp(e: KeyboardEvent) {
    this.keys.delete(e.code);
  }

  private handleMouseDown(e: MouseEvent) {
    if (this.gameState !== 'playing') return;
    this.sound.unlock();
    if (e.button === 0) {
      this.mouseDown = true;
      this.mouseDragging = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    } else if (e.button === 2) {
      this.rightMouseDown = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    }
  }

  private handleMouseUp(e: MouseEvent) {
    if (e.button === 0) {
      this.mouseDown = false;
      this.mouseDragging = false;
    } else if (e.button === 2) {
      this.rightMouseDown = false;
    }
  }

  private handleMouseMove(e: MouseEvent) {
    if (this.gameState !== 'playing') return;
    const sens = this.mouseSensitivity;

    if (this.pointerLocked) {
      const dx = e.movementX;
      const dy = e.movementY;
      this.camYaw -= dx * 0.0028 * sens;
      this.camPitch = Math.max(-0.52, Math.min(0.72, this.camPitch + dy * 0.0024 * sens));
      if (dy < 0) {
        this.mouseDragUp = Math.min(2.6, this.mouseDragUp + -dy * sens * 0.045);
      } else if (dy > 2) {
        this.mouseDragUp = Math.max(0, this.mouseDragUp - dy * 0.02);
      }
    } else if (this.mouseAimLocked || this.mouseDragging || this.rightMouseDown) {
      if (this.lastMouseX < 0 || this.lastMouseY < 0) {
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        return;
      }
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      const scale = this.mouseAimLocked ? 0.0036 : 0.0042;
      this.camYaw -= dx * scale * sens;
      this.camPitch = Math.max(-0.52, Math.min(0.72, this.camPitch + dy * (scale * 0.85) * sens));
      if (dy < 0) {
        this.mouseDragUp = Math.min(2.6, this.mouseDragUp + -dy * sens * 0.045);
      } else if (dy > 2) {
        this.mouseDragUp = Math.max(0, this.mouseDragUp - dy * 0.02);
      }
    }
  }

  private handleResize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
  }

  // --- VEHICLE HORN / SIREN / HEADLIGHTS / SOLARIS CUSTOMS ---

  private triggerHornOrSiren() {
    if (!this.activeVehicle) return;
    this.sound.unlock();
    const v = this.activeVehicle;
    if (v.isPolice) {
      this.playerSirenActive = !this.playerSirenActive;
      this.sound.playHorn(true);
      this.showBanner(
        this.playerSirenActive ? 'SC-PD SIREN & STROBES ON' : 'SC-PD SIREN OFF',
        this.playerSirenActive ? 'Civilian Traffic Yields Ahead' : 'Stealth Cruise Mode',
        'cyan',
        1.8
      );
    } else {
      this.sound.playHorn(false);
    }

    // Nearby pedestrians jump/dodge & traffic ahead accelerates out of the lane!
    for (const ped of this.peds) {
      if (!ped.isPolice && ped.koTimer <= 0 && Math.hypot(ped.x - v.x, ped.z - v.z) < 22) {
        ped.fleeing = true;
      }
    }
    this.emitHud();
  }

  private toggleHighBeams() {
    if (!this.activeVehicle) return;
    this.headlightsHigh = !this.headlightsHigh;
    const scaleZ = this.headlightsHigh ? 1.85 : 1.0;
    for (const beam of this.activeVehicle.rig.headlightBeams) {
      beam.scale.set(this.headlightsHigh ? 1.3 : 1.0, this.headlightsHigh ? 1.3 : 1.0, scaleZ);
    }
    this.activeVehicle.rig.headlightMat.emissiveIntensity = this.headlightsHigh ? 4.0 : 2.4;
    this.emitHud();
  }

  private findNearestCustomsGarage(maxDist: number): CustomsGarageSpec | null {
    if (!this.activeVehicle || this.activeVehicle.kind === 'helicopter') return null;
    for (const cg of CUSTOMS_GARAGES) {
      if (Math.hypot(this.activeVehicle.x - cg.x, this.activeVehicle.z - cg.z) <= maxDist) {
        return cg;
      }
    }
    return null;
  }

  private tryUseCustomsGarage() {
    const cg = this.findNearestCustomsGarage(11.5);
    if (!cg || !this.activeVehicle) return;
    if (this.pCash < 500) {
      this.showBanner('SOLARIS CUSTOMS', 'Need $500 for Full Repair & Respray', 'red', 2.2);
      return;
    }

    this.pCash -= 500;
    this.activeVehicle.health = 100;
    this.activeVehicle.destroyed = false;
    this.nitroRatio = 1.0;

    // Cycle fresh metallic clearcoat paint!
    const nextColor = CUSTOMS_RESPRAY_PALETTE[this.resprayColorCursor % CUSTOMS_RESPRAY_PALETTE.length];
    this.resprayColorCursor++;
    this.activeVehicle.rig.paintMat.color.setHex(nextColor);

    // Clear wanted stars if evading or up to 3 stars immediately via fresh plates & respray!
    if (this.wanted.stars > 0 && (!this.wanted.spotted || this.wanted.stars <= 3)) {
      this.wanted = { stars: 0, heat: 0, cooldownTimer: 0, spotted: false };
      this.lastAnnouncedStars = 0;
      this.policeDispatchText = null;
      if (this.policeHeli) this.policeHeli.rig.root.visible = false;
      this.showBanner('SOLARIS CUSTOMS · HEAT CLEARED', '100% Repaired · Fresh Plates & Pearlescent Respray', 'cyan', 3.2);
    } else {
      this.showBanner('SOLARIS CUSTOMS · REPAIRED', 'Chassis 100% · Nitro Full · Custom Metallic Paint', 'gold', 2.8);
    }

    this.sound.playChime('mission');
    this.saveProgress();
    this.emitHud();
  }

  // --- SKIDMARKS & PARTICLE RING BUFFERS ---

  private addTireSkidmarks(v: VehicleEntity) {
    const sinH = Math.sin(v.heading);
    const cosH = Math.cos(v.heading);
    const rearZ = -v.halfL * 0.58;
    const trackX = v.halfW * 0.84;

    for (const side of [-1, 1]) {
      const wx = v.x + sinH * rearZ + cosH * side * trackX;
      const wz = v.z + cosH * rearZ - sinH * side * trackX;
      const wy = groundHeightAt(wx, wz) + 0.088;

      _v1.set(wx, wy, wz);
      _euler.set(0, v.heading, 0);
      _quat.setFromEuler(_euler);
      _scale.set(1, 1, 1);
      _mat4.compose(_v1, _quat, _scale);

      this.skidMesh.setMatrixAt(this.skidCursor, _mat4);
      this.skidCursor = (this.skidCursor + 1) % this.skidMax;
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    life: number,
    colorHex: number
  ) {
    const slot = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particleCount;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.size = size;
    slot.life = life;
    slot.maxLife = life;
    slot.color.setHex(colorHex);
  }

  private updateParticles(dt: number) {
    let anyActive = false;
    for (let i = 0; i < this.particleCount; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyActive = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 4.5 * dt;
      const t = p.life / p.maxLife;
      const s = p.size * (0.4 + t * 0.9);
      _v1.set(p.x, p.y, p.z);
      _scale.set(s, s, s);
      _mat4.compose(_v1, _quat.identity(), _scale);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (anyActive) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private updatePickups(dt: number) {
    const fx = this.activeVehicle ? this.activeVehicle.x : this.px;
    const fz = this.activeVehicle ? this.activeVehicle.z : this.pz;

    for (const p of this.pickups) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.mesh.rotation.y += dt * 2.4;
      p.mesh.position.y = p.y + Math.sin(this.elapsed * 4) * 0.08;

      if (Math.hypot(p.x - fx, p.z - fz) < 2.2) {
        p.active = false;
        p.mesh.visible = false;
        this.sound.playChime('pickup');
        if (p.kind === 'cash') {
          this.pCash += p.amount;
        } else if (p.kind === 'armor') {
          this.pArmor = Math.min(100, this.pArmor + p.amount);
        } else {
          this.pHealth = Math.min(this.pMaxHealth, this.pHealth + p.amount);
        }
        this.emitHud();
      }
    }
  }

  // --- MAIN LOOP (SOFTWARE WEBGL SAFE) ---

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const dt = Math.min(rawDt, 0.05);

    this.elapsed += dt;
    this.world.updateWater(this.elapsed);

    if (this.gameState === 'title') {
      this.updateTitleFlyover(dt);
      this.updateTrafficAndPeds(dt * 0.65);
      this.resolveAllVehicleCollisions(dt * 0.65);
      this.sound.updateContinuous({
        inVehicle: false,
        isHeli: false,
        speedRatio: 0,
        drifting: false,
        wantedStars: 0,
        paused: true,
        dt,
      });
    } else if (this.gameState === 'playing') {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        this.stepSimulation(dt);
      }
      this.updateCamera(dt);
    } else {
      this.sound.updateContinuous({
        inVehicle: false,
        isHeli: false,
        speedRatio: 0,
        drifting: false,
        wantedStars: 0,
        paused: true,
        dt,
      });
    }

    const focusX = this.activeVehicle ? this.activeVehicle.x : this.px;
    const focusZ = this.activeVehicle ? this.activeVehicle.z : this.pz;
    this.world.sunLight.target.position.set(focusX, 0, focusZ);
    this.world.skyMesh.position.set(focusX, 0, focusZ);

    if (this.composer) {
      if (this.bloomPass) this.bloomPass.enabled = this.graphics.bloom;
      if (this.bokehPass) {
        this.bokehPass.enabled = this.graphics.dof && this.gameState === 'playing';
        const focusDist = this.activeVehicle ? 11.5 : 6.2;
        (this.bokehPass.uniforms as Record<string, { value: number }>)['focus'].value = focusDist;
      }
      if (this.motionBlurPass) {
        const speedNorm = this.activeVehicle
          ? Math.min(1, Math.max(0, (Math.abs(this.activeVehicle.speed) - 14) / 48))
          : 0;
        this.motionBlurPass.uniforms['uBlurStrength'].value = this.graphics.motionBlur ? speedNorm : 0;
      }
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    this.justPressed.clear();

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.085) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private updateTitleFlyover(dt: number) {
    const angle = this.elapsed * 0.14;
    const radius = 84;
    const cx = Math.sin(angle) * radius - 14;
    const cz = Math.cos(angle) * radius + 12;
    const cy = 28 + Math.sin(angle * 1.4) * 7;
    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(-18, 10, 12);
    const idlePose = computeHumanoidPose({
      locomotion: 'idle',
      stridePhase: 0,
      speedNorm: 0,
      turnRate: 0,
      breathTime: this.elapsed,
      aiming: false,
      recoil: 0,
      meleeProgress: 0,
      rollProgress: 0,
      landCompression: 0,
      verticalVelocity: 0,
    });
    this.playerRig.applyPose(idlePose, dt);
  }

  private stepSimulation(dt: number) {
    this.worldClockMinutes = (this.worldClockMinutes + dt * 1.5) % (24 * 60);
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) {
        this.bannerText = null;
        this.bannerSubtext = null;
      }
    }

    if (this.tracerTimer > 0) {
      this.tracerTimer -= dt;
      if (this.tracerTimer <= 0) this.tracerLine.visible = false;
    }

    if (this.hitFeedbackTimer > 0) {
      this.hitFeedbackTimer -= dt;
      if (this.hitFeedbackTimer <= 0) this.hitFeedback = null;
    }
    this.mouseDragUp = Math.max(0, this.mouseDragUp - dt * 3.8);

    if (this.keys.has('KeyQ')) this.camYaw += 1.9 * dt;
    if (this.keys.has('KeyZ')) this.camYaw -= 1.9 * dt;

    if (this.justPressed.has('KeyE')) {
      this.handleVehicleToggle();
    }

    if (this.activeVehicle) {
      this.aimTargetZone = 'none';
      this.aimTargetHp = null;
      this.updatePlayerVehicle(dt);
    } else {
      this.updatePlayerOnFoot(dt);
      this.updateReticleTargetPreview();
    }

    this.updatePoliceDispatchWaves(dt);
    this.updatePoliceHelicopter(dt);
    this.updateTrafficAndPeds(dt);
    this.resolveAllVehicleCollisions(dt);
    this.updatePickups(dt);
    this.updateMissions(dt);
    this.updateWantedAndBusted(dt);
    this.updateParticles(dt);

    const speedRatio = this.activeVehicle
      ? Math.min(1, Math.abs(this.activeVehicle.speed) / this.activeVehicle.maxSpeed)
      : 0;
    this.sound.updateContinuous({
      inVehicle: Boolean(this.activeVehicle),
      isHeli: this.activeVehicle?.kind === 'helicopter',
      speedRatio,
      rpmRatio: this.activeVehicle?.rpmRatio,
      drifting: Boolean(
        this.activeVehicle &&
          this.activeVehicle.kind !== 'helicopter' &&
          this.keys.has('Space') &&
          Math.abs(this.activeVehicle.speed) > 8.5
      ),
      wantedStars: this.wanted.stars,
      playerSirenActive: Boolean(this.activeVehicle?.isPolice && this.playerSirenActive),
      paused: false,
      dt,
    });
  }

  private findNearestVehicle(maxDist: number): VehicleEntity | null {
    let best: VehicleEntity | null = null;
    let bestD = maxDist;
    for (const v of this.vehicles) {
      if (v.destroyed) continue;
      const d = Math.hypot(v.x - this.px, v.z - this.pz);
      if (d < bestD && Math.abs(v.y - this.py) < 4.5) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  private mountPlayerIntoVehicle(v: VehicleEntity) {
    this.pCrouching = false;
    v.rig.driverSeat.add(this.playerRig.root);
    this.playerRig.root.position.set(0, 0, 0);
    this.playerRig.root.rotation.set(0, 0, 0);
    this.playerRig.root.visible = true;
    this.playerRig.setSeatedPose(v.steerAngle);
  }

  private dismountPlayerRig() {
    this.scene.add(this.playerRig.root);
    this.playerRig.root.rotation.set(0, this.pHeading, 0);
    this.playerRig.root.visible = true;
    this.playerRig.contactShadow.visible = true;
    this.playerRig.bodyScaleGroup.scale.set(1, 1, 1);
    this.playerRig.setWeapon(this.pWeapon);
  }

  private ejectSeatRigToStreet(
    seatRig: HumanoidRig,
    x: number,
    z: number,
    heading: number,
    isPolice: boolean,
    isSwat: boolean,
    fleeing: boolean
  ) {
    const clean = resolveCircleAABB(x, z, 0.55, this.layout.colliders);
    const gy = groundHeightAt(clean.x, clean.z);
    this.scene.add(seatRig.root);
    seatRig.root.position.set(clean.x, gy, clean.z);
    seatRig.root.rotation.set(0, heading, 0);
    seatRig.contactShadow.visible = true;
    seatRig.bodyScaleGroup.scale.set(1, 1, 1);
    seatRig.setWeapon(isSwat ? 'carbine' : isPolice ? 'pistol' : 'unarmed');

    let laserLine: THREE.Line | undefined;
    if (isPolice) {
      const lGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, 1)]);
      laserLine = new THREE.Line(
        lGeo,
        new THREE.LineBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.85 })
      );
      laserLine.visible = false;
      this.scene.add(laserLine);
    }

    // Cap dynamic street peds so frame rate stays locked at 60 FPS across hour-long sessions!
    if (this.peds.length > 42) {
      const removableIdx = this.peds.findIndex(
        (p) => p.id.includes('_exit_') && Math.hypot(p.x - this.px, p.z - this.pz) > 85
      );
      if (removableIdx >= 0) {
        const old = this.peds[removableIdx];
        this.scene.remove(old.rig.root);
        if (old.laserLine) this.scene.remove(old.laserLine);
        this.peds.splice(removableIdx, 1);
      }
    }

    const hp = isSwat ? 150 : 100;
    this.peds.push({
      id: `${isSwat ? 'swat_exit' : isPolice ? 'cop_exit' : 'driver_exit'}_${Math.floor(this.elapsed * 1000)}_${this.peds.length}`,
      rig: seatRig,
      x: clean.x,
      y: gy,
      z: clean.z,
      heading,
      speed: isSwat ? 5.2 : isPolice ? 4.8 : 2.1,
      stridePhase: 0,
      isPolice,
      isSwat,
      fleeing,
      hp,
      maxHp: hp,
      koTimer: 0,
      knockdownProgress: 0,
      telegraphTimer: 0,
      fireCooldown: isSwat ? 0.85 : 1.15,
      strafeSign: this.peds.length % 2 === 0 ? 1 : -1,
      laserLine,
    });
  }

  private deployPoliceOfficersFromCruiser(v: VehicleEntity) {
    if (v.occupantsInCar <= 0) return;
    const leftX = Math.cos(v.heading);
    const leftZ = -Math.sin(v.heading);
    if (v.driverRig) {
      this.ejectSeatRigToStreet(
        v.driverRig,
        v.x + leftX * 2.35,
        v.z + leftZ * 2.35,
        v.heading + Math.PI * 0.5,
        true,
        v.isSwat,
        false
      );
      v.driverRig = null;
    }
    if (v.passengerRig) {
      this.ejectSeatRigToStreet(
        v.passengerRig,
        v.x - leftX * 2.35,
        v.z - leftZ * 2.35,
        v.heading - Math.PI * 0.5,
        true,
        v.isSwat,
        false
      );
      v.passengerRig = null;
    }
    v.hasDriver = false;
    v.occupantsInCar = 0;
    v.speed *= 0.12;
    v.vx *= 0.12;
    v.vz *= 0.12;
    this.showBanner(
      v.isSwat ? 'SC-PD SWAT SQUAD DEPLOYED' : 'SC-PD OFFICERS ON FOOT',
      v.isSwat ? 'Armored Carbine Operators Advancing!' : 'Officers Exited Patrol Cruiser — Engaging!',
      'red',
      2.3
    );
  }

  private handleVehicleToggle() {
    if (this.activeVehicle) {
      const v = this.activeVehicle;
      if (v.kind === 'helicopter' && v.y - groundHeightAt(v.x, v.z) > 4.5) {
        this.pvy = -2;
      }
      const exitOffset = v.kind === 'helicopter' ? 3.2 : 2.35;
      const sideX = Math.cos(v.heading) * exitOffset;
      const sideZ = -Math.sin(v.heading) * exitOffset;
      this.px = v.x + sideX;
      this.pz = v.z + sideZ;
      this.py = Math.max(groundHeightAt(this.px, this.pz), v.y);
      this.pHeading = v.heading;
      this.pvx = v.vx * 0.25;
      this.pvz = v.vz * 0.25;
      this.dismountPlayerRig();
      this.playerRig.root.position.set(this.px, this.py, this.pz);
      this.activeVehicle = null;
      this.playerSirenActive = false;
      this.sound.playChime('pickup');
      return;
    }

    const near = this.findNearestVehicle(8.8);
    if (near) {
      const jack = computeCarjackOutcome({
        vehicleX: near.x,
        vehicleZ: near.z,
        vehicleHeading: near.heading,
        hasDriver: near.hasDriver,
        isPolice: near.isPolice,
      });

      if (jack.ejectedDriver && near.driverRig) {
        near.speed = 0;
        near.vx = 0;
        near.vz = 0;
        this.ejectSeatRigToStreet(
          near.driverRig,
          jack.ejectX,
          jack.ejectZ,
          jack.ejectHeading,
          jack.ejectedIsPolice,
          near.isSwat,
          !jack.ejectedIsPolice
        );
        near.driverRig = null;

        if (near.passengerRig) {
          const rightX = -Math.cos(near.heading);
          const rightZ = Math.sin(near.heading);
          this.ejectSeatRigToStreet(
            near.passengerRig,
            near.x + rightX * 2.35,
            near.z + rightZ * 2.35,
            near.heading - Math.PI * 0.5,
            near.isPolice,
            near.isSwat,
            !near.isPolice
          );
          near.passengerRig = null;
        }
        near.hasDriver = false;
        near.occupantsInCar = 0;
        this.sound.playChime('melee');
      }

      this.activeVehicle = near;
      this.playerSirenActive = near.isPolice && this.wanted.stars > 0;
      near.isTraffic = false;
      near.policeRole = 'pursuer';
      this.mountPlayerIntoVehicle(near);
      this.camYaw = near.heading;
      this.sound.playChime('pickup');

      if (jack.wantedHeatDelta > 0) {
        this.wanted = addWantedHeat(this.wanted, jack.wantedHeatDelta);
      }

      if (near.isPolice) {
        this.showBanner(
          jack.ejectedDriver ? 'OFFICER PULLED FROM CRUISER' : 'SC-PD UNIT HIJACKED',
          'Press [H] to Toggle Police Siren & Strobe Bar',
          'red',
          2.6
        );
      } else if (jack.ejectedDriver) {
        this.showBanner('DRIVER PULLED OUT', `${near.name.toUpperCase()} Stolen · [H] Horn`, 'gold', 2.6);
      } else if (near.kind === 'helicopter') {
        this.showBanner(near.name.toUpperCase(), 'Space Ascend · Shift Descend · WASD Fly', 'cyan', 3.4);
      } else {
        this.showBanner(near.name.toUpperCase(), 'Shift Nitro · Space Drift · [H] Horn · [B] Customs', 'gold', 2.5);
      }
    }
  }

  // --- UPGRADED ON-FOOT LOCOMOTION, STRAFING, SLIDE, CROUCH & PARKOUR VAULT ---

  private findVaultableCarAhead(): VehicleEntity | null {
    const fx = Math.sin(this.pHeading);
    const fz = Math.cos(this.pHeading);
    for (const v of this.vehicles) {
      if (v.kind === 'helicopter' || Math.abs(v.speed) > 4.0) continue;
      const dx = v.x - this.px;
      const dz = v.z - this.pz;
      const d = Math.hypot(dx, dz);
      if (d < 3.4 && (dx * fx + dz * fz) / Math.max(d, 0.01) > 0.55) {
        return v;
      }
    }
    return null;
  }

  private updatePlayerOnFoot(dt: number) {
    this.playerRig.updateMuzzleFlash(dt);
    this.pRecoil = Math.max(0, this.pRecoil - dt * 6.5);
    this.pFireCooldown = Math.max(0, this.pFireCooldown - dt);
    this.pLandCompression = Math.max(0, this.pLandCompression - dt * 4.5);

    const keyFwd =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const keyRight =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);

    const forwardInput = Math.abs(keyFwd) > 0.01 ? keyFwd : -this.virtualMoveY;
    const rightInput = Math.abs(keyRight) > 0.01 ? keyRight : this.virtualMoveX;

    const sinCam = Math.sin(this.camYaw);
    const cosCam = Math.cos(this.camYaw);
    let moveX = sinCam * forwardInput - cosCam * rightInput;
    let moveZ = cosCam * forwardInput + sinCam * rightInput;
    const moveMag = Math.min(1, Math.hypot(moveX, moveZ));
    if (moveMag > 0.01) {
      const len = Math.hypot(moveX, moveZ);
      moveX /= len;
      moveZ /= len;
    }

    const wantSprint = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && this.pStamina > 5 && moveMag > 0.1;
    if (wantSprint && this.pCrouching) {
      this.pCrouching = false; // Sprinting breaks out of stealth crouch automatically!
    }
    const walking = this.keys.has('AltLeft') || this.keys.has('AltRight');
    const inWater = this.py < WATER_LEVEL + 0.15;

    if (wantSprint) {
      this.pStamina = Math.max(0, this.pStamina - 20 * dt);
    } else {
      this.pStamina = Math.min(100, this.pStamina + 18 * dt);
    }

    const curHorizSpeed = Math.hypot(this.pvx, this.pvz);

    // [C] Tactical Sprint Power-Slide (at high speed) vs 360 Combat Dodge Roll!
    if (
      this.justPressed.has('KeyC') &&
      this.pGrounded &&
      this.pRollTimer <= 0 &&
      this.pSlideTimer <= 0 &&
      this.pVaultTimer <= 0 &&
      !inWater
    ) {
      if (wantSprint && curHorizSpeed > 6.8) {
        this.pSlideTimer = 0.54;
        this.pStamina = Math.max(0, this.pStamina - 14);
      } else {
        this.pRollTimer = 0.52;
        this.pStamina = Math.max(0, this.pStamina - 16);
      }
      this.pCrouching = false;
      this.sound.playFootstep('asphalt');
      for (let i = 0; i < 7; i++) {
        this.spawnParticle(
          this.px,
          this.py + 0.15,
          this.pz,
          (Math.random() - 0.5) * 2.8,
          1.1 + Math.random(),
          (Math.random() - 0.5) * 2.8,
          0.34,
          0.42,
          0xcbd5e1
        );
      }
    }

    if (this.pRollTimer > 0) this.pRollTimer = Math.max(0, this.pRollTimer - dt);
    if (this.pSlideTimer > 0) {
      this.pSlideTimer = Math.max(0, this.pSlideTimer - dt);
      if (Math.random() < 0.45) {
        this.spawnParticle(
          this.px,
          this.py + 0.12,
          this.pz,
          (Math.random() - 0.5) * 1.6,
          0.8 + Math.random() * 0.6,
          (Math.random() - 0.5) * 1.6,
          0.26,
          0.3,
          0xe2e8f0
        );
      }
    }
    if (this.pVaultTimer > 0) this.pVaultTimer = Math.max(0, this.pVaultTimer - dt);

    const wantAttack = this.mouseDown || this.keys.has('KeyF');
    const aiming =
      this.rightMouseDown ||
      (this.mouseAimLocked && this.pWeapon !== 'unarmed' && !wantSprint) ||
      (wantAttack && this.pWeapon !== 'unarmed');

    if (
      wantAttack &&
      this.pFireCooldown <= 0 &&
      this.pRollTimer <= 0 &&
      this.pVaultTimer <= 0 &&
      !inWater
    ) {
      this.performPlayerAttack();
    }

    // Solve 8-Way Directional Locomotion Physics
    const loco = stepPlayerLocomotion({
      vx: this.pvx,
      vz: this.pvz,
      heading: this.pHeading,
      moveX,
      moveZ,
      moveMag,
      camYaw: this.camYaw,
      sprinting: wantSprint,
      walking,
      crouching: this.pCrouching,
      aiming,
      inWater,
      grounded: this.pGrounded,
      rollTimer: this.pRollTimer,
      slideTimer: this.pSlideTimer,
      vaultTimer: this.pVaultTimer,
      dt,
    });

    this.pvx = loco.vx;
    this.pvz = loco.vz;
    this.pHeading = loco.heading;

    if (loco.pivoting && Math.random() < 0.4) {
      this.spawnParticle(this.px, this.py + 0.1, this.pz, 0, 0.9, 0, 0.25, 0.25, 0xcbd5e1);
    }

    // Coyote time, Jump Buffer & Car-Hood Parkour Vault!
    if (this.pGrounded) this.pCoyoteTimer = 0.11;
    else this.pCoyoteTimer = Math.max(0, this.pCoyoteTimer - dt);

    if (this.justPressed.has('Space')) this.pJumpBuffer = 0.12;
    else this.pJumpBuffer = Math.max(0, this.pJumpBuffer - dt);

    if (
      this.pJumpBuffer > 0 &&
      this.pCoyoteTimer > 0 &&
      !inWater &&
      this.pRollTimer <= 0 &&
      this.pSlideTimer <= 0 &&
      this.pVaultTimer <= 0
    ) {
      this.pCrouching = false;
      const vaultCar = moveMag > 0.2 ? this.findVaultableCarAhead() : null;
      if (vaultCar && vaultCar.kind !== 'suv' && vaultCar.kind !== 'swat') {
        // Trigger slick One-Handed Car-Hood Parkour Vault!
        this.pVaultTimer = 0.44;
        this.pvy = 5.4;
        this.pGrounded = false;
      } else {
        this.pvy = 8.4;
        this.pGrounded = false;
      }
      this.pJumpBuffer = 0;
      this.pCoyoteTimer = 0;
      this.sound.playFootstep('asphalt');
    }

    // Gravity & Water Buoyancy
    if (inWater) {
      this.pvy += (WATER_LEVEL - 0.55 - this.py) * 8 * dt;
      this.pvy *= Math.exp(-4 * dt);
    } else {
      this.pvy -= 22.5 * dt;
    }

    const prevX = this.px;
    const prevZ = this.pz;
    this.px = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, this.px + this.pvx * dt));
    this.pz = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, this.pz + this.pvz * dt));
    this.py += this.pvy * dt;

    const col = resolveCircleAABB(this.px, this.pz, 0.55, this.layout.colliders, this.pvx, this.pvz, this.py);
    this.px = col.x;
    this.pz = col.z;

    const groundY = groundHeightAt(this.px, this.pz);
    if (this.py <= groundY && !inWater) {
      if (!this.pGrounded && this.pvy < -5) {
        this.pLandCompression = Math.min(1, Math.abs(this.pvy) / 14);
        this.sound.playFootstep(this.pz > 275 ? 'sand' : 'asphalt');
      }
      this.py = groundY;
      this.pvy = 0;
      this.pGrounded = true;
    } else if (this.py > groundY + 0.15) {
      this.pGrounded = false;
    }

    const horizSpeed = loco.horizSpeed;
    const stepDist = Math.hypot(this.px - prevX, this.pz - prevZ);
    this.stats.distanceKm += stepDist / 1000;

    // Distance-synced stride phase (zero foot skating!)
    if (inWater) {
      this.pStridePhase += (2.5 + horizSpeed * 1.1) * dt;
    } else if (this.pGrounded && horizSpeed > 0.22 && this.pSlideTimer <= 0) {
      const strideLength = this.pCrouching ? 1.05 : 1.38 + (horizSpeed / 10.2) * 0.74;
      this.pStridePhase += (stepDist / strideLength) * Math.PI * 2;

      const stepIndex = Math.floor(this.pStridePhase / Math.PI);
      if (stepIndex !== this.pLastFootStep) {
        this.pLastFootStep = stepIndex;
        if (!this.pCrouching) {
          this.sound.playFootstep(this.pz > 275 ? 'sand' : 'asphalt');
        }
      }
    }

    if (this.pMeleeTimer > 0) this.pMeleeTimer = Math.max(0, this.pMeleeTimer - dt);

    let locomotion: LocomotionState = 'idle';
    if (this.pVaultTimer > 0) locomotion = 'vault';
    else if (this.pSlideTimer > 0) locomotion = 'slide';
    else if (this.pRollTimer > 0) locomotion = 'roll';
    else if (inWater) locomotion = 'swim';
    else if (!this.pGrounded) locomotion = this.pvy > 0 ? 'jump' : 'fall';
    else if (this.pMeleeTimer > 0) locomotion = 'melee';
    else if (this.pCrouching) locomotion = horizSpeed > 0.28 ? 'crouch_walk' : 'crouch';
    else if (horizSpeed > 7.4) locomotion = 'sprint';
    else if (horizSpeed > 3.3) locomotion = 'jog';
    else if (horizSpeed > 0.28) locomotion = 'walk';

    this.pLocomotion = locomotion;

    // Compute relative camera gaze angle so character looks naturally toward where camera orbits!
    let lookYaw = this.camYaw - this.pHeading;
    while (lookYaw > Math.PI) lookYaw -= Math.PI * 2;
    while (lookYaw < -Math.PI) lookYaw += Math.PI * 2;
    if (Math.abs(lookYaw) > Math.PI * 0.65) lookYaw = 0;

    const pose = computeHumanoidPose({
      locomotion,
      stridePhase: this.pStridePhase,
      speedNorm: Math.min(1, horizSpeed / 10.2),
      forwardNorm: loco.forwardNorm,
      strafeNorm: loco.strafeNorm,
      accelLean: loco.accelLean,
      turnRate: loco.turnRate,
      breathTime: this.elapsed,
      lookYaw,
      lookPitch: -this.camPitch * 0.7,
      aiming,
      twoHandedWeapon: this.pWeapon === 'carbine' || this.pWeapon === 'shotgun',
      recoil: this.pRecoil,
      meleeProgress: 1 - this.pMeleeTimer / 0.36,
      meleeComboStep: this.pMeleeCombo,
      rollProgress: 1 - this.pRollTimer / 0.52,
      slideProgress: 1 - this.pSlideTimer / 0.54,
      vaultProgress: 1 - this.pVaultTimer / 0.44,
      landCompression: this.pLandCompression,
      verticalVelocity: this.pvy,
    });

    this.playerRig.applyPose(pose, dt);
    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.y = this.pHeading;
    this.playerRig.contactShadow.visible = !inWater;
    this.playerRig.contactShadow.position.y = Math.max(0.025, groundY - this.py + 0.025);
  }

  private updateReticleTargetPreview() {
    if (this.pWeapon === 'unarmed') {
      this.aimTargetZone = 'none';
      this.aimTargetHp = null;
      return;
    }
    this.camera.getWorldDirection(_v3);
    const preview = resolveShotHitbox(
      {
        rayOriginX: this.camera.position.x,
        rayOriginY: this.camera.position.y,
        rayOriginZ: this.camera.position.z,
        rayDirX: _v3.x,
        rayDirY: _v3.y,
        rayDirZ: _v3.z,
        playerX: this.px,
        playerZ: this.pz,
        dragUpVelocity: this.mouseDragUp,
        maxRange: this.pWeapon === 'shotgun' ? 32 : 76,
      },
      this.peds.map((p) => ({ id: p.id, x: p.x, y: p.y, z: p.z, ko: p.koTimer > 0 }))
    );

    if (preview.hit && preview.targetId) {
      const ped = this.peds.find((p) => p.id === preview.targetId);
      this.aimTargetZone = preview.hitZone;
      this.aimTargetHp = ped ? Math.max(0, Math.round((ped.hp / ped.maxHp) * 100)) : null;
    } else {
      this.aimTargetZone = 'none';
      this.aimTargetHp = null;
    }
  }

  private detonateVehicle(v: VehicleEntity) {
    if (v.destroyed) return;
    v.destroyed = true;
    v.health = 0;
    v.hasDriver = false;
    v.occupantsInCar = 0;
    if (v.driverRig) {
      v.rig.driverSeat.remove(v.driverRig.root);
      v.driverRig = null;
    }
    if (v.passengerRig) {
      v.rig.passengerSeat.remove(v.passengerRig.root);
      v.passengerRig = null;
    }
    v.rig.paintMat.color.setHex(0x1f242d);
    v.rig.paintMat.roughness = 0.85;
    v.rig.paintMat.clearcoat = 0;
    v.vy = 5.5;
    v.grounded = false;

    this.sound.playCrash(1.0);
    this.camTrauma = Math.min(1, this.camTrauma + 0.85);
    this.wanted = addWantedHeat(this.wanted, v.isPolice ? 110 : 45);

    for (let i = 0; i < 28; i++) {
      this.spawnParticle(
        v.x + (Math.random() - 0.5) * 2.2,
        v.y + 0.8 + Math.random() * 1.4,
        v.z + (Math.random() - 0.5) * 2.2,
        (Math.random() - 0.5) * 16,
        4 + Math.random() * 10,
        (Math.random() - 0.5) * 16,
        i % 3 === 0 ? 0.85 : 0.45,
        0.75 + Math.random() * 0.4,
        i % 3 === 0 ? 0x1e293b : i % 2 === 0 ? 0xef4444 : 0xfbbf24
      );
    }
  }

  private performPlayerAttack() {
    if (this.pWeapon === 'unarmed') {
      this.pMeleeCombo = (this.pMeleeCombo + 1) % 3;
      this.pMeleeTimer = 0.36;
      this.pFireCooldown = 0.38;
      this.sound.playChime('melee');
      const isFinisher = this.pMeleeCombo === 2;
      const dmg = isFinisher ? 40 : 25;

      const fx = Math.sin(this.pHeading);
      const fz = Math.cos(this.pHeading);
      for (const ped of this.peds) {
        if (ped.koTimer > 0) continue;
        const dx = ped.x - this.px;
        const dz = ped.z - this.pz;
        const d = Math.hypot(dx, dz);
        if (d < 2.6 && (dx * fx + dz * fz) / Math.max(d, 0.01) > 0.22) {
          ped.hp = Math.max(0, ped.hp - dmg);
          ped.fleeing = true;
          ped.rig.triggerHitFlinch(-0.42);
          if (isFinisher) {
            ped.x += fx * 0.85;
            ped.z += fz * 0.85;
          }
          this.hitstopTimer = isFinisher ? 0.055 : 0.035;
          this.camTrauma = Math.min(1, this.camTrauma + (isFinisher ? 0.32 : 0.2));
          this.hitFeedback = { zone: 'body', damage: dmg, seq: ++this.hitSeq };
          this.hitFeedbackTimer = 0.45;
          this.wanted = addWantedHeat(this.wanted, ped.isPolice ? 80 : 35);
          if (ped.hp <= 0) {
            ped.koTimer = 14;
            ped.knockdownProgress = 0.05;
            this.spawnLootDrop(ped.x, ped.y, ped.z, ped.isPolice);
          }
          this.emitHud();
          break;
        }
      }
      return;
    }

    if (this.pAmmo[this.pWeapon] <= 0) {
      this.pAmmo[this.pWeapon] = this.pMaxAmmo[this.pWeapon];
    }
    this.pAmmo[this.pWeapon]--;

    const isShotgun = this.pWeapon === 'shotgun';
    const isCarbine = this.pWeapon === 'carbine';
    this.pFireCooldown = isCarbine ? 0.12 : isShotgun ? 0.62 : 0.28;
    this.pRecoil = isShotgun ? 1.35 : 1.0;
    this.playerRig.triggerMuzzleFlash();
    this.sound.playGunshot(isCarbine || isShotgun);
    this.camTrauma = Math.min(1, this.camTrauma + (isShotgun ? 0.28 : isCarbine ? 0.11 : 0.15));

    this.wanted = addWantedHeat(this.wanted, isShotgun ? 20 : 14);

    this.camera.getWorldDirection(_v3);
    const startX = this.px + Math.sin(this.camYaw) * 0.65;
    const startY = this.py + (this.pCrouching ? 1.05 : 1.42);
    const startZ = this.pz + Math.cos(this.camYaw) * 0.65;

    const maxRange = isShotgun ? 32 : 76;
    const bodyDmg = isShotgun ? 65 : isCarbine ? 25 : 22;
    const headDmg = isShotgun ? 150 : 100;

    const hit = resolveShotHitbox(
      {
        rayOriginX: this.camera.position.x,
        rayOriginY: this.camera.position.y,
        rayOriginZ: this.camera.position.z,
        rayDirX: _v3.x,
        rayDirY: _v3.y,
        rayDirZ: _v3.z,
        playerX: this.px,
        playerZ: this.pz,
        dragUpVelocity: this.mouseDragUp,
        maxRange,
        baseBodyDamage: bodyDmg,
        headDamage: headDmg,
      },
      this.peds.map((p) => ({ id: p.id, x: p.x, y: p.y, z: p.z, ko: p.koTimer > 0 }))
    );

    let endX = hit.hitX;
    let endY = hit.hitY;
    let endZ = hit.hitZ;

    if (hit.hit && hit.targetId) {
      const ped = this.peds.find((p) => p.id === hit.targetId);
      if (ped && ped.koTimer <= 0) {
        const isHeadshot = hit.hitZone === 'head';
        ped.hp = Math.max(0, ped.hp - hit.damage);
        ped.fleeing = true;
        ped.rig.triggerHitFlinch(isHeadshot ? -0.55 : -0.35);
        if (isShotgun) {
          ped.x += _v3.x * 0.9;
          ped.z += _v3.z * 0.9;
        }
        this.hitstopTimer = isHeadshot ? 0.048 : 0.024;
        this.wanted = addWantedHeat(this.wanted, ped.isPolice ? 65 : 30);

        this.hitFeedback = {
          zone: isHeadshot ? 'head' : 'body',
          damage: hit.damage,
          seq: ++this.hitSeq,
        };
        this.hitFeedbackTimer = isHeadshot ? 0.85 : 0.45;
        this.aimTargetHp = Math.round((ped.hp / ped.maxHp) * 100);

        if (isHeadshot) {
          this.sound.playChime('checkpoint');
        }

        const pCount = isHeadshot ? 14 : isShotgun ? 12 : 7;
        for (let i = 0; i < pCount; i++) {
          this.spawnParticle(
            endX,
            endY,
            endZ,
            (Math.random() - 0.5) * (isHeadshot ? 8 : 5),
            2 + Math.random() * (isHeadshot ? 5 : 3),
            (Math.random() - 0.5) * (isHeadshot ? 8 : 5),
            isHeadshot ? 0.28 : 0.2,
            isHeadshot ? 0.55 : 0.38,
            isHeadshot ? (i % 2 === 0 ? 0xef4444 : 0xfbbf24) : 0xf59e0b
          );
        }

        if (ped.hp <= 0) {
          ped.koTimer = 14;
          ped.knockdownProgress = 0.05;
          this.pCash += isHeadshot ? (ped.isPolice ? 750 : 300) : ped.isPolice ? 500 : 150;
          this.spawnLootDrop(ped.x, ped.y, ped.z, ped.isPolice);
          if (isHeadshot) {
            this.showBanner(`HEADSHOT · -${hit.damage}`, 'One-Tap Elimination', 'red', 1.6);
          }
        }
        this.emitHud();
      }
    } else {
      // Check if player shot a vehicle chassis!
      for (const v of this.vehicles) {
        if (v === this.activeVehicle || v.destroyed) continue;
        const toX = v.x - this.camera.position.x;
        const toY = v.y + 0.9 - this.camera.position.y;
        const toZ = v.z - this.camera.position.z;
        const proj = toX * _v3.x + toY * _v3.y + toZ * _v3.z;
        if (proj > 1 && proj < maxRange) {
          const rx = this.camera.position.x + _v3.x * proj;
          const ry = this.camera.position.y + _v3.y * proj;
          const rz = this.camera.position.z + _v3.z * proj;
          if (Math.hypot(v.x - rx, v.z - rz) < 2.2 && Math.abs(v.y + 0.9 - ry) < 1.35) {
            endX = rx;
            endY = ry;
            endZ = rz;
            const vDmg = isShotgun ? 34 : isCarbine ? 12 : 14;
            v.health = Math.max(0, v.health - vDmg);
            this.wanted = addWantedHeat(this.wanted, v.isPolice ? 55 : 22);
            for (let s = 0; s < 8; s++) {
              this.spawnParticle(
                rx,
                ry,
                rz,
                (Math.random() - 0.5) * 7,
                2 + Math.random() * 4,
                (Math.random() - 0.5) * 7,
                0.22,
                0.4,
                0xfbbf24
              );
            }
            if (v.health <= 0) {
              this.detonateVehicle(v);
              this.showBanner('VEHICLE DESTROYED', `${v.name.toUpperCase()} Detonated`, 'red', 2.2);
            }
            break;
          }
        }
      }
    }

    for (const ped of this.peds) {
      if (!ped.isPolice && Math.hypot(ped.x - this.px, ped.z - this.pz) < 40) {
        ped.fleeing = true;
      }
    }

    const posArr = this.tracerLine.geometry.attributes.position as THREE.BufferAttribute;
    posArr.setXYZ(0, startX, startY, startZ);
    posArr.setXYZ(1, endX, endY, endZ);
    posArr.needsUpdate = true;
    this.tracerLine.visible = true;
    this.tracerTimer = 0.065;
  }

  // --- PLAYER VEHICLE UPDATE ---

  private updatePlayerVehicle(dt: number) {
    const v = this.activeVehicle!;
    const keyThrottle =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const keySteer =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);

    const throttle = Math.abs(keyThrottle) > 0.01 ? keyThrottle : -this.virtualMoveY;
    const steerInput = Math.abs(keySteer) > 0.01 ? keySteer : this.virtualMoveX;
    const handbrake = this.keys.has('Space');
    const shiftHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    const prevX = v.x;
    const prevZ = v.z;
    const prevGear = v.gear;

    if (v.kind === 'helicopter') {
      const ascend = (this.keys.has('Space') ? 1 : 0) - (shiftHeld ? 1 : 0);
      v.rotorRpm = Math.min(1, v.rotorRpm + dt * 0.9);
      v.rpmRatio = 0.72 + Math.abs(throttle) * 0.22;

      v.heading -= steerInput * 1.45 * dt;
      const forwardX = Math.sin(v.heading);
      const forwardZ = Math.cos(v.heading);

      const targetVx = forwardX * throttle * v.maxSpeed * 0.78;
      const targetVz = forwardZ * throttle * v.maxSpeed * 0.78;
      const airDamp = 1 - Math.exp(-2.2 * dt);
      v.vx += (targetVx - v.vx) * airDamp;
      v.vz += (targetVz - v.vz) * airDamp;

      const targetVy = ascend * 18;
      v.vy += (targetVy - v.vy) * (1 - Math.exp(-3.4 * dt));

      v.x = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, v.x + v.vx * dt));
      v.z = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, v.z + v.vz * dt));
      const minY = Math.max(WATER_LEVEL + 0.8, groundHeightAt(v.x, v.z));
      v.y = Math.max(minY, Math.min(165, v.y + v.vy * dt));
      if (v.y <= minY + 0.05) {
        v.vy = Math.max(0, v.vy);
        v.vx *= Math.exp(-4 * dt);
        v.vz *= Math.exp(-4 * dt);
      }

      v.speed = Math.hypot(v.vx, v.vz);
      const targetPitch = throttle * 0.24;
      const targetRoll = -steerInput * 0.28;
      v.bodyPitch += (targetPitch - v.bodyPitch) * (1 - Math.exp(-5 * dt));
      v.bodyRoll += (targetRoll - v.bodyRoll) * (1 - Math.exp(-5 * dt));

      if (v.rig.mainRotor) v.rig.mainRotor.rotation.y += (8 + v.rotorRpm * 26) * dt;
      if (v.rig.tailRotor) v.rig.tailRotor.rotation.x += (12 + v.rotorRpm * 34) * dt;
    } else {
      const useNitro = shiftHeld && this.nitroRatio > 0.04 && throttle > 0;
      if (useNitro) {
        this.nitroRatio = Math.max(0, this.nitroRatio - 0.32 * dt);
      } else {
        this.nitroRatio = Math.min(1, this.nitroRatio + 0.14 * dt);
      }

      const kin = stepVehicleRigidDrive({
        vx: v.vx,
        vz: v.vz,
        heading: v.heading,
        angularVel: v.angularVel,
        steerAngle: v.steerAngle,
        throttle,
        steerInput,
        handbrake,
        nitro: useNitro,
        maxSpeed: v.maxSpeed,
        accel: v.accel,
        handling: v.handling,
        health: v.health,
        dt,
      });

      v.vx = kin.vx;
      v.vz = kin.vz;
      v.speed = kin.speed;
      v.heading = kin.heading;
      v.angularVel = kin.angularVel;
      v.steerAngle = kin.steerAngle;
      v.gear = kin.gear;
      v.rpmRatio = kin.rpmRatio;

      // Turbo Exhaust Backfire Pop & Flame on High-RPM Upshift!
      if (v.gear > prevGear && prevGear >= 1 && throttle > 0.65 && (v.kind === 'hypercar' || v.kind === 'muscle')) {
        this.sound.playBackfirePop();
        const backX = v.x - Math.sin(v.heading) * (v.halfL + 0.1);
        const backZ = v.z - Math.cos(v.heading) * (v.halfL + 0.1);
        for (let f = 0; f < 4; f++) {
          this.spawnParticle(
            backX + (Math.random() - 0.5) * 0.4,
            v.y + 0.42,
            backZ + (Math.random() - 0.5) * 0.4,
            -Math.sin(v.heading) * 6,
            0.3,
            -Math.cos(v.heading) * 6,
            0.36,
            0.16,
            f % 2 === 0 ? 0xf97316 : 0x38bdf8
          );
        }
      }

      v.x = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, v.x + v.vx * dt));
      v.z = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, v.z + v.vz * dt));

      const groundY = groundHeightAt(v.x, v.z);
      const prevGroundY = groundHeightAt(prevX, prevZ);
      const slopeVy = (groundY - prevGroundY) / Math.max(dt, 0.001);

      if (v.grounded) {
        if (groundY < v.y - 0.8 && slopeVy < -3 && Math.abs(v.speed) > 14) {
          v.grounded = false;
          v.vy = Math.max(8.5, Math.abs(v.speed) * 0.28);
          this.stuntAirTimer = 0.01;
          this.stuntStartX = v.x;
          this.stuntStartZ = v.z;
          this.sound.playChime('checkpoint');
        } else {
          v.y = groundY;
          v.vy = 0;
        }
      } else {
        v.vy -= 21 * dt;
        v.y += v.vy * dt;
        this.stuntAirTimer += dt;
        if (v.y <= groundY) {
          v.y = groundY;
          v.grounded = true;
          if (this.stuntAirTimer > 0.75) {
            const jumpDist = Math.round(Math.hypot(v.x - this.stuntStartX, v.z - this.stuntStartZ));
            if (jumpDist >= 16) {
              const bonus = jumpDist * 85;
              this.pCash += bonus;
              if (jumpDist > this.stats.bestStuntM) this.stats.bestStuntM = jumpDist;
              this.showBanner(`STUNT JUMP · ${jumpDist}M`, `+$${bonus.toLocaleString()} Airtime Bonus`, 'gold', 3.0);
              this.sound.playChime('mission');
              this.saveProgress();
            }
          }
          this.stuntAirTimer = 0;
          this.camTrauma = Math.min(1, this.camTrauma + Math.min(0.45, Math.abs(v.vy) * 0.025));
          v.vy = 0;
        }
      }

      const col = resolveCircleAABB(v.x, v.z, 2.15, this.layout.colliders, v.vx, v.vz, v.y);
      if (col.hit) {
        v.x = col.x;
        v.z = col.z;
        const vn = v.vx * col.normalX + v.vz * col.normalZ;
        if (vn < 0) {
          const tx = -col.normalZ;
          const tz = col.normalX;
          const vt = (v.vx * tx + v.vz * tz) * 0.78;
          const bouncedVn = -vn * 0.28;
          v.vx = col.normalX * bouncedVn + tx * vt;
          v.vz = col.normalZ * bouncedVn + tz * vt;
          v.speed = v.vx * Math.sin(v.heading) + v.vz * Math.cos(v.heading);
          v.angularVel = Math.max(-3.5, Math.min(3.5, v.angularVel + vt * 0.04));
        }
        if (col.impactSpeed > 5.5) {
          const dmg = Math.min(22, (col.impactSpeed - 4) * 0.52);
          v.health = Math.max(10, v.health - dmg);
          v.bodyPitch = Math.max(-0.18, Math.min(0.18, v.bodyPitch + Math.min(0.12, col.impactSpeed * 0.005)));
          this.camTrauma = Math.min(1, this.camTrauma + Math.min(0.7, col.impactSpeed * 0.022));
          this.hitstopTimer = col.impactSpeed > 18 ? 0.036 : 0;
          this.sound.playCrash(col.impactSpeed / 30);
          for (let i = 0; i < 12; i++) {
            this.spawnParticle(
              v.x - col.normalX * 1.6,
              v.y + 0.75,
              v.z - col.normalZ * 1.6,
              (Math.random() - 0.5) * 9 + col.normalX * 3,
              2.5 + Math.random() * 5,
              (Math.random() - 0.5) * 9 + col.normalZ * 3,
              0.24,
              0.48,
              i % 3 === 0 ? 0xf97316 : 0xfbbf24
            );
          }
        }
      }

      const suspAlpha = 1 - Math.exp(-8.5 * dt);
      v.bodyPitch += (kin.bodyPitch - v.bodyPitch) * suspAlpha;
      v.bodyRoll += (kin.bodyRoll - v.bodyRoll) * suspAlpha;
      v.wheelSpin += (v.speed / 0.38) * dt;

      for (const pivot of v.rig.frontSteerPivots) {
        pivot.rotation.y = -v.steerAngle;
      }
      for (const wheel of v.rig.wheels) {
        wheel.rotation.x = v.wheelSpin;
      }

      // Dynamic Brake Lights, White Reverse Backup Lights & Turn-Signal Blinkers!
      v.rig.brakeLightMat.emissiveIntensity =
        (throttle < -0.1 && v.speed > 0.5) || handbrake ? 3.0 : 0.45;
      v.rig.reverseLightMat.emissiveIntensity = v.speed < -0.45 ? 2.6 : 0.0;

      const blinkOn = Math.floor(this.elapsed * 3.6) % 2 === 0;
      if (v.rig.blinkerLeftMat) {
        v.rig.blinkerLeftMat.emissiveIntensity = steerInput < -0.35 && blinkOn ? 2.8 : 0.06;
      }
      if (v.rig.blinkerRightMat) {
        v.rig.blinkerRightMat.emissiveIntensity = steerInput > 0.35 && blinkOn ? 2.8 : 0.06;
      }

      // Persistent Asphalt Tire Skidmarks & Drift Smoke!
      const burnoutLaunch = throttle > 0.8 && Math.abs(v.speed) > 1 && Math.abs(v.speed) < 9 && handbrake;
      if ((kin.isDrifting || burnoutLaunch) && v.grounded) {
        this.skidEmitAccum += dt;
        if (this.skidEmitAccum >= 0.032) {
          this.skidEmitAccum = 0;
          this.addTireSkidmarks(v);
        }
        const backX = v.x - Math.sin(v.heading) * 2.1;
        const backZ = v.z - Math.cos(v.heading) * 2.1;
        this.spawnParticle(
          backX + (Math.random() - 0.5) * 1.2,
          v.y + 0.25,
          backZ + (Math.random() - 0.5) * 1.2,
          (Math.random() - 0.5) * 1.5,
          1.4 + Math.random() * 1.2,
          (Math.random() - 0.5) * 1.5,
          0.65,
          0.65,
          0xdbeafe
        );
      }
      if (useNitro) {
        const backX = v.x - Math.sin(v.heading) * 2.4;
        const backZ = v.z - Math.cos(v.heading) * 2.4;
        this.spawnParticle(
          backX,
          v.y + 0.45,
          backZ,
          -Math.sin(v.heading) * 7,
          0.4,
          -Math.cos(v.heading) * 7,
          0.42,
          0.22,
          0x38bdf8
        );
      }

      if (v.health < 55) {
        v.smokeTimer -= dt;
        if (v.smokeTimer <= 0) {
          v.smokeTimer = v.health < 28 ? 0.06 : 0.13;
          const hoodX = v.x + Math.sin(v.heading) * 1.65;
          const hoodZ = v.z + Math.cos(v.heading) * 1.65;
          this.spawnParticle(
            hoodX + (Math.random() - 0.5) * 0.55,
            v.y + 0.95,
            hoodZ + (Math.random() - 0.5) * 0.55,
            v.vx * 0.25 + (Math.random() - 0.5) * 1.1,
            2.4 + Math.random() * 1.4,
            v.vz * 0.25 + (Math.random() - 0.5) * 1.1,
            v.health < 28 ? 0.65 : 0.48,
            0.75,
            v.health < 28 ? 0x1e293b : 0x94a3b8
          );
        }
      }
    }

    v.rig.root.position.set(v.x, v.y, v.z);
    v.rig.root.rotation.y = v.heading;
    v.rig.bodyGroup.rotation.x = v.bodyPitch;
    v.rig.bodyGroup.rotation.z = v.bodyRoll;
    const groundAtV = groundHeightAt(v.x, v.z);
    v.rig.contactShadow.position.y = Math.max(0.03, groundAtV - v.y + 0.03);

    this.px = v.x;
    this.py = v.y;
    this.pz = v.z;
    this.pHeading = v.heading;

    const kmh = Math.round(Math.abs(v.speed) * 3.6);
    if (kmh > this.stats.topSpeedKmh) this.stats.topSpeedKmh = kmh;
    this.stats.distanceKm += Math.hypot(v.x - prevX, v.z - prevZ) / 1000;

    if (!this.mouseDragging && !this.pointerLocked && !this.mouseAimLocked && Math.abs(v.speed) > 3) {
      let yawDiff = v.heading - this.camYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      this.camYaw += yawDiff * (1 - Math.exp(-3.2 * dt));
    }
  }

  // --- 5-STAR POLICE DISPATCH, DYNAMIC REINFORCEMENTS, ROADBLOCKS & CHOPPER ---

  private updatePoliceDispatchWaves(dt: number) {
    const stars = this.wanted.stars;
    if (stars <= 0) {
      this.lastAnnouncedStars = 0;
      this.policeDispatchText = null;
      return;
    }

    // Announce Police Escalation Radio Dispatch!
    if (stars > this.lastAnnouncedStars) {
      this.lastAnnouncedStars = stars;
      this.sound.playPoliceRadioDispatch();
      if (stars === 1) {
        this.policeDispatchText = '10-31 CITATION · SC-PD PATROL UNITS RESPONDING';
      } else if (stars === 2) {
        this.policeDispatchText = '10-80 ACTIVE PURSUIT · INTERCEPTORS EN ROUTE';
      } else if (stars === 3) {
        this.policeDispatchText = 'CODE 3 TACTICAL · SWAT G-UNITS & ROADBLOCKS AUTHORIZED';
        this.showBanner('★★★ TACTICAL RESPONSE', 'Armored SWAT G-Units & Avenue Roadblocks Deployed', 'red', 3.0);
      } else if (stars === 4) {
        this.policeDispatchText = 'CODE RED · HEAVY SWAT CARBINE TEAMS DEPLOYED';
        this.showBanner('★★★★ SWAT STRIKE TEAMS', '150-HP Armored Carbine Operators Incoming', 'red', 3.0);
      } else if (stars >= 5) {
        this.policeDispatchText = 'CITYWIDE LOCKDOWN · SC-PD AIR ONE HELICOPTER INBOUND';
        this.showBanner('★★★★★ FULL LOCKDOWN', 'SC-PD Air One Searchlight Helicopter Deployed!', 'red', 3.4);
      }
    } else if (!this.wanted.spotted) {
      this.policeDispatchText = 'LOSING VISUAL · STAY OUT OF POLICE SEARCH CONES';
    }

    this.policeDispatchTimer -= dt;
    this.roadblockCooldown = Math.max(0, this.roadblockCooldown - dt);
    if (this.policeDispatchTimer > 0) return;
    this.policeDispatchTimer = 2.2;

    const focusX = this.activeVehicle ? this.activeVehicle.x : this.px;
    const focusZ = this.activeVehicle ? this.activeVehicle.z : this.pz;
    const focusH = this.activeVehicle ? this.activeVehicle.heading : this.pHeading;

    // Count active manned police cruisers within 180m
    const desiredCruisers = Math.min(4, 1 + stars);
    const desiredSwat = stars >= 4 ? 2 : stars >= 3 ? 1 : 0;

    let activeCruisers = 0;
    let activeSwat = 0;
    for (const v of this.vehicles) {
      if (v === this.activeVehicle || !v.isPolice) continue;
      const dist = Math.hypot(v.x - focusX, v.z - focusZ);
      if (v.hasDriver && !v.destroyed && dist < 185) {
        if (v.isSwat) activeSwat++;
        else activeCruisers++;
      }
    }

    // Recycle any abandoned, destroyed, or far-away police cruiser/SWAT unit onto a flanking avenue!
    for (const v of this.vehicles) {
      if (v === this.activeVehicle || !v.isPolice) continue;
      const needThis = v.isSwat ? activeSwat < desiredSwat : activeCruisers < desiredCruisers;
      if (!needThis) continue;

      const dist = Math.hypot(v.x - focusX, v.z - focusZ);
      if (!v.hasDriver || v.destroyed || dist > 195) {
        // Pick a road coordinate 115-155m ahead/flanking the suspect
        const aheadX = focusX + Math.sin(focusH) * 125 + (Math.random() - 0.5) * 60;
        const aheadZ = focusZ + Math.cos(focusH) * 125 + (Math.random() - 0.5) * 60;

        // Snap to nearest city avenue so reinforcements arrive realistically down the street!
        let snapX = NS_ROAD_COORDS.reduce((best, r) => (Math.abs(r - aheadX) < Math.abs(best - aheadX) ? r : best), 0);
        let snapZ = Math.max(-230, Math.min(255, aheadZ));
        if (Math.hypot(snapX - focusX, snapZ - focusZ) < 75) {
          snapZ = focusZ - Math.cos(focusH) * 125;
        }
        const clean = resolveCircleAABB(snapX, snapZ, 2.4, this.layout.colliders);

        v.x = clean.x;
        v.z = clean.z;
        v.y = groundHeightAt(v.x, v.z);
        v.vx = 0;
        v.vz = 0;
        v.speed = 0;
        v.angularVel = 0;
        v.stunTimer = 0;
        v.rig.paintMat.color.setHex(v.isSwat ? 0x111620 : 0x0f172a);
        v.rig.paintMat.roughness = v.isSwat ? 0.36 : 0.11;
        v.rig.paintMat.clearcoat = v.isSwat ? 0.45 : 1.0;

        // Deploy roadblock ahead of high-speed fugitive at 3+ stars!
        if (stars >= 3 && this.activeVehicle && Math.abs(this.activeVehicle.speed) > 15 && this.roadblockCooldown <= 0) {
          v.policeRole = 'roadblock';
          v.heading = focusH + Math.PI * 0.48; // Angled across the avenue!
          this.roadblockCooldown = 16;
        } else {
          v.policeRole = v.isSwat ? 'interceptor' : activeCruisers % 2 === 0 ? 'pursuer' : 'flanker';
          v.heading = Math.atan2(focusX - v.x, focusZ - v.z);
        }

        this.populatePoliceOccupants(v);
        if (v.isSwat) activeSwat++;
        else activeCruisers++;
      }
    }
  }

  private updatePoliceHelicopter(dt: number) {
    const heli = this.policeHeli;
    if (!heli) return;

    if (this.wanted.stars < 5 || this.gameState !== 'playing') {
      heli.rig.root.visible = false;
      return;
    }

    const focusX = this.activeVehicle ? this.activeVehicle.x : this.px;
    const focusY = this.activeVehicle ? this.activeVehicle.y : this.py;
    const focusZ = this.activeVehicle ? this.activeVehicle.z : this.pz;

    if (!heli.rig.root.visible) {
      heli.x = focusX - 95;
      heli.z = focusZ - 95;
      heli.y = focusY + 42;
      heli.rig.root.visible = true;
    }

    // Orbit smoothly 34m above suspect with sweeping searchlight cone!
    const orbitAngle = this.elapsed * 0.42;
    const desiredX = focusX + Math.cos(orbitAngle) * 24;
    const desiredZ = focusZ + Math.sin(orbitAngle) * 24;
    const desiredY = Math.max(focusY + 33, groundHeightAt(heli.x, heli.z) + 28);

    heli.x += (desiredX - heli.x) * (1 - Math.exp(-1.5 * dt));
    heli.z += (desiredZ - heli.z) * (1 - Math.exp(-1.5 * dt));
    heli.y += (desiredY - heli.y) * (1 - Math.exp(-2.0 * dt));
    heli.heading = Math.atan2(focusX - heli.x, focusZ - heli.z);

    if (heli.rig.mainRotor) heli.rig.mainRotor.rotation.y += 32 * dt;
    if (heli.rig.tailRotor) heli.rig.tailRotor.rotation.x += 40 * dt;

    const sirenFlash = Math.floor(this.elapsed * 10) % 2 === 0;
    if (heli.rig.sirenRedMat && heli.rig.sirenBlueMat) {
      heli.rig.sirenRedMat.emissiveIntensity = sirenFlash ? 3.8 : 0.2;
      heli.rig.sirenBlueMat.emissiveIntensity = !sirenFlash ? 3.8 : 0.2;
    }

    heli.rig.root.position.set(heli.x, heli.y, heli.z);
    heli.rig.root.rotation.y = heli.heading;
    heli.rig.bodyGroup.rotation.x = 0.12;
    heli.rig.contactShadow.visible = false;

    // Air One Marksman fires warning bursts every 2.8s if suspect is exposed in open street!
    heli.crashCooldown -= dt;
    if (heli.crashCooldown <= 0 && Math.hypot(heli.x - focusX, heli.z - focusZ) < 46) {
      heli.crashCooldown = 2.8;
      this.sound.playGunshot(true);
      this.damagePlayer(this.activeVehicle ? 5 : 8);
    }
  }

  // --- SMART SIGNAL-AWARE TRAFFIC AI & ARTICULATED PEDESTRIANS / SWAT ---

  private shouldTrafficStopForRedLight(v: VehicleEntity): boolean {
    if (this.wanted.stars >= 3 && Math.hypot(v.x - this.px, v.z - this.pz) < 45) {
      return false; // Panicked traffic ignores red lights during nearby gunfights!
    }
    const sig = this.world.getTrafficSignalState();
    const fwdX = Math.sin(v.heading);
    const fwdZ = Math.cos(v.heading);
    const isNS = Math.abs(fwdZ) >= Math.abs(fwdX);

    if (isNS && sig.nsGo) return false;
    if (!isNS && sig.ewGo) return false;

    // Check distance to upcoming intersection stop-bar (12m..20m ahead)
    if (isNS) {
      for (const rz of EW_ROAD_COORDS) {
        const ahead = (rz - v.z) * Math.sign(fwdZ);
        if (ahead > 12.5 && ahead < 20.5) return true;
      }
    } else {
      for (const rx of NS_ROAD_COORDS) {
        const ahead = (rx - v.x) * Math.sign(fwdX);
        if (ahead > 12.5 && ahead < 20.5) return true;
      }
    }
    return false;
  }

  private tryTrafficIntersectionTurn(v: VehicleEntity, dt: number) {
    if (v.aiTurnCooldown > 0) {
      v.aiTurnCooldown = Math.max(0, v.aiTurnCooldown - dt);
      return;
    }

    // Check if near an 88m grid intersection center
    let nearRx: number | null = null;
    let nearRz: number | null = null;
    for (const rx of NS_ROAD_COORDS) {
      if (rx === -352) continue;
      if (Math.abs(v.x - rx) < 6.2) {
        nearRx = rx;
        break;
      }
    }
    if (nearRx === null) return;
    for (const rz of EW_ROAD_COORDS) {
      if (Math.abs(v.z - rz) < 6.2) {
        nearRz = rz;
        break;
      }
    }
    if (nearRz === null) return;

    const atOuterEdge = Math.abs(nearRx) >= 264 || nearRz <= -176 || nearRz >= 264;
    const hash = Math.abs(Math.sin(v.x * 12.9 + v.z * 78.2 + this.elapsed));
    if (!atOuterEdge && hash > 0.34) {
      v.aiTurnCooldown = 3.5;
      return;
    }

    // Choose a clean 90-degree turn (+PI/2 or -PI/2) that stays inside city bounds!
    const turnSign: -1 | 1 = nearRx >= 264 || nearRz >= 264 ? -1 : nearRx <= -264 || nearRz <= -176 ? 1 : hash > 0.17 ? 1 : -1;
    const snappedBase = Math.round(v.heading / (Math.PI * 0.5)) * (Math.PI * 0.5);
    const nextH = snappedBase + turnSign * (Math.PI * 0.5);

    v.aiTargetHeading = nextH;
    v.aiTurnDir = turnSign;
    v.aiTurnCooldown = 5.2;
  }

  private updateTrafficAndPeds(dt: number) {
    const focusX = this.activeVehicle ? this.activeVehicle.x : this.px;
    const focusZ = this.activeVehicle ? this.activeVehicle.z : this.pz;

    const sirenFlash = Math.floor(this.elapsed * 9) % 2 === 0;
    const blinkFlash = Math.floor(this.elapsed * 3.6) % 2 === 0;
    const focusVx = this.activeVehicle ? this.activeVehicle.vx : this.pvx;
    const focusVz = this.activeVehicle ? this.activeVehicle.vz : this.pvz;
    const focusHeading = this.activeVehicle ? this.activeVehicle.heading : this.pHeading;

    for (const v of this.vehicles) {
      if (v.crashCooldown > 0) v.crashCooldown = Math.max(0, v.crashCooldown - dt);
      if (v.stunTimer > 0) v.stunTimer = Math.max(0, v.stunTimer - dt);

      if (v === this.activeVehicle) {
        this.playerRig.setSeatedPose(v.steerAngle);
        if (v.isPolice && v.rig.sirenRedMat && v.rig.sirenBlueMat) {
          const on = this.playerSirenActive || this.wanted.stars > 0;
          v.rig.sirenRedMat.emissiveIntensity = on && sirenFlash ? 3.5 : 0.25;
          v.rig.sirenBlueMat.emissiveIntensity = on && !sirenFlash ? 3.5 : 0.25;
        }
        continue;
      }

      if (v.kind === 'helicopter') {
        if (v.rig.mainRotor && v.rotorRpm > 0.01) {
          v.rotorRpm = Math.max(0, v.rotorRpm - dt * 0.25);
          v.rig.mainRotor.rotation.y += v.rotorRpm * 16 * dt;
        }
        continue;
      }

      if (v.destroyed) {
        if (!v.grounded) {
          v.vy -= 21 * dt;
          v.y += v.vy * dt;
          const gy = groundHeightAt(v.x, v.z);
          if (v.y <= gy) {
            v.y = gy;
            v.vy = 0;
            v.grounded = true;
          }
        }
        v.vx *= Math.exp(-3 * dt);
        v.vz *= Math.exp(-3 * dt);
        v.smokeTimer -= dt;
        if (v.smokeTimer <= 0) {
          v.smokeTimer = 0.11;
          this.spawnParticle(v.x, v.y + 1.0, v.z, (Math.random() - 0.5) * 0.9, 2.5, (Math.random() - 0.5) * 0.9, 0.7, 0.85, 0x111827);
        }
        continue;
      }

      if (v.health < 55) {
        v.smokeTimer -= dt;
        if (v.smokeTimer <= 0) {
          v.smokeTimer = v.health < 28 ? 0.08 : 0.16;
          const hoodX = v.x + Math.sin(v.heading) * 1.65;
          const hoodZ = v.z + Math.cos(v.heading) * 1.65;
          this.spawnParticle(
            hoodX + (Math.random() - 0.5) * 0.5,
            v.y + 0.95,
            hoodZ + (Math.random() - 0.5) * 0.5,
            v.vx * 0.2 + (Math.random() - 0.5) * 0.9,
            2.2 + Math.random() * 1.2,
            v.vz * 0.2 + (Math.random() - 0.5) * 0.9,
            v.health < 28 ? 0.6 : 0.44,
            0.7,
            v.health < 28 ? 0x1e293b : 0x94a3b8
          );
        }
      }

      const activePursuit = v.isPolice && v.hasDriver && this.wanted.stars > 0 && this.gameState === 'playing';
      if (v.isPolice && v.rig.sirenRedMat && v.rig.sirenBlueMat) {
        v.rig.sirenRedMat.emissiveIntensity = activePursuit && sirenFlash ? 3.6 : 0.25;
        v.rig.sirenBlueMat.emissiveIntensity = activePursuit && !sirenFlash ? 3.6 : 0.25;
      }
      if (v.driverRig) {
        v.driverRig.setSeatedPose(v.steerAngle);
      }

      // Free Rigid-Body Skid / Spinout Physics for struck AI cars
      const speedSq = v.vx * v.vx + v.vz * v.vz;
      if (v.stunTimer > 0 || (!v.isTraffic && !v.isPolice && (speedSq > 0.015 || Math.abs(v.angularVel) > 0.015))) {
        const kin = stepVehicleRigidDrive({
          vx: v.vx,
          vz: v.vz,
          heading: v.heading,
          angularVel: v.angularVel,
          steerAngle: v.steerAngle * 0.8,
          throttle: 0,
          steerInput: 0,
          handbrake: v.stunTimer > 0.15,
          nitro: false,
          maxSpeed: v.maxSpeed,
          accel: v.accel,
          handling: v.handling,
          dt,
        });
        v.vx = kin.vx;
        v.vz = kin.vz;
        v.speed = kin.speed;
        v.heading = kin.heading;
        v.angularVel = kin.angularVel;
        v.steerAngle = kin.steerAngle;

        v.x = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, v.x + v.vx * dt));
        v.z = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, v.z + v.vz * dt));

        const col = resolveCircleAABB(v.x, v.z, 2.15, this.layout.colliders, v.vx, v.vz, v.y);
        if (col.hit) {
          v.x = col.x;
          v.z = col.z;
          const vn = v.vx * col.normalX + v.vz * col.normalZ;
          if (vn < 0) {
            v.vx -= 1.28 * vn * col.normalX;
            v.vz -= 1.28 * vn * col.normalZ;
            v.vx *= 0.8;
            v.vz *= 0.8;
            v.speed = v.vx * Math.sin(v.heading) + v.vz * Math.cos(v.heading);
          }
        }

        v.y = groundHeightAt(v.x, v.z);
        v.bodyPitch += (kin.bodyPitch - v.bodyPitch) * (1 - Math.exp(-8 * dt));
        v.bodyRoll += (kin.bodyRoll - v.bodyRoll) * (1 - Math.exp(-8 * dt));
        v.wheelSpin += (v.speed / 0.38) * dt;
        for (const pivot of v.rig.frontSteerPivots) pivot.rotation.y = -v.steerAngle;
        for (const w of v.rig.wheels) w.rotation.x = v.wheelSpin;
        v.rig.brakeLightMat.emissiveIntensity = v.stunTimer > 0 ? 2.6 : 0.45;
        continue;
      }

      // Tactical Multi-Role Police Pursuit AI (Pursuer, Flanker, PIT Interceptor & Roadblock!)
      if (activePursuit) {
        const distToSuspect = Math.hypot(focusX - v.x, focusZ - v.z);
        if (v.policeRole === 'roadblock' && distToSuspect < 19) {
          v.policeRole = 'interceptor'; // Break out of roadblock once breached!
        }

        const cmd = computePolicePursuitSteering({
          px: v.x,
          pz: v.z,
          pHeading: v.heading,
          targetX: focusX,
          targetZ: focusZ,
          targetVx: focusVx,
          targetVz: focusVz,
          targetHeading: focusHeading,
          role: v.policeRole,
          wantedStars: this.wanted.stars,
          maxSpeed: v.maxSpeed,
          inVehicle: Boolean(this.activeVehicle),
        });

        let desiredHeading = cmd.desiredHeading;
        let targetSpd = cmd.targetSpeed;
        let braking = cmd.braking;

        const fwdX = Math.sin(v.heading);
        const fwdZ = Math.cos(v.heading);
        const rightX = Math.cos(v.heading);
        const rightZ = -Math.sin(v.heading);
        for (const other of this.vehicles) {
          if (other === v || other === this.activeVehicle || other.kind === 'helicopter') continue;
          const odx = other.x - v.x;
          const odz = other.z - v.z;
          const ahead = odx * fwdX + odz * fwdZ;
          const side = odx * rightX + odz * rightZ;
          if (ahead > 0 && ahead < 11.5 && Math.abs(side) < 3.1) {
            targetSpd = Math.min(targetSpd, Math.max(0, (ahead - 5.2) * 2.2));
            braking = braking || ahead < 8.5;
            desiredHeading += side >= 0 ? -0.45 : 0.45;
          }
        }

        let diff = desiredHeading - v.heading;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const steerInput = v.policeRole === 'roadblock' ? 0 : Math.max(-1, Math.min(1, -diff * 1.65));

        let throttle = 0;
        let policeHandbrake = false;
        if (braking && targetSpd <= 1.5 && v.speed <= 1.8) {
          throttle = 0;
          policeHandbrake = true;
        } else if (braking || v.speed > targetSpd + 1.8) {
          throttle = v.speed > 1.6 ? -1 : 0;
          policeHandbrake = braking;
        } else if (v.speed < targetSpd - 0.8) {
          throttle = Math.min(1, (targetSpd - v.speed) / 10);
        }

        const kin = stepVehicleRigidDrive({
          vx: v.vx,
          vz: v.vz,
          heading: v.heading,
          angularVel: v.angularVel,
          steerAngle: v.steerAngle,
          throttle,
          steerInput,
          handbrake: policeHandbrake,
          nitro: false,
          maxSpeed: Math.max(12, targetSpd),
          accel: v.accel * 0.94,
          handling: v.handling * 1.05,
          dt,
        });

        v.vx = kin.vx;
        v.vz = kin.vz;
        v.speed = kin.speed;
        v.heading = kin.heading;
        v.angularVel = kin.angularVel;
        v.steerAngle = kin.steerAngle;

        v.x = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, v.x + v.vx * dt));
        v.z = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, v.z + v.vz * dt));

        const col = resolveCircleAABB(v.x, v.z, 2.2, this.layout.colliders, v.vx, v.vz, v.y);
        if (col.hit) {
          v.x = col.x;
          v.z = col.z;
          const vn = v.vx * col.normalX + v.vz * col.normalZ;
          if (vn < 0) {
            v.vx -= 1.25 * vn * col.normalX;
            v.vz -= 1.25 * vn * col.normalZ;
            v.speed = v.vx * Math.sin(v.heading) + v.vz * Math.cos(v.heading);
          }
        }

        v.y = groundHeightAt(v.x, v.z);
        v.bodyPitch += (kin.bodyPitch - v.bodyPitch) * (1 - Math.exp(-8 * dt));
        v.bodyRoll += (kin.bodyRoll - v.bodyRoll) * (1 - Math.exp(-8 * dt));
        v.wheelSpin += (v.speed / 0.38) * dt;
        for (const pivot of v.rig.frontSteerPivots) pivot.rotation.y = -v.steerAngle;
        for (const w of v.rig.wheels) w.rotation.x = v.wheelSpin;
        v.rig.brakeLightMat.emissiveIntensity = braking || throttle < -0.15 ? 3.2 : 0.45;

        const suspectSpd = Math.hypot(focusVx, focusVz);
        if (
          shouldPoliceExitVehicle({
            wantedStars: this.wanted.stars,
            occupantsInCar: v.occupantsInCar,
            distToTarget: distToSuspect,
            cruiserSpeed: v.speed,
            targetSpeed: suspectSpd,
            targetInVehicle: Boolean(this.activeVehicle),
            cruiserHealth: v.health,
            cruiserStunTimer: v.stunTimer,
          })
        ) {
          this.deployPoliceOfficersFromCruiser(v);
        }
        continue;
      }

      // Ambient City Traffic + Peaceful 0-Star Police Cruiser Street Patrols!
      const isAmbientTraffic = v.isTraffic || (v.isPolice && v.hasDriver && this.wanted.stars === 0);
      if (!isAmbientTraffic) {
        v.bodyPitch *= Math.exp(-8 * dt);
        v.bodyRoll *= Math.exp(-8 * dt);
        v.rig.brakeLightMat.emissiveIntensity = 0.45;
        continue;
      }

      this.tryTrafficIntersectionTurn(v, dt);

      // Smoothly steer toward aiTargetHeading + lock cleanly into right-hand road lane!
      let hDiff = v.aiTargetHeading - v.heading;
      while (hDiff > Math.PI) hDiff -= Math.PI * 2;
      while (hDiff < -Math.PI) hDiff += Math.PI * 2;
      if (Math.abs(hDiff) > 0.01) {
        v.heading += hDiff * (1 - Math.exp(-4.2 * dt));
      } else {
        v.aiTurnDir = 0;
        // Gentle lane-keeping alignment onto right-hand lane (+4.4m right of centerline)
        const fwdX = Math.sin(v.heading);
        const fwdZ = Math.cos(v.heading);
        if (Math.abs(fwdZ) > 0.85) {
          const nearRoadX = NS_ROAD_COORDS.reduce((best, r) => (Math.abs(r - v.x) < Math.abs(best - v.x) ? r : best), 0);
          const idealX = fwdZ > 0 ? nearRoadX - 4.4 : nearRoadX + 4.4;
          v.x += (idealX - v.x) * (1 - Math.exp(-2.2 * dt));
        } else if (Math.abs(fwdX) > 0.85) {
          const nearRoadZ = EW_ROAD_COORDS.reduce((best, r) => (Math.abs(r - v.z) < Math.abs(best - v.z) ? r : best), 0);
          const idealZ = fwdX > 0 ? nearRoadZ + 4.4 : nearRoadZ - 4.4;
          v.z += (idealZ - v.z) * (1 - Math.exp(-2.2 * dt));
        }
      }

      if (v.rig.blinkerLeftMat) {
        v.rig.blinkerLeftMat.emissiveIntensity = v.aiTurnDir > 0 && blinkFlash ? 2.6 : 0.06;
      }
      if (v.rig.blinkerRightMat) {
        v.rig.blinkerRightMat.emissiveIntensity = v.aiTurnDir < 0 && blinkFlash ? 2.6 : 0.06;
      }

      const fwdX = Math.sin(v.heading);
      const fwdZ = Math.cos(v.heading);
      const rightX = Math.cos(v.heading);
      const rightZ = -Math.sin(v.heading);

      let blockedAhead = this.shouldTrafficStopForRedLight(v);
      const pDx = focusX - v.x;
      const pDz = focusZ - v.z;
      const pAhead = pDx * fwdX + pDz * fwdZ;
      const pSide = Math.abs(pDx * rightX + pDz * rightZ);
      if (pAhead > 0 && pAhead < 14 && pSide < 3.2) {
        blockedAhead = true;
      }
      if (!blockedAhead) {
        for (const other of this.vehicles) {
          if (other === v || other.kind === 'helicopter') continue;
          const odx = other.x - v.x;
          const odz = other.z - v.z;
          const ahead = odx * fwdX + odz * fwdZ;
          const side = Math.abs(odx * rightX + odz * rightZ);
          if (ahead > 0 && ahead < 13.5 && side < 2.7) {
            blockedAhead = true;
            break;
          }
        }
      }

      const prevSpd = v.speed;
      const targetSpd = blockedAhead ? 0 : Math.abs(hDiff) > 0.25 ? 8.5 : 13.2;
      const accelRate = blockedAhead ? 7.2 : 3.4;
      v.speed += (targetSpd - v.speed) * (1 - Math.exp(-accelRate * dt));
      v.angularVel *= Math.exp(-6 * dt);
      v.heading += v.angularVel * dt;
      v.vx = Math.sin(v.heading) * v.speed;
      v.vz = Math.cos(v.heading) * v.speed;

      v.x += v.vx * dt;
      v.z += v.vz * dt;

      if (v.x > 274 || v.x < -274 || v.z > 274 || v.z < -188) {
        v.heading += Math.PI;
        v.aiTargetHeading = v.heading;
        v.x = Math.max(-268, Math.min(268, v.x));
        v.z = Math.max(-182, Math.min(268, v.z));
      }

      const col = resolveCircleAABB(v.x, v.z, 2.15, this.layout.colliders, v.vx, v.vz, v.y);
      if (col.hit) {
        v.x = col.x;
        v.z = col.z;
        v.speed *= 0.25;
        v.heading += Math.PI * 0.5;
        v.aiTargetHeading = v.heading;
      }

      const longAccel = (v.speed - prevSpd) / Math.max(dt, 0.001);
      const targetPitch = Math.max(-0.07, Math.min(0.07, -longAccel * 0.0028));
      v.bodyPitch += (targetPitch - v.bodyPitch) * (1 - Math.exp(-8 * dt));
      v.bodyRoll *= Math.exp(-8 * dt);

      v.y = groundHeightAt(v.x, v.z);
      v.wheelSpin += (v.speed / 0.38) * dt;
      for (const w of v.rig.wheels) w.rotation.x = v.wheelSpin;
      v.rig.brakeLightMat.emissiveIntensity = blockedAhead ? 2.8 : 0.45;
    }

    // Update Articulated Pedestrians, Patrol Officers & SWAT Carbine Units!
    for (const ped of this.peds) {
      if (ped.koTimer > 0) {
        ped.koTimer -= dt;
        ped.knockdownProgress = Math.min(1, ped.knockdownProgress + dt * 3.8);
        if (ped.laserLine) ped.laserLine.visible = false;

        // Organic Ragdoll Knockdown Pose (zero wooden-plank root tipping!)
        const koPose = computeHumanoidPose({
          locomotion: 'knockdown',
          stridePhase: 0,
          speedNorm: 0,
          turnRate: 0,
          breathTime: this.elapsed,
          aiming: false,
          recoil: 0,
          meleeProgress: 0,
          rollProgress: 0,
          knockdownProgress: ped.knockdownProgress,
          landCompression: 0,
          verticalVelocity: 0,
        });
        ped.rig.applyPose(koPose, dt);
        ped.rig.root.position.set(ped.x, ped.y, ped.z);

        if (ped.koTimer <= 0) {
          ped.hp = ped.maxHp;
          ped.knockdownProgress = 0;
          ped.fleeing = false;
        }
        continue;
      }

      ped.rig.updateMuzzleFlash(dt);
      const distPlayer = Math.hypot(ped.x - focusX, ped.z - focusZ);

      if (ped.isPolice && this.wanted.stars >= 1 && this.gameState === 'playing') {
        const aimAngle = Math.atan2(focusX - ped.x, focusZ - ped.z);
        ped.heading = aimAngle;
        let moveSpd = 0;
        let strafeVal = 0;

        // At 1 Star when player is unarmed on foot, officer rushes in to Baton / Arrest!
        const arrestOnly = this.wanted.stars === 1 && !this.activeVehicle && this.pWeapon === 'unarmed';
        const engageRange = arrestOnly ? 3.5 : ped.isSwat ? 36 : 30;

        if (distPlayer > engageRange) {
          moveSpd = ped.isSwat ? 5.6 : 5.3;
          ped.x += Math.sin(aimAngle) * moveSpd * dt;
          ped.z += Math.cos(aimAngle) * moveSpd * dt;
          ped.telegraphTimer = 0;
          if (ped.laserLine) ped.laserLine.visible = false;
        } else if (!arrestOnly) {
          // Tactical SWAT / Officer lateral strafe-stepping while aiming & firing!
          if (ped.isSwat && distPlayer > 10) {
            moveSpd = 2.1;
            strafeVal = ped.strafeSign * 0.7;
            if (Math.floor(this.elapsed * 0.7) % 2 === 0) ped.strafeSign = 1;
            else ped.strafeSign = -1;
            ped.x += -Math.cos(aimAngle) * ped.strafeSign * moveSpd * dt;
            ped.z += Math.sin(aimAngle) * ped.strafeSign * moveSpd * dt;
          }

          ped.fireCooldown -= dt;
          if (ped.fireCooldown <= 0.46 && ped.fireCooldown > 0 && ped.laserLine) {
            ped.laserLine.visible = true;
            const arr = ped.laserLine.geometry.attributes.position as THREE.BufferAttribute;
            arr.setXYZ(0, ped.x, ped.y + 1.4, ped.z);
            arr.setXYZ(1, focusX, this.py + 1.15, focusZ);
            arr.needsUpdate = true;
          } else if (ped.fireCooldown <= 0) {
            if (ped.laserLine) ped.laserLine.visible = false;
            ped.fireCooldown = ped.isSwat
              ? Math.max(0.75, 1.45 - this.wanted.stars * 0.14)
              : Math.max(1.05, 2.05 - this.wanted.stars * 0.18);
            ped.rig.triggerMuzzleFlash();
            this.sound.playGunshot(ped.isSwat);
            if (distPlayer < 38) {
              this.damagePlayer(this.activeVehicle ? (ped.isSwat ? 6 : 4) : ped.isSwat ? 11 : 8);
            }
          }
        }

        const col = resolveCircleAABB(ped.x, ped.z, 0.5, this.layout.colliders);
        ped.x = col.x;
        ped.z = col.z;
        ped.y = groundHeightAt(ped.x, ped.z);
        ped.stridePhase += (Math.max(0.5, moveSpd) / 1.6) * Math.PI * 2 * dt;
        const pose = computeHumanoidPose({
          locomotion: moveSpd > 3 ? 'jog' : moveSpd > 0.4 ? 'walk' : 'idle',
          stridePhase: ped.stridePhase,
          speedNorm: moveSpd / 8,
          strafeNorm: strafeVal,
          turnRate: 0,
          breathTime: this.elapsed,
          aiming: !arrestOnly && (moveSpd < 3.2 || ped.isSwat),
          twoHandedWeapon: ped.isSwat,
          recoil: 0,
          meleeProgress: 0,
          rollProgress: 0,
          landCompression: 0,
          verticalVelocity: 0,
        });
        ped.rig.applyPose(pose, dt);
        ped.rig.root.position.set(ped.x, ped.y, ped.z);
        ped.rig.root.rotation.y = ped.heading;
        continue;
      }

      if (ped.laserLine) ped.laserLine.visible = false;

      if (ped.fleeing) {
        ped.heading = Math.atan2(ped.x - focusX, ped.z - focusZ);
        if (distPlayer > 68) ped.fleeing = false;
      }
      const spd = ped.fleeing ? 6.4 : ped.speed;
      ped.x += Math.sin(ped.heading) * spd * dt;
      ped.z += Math.cos(ped.heading) * spd * dt;

      if (Math.abs(ped.x) > 250 || Math.abs(ped.z) > 272) {
        ped.heading += Math.PI;
      }
      const col = resolveCircleAABB(ped.x, ped.z, 0.5, this.layout.colliders);
      if (col.hit) {
        ped.x = col.x;
        ped.z = col.z;
        ped.heading += Math.PI * 0.5;
      }
      ped.y = groundHeightAt(ped.x, ped.z);
      ped.stridePhase += (spd / 1.5) * Math.PI * 2 * dt;

      const pose = computeHumanoidPose({
        locomotion: ped.fleeing ? 'sprint' : 'walk',
        stridePhase: ped.stridePhase,
        speedNorm: ped.fleeing ? 0.85 : 0.28,
        turnRate: 0,
        breathTime: this.elapsed,
        aiming: false,
        recoil: 0,
        meleeProgress: 0,
        rollProgress: 0,
        landCompression: 0,
        verticalVelocity: 0,
      });
      ped.rig.applyPose(pose, dt);
      ped.rig.root.position.set(ped.x, ped.y, ped.z);
      ped.rig.root.rotation.y = ped.heading;
    }
  }

  private resolveAllVehicleCollisions(_dt: number) {
    const n = this.vehicles.length;

    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n; i++) {
        const a = this.vehicles[i];
        if (a.kind === 'helicopter') continue;

        for (let j = i + 1; j < n; j++) {
          const b = this.vehicles[j];
          if (b.kind === 'helicopter') continue;
          if (Math.abs(a.y - b.y) > 2.5) continue;

          const res = resolveVehicleOBBCollision(a, b);
          if (!res.hit) continue;

          a.x = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, a.x));
          a.z = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, a.z));
          b.x = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, b.x));
          b.z = Math.max(-WORLD_HALF, Math.min(WORLD_HALF, b.z));

          const colA = resolveCircleAABB(a.x, a.z, 2.05, this.layout.colliders, a.vx, a.vz, a.y);
          if (colA.hit) {
            a.x = colA.x;
            a.z = colA.z;
          }
          const colB = resolveCircleAABB(b.x, b.z, 2.05, this.layout.colliders, b.vx, b.vz, b.y);
          if (colB.hit) {
            b.x = colB.x;
            b.z = colB.z;
          }

          a.speed = a.vx * Math.sin(a.heading) + a.vz * Math.cos(a.heading);
          b.speed = b.vx * Math.sin(b.heading) + b.vz * Math.cos(b.heading);

          if (pass === 0 && res.impactSpeed > 2.2) {
            const stunDur = Math.min(1.15, 0.28 + res.impactSpeed * 0.038);
            if (a !== this.activeVehicle) a.stunTimer = Math.max(a.stunTimer, stunDur);
            if (b !== this.activeVehicle) b.stunTimer = Math.max(b.stunTimer, stunDur);

            if (res.damageA > 0) a.health = Math.max(8, a.health - res.damageA);
            if (res.damageB > 0) b.health = Math.max(8, b.health - res.damageB);

            const joltMag = Math.min(0.14, res.impactSpeed * 0.0055);
            const aFwdDot = Math.sin(a.heading) * res.normalX + Math.cos(a.heading) * res.normalZ;
            const aRightDot = Math.cos(a.heading) * res.normalX - Math.sin(a.heading) * res.normalZ;
            a.bodyPitch = Math.max(-0.2, Math.min(0.2, a.bodyPitch - aFwdDot * joltMag));
            a.bodyRoll = Math.max(-0.24, Math.min(0.24, a.bodyRoll + aRightDot * joltMag * 1.4));

            const bFwdDot = Math.sin(b.heading) * -res.normalX + Math.cos(b.heading) * -res.normalZ;
            const bRightDot = Math.cos(b.heading) * -res.normalX - Math.sin(b.heading) * -res.normalZ;
            b.bodyPitch = Math.max(-0.2, Math.min(0.2, b.bodyPitch - bFwdDot * joltMag));
            b.bodyRoll = Math.max(-0.24, Math.min(0.24, b.bodyRoll + bRightDot * joltMag * 1.4));

            const sparkCount = Math.min(18, Math.max(6, Math.round(res.impactSpeed * 0.75)));
            const cy = Math.max(a.y, b.y) + 0.68;
            for (let s = 0; s < sparkCount; s++) {
              const isDebris = s % 4 === 0;
              this.spawnParticle(
                res.contactX + (Math.random() - 0.5) * 0.45,
                cy + Math.random() * 0.35,
                res.contactZ + (Math.random() - 0.5) * 0.45,
                (Math.random() - 0.5) * 11 + res.normalX * (Math.random() - 0.5) * 5,
                2.5 + Math.random() * 5.5,
                (Math.random() - 0.5) * 11 + res.normalZ * (Math.random() - 0.5) * 5,
                isDebris ? 0.34 : 0.2,
                isDebris ? 0.65 : 0.42,
                isDebris ? 0x334155 : s % 2 === 0 ? 0xfbbf24 : 0xf97316
              );
            }

            const playerInvolved = a === this.activeVehicle || b === this.activeVehicle;
            if (playerInvolved) {
              const other = a === this.activeVehicle ? b : a;
              if (a.crashCooldown <= 0 || b.crashCooldown <= 0) {
                this.sound.playCrash(Math.min(1, res.impactSpeed / 26));
                this.camTrauma = Math.min(1, this.camTrauma + Math.min(0.68, res.impactSpeed * 0.025));
                if (res.impactSpeed > 14) {
                  this.hitstopTimer = 0.036;
                }
                if (res.impactSpeed > 6.5) {
                  this.wanted = addWantedHeat(this.wanted, other.isPolice ? 65 : 18);
                }
                a.crashCooldown = 0.52;
                b.crashCooldown = 0.52;
              }
            }
          }
        }
      }
    }

    // Ground Vehicle OBB vs On-Foot Player & Pedestrians
    for (let i = 0; i < n; i++) {
      const v = this.vehicles[i];
      if (v.kind === 'helicopter') continue;

      const sinH = Math.sin(v.heading);
      const cosH = Math.cos(v.heading);
      const vSpeedMag = Math.hypot(v.vx, v.vz);
      const exW = v.halfW + 0.55;
      const exL = v.halfL + 0.55;

      // Skip bumper push while player is vaulting cleanly over the car hood!
      if (!this.activeVehicle && this.pVaultTimer <= 0 && Math.abs(this.py - v.y) < 1.85) {
        const dx = this.px - v.x;
        const dz = this.pz - v.z;
        const localFwd = dx * sinH + dz * cosH;
        const localRight = dx * cosH - dz * sinH;
        if (Math.abs(localFwd) < exL && Math.abs(localRight) < exW) {
          const penFwd = exL - Math.abs(localFwd);
          const penRight = exW - Math.abs(localRight);
          let pushX = 0;
          let pushZ = 0;
          if (penRight < penFwd) {
            const sgn = localRight >= 0 ? 1 : -1;
            pushX = cosH * sgn * (penRight + 0.05);
            pushZ = -sinH * sgn * (penRight + 0.05);
          } else {
            const sgn = localFwd >= 0 ? 1 : -1;
            pushX = sinH * sgn * (penFwd + 0.05);
            pushZ = cosH * sgn * (penFwd + 0.05);
          }
          this.px += pushX;
          this.pz += pushZ;
          this.playerRig.root.position.set(this.px, this.py, this.pz);

          if (vSpeedMag > 4.5 && v.crashCooldown <= 0) {
            this.pvx += v.vx * 0.6 + pushX * 8;
            this.pvz += v.vz * 0.6 + pushZ * 8;
            this.pvy = Math.max(this.pvy, 3.2);
            this.damagePlayer(Math.min(22, Math.round(vSpeedMag * 1.1)));
            v.crashCooldown = 0.85;
          }
        }
      }

      if (vSpeedMag > 1.5) {
        for (const ped of this.peds) {
          if (ped.koTimer > 0) continue;
          const dx = ped.x - v.x;
          const dz = ped.z - v.z;
          const localFwd = dx * sinH + dz * cosH;
          const localRight = dx * cosH - dz * sinH;
          if (Math.abs(localFwd) < exL && Math.abs(localRight) < exW) {
            const penFwd = exL - Math.abs(localFwd);
            const penRight = exW - Math.abs(localRight);
            if (penRight < penFwd) {
              const sgn = localRight >= 0 ? 1 : -1;
              ped.x += cosH * sgn * (penRight + 0.25);
              ped.z += -sinH * sgn * (penRight + 0.25);
            } else {
              const sgn = localFwd >= 0 ? 1 : -1;
              ped.x += sinH * sgn * (penFwd + 0.25);
              ped.z += cosH * sgn * (penFwd + 0.25);
            }
            ped.rig.root.position.set(ped.x, ped.y, ped.z);
            if (vSpeedMag > 6.2) {
              ped.hp = 0;
              ped.koTimer = 14;
              ped.knockdownProgress = 0.1;
              ped.fleeing = true;
              if (v === this.activeVehicle) {
                this.sound.playCrash(0.45);
                this.wanted = addWantedHeat(this.wanted, ped.isPolice ? 85 : 35);
                this.spawnLootDrop(ped.x, ped.y, ped.z, ped.isPolice);
              }
            } else {
              ped.fleeing = true;
            }
          }
        }
      }
    }

    for (let i = 0; i < n; i++) {
      const v = this.vehicles[i];
      if (v.kind === 'helicopter') continue;
      const damageSag = v.health < 45 ? (45 - v.health) * 0.0012 : 0;
      v.rig.root.position.set(v.x, v.y, v.z);
      v.rig.root.rotation.y = v.heading;
      v.rig.bodyGroup.rotation.x = v.bodyPitch + damageSag;
      v.rig.bodyGroup.rotation.z = v.bodyRoll + damageSag * 0.65;
      const groundAtV = groundHeightAt(v.x, v.z);
      v.rig.contactShadow.position.y = Math.max(0.03, groundAtV - v.y + 0.03);

      if (v === this.activeVehicle) {
        this.px = v.x;
        this.py = v.y;
        this.pz = v.z;
        this.pHeading = v.heading;
      }
    }
  }

  private damagePlayer(amount: number) {
    if (this.gameState !== 'playing') return;
    this.camTrauma = Math.min(1, this.camTrauma + 0.35);
    this.playerRig.triggerHitFlinch(-0.28);
    this.sound.playCrash(0.5);
    if (this.pArmor > 0) {
      const absorbed = Math.min(this.pArmor, amount * 0.7);
      this.pArmor = Math.max(0, this.pArmor - absorbed);
      this.pHealth = Math.max(0, this.pHealth - (amount - absorbed));
    } else {
      this.pHealth = Math.max(0, this.pHealth - amount);
    }

    if (this.pHealth <= 0) {
      this.gameState = 'gameover';
      document.body.dataset.state = 'gameover';
      this.mouseAimLocked = false;
      this.renderer.domElement.style.cursor = 'default';
      document.exitPointerLock?.();
      this.keys.clear();
      this.saveProgress();
      this.emitHud();
    }
  }

  private updateWantedAndBusted(dt: number) {
    let minPoliceDist = 999;
    let closeArrestOfficer = false;
    const focusX = this.activeVehicle ? this.activeVehicle.x : this.px;
    const focusZ = this.activeVehicle ? this.activeVehicle.z : this.pz;
    const playerSpd = this.activeVehicle
      ? Math.abs(this.activeVehicle.speed)
      : Math.hypot(this.pvx, this.pvz);

    for (const v of this.vehicles) {
      if (v.isPolice && v.hasDriver && !v.destroyed && v !== this.activeVehicle) {
        const d = Math.hypot(v.x - focusX, v.z - focusZ);
        if (d < minPoliceDist) minPoliceDist = d;
        if (d < 6.4 && Math.abs(v.speed) < 3.5) closeArrestOfficer = true;
      }
    }
    for (const p of this.peds) {
      if (p.isPolice && p.koTimer <= 0) {
        const d = Math.hypot(p.x - focusX, p.z - focusZ);
        if (d < minPoliceDist) minPoliceDist = d;
        if (d < 4.4) closeArrestOfficer = true;
      }
    }
    if (this.policeHeli && this.policeHeli.rig.root.visible) {
      const hd = Math.hypot(this.policeHeli.x - focusX, this.policeHeli.z - focusZ);
      if (hd < minPoliceDist) minPoliceDist = hd;
    }

    if (this.wanted.stars > this.stats.maxWanted) {
      this.stats.maxWanted = this.wanted.stars;
    }

    // GTA "BUSTED" Arrest Mechanic when pinned/cornered at low speed by SC-PD!
    if (
      this.wanted.stars > 0 &&
      closeArrestOfficer &&
      playerSpd < 2.2 &&
      this.activeVehicle?.kind !== 'helicopter' &&
      this.pRollTimer <= 0 &&
      this.pSlideTimer <= 0
    ) {
      this.bustedProgress = Math.min(1, this.bustedProgress + dt * 0.36);
      if (this.bustedProgress >= 1) {
        this.pCash = Math.max(0, this.pCash - 1000);
        this.saveProgress();
        this.respawnPlayer(true);
        return;
      }
    } else {
      this.bustedProgress = Math.max(0, this.bustedProgress - dt * 0.85);
    }

    // Stealth crouch in alleys shrinks police spotting radius by 38%!
    const stealthMult = !this.activeVehicle && this.pCrouching ? 0.62 : 1.0;
    const res = stepWantedSystem(this.wanted, minPoliceDist, dt, stealthMult);
    this.wanted = res.next;
    if (res.escaped) {
      this.pCash += 3500;
      this.lastAnnouncedStars = 0;
      this.policeDispatchText = null;
      if (this.policeHeli) this.policeHeli.rig.root.visible = false;
      this.showBanner('PURSUIT EVADED', '+$3,500 Clean Getaway Bonus', 'cyan', 3.0);
      this.sound.playChime('mission');
      this.saveProgress();
    }
  }

  private updateMissions(dt: number) {
    if (!this.activeMission) {
      this.world.beaconGroup.visible = false;
      return;
    }
    const cp = this.activeMission.checkpoints[this.checkpointIndex];
    if (!cp) return;

    const gy = Math.max(groundHeightAt(cp.x, cp.z), cp.y);
    this.world.beaconGroup.visible = true;
    this.world.beaconGroup.position.set(cp.x, gy, cp.z);
    this.world.beaconRing.rotation.z += dt * 1.8;

    const fx = this.activeVehicle ? this.activeVehicle.x : this.px;
    const fy = this.activeVehicle ? this.activeVehicle.y : this.py;
    const fz = this.activeVehicle ? this.activeVehicle.z : this.pz;

    const dist = Math.hypot(fx - cp.x, fz - cp.z);
    const vertOk = cp.y > 10 ? Math.abs(fy - cp.y) < 18 : true;

    if (dist < cp.radius && vertOk) {
      this.checkpointIndex++;
      if (this.checkpointIndex >= this.activeMission.checkpoints.length) {
        const reward = this.activeMission.reward;
        this.pCash += reward;
        this.stats.missionsCleared++;
        this.showBanner(
          'MISSION PASSED',
          `${this.activeMission.title} · +$${reward.toLocaleString()}`,
          'gold',
          4.2
        );
        this.sound.playChime('mission');
        this.saveProgress();

        this.activeMissionIndex = (this.activeMissionIndex + 1) % MISSIONS.length;
        this.activeMission = MISSIONS[this.activeMissionIndex];
        this.checkpointIndex = 0;
      } else {
        this.sound.playChime('checkpoint');
        this.showBanner(
          `CHECKPOINT ${this.checkpointIndex}/${this.activeMission.checkpoints.length}`,
          'Follow the golden GPS beacon',
          'gold',
          1.8
        );
      }
    }
  }

  private updateCamera(dt: number) {
    const inCar = Boolean(this.activeVehicle);
    const isHeli = this.activeVehicle?.kind === 'helicopter';
    const speed = this.activeVehicle ? Math.abs(this.activeVehicle.speed) : Math.hypot(this.pvx, this.pvz);

    const crouchDrop = !inCar && (this.pCrouching || this.pSlideTimer > 0) ? -0.34 : 0;
    const tx = inCar ? this.activeVehicle!.x : this.px;
    const ty = inCar ? this.activeVehicle!.y + (isHeli ? 2.6 : 1.55) : this.py + 1.52 + crouchDrop;
    const tz = inCar ? this.activeVehicle!.z : this.pz;

    const sprintFov = !inCar && speed > 7.5 ? 4.5 : 0;
    const targetFov = inCar ? 60 + Math.min(18, speed * 0.28) : this.rightMouseDown ? 46 : 60 + sprintFov;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-7 * dt));
      this.camera.updateProjectionMatrix();
    }

    let dist = inCar ? (isHeli ? 14.5 : 8.2) : this.rightMouseDown ? 2.95 : 5.1;
    let heightOff = inCar ? (isHeli ? 5.2 : 2.9) : 1.22;
    if (this.cameraMode === 'cinematic') {
      dist *= 1.45;
      heightOff *= 1.35;
    } else if (this.cameraMode === 'hood' && inCar) {
      dist = 0.2;
      heightOff = isHeli ? 1.8 : 1.35;
    }

    const cosP = Math.cos(this.camPitch);
    const sinP = Math.sin(this.camPitch);
    let desiredX = tx - Math.sin(this.camYaw) * dist * cosP;
    let desiredZ = tz - Math.cos(this.camYaw) * dist * cosP;
    let desiredY = ty + heightOff + dist * sinP;

    if (!inCar && (this.rightMouseDown || this.mouseAimLocked)) {
      const shoulder = this.rightMouseDown ? 0.68 : 0.44;
      desiredX += Math.cos(this.camYaw) * shoulder;
      desiredZ -= Math.sin(this.camYaw) * shoulder;
    }

    const groundUnderCam = groundHeightAt(desiredX, desiredZ);
    desiredY = Math.max(groundUnderCam + 0.9, desiredY);

    const k = this.cameraMode === 'hood' && inCar ? 28 : this.mouseAimLocked ? 18 : 11;
    const alpha = 1 - Math.exp(-k * dt);
    this.camPos.x += (desiredX - this.camPos.x) * alpha;
    this.camPos.y += (desiredY - this.camPos.y) * alpha;
    this.camPos.z += (desiredZ - this.camPos.z) * alpha;

    const lookForward = this.cameraMode === 'hood' && inCar ? 18 : !inCar ? 12 : 2.5;
    const lookX = tx + Math.sin(this.camYaw) * lookForward;
    const lookZ = tz + Math.cos(this.camYaw) * lookForward;
    const pitchTilt = !inCar ? -Math.sin(this.camPitch) * 6.5 : 0;
    const lookY = ty + (inCar ? 0.3 : 0.1 + pitchTilt);

    const lookAlpha = 1 - Math.exp(-(this.mouseAimLocked ? 22 : 14) * dt);
    this.camLook.x += (lookX - this.camLook.x) * lookAlpha;
    this.camLook.y += (lookY - this.camLook.y) * lookAlpha;
    this.camLook.z += (lookZ - this.camLook.z) * lookAlpha;

    this.camTrauma = Math.max(0, this.camTrauma - dt * 1.9);
    const shake = this.camTrauma * this.camTrauma;
    const shakeX = (Math.random() - 0.5) * 0.85 * shake;
    const shakeY = (Math.random() - 0.5) * 0.85 * shake;

    this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);
    this.camera.lookAt(this.camLook);
  }

  private emitHud() {
    const focusX = this.activeVehicle ? this.activeVehicle.x : this.px;
    const focusZ = this.activeVehicle ? this.activeVehicle.z : this.pz;
    const district = getDistrictAt(focusX, focusZ);

    const totalM = Math.floor(this.worldClockMinutes);
    const hh = String(Math.floor(totalM / 60) % 24).padStart(2, '0');
    const mm = String(totalM % 60).padStart(2, '0');

    let interactPrompt: string | null = null;
    if (!this.activeVehicle) {
      const near = this.findNearestVehicle(8.2);
      if (near) {
        interactPrompt = near.kind === 'helicopter' ? `[E] Fly ${near.name}` : `[E] Drive ${near.name}`;
      }
    }

    let customsPrompt: string | null = null;
    const nearCustoms = this.findNearestCustomsGarage(11.5);
    if (nearCustoms) {
      customsPrompt = `[B] ${nearCustoms.name} · Repair & Respray ($500)`;
    }

    const blips: MinimapBlip[] = [];
    for (const v of this.vehicles) {
      if (v === this.activeVehicle || v.destroyed) continue;
      blips.push({
        x: v.x,
        z: v.z,
        kind: v.policeRole === 'roadblock' && this.wanted.stars > 0
          ? 'roadblock'
          : v.isSwat
          ? 'swat'
          : v.isPolice
          ? 'police'
          : v.kind === 'helicopter'
          ? 'helicopter'
          : 'vehicle',
        heading: v.heading,
        visionCone: v.isPolice && v.hasDriver && this.wanted.stars > 0,
      });
    }
    if (this.policeHeli && this.policeHeli.rig.root.visible) {
      blips.push({
        x: this.policeHeli.x,
        z: this.policeHeli.z,
        kind: 'police_heli',
        heading: this.policeHeli.heading,
        visionCone: true,
      });
    }
    for (const p of this.peds) {
      if (p.isPolice && p.koTimer <= 0 && this.wanted.stars > 0) {
        blips.push({
          x: p.x,
          z: p.z,
          kind: p.isSwat ? 'swat' : 'police',
          heading: p.heading,
          visionCone: true,
        });
      }
    }
    for (const cg of CUSTOMS_GARAGES) {
      blips.push({ x: cg.x, z: cg.z, kind: 'customs' });
    }
    for (const r of STUNT_RAMPS) {
      blips.push({ x: r.x, z: r.z, kind: 'ramp' });
    }
    let missionDistanceM: number | null = null;
    if (this.activeMission && this.activeMission.checkpoints[this.checkpointIndex]) {
      const cp = this.activeMission.checkpoints[this.checkpointIndex];
      blips.push({ x: cp.x, z: cp.z, kind: 'mission' });
      missionDistanceM = Math.round(Math.hypot(cp.x - focusX, cp.z - focusZ));
    }

    const speedKmh = this.activeVehicle ? Math.round(Math.abs(this.activeVehicle.speed) * 3.6) : 0;
    const gear = !this.activeVehicle
      ? 'N'
      : this.activeVehicle.kind === 'helicopter'
      ? 'AIR'
      : this.activeVehicle.gear < 0
      ? 'R'
      : String(this.activeVehicle.gear);

    this.onHudUpdate({
      gameState: this.gameState,
      timeOfDay: this.timeOfDay,
      clockText: `${hh}:${mm}`,
      district: district.name,
      health: Math.round(this.pHealth),
      maxHealth: this.pMaxHealth,
      armor: Math.round(this.pArmor),
      stamina: Math.round(this.pStamina),
      cash: Math.round(this.pCash),
      wantedStars: this.wanted.stars,
      wantedFlashing: this.wanted.stars > 0 && (this.wanted.spotted || Math.floor(this.elapsed * 4) % 2 === 0),
      wantedCooldownRatio: this.wanted.stars > 0 ? Math.min(1, this.wanted.cooldownTimer / 22) : 0,
      policeEvading: this.wanted.stars > 0 && !this.wanted.spotted,
      policeDispatchText: this.policeDispatchText,
      bustedProgress: Number(this.bustedProgress.toFixed(2)),
      weapon: this.pWeapon,
      ammo: this.pAmmo[this.pWeapon],
      maxAmmo: this.pMaxAmmo[this.pWeapon],
      crouching: this.pCrouching,
      locomotion: this.pLocomotion,
      inVehicle: Boolean(this.activeVehicle),
      vehicleName: this.activeVehicle ? this.activeVehicle.name : '',
      vehicleKind: this.activeVehicle ? this.activeVehicle.kind : null,
      speedKmh,
      rpmRatio: this.activeVehicle ? Number(this.activeVehicle.rpmRatio.toFixed(2)) : 0,
      altitudeM: Math.max(0, Math.round(this.py)),
      gear,
      nitroRatio: this.nitroRatio,
      vehicleHealth: this.activeVehicle ? Math.round(this.activeVehicle.health) : 100,
      sirenActive: Boolean(this.activeVehicle?.isPolice && (this.playerSirenActive || this.wanted.stars > 0)),
      headlightsHigh: this.headlightsHigh,
      interactPrompt,
      customsPrompt,
      missionTitle: this.activeMission ? this.activeMission.title : null,
      missionObjective: this.activeMission
        ? `${this.activeMission.objective} (${this.checkpointIndex + 1}/${this.activeMission.checkpoints.length})`
        : null,
      missionDistanceM,
      bannerText: this.bannerText,
      bannerSubtext: this.bannerSubtext,
      bannerTone: this.bannerTone,
      muted: this.sound.isMuted(),
      radioStation: this.sound.getRadioStation(),
      cameraMode: this.cameraMode,
      mouseAimLocked: this.mouseAimLocked,
      mouseSensitivity: this.mouseSensitivity,
      aimTargetZone: this.aimTargetZone,
      aimTargetHp: this.aimTargetHp,
      hitFeedback: this.hitFeedback ? { ...this.hitFeedback } : null,
      graphics: { ...this.graphics },
      playerX: focusX,
      playerZ: focusZ,
      playerHeading: this.camYaw,
      blips,
      stats: { ...this.stats },
    });
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDownBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenuBound);
    document.removeEventListener('pointerlockchange', this.onPointerLockChangeBound);
    window.removeEventListener('blur', this.onBlurBound);
    window.removeEventListener('resize', this.onResizeBound);

    if (this.envTexture) this.envTexture.dispose();
    if (this.composer) this.composer.dispose();
    this.sound.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
