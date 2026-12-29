import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  GameState,
  GraphicsSettings,
  HudSnapshot,
  LocomotionState,
  MinimapBlip,
  MissionDef,
  TimeOfDay,
  VehicleKind,
  WeaponId,
} from './types';
import { MotionBlurSpeedShader, buildHDRIEnvironment } from './shaders';
import {
  DISTRICTS,
  MISSIONS,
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
  stepVehicleRigidDrive,
  stepWantedSystem,
} from './physics';
import { createProceduralTextures } from './textures';
import { HumanoidRig, createHumanoidRig } from './humanoidRig';
import { VehicleRig, createVehicleRig } from './vehicleModels';
import { buildOpenWorld } from './worldBuilder';
import { SoundEngine } from './audio';

interface VehicleEntity {
  id: string;
  name: string;
  kind: VehicleKind;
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
  halfW: number;
  halfL: number;
  mass: number;
  maxSpeed: number;
  accel: number;
  handling: number;
  health: number;
  isTraffic: boolean;
  isPolice: boolean;
  hasDriver: boolean;
  occupantsInCar: number;
  driverRig: HumanoidRig | null;
  passengerRig: HumanoidRig | null;
  policeRole: 'pursuer' | 'flanker';
  aiTargetHeading: number;
  aiTurnCooldown: number;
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
  fleeing: boolean;
  hp: number;
  koTimer: number;
  telegraphTimer: number;
  fireCooldown: number;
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

const STORAGE_KEY = 'gta7_solaris_save_v1';

// Pre-allocated scratch math helpers (zero GC inside render loop!)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _col = new THREE.Color();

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
  private worldClockMinutes = 17 * 60 + 20; // 17:20 Golden Hour start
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

  // Player state
  private playerRig: HumanoidRig;
  private px = PLAYER_SPAWN.x;
  private py = 0;
  private pz = PLAYER_SPAWN.z;
  private pvx = 0;
  private pvy = 0;
  private pvz = 0;
  private pHeading = PLAYER_SPAWN.heading;
  private pGrounded = true;
  private pCoyoteTimer = 0;
  private pJumpBuffer = 0;
  private pStridePhase = 0;
  private pLastFootStep = 0;
  private pLandCompression = 0;
  private pRollTimer = 0;
  private pMeleeTimer = 0;
  private pRecoil = 0;
  private pFireCooldown = 0;
  private pHealth = 100;
  private pMaxHealth = 100;
  private pArmor = 100;
  private pStamina = 100;
  private pCash = 12500;
  private pWeapon: WeaponId = 'pistol';
  private pAmmo: Record<WeaponId, number> = { unarmed: 0, pistol: 84, carbine: 180 };
  private pMaxAmmo: Record<WeaponId, number> = { unarmed: 0, pistol: 120, carbine: 240 };

  // Vehicle / Stunt state
  private activeVehicle: VehicleEntity | null = null;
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

  // Wanted & Missions
  private wanted: WantedState = { stars: 0, heat: 0, cooldownTimer: 0, spotted: false };
  private activeMissionIndex = 0;
  private activeMission: MissionDef | null = MISSIONS[0];
  private checkpointIndex = 0;
  private bannerText: string | null = null;
  private bannerSubtext: string | null = null;
  private bannerTone: 'gold' | 'red' | 'cyan' = 'gold';
  private bannerTimer = 0;

  // Run stats (persisted bests in localStorage)
  private stats = {
    topSpeedKmh: 0,
    distanceKm: 0,
    missionsCleared: 0,
    bestStuntM: 0,
    maxWanted: 0,
  };

  // Pooled particle system (zero-GC InstancedMesh)
  private particleCount = 160;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;
  private particleMesh: THREE.InstancedMesh;

  // Tracer line pool for gunfire feedback
  private tracerLine: THREE.Line;
  private tracerTimer = 0;

  // Unified input state
  private keys = new Set<string>();
  private justPressed = new Set<string>();
  private mouseDown = false;
  private rightMouseDown = false;

  // Bound event listeners for clean teardown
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

    // Load saved career cash/bests if available
    this.loadSavedProgress();

    // Detect software WebGL (SwiftShader / llvmpipe / WARP) cleanly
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

    // Procedural HDRI Sky + Studio IBL Environment Map on every device!
    this.envTexture = buildHDRIEnvironment(this.renderer, this.timeOfDay);
    this.scene.environment = this.envTexture;

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(60, w / h, 0.3, 2400);

    // Build textures & Solaris Bay open world
    this.textures = createProceduralTextures(this.renderer);
    this.world = buildOpenWorld(this.scene, this.layout, this.textures, this.isSoftwareGl);
    this.world.applyGraphicsSettings(this.graphics);
    this.renderer.toneMappingExposure = this.graphics.exposure;

    // Unreal Engine-Style Post-Processing Pipeline (GPU only; software WebGL renders direct for crisp speed)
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

    // Build Protagonist Articulated Rig (Kael Vance)
    this.playerRig = createHumanoidRig(
      {
        jacketColor: 0x1e293b, // Sleek obsidian-navy bomber jacket
        shirtColor: 0xf8fafc,
        pantsColor: 0x293241,
        skinColor: 0xdba782,
        hairColor: 0x1c1917,
        shoeColor: 0xf59e0b, // Signature gold-accent sneakers
        isProtagonist: true,
      },
      this.textures.contactShadowMap,
      !this.isSoftwareGl
    );
    this.playerRig.setWeapon(this.pWeapon);
    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.y = this.pHeading;
    this.scene.add(this.playerRig.root);

    // Spawn all Vehicles (Hero Hypercar, Muscle, Helicopters, Police Interceptors, Traffic)
    this.spawnVehicles();

    // Spawn Articulated Pedestrians & Police Units
    this.spawnPedestrians();

    // Build Pooled Particle Ring Buffer (InstancedMesh)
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

    // Bullet tracer line
    const tracerGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(0, 0, 1),
    ]);
    this.tracerLine = new THREE.Line(
      tracerGeo,
      new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.9 })
    );
    this.tracerLine.visible = false;
    this.scene.add(this.tracerLine);

    // Pre-warm shaders on GPU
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
        // User pressed ESC to release native pointer lock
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
        this.pCash = Math.max(12500, parsed.cash);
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

  private spawnVehicles() {
    const civJackets = [0xc2410c, 0x0f766e, 0x1d4ed8, 0x7c3aed, 0x334155, 0xbe185d];
    const skins = [0xe8b896, 0xc68b67, 0xf2c9ac, 0x8d5a3b];
    let trafficIdx = 0;

    for (const v of this.layout.vehicles) {
      const rig = createVehicleRig(v.brand, v.colorHex, this.textures, !this.isSoftwareGl);
      const gy = groundHeightAt(v.x, v.z);
      rig.root.position.set(v.x, gy, v.z);
      rig.root.rotation.y = v.heading;
      this.scene.add(rig.root);

      const isTraffic = v.id.startsWith('traffic_');
      const isPolice = v.kind === 'police';
      const initSpeed = isTraffic ? 11 : 0;
      const halfW =
        v.kind === 'helicopter' ? 1.4 : v.kind === 'hypercar' || v.kind === 'suv' ? 1.08 : v.kind === 'police' ? 1.04 : 1.02;
      const halfL =
        v.kind === 'helicopter' ? 3.5 : v.kind === 'police' ? 2.44 : v.kind === 'hypercar' || v.kind === 'suv' ? 2.42 : 2.4;
      const mass =
        v.kind === 'helicopter' ? 3200 : v.kind === 'suv' ? 2650 : v.kind === 'police' ? 2050 : v.kind === 'hypercar' ? 1650 : 1780;

      // Spawn visible sculpted drivers seated inside traffic cars & SC-PD patrol cruisers!
      let driverRig: HumanoidRig | null = null;
      let passengerRig: HumanoidRig | null = null;
      let hasDriver = false;
      let occupantsInCar = 0;

      if (isPolice) {
        driverRig = createHumanoidRig(
          {
            jacketColor: 0x0f172a,
            shirtColor: 0x1e3a8a,
            pantsColor: 0x0f172a,
            skinColor: skins[trafficIdx % skins.length],
            hairColor: 0x111827,
            shoeColor: 0x0b0e14,
            isPolice: true,
          },
          this.textures.contactShadowMap,
          false
        );
        driverRig.setSeatedPose(0);
        rig.driverSeat.add(driverRig.root);

        passengerRig = createHumanoidRig(
          {
            jacketColor: 0x0f172a,
            shirtColor: 0x1e3a8a,
            pantsColor: 0x0f172a,
            skinColor: skins[(trafficIdx + 1) % skins.length],
            hairColor: 0x1c1917,
            shoeColor: 0x0b0e14,
            isPolice: true,
          },
          this.textures.contactShadowMap,
          false
        );
        passengerRig.setSeatedPose(0);
        rig.passengerSeat.add(passengerRig.root);
        hasDriver = true;
        occupantsInCar = 2;
        trafficIdx++;
      } else if (isTraffic) {
        driverRig = createHumanoidRig(
          {
            jacketColor: civJackets[trafficIdx % civJackets.length],
            shirtColor: 0xf1f5f9,
            pantsColor: 0x1e293b,
            skinColor: skins[trafficIdx % skins.length],
            hairColor: trafficIdx % 2 === 0 ? 0x111827 : 0x451a03,
            shoeColor: 0xe2e8f0,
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

      this.vehicles.push({
        id: v.id,
        name: v.name,
        kind: v.kind,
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
        halfW,
        halfL,
        mass,
        maxSpeed: v.maxSpeed,
        accel: v.accel,
        handling: v.handling,
        health: 100,
        isTraffic,
        isPolice,
        hasDriver,
        occupantsInCar,
        driverRig,
        passengerRig,
        policeRole: v.id.endsWith('2') ? 'flanker' : 'pursuer',
        aiTargetHeading: v.heading,
        aiTurnCooldown: 0,
        crashCooldown: 0,
        stunTimer: 0,
        smokeTimer: 0,
        grounded: true,
      });
    }
  }

  private spawnPedestrians() {
    const jacketColors = [0xc2410c, 0x0f766e, 0x1d4ed8, 0x7c3aed, 0xb45309, 0x334155, 0xbe185d, 0x15803d];
    const skinColors = [0xe8b896, 0xc68b67, 0xf2c9ac, 0x8d5a3b];
    const sidewalkSpots = [
      { x: -11, z: -20 },
      { x: 11, z: -45 },
      { x: -11, z: 60 },
      { x: 11, z: 105 },
      { x: 77, z: -15 },
      { x: 99, z: 50 },
      { x: -77, z: -30 },
      { x: -99, z: 70 },
      { x: 165, z: -25 },
      { x: 187, z: 40 },
      { x: 45, z: 252 },
      { x: 120, z: 274 },
      { x: -35, z: 32 },
      { x: -55, z: 52 },
    ];

    sidewalkSpots.forEach((spot, idx) => {
      const rig = createHumanoidRig(
        {
          jacketColor: jacketColors[idx % jacketColors.length],
          shirtColor: 0xf1f5f9,
          pantsColor: idx % 2 === 0 ? 0x1e293b : 0x475569,
          skinColor: skinColors[idx % skinColors.length],
          hairColor: idx % 3 === 0 ? 0x451a03 : 0x111827,
          shoeColor: 0xe2e8f0,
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
        speed: 1.85 + (idx % 3) * 0.25,
        stridePhase: idx * 1.1,
        isPolice: false,
        fleeing: false,
        hp: 100,
        koTimer: 0,
        telegraphTimer: 0,
        fireCooldown: 0,
      });
    });

    // 2 Tactical SC-PD On-Foot Officers (100 HP · engage when Wanted >= 2 with visible aim telegraph!)
    for (let i = 0; i < 2; i++) {
      const rig = createHumanoidRig(
        {
          jacketColor: 0x0f172a,
          shirtColor: 0x1e3a8a,
          pantsColor: 0x0f172a,
          skinColor: skinColors[i],
          hairColor: 0x111827,
          shoeColor: 0x0b0e14,
          isPolice: true,
        },
        this.textures.contactShadowMap,
        false
      );
      rig.setWeapon('pistol');
      const sx = -88 + i * 176;
      const sz = -72;
      rig.root.position.set(sx, 0, sz);
      this.scene.add(rig.root);

      // Crimson telegraph laser sight line (warns player 0.45s before firing!)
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
        x: sx,
        y: 0,
        z: sz,
        heading: 0,
        speed: 4.5,
        stridePhase: 0,
        isPolice: true,
        fleeing: false,
        hp: 100,
        koTimer: 0,
        telegraphTimer: 0,
        fireCooldown: 1.5,
        laserLine,
      });
    }
  }

  // --- PUBLIC CONTROLS FOR REACT HUD ---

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
    this.showBanner('SOLARIS BAY', 'Explore 6 Districts · Press E to Drive or Fly', 'gold', 3.5);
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

  public respawnPlayer() {
    this.sound.unlock();
    if (this.activeVehicle) {
      this.dismountPlayerRig();
      this.activeVehicle = null;
    }
    this.px = PLAYER_SPAWN.x;
    this.pz = PLAYER_SPAWN.z;
    this.py = groundHeightAt(this.px, this.pz);
    this.pvx = 0;
    this.pvy = 0;
    this.pvz = 0;
    this.pHeading = PLAYER_SPAWN.heading;
    this.camYaw = this.pHeading;
    this.pHealth = 100;
    this.pArmor = 100;
    this.pStamina = 100;
    this.wanted = { stars: 0, heat: 0, cooldownTimer: 0, spotted: false };
    this.gameState = 'playing';
    document.body.dataset.state = 'playing';
    this.keys.clear();
    this.snapGameplayCamera();
    this.showBanner('SOLARIS MEDICAL', 'Respawned · Full Health & Armor Restored', 'cyan', 3.0);
    this.emitHud();
  }

  public setTimeOfDay(tod: TimeOfDay) {
    this.timeOfDay = tod;
    this.world.applyTimeOfDay(tod, this.scene);
    // Refresh HDRI IBL Environment Map so car clearcoat & wet puddles reflect the new sky!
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
      this.wanted = addWantedHeat(this.wanted, m.wantedOnStart * 60);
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
          res.catch(() => {
            // Software mouse-screen-lock remains active seamlessly even if browser blocks pointer lock
          });
        }
      } catch {
        // Software mouse-screen-lock handles camera seamlessly
      }
      this.showBanner('MOUSE AIM LOCKED [J]', 'Move Mouse to Aim · Drag Up = 100 DMG Headshot', 'cyan', 2.4);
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
    this.camPos.set(
      tx - Math.sin(this.camYaw) * dist,
      ty + 2.6,
      tz - Math.cos(this.camYaw) * dist
    );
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

    if (!this.keys.has(code)) {
      this.justPressed.add(code);
    }
    this.keys.add(code);

    if (code === 'Space' || code === 'ArrowUp' || code === 'ArrowDown') {
      e.preventDefault();
    }

    if (code === 'KeyT') this.cycleTimeOfDay();
    if (code === 'KeyM') this.toggleMute();
    if (code === 'KeyR') this.cycleRadio();
    if (code === 'KeyV') this.cycleCamera();
    if (code === 'KeyJ') this.toggleMouseAimLock();
    if (code === 'Digit1') this.selectWeapon('unarmed');
    if (code === 'Digit2') this.selectWeapon('pistol');
    if (code === 'Digit3') this.selectWeapon('carbine');
    if (code === 'KeyN') this.startMissionByIndex(this.activeMissionIndex + 1);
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

  // --- PARTICLE RING BUFFER ---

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
    const dt = Math.min(rawDt, 0.05); // Clamped dt prevents wall tunneling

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
      // Paused or GameOver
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

    // Keep shadow frustum anchored near active focus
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
    // Sweeping golden-hour aerial tour framing Grand Palais Solaris, Supercar Avenue & Solaris Spire!
    const angle = this.elapsed * 0.14;
    const radius = 84;
    const cx = Math.sin(angle) * radius - 14;
    const cz = Math.cos(angle) * radius + 12;
    const cy = 28 + Math.sin(angle * 1.4) * 7;
    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(-18, 10, 12);
    // Keep protagonist idling realistically on the boulevard below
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

    // Keyboard camera orbit assist (Q/Z)
    if (this.keys.has('KeyQ')) this.camYaw += 1.9 * dt;
    if (this.keys.has('KeyZ')) this.camYaw -= 1.9 * dt;

    // Enter / Exit nearest vehicle on [E]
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

    this.updateTrafficAndPeds(dt);
    this.resolveAllVehicleCollisions(dt);
    this.updateMissions(dt);
    this.updateWanted(dt);
    this.updateParticles(dt);

    // Update continuous audio
    const speedRatio = this.activeVehicle
      ? Math.min(1, Math.abs(this.activeVehicle.speed) / this.activeVehicle.maxSpeed)
      : 0;
    this.sound.updateContinuous({
      inVehicle: Boolean(this.activeVehicle),
      isHeli: this.activeVehicle?.kind === 'helicopter',
      speedRatio,
      drifting: Boolean(
        this.activeVehicle &&
          this.activeVehicle.kind !== 'helicopter' &&
          this.keys.has('Space') &&
          Math.abs(this.activeVehicle.speed) > 9
      ),
      wantedStars: this.wanted.stars,
      paused: false,
      dt,
    });
  }

  private findNearestVehicle(maxDist: number): VehicleEntity | null {
    let best: VehicleEntity | null = null;
    let bestD = maxDist;
    for (const v of this.vehicles) {
      const d = Math.hypot(v.x - this.px, v.z - this.pz);
      if (d < bestD && Math.abs(v.y - this.py) < 4.5) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  private mountPlayerIntoVehicle(v: VehicleEntity) {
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
    fleeing: boolean
  ) {
    const gy = groundHeightAt(x, z);
    this.scene.add(seatRig.root);
    seatRig.root.position.set(x, gy, z);
    seatRig.root.rotation.set(0, heading, 0);
    seatRig.contactShadow.visible = true;
    seatRig.bodyScaleGroup.scale.set(1, 1, 1);
    seatRig.setWeapon(isPolice ? 'pistol' : 'unarmed');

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

    this.peds.push({
      id: `${isPolice ? 'cop_exit' : 'driver_exit'}_${Math.floor(this.elapsed * 1000)}_${this.peds.length}`,
      rig: seatRig,
      x,
      y: gy,
      z,
      heading,
      speed: isPolice ? 4.8 : 2.1,
      stridePhase: 0,
      isPolice,
      fleeing,
      hp: 100,
      koTimer: 0,
      telegraphTimer: 0,
      fireCooldown: 1.15,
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
        v.x + leftX * 2.25,
        v.z + leftZ * 2.25,
        v.heading + Math.PI * 0.5,
        true,
        false
      );
      v.driverRig = null;
    }
    if (v.passengerRig) {
      this.ejectSeatRigToStreet(
        v.passengerRig,
        v.x - leftX * 2.25,
        v.z - leftZ * 2.25,
        v.heading - Math.PI * 0.5,
        true,
        false
      );
      v.passengerRig = null;
    }
    v.hasDriver = false;
    v.occupantsInCar = 0;
    v.speed *= 0.15;
    v.vx *= 0.15;
    v.vz *= 0.15;
    this.showBanner('SC-PD OFFICERS ON FOOT', 'Officers Exited Patrol Cruiser — Engaging!', 'red', 2.4);
  }

  private handleVehicleToggle() {
    if (this.activeVehicle) {
      // Exit vehicle safely to driver side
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

      // Authentic GTA Carjacking: physically pull the driver (and police partner!) out onto the street!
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
            !near.isPolice
          );
          near.passengerRig = null;
        }
        near.hasDriver = false;
        near.occupantsInCar = 0;
        this.sound.playChime('melee');
      }

      this.activeVehicle = near;
      near.isTraffic = false;
      this.mountPlayerIntoVehicle(near);
      this.camYaw = near.heading;
      this.sound.playChime('pickup');

      if (jack.wantedHeatDelta > 0) {
        this.wanted = addWantedHeat(this.wanted, jack.wantedHeatDelta);
      }

      if (near.isPolice) {
        this.showBanner(
          jack.ejectedDriver ? 'OFFICER PULLED FROM CRUISER' : 'SC-PD CRUISER HIJACKED',
          'Wanted Level Increased',
          'red',
          2.6
        );
      } else if (jack.ejectedDriver) {
        this.showBanner('DRIVER PULLED OUT', `${near.name.toUpperCase()} Stolen · Police Alerted`, 'gold', 2.6);
      } else if (near.kind === 'helicopter') {
        this.showBanner(near.name.toUpperCase(), 'Space Ascend · Shift Descend · WASD Fly', 'cyan', 3.4);
      } else {
        this.showBanner(near.name.toUpperCase(), 'Shift Nitro · Space Handbrake Drift', 'gold', 2.4);
      }
    }
  }

  private updatePlayerOnFoot(dt: number) {
    this.playerRig.updateMuzzleFlash(dt);
    this.pRecoil = Math.max(0, this.pRecoil - dt * 6);
    this.pFireCooldown = Math.max(0, this.pFireCooldown - dt);
    this.pLandCompression = Math.max(0, this.pLandCompression - dt * 4.5);

    const forwardInput =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const rightInput =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);

    // Camera-relative movement direction
    const sinCam = Math.sin(this.camYaw);
    const cosCam = Math.cos(this.camYaw);
    let moveX = sinCam * forwardInput - cosCam * rightInput;
    let moveZ = cosCam * forwardInput + sinCam * rightInput;
    const moveMag = Math.hypot(moveX, moveZ);
    if (moveMag > 0.01) {
      moveX /= moveMag;
      moveZ /= moveMag;
    }

    const sprinting = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && this.pStamina > 5 && moveMag > 0.1;
    const walking = this.keys.has('AltLeft') || this.keys.has('ControlLeft');
    const inWater = this.py < WATER_LEVEL + 0.15;

    if (sprinting) {
      this.pStamina = Math.max(0, this.pStamina - 22 * dt);
    } else {
      this.pStamina = Math.min(100, this.pStamina + 16 * dt);
    }

    // Trigger Combat Roll [C]
    if (this.justPressed.has('KeyC') && this.pGrounded && this.pRollTimer <= 0 && !inWater) {
      this.pRollTimer = 0.52;
      this.pStamina = Math.max(0, this.pStamina - 18);
      this.sound.playFootstep('asphalt');
      for (let i = 0; i < 6; i++) {
        this.spawnParticle(
          this.px,
          this.py + 0.15,
          this.pz,
          (Math.random() - 0.5) * 2.5,
          1.2 + Math.random(),
          (Math.random() - 0.5) * 2.5,
          0.35,
          0.4,
          0xcbd5e1
        );
      }
    }

    // Attack / Fire Weapon [Left Click or F]
    const wantAttack = this.mouseDown || this.keys.has('KeyF');
    const aiming = this.rightMouseDown || (wantAttack && this.pWeapon !== 'unarmed');
    if (wantAttack && this.pFireCooldown <= 0 && this.pRollTimer <= 0 && !inWater) {
      this.performPlayerAttack();
    }

    // Target speed
    let targetSpeed = 0;
    if (this.pRollTimer > 0) {
      this.pRollTimer -= dt;
      targetSpeed = 9.5;
      moveX = Math.sin(this.pHeading);
      moveZ = Math.cos(this.pHeading);
    } else if (moveMag > 0.01) {
      if (inWater) targetSpeed = 3.8;
      else if (sprinting) targetSpeed = 9.8;
      else if (walking || aiming) targetSpeed = 2.9;
      else targetSpeed = 5.9;
    }

    // Smooth velocity damping for physical momentum
    const accelK = this.pGrounded ? 12 : 4;
    const dampAlpha = 1 - Math.exp(-accelK * dt);
    this.pvx += (moveX * targetSpeed - this.pvx) * dampAlpha;
    this.pvz += (moveZ * targetSpeed - this.pvz) * dampAlpha;

    // Smooth heading rotation + track turn rate for realistic lateral banking!
    let turnRate = 0;
    let desiredHeading = this.pHeading;
    if (aiming) {
      desiredHeading = this.camYaw;
    } else if (moveMag > 0.05 && this.pRollTimer <= 0) {
      desiredHeading = Math.atan2(moveX, moveZ);
    }
    let diff = desiredHeading - this.pHeading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const rotStep = diff * (1 - Math.exp(-13 * dt));
    this.pHeading += rotStep;
    turnRate = rotStep / Math.max(dt, 0.001);

    // Coyote time & Jump Buffer for ultra-responsive feel
    if (this.pGrounded) this.pCoyoteTimer = 0.11;
    else this.pCoyoteTimer = Math.max(0, this.pCoyoteTimer - dt);

    if (this.justPressed.has('Space')) this.pJumpBuffer = 0.12;
    else this.pJumpBuffer = Math.max(0, this.pJumpBuffer - dt);

    if (this.pJumpBuffer > 0 && this.pCoyoteTimer > 0 && !inWater && this.pRollTimer <= 0) {
      this.pvy = 8.4;
      this.pGrounded = false;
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

    // Resolve building collisions smoothly
    const col = resolveCircleAABB(this.px, this.pz, 0.55, this.layout.colliders, this.pvx, this.pvz, this.py);
    this.px = col.x;
    this.pz = col.z;

    // Ground snap + landing squash/impact feedback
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

    const horizSpeed = Math.hypot(this.pvx, this.pvz);
    const stepDist = Math.hypot(this.px - prevX, this.pz - prevZ);
    this.stats.distanceKm += stepDist / 1000;

    // Distance-synced stride phase (ZERO foot skating!)
    if (inWater) {
      this.pStridePhase += (2.5 + horizSpeed * 1.1) * dt;
    } else if (this.pGrounded && horizSpeed > 0.25) {
      // Stride frequency scales anatomically with distance traveled
      const strideLength = 1.45 + (horizSpeed / 9.8) * 0.7;
      this.pStridePhase += (stepDist / strideLength) * Math.PI * 2;

      // Sync footstep audio to exact ground contact crossings (sin = 0)
      const stepIndex = Math.floor(this.pStridePhase / Math.PI);
      if (stepIndex !== this.pLastFootStep) {
        this.pLastFootStep = stepIndex;
        this.sound.playFootstep(this.pz > 275 ? 'sand' : 'asphalt');
      }
    }

    if (this.pMeleeTimer > 0) this.pMeleeTimer = Math.max(0, this.pMeleeTimer - dt);

    // Determine exact Locomotion State for articulated rig
    let locomotion: LocomotionState = 'idle';
    if (this.pRollTimer > 0) locomotion = 'roll';
    else if (inWater) locomotion = 'swim';
    else if (!this.pGrounded) locomotion = this.pvy > 0 ? 'jump' : 'fall';
    else if (this.pMeleeTimer > 0) locomotion = 'melee';
    else if (horizSpeed > 7.4) locomotion = 'sprint';
    else if (horizSpeed > 3.6) locomotion = 'jog';
    else if (horizSpeed > 0.35) locomotion = 'walk';

    const pose = computeHumanoidPose({
      locomotion,
      stridePhase: this.pStridePhase,
      speedNorm: Math.min(1, horizSpeed / 9.8),
      turnRate,
      breathTime: this.elapsed,
      aiming,
      recoil: this.pRecoil,
      meleeProgress: 1 - this.pMeleeTimer / 0.38,
      rollProgress: 1 - this.pRollTimer / 0.52,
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
        maxRange: 72,
      },
      this.peds.map((p) => ({ id: p.id, x: p.x, y: p.y, z: p.z, ko: p.koTimer > 0 }))
    );

    if (preview.hit && preview.targetId) {
      const ped = this.peds.find((p) => p.id === preview.targetId);
      this.aimTargetZone = preview.hitZone;
      this.aimTargetHp = ped ? Math.max(0, Math.round(ped.hp)) : null;
    } else {
      this.aimTargetZone = 'none';
      this.aimTargetHp = null;
    }
  }

  private performPlayerAttack() {
    if (this.pWeapon === 'unarmed') {
      this.pMeleeTimer = 0.38;
      this.pFireCooldown = 0.42;
      this.sound.playChime('melee');
      // Close melee strike deals 20 body damage (out of 100 HP)
      const fx = Math.sin(this.pHeading);
      const fz = Math.cos(this.pHeading);
      for (const ped of this.peds) {
        if (ped.koTimer > 0) continue;
        const dx = ped.x - this.px;
        const dz = ped.z - this.pz;
        const d = Math.hypot(dx, dz);
        if (d < 2.5 && (dx * fx + dz * fz) / Math.max(d, 0.01) > 0.25) {
          ped.hp = Math.max(0, ped.hp - 20);
          ped.fleeing = true;
          this.hitstopTimer = 0.04;
          this.camTrauma = Math.min(1, this.camTrauma + 0.22);
          this.hitFeedback = { zone: 'body', damage: 20, seq: ++this.hitSeq };
          this.hitFeedbackTimer = 0.42;
          this.wanted = addWantedHeat(this.wanted, ped.isPolice ? 80 : 35);
          if (ped.hp <= 0) {
            ped.koTimer = 14;
            this.pCash += 250;
          }
          this.emitHud();
          break;
        }
      }
      return;
    }

    if (this.pAmmo[this.pWeapon] <= 0) {
      // Auto-reload clip
      this.pAmmo[this.pWeapon] = this.pMaxAmmo[this.pWeapon];
    }
    this.pAmmo[this.pWeapon]--;
    this.pFireCooldown = this.pWeapon === 'carbine' ? 0.13 : 0.32;
    this.pRecoil = 1.0;
    this.playerRig.triggerMuzzleFlash();
    this.sound.playGunshot(this.pWeapon === 'carbine');
    this.camTrauma = Math.min(1, this.camTrauma + (this.pWeapon === 'carbine' ? 0.12 : 0.16));

    // Firing weapons in public attracts police attention
    this.wanted = addWantedHeat(this.wanted, 14);

    // True 3D camera ray for close-range belly lock (20 DMG) + upward mouse-drag headshot (100 DMG)!
    this.camera.getWorldDirection(_v3);
    const startX = this.px + Math.sin(this.camYaw) * 0.65;
    const startY = this.py + 1.42;
    const startZ = this.pz + Math.cos(this.camYaw) * 0.65;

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
        maxRange: 72,
      },
      this.peds.map((p) => ({ id: p.id, x: p.x, y: p.y, z: p.z, ko: p.koTimer > 0 }))
    );

    const endX = hit.hitX;
    const endY = hit.hitY;
    const endZ = hit.hitZ;

    if (hit.hit && hit.targetId) {
      const ped = this.peds.find((p) => p.id === hit.targetId);
      if (ped && ped.koTimer <= 0) {
        const isHeadshot = hit.hitZone === 'head';
        ped.hp = Math.max(0, ped.hp - hit.damage);
        ped.fleeing = true;
        this.hitstopTimer = isHeadshot ? 0.048 : 0.026;
        this.wanted = addWantedHeat(this.wanted, ped.isPolice ? 65 : 30);

        this.hitFeedback = {
          zone: isHeadshot ? 'head' : 'body',
          damage: hit.damage,
          seq: ++this.hitSeq,
        };
        this.hitFeedbackTimer = isHeadshot ? 0.85 : 0.45;
        this.aimTargetHp = Math.round(ped.hp);

        if (isHeadshot) {
          this.sound.playChime('checkpoint');
        }

        const pCount = isHeadshot ? 14 : 7;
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
          this.pCash += isHeadshot ? (ped.isPolice ? 750 : 300) : ped.isPolice ? 500 : 150;
          if (isHeadshot) {
            this.showBanner('HEADSHOT · -100', 'One-Tap Elimination', 'red', 1.6);
          }
        }
        this.emitHud();
      }
    }

    // Panic nearby pedestrians
    for (const ped of this.peds) {
      if (!ped.isPolice && Math.hypot(ped.x - this.px, ped.z - this.pz) < 38) {
        ped.fleeing = true;
      }
    }

    // Show crisp glowing tracer beam directly to belly or head impact point!
    const posArr = this.tracerLine.geometry.attributes.position as THREE.BufferAttribute;
    posArr.setXYZ(0, startX, startY, startZ);
    posArr.setXYZ(1, endX, endY, endZ);
    posArr.needsUpdate = true;
    this.tracerLine.visible = true;
    this.tracerTimer = 0.06;
  }

  private updatePlayerVehicle(dt: number) {
    const v = this.activeVehicle!;
    const throttle =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const steerInput =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const handbrake = this.keys.has('Space');
    const shiftHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    const prevX = v.x;
    const prevZ = v.z;

    if (v.kind === 'helicopter') {
      // Realistic Skyhawk H7 Helicopter Flight Controls!
      const ascend = (this.keys.has('Space') ? 1 : 0) - (shiftHeld ? 1 : 0);
      v.rotorRpm = Math.min(1, v.rotorRpm + dt * 0.9);

      // Yaw via A/D, pitch forward/back via W/S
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
      // Ground Vehicle Rigid-Body Physics + Tire Grip + Nitro + Stunt Ramp Airtime!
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

      // Terrain & Stunt Ramp Vertical Physics
      const groundY = groundHeightAt(v.x, v.z);
      const prevGroundY = groundHeightAt(prevX, prevZ);
      const slopeVy = (groundY - prevGroundY) / Math.max(dt, 0.001);

      if (v.grounded) {
        if (groundY < v.y - 0.8 && slopeVy < -3 && Math.abs(v.speed) > 14) {
          // Launched off a Stunt Ramp!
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

      // Building collision with realistic velocity reflection, scraping drag, & sparks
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

      // Smooth suspension pitch/roll & wheel animations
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

      // Dynamic brake light intensity
      v.rig.brakeLightMat.emissiveIntensity = throttle < -0.1 || handbrake ? 2.8 : 0.45;

      // Drift tire smoke & Nitro exhaust flame particles!
      if (kin.isDrifting && v.grounded) {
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

      // Radiator engine smoke when vehicle has sustained heavy crash damage!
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

    // Apply transform to 3D Vehicle Rig
    v.rig.root.position.set(v.x, v.y, v.z);
    v.rig.root.rotation.y = v.heading;
    v.rig.bodyGroup.rotation.x = v.bodyPitch;
    v.rig.bodyGroup.rotation.z = v.bodyRoll;
    const groundAtV = groundHeightAt(v.x, v.z);
    v.rig.contactShadow.position.y = Math.max(0.03, groundAtV - v.y + 0.03);

    // Sync player position to vehicle
    this.px = v.x;
    this.py = v.y;
    this.pz = v.z;
    this.pHeading = v.heading;

    const kmh = Math.round(Math.abs(v.speed) * 3.6);
    if (kmh > this.stats.topSpeedKmh) this.stats.topSpeedKmh = kmh;
    this.stats.distanceKm += Math.hypot(v.x - prevX, v.z - prevZ) / 1000;

    // Gentle auto-align camera behind moving vehicle unless user is dragging
    if (!this.mouseDragging && !this.pointerLocked && Math.abs(v.speed) > 3) {
      let yawDiff = v.heading - this.camYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      this.camYaw += yawDiff * (1 - Math.exp(-3.2 * dt));
    }
  }

  private updateTrafficAndPeds(dt: number) {
    const focusX = this.activeVehicle ? this.activeVehicle.x : this.px;
    const focusZ = this.activeVehicle ? this.activeVehicle.z : this.pz;

    // Update AI & Parked Vehicles (Traffic, Tactical Police Cruisers, & Struck Rigid Bodies)
    const sirenFlash = Math.floor(this.elapsed * 9) % 2 === 0;
    const focusVx = this.activeVehicle ? this.activeVehicle.vx : this.pvx;
    const focusVz = this.activeVehicle ? this.activeVehicle.vz : this.pvz;
    const focusHeading = this.activeVehicle ? this.activeVehicle.heading : this.pHeading;

    for (const v of this.vehicles) {
      if (v.crashCooldown > 0) v.crashCooldown = Math.max(0, v.crashCooldown - dt);
      if (v.stunTimer > 0) v.stunTimer = Math.max(0, v.stunTimer - dt);

      if (v === this.activeVehicle) {
        this.playerRig.setSeatedPose(v.steerAngle);
        if (v.isPolice && v.rig.sirenRedMat && v.rig.sirenBlueMat) {
          v.rig.sirenRedMat.emissiveIntensity = sirenFlash ? 3.2 : 0.3;
          v.rig.sirenBlueMat.emissiveIntensity = sirenFlash ? 0.3 : 3.2;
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

      // Damaged engine hood smoke on AI / parked vehicles too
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
        v.rig.sirenRedMat.emissiveIntensity = this.wanted.stars > 0 && sirenFlash ? 3.5 : 0.25;
        v.rig.sirenBlueMat.emissiveIntensity = this.wanted.stars > 0 && !sirenFlash ? 3.5 : 0.25;
      }
      if (v.driverRig) {
        v.driverRig.setSeatedPose(v.steerAngle);
      }

      // Free Rigid-Body Skid / Spinout Physics for struck AI cars & knocked parked supercars!
      const speedSq = v.vx * v.vx + v.vz * v.vz;
      if (v.stunTimer > 0 || (!v.isTraffic && !activePursuit && (speedSq > 0.015 || Math.abs(v.angularVel) > 0.015))) {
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
            v.vx -= (1.28 * vn) * col.normalX;
            v.vz -= (1.28 * vn) * col.normalZ;
            v.vx *= 0.8;
            v.vz *= 0.8;
            v.speed = v.vx * Math.sin(v.heading) + v.vz * Math.cos(v.heading);
          }
        }

        if (kin.isDrifting) {
          const backX = v.x - Math.sin(v.heading) * 1.9;
          const backZ = v.z - Math.cos(v.heading) * 1.9;
          this.spawnParticle(
            backX + (Math.random() - 0.5) * 1.1,
            v.y + 0.25,
            backZ + (Math.random() - 0.5) * 1.1,
            (Math.random() - 0.5) * 1.4,
            1.2 + Math.random(),
            (Math.random() - 0.5) * 1.4,
            0.52,
            0.55,
            0xdbeafe
          );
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

      // Smart Tactical Police Pursuit AI (Pursuer side-lane pace + Flanker box-in — NEVER blindly rams rear bumper!)
      if (activePursuit) {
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

        // Forward obstacle avoidance against other cars / fellow police cruisers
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
        const steerInput = Math.max(-1, Math.min(1, -diff * 1.65));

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
          accel: v.accel * 0.92,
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

        // Tactical SC-PD Disembarkation: officers actually step out of their cruiser when close to suspect!
        const distToSuspect = Math.hypot(focusX - v.x, focusZ - v.z);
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

      if (!v.isTraffic) {
        // Idle parked car suspension settles cleanly
        v.bodyPitch *= Math.exp(-8 * dt);
        v.bodyRoll *= Math.exp(-8 * dt);
        v.rig.brakeLightMat.emissiveIntensity = 0.45;
        continue;
      }

      // Ambient City Traffic Loop with real forward-cone braking for vehicles & pedestrians!
      const fwdX = Math.sin(v.heading);
      const fwdZ = Math.cos(v.heading);
      const rightX = Math.cos(v.heading);
      const rightZ = -Math.sin(v.heading);

      let blockedAhead = false;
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
          if (ahead > 0 && ahead < 13.5 && side < 2.8) {
            blockedAhead = true;
            break;
          }
        }
      }

      const prevSpd = v.speed;
      const targetSpd = blockedAhead ? 0 : 12.5;
      const accelRate = blockedAhead ? 6.5 : 3.2;
      v.speed += (targetSpd - v.speed) * (1 - Math.exp(-accelRate * dt));
      v.angularVel *= Math.exp(-6 * dt);
      v.heading += v.angularVel * dt;
      v.vx = Math.sin(v.heading) * v.speed;
      v.vz = Math.cos(v.heading) * v.speed;

      v.x += v.vx * dt;
      v.z += v.vz * dt;

      // Keep traffic smoothly looping within central Solaris boulevards
      if (v.x > 250 || v.x < -160 || v.z > 250 || v.z < -210) {
        v.heading += Math.PI;
        v.x = Math.max(-155, Math.min(245, v.x));
        v.z = Math.max(-205, Math.min(245, v.z));
      }

      const col = resolveCircleAABB(v.x, v.z, 2.15, this.layout.colliders, v.vx, v.vz, v.y);
      if (col.hit) {
        v.x = col.x;
        v.z = col.z;
        v.speed *= 0.25;
        v.heading += Math.PI * 0.5;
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

    // Update Articulated Pedestrians & On-Foot Police Officers
    for (const ped of this.peds) {
      if (ped.koTimer > 0) {
        ped.koTimer -= dt;
        // KO topple visual instead of instant pop-out
        ped.rig.root.rotation.x = Math.min(Math.PI * 0.48, ped.rig.root.rotation.x + dt * 5);
        if (ped.laserLine) ped.laserLine.visible = false;
        if (ped.koTimer <= 0) {
          ped.hp = 100;
          ped.rig.root.rotation.x = 0;
          ped.fleeing = false;
        }
        continue;
      }

      ped.rig.updateMuzzleFlash(dt);
      const distPlayer = Math.hypot(ped.x - focusX, ped.z - focusZ);

      if (ped.isPolice && this.wanted.stars >= 1 && this.gameState === 'playing') {
        // Tactical Officer Behavior: Closes to range 18-32m, shows 0.45s laser sight telegraph, then fires!
        const aimAngle = Math.atan2(focusX - ped.x, focusZ - ped.z);
        ped.heading = aimAngle;
        let moveSpd = 0;

        if (distPlayer > 30) {
          moveSpd = 5.4;
          ped.x += Math.sin(aimAngle) * moveSpd * dt;
          ped.z += Math.cos(aimAngle) * moveSpd * dt;
          ped.telegraphTimer = 0;
          if (ped.laserLine) ped.laserLine.visible = false;
        } else {
          // Aiming & telegraphing shot
          ped.fireCooldown -= dt;
          if (ped.fireCooldown <= 0.48 && ped.fireCooldown > 0 && ped.laserLine) {
            // Visible 0.48s red telegraph beam!
            ped.laserLine.visible = true;
            const arr = ped.laserLine.geometry.attributes.position as THREE.BufferAttribute;
            arr.setXYZ(0, ped.x, ped.y + 1.4, ped.z);
            arr.setXYZ(1, focusX, this.py + 1.2, focusZ);
            arr.needsUpdate = true;
          } else if (ped.fireCooldown <= 0) {
            if (ped.laserLine) ped.laserLine.visible = false;
            ped.fireCooldown = 2.1 - this.wanted.stars * 0.18;
            ped.rig.triggerMuzzleFlash();
            this.sound.playGunshot(false);
            if (distPlayer < 34) {
              this.damagePlayer(this.activeVehicle ? 4 : 9);
            }
          }
        }

        const col = resolveCircleAABB(ped.x, ped.z, 0.5, this.layout.colliders);
        ped.x = col.x;
        ped.z = col.z;
        ped.y = groundHeightAt(ped.x, ped.z);
        ped.stridePhase += (moveSpd / 1.6) * Math.PI * 2 * dt;
        const pose = computeHumanoidPose({
          locomotion: moveSpd > 0.5 ? 'jog' : 'idle',
          stridePhase: ped.stridePhase,
          speedNorm: moveSpd / 8,
          turnRate: 0,
          breathTime: this.elapsed,
          aiming: moveSpd < 0.5,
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

      // Civilian sidewalk patrol or flee sprint
      if (ped.fleeing) {
        ped.heading = Math.atan2(ped.x - focusX, ped.z - focusZ);
        if (distPlayer > 68) ped.fleeing = false;
      }
      const spd = ped.fleeing ? 6.2 : ped.speed;
      ped.x += Math.sin(ped.heading) * spd * dt;
      ped.z += Math.cos(ped.heading) * spd * dt;

      if (Math.abs(ped.x) > 220 || Math.abs(ped.z) > 260) {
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

  /**
   * 2-Pass All-Pairs Oriented Bounding Box (SAT) Car-to-Car Crash Solver + Bumper-to-Humanoid Physics.
   * Ensures ZERO bumper/trunk clipping between ANY two vehicles (player, police, traffic, parked supercars),
   * transfers real mass-weighted momentum & PIT/T-bone spinouts, spawns contact-point sparks & debris,
   * and cleanly syncs all 3D vehicle rigs before rendering!
   */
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

          // Keep separated vehicles strictly inside world bounds & outside building colliders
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

            if (res.damageA > 0) a.health = Math.max(10, a.health - res.damageA);
            if (res.damageB > 0) b.health = Math.max(10, b.health - res.damageB);

            // Physical chassis impact jolt along collision normal in each vehicle's local frame
            const joltMag = Math.min(0.14, res.impactSpeed * 0.0055);
            const aFwdDot = Math.sin(a.heading) * res.normalX + Math.cos(a.heading) * res.normalZ;
            const aRightDot = Math.cos(a.heading) * res.normalX - Math.sin(a.heading) * res.normalZ;
            a.bodyPitch = Math.max(-0.2, Math.min(0.2, a.bodyPitch - aFwdDot * joltMag));
            a.bodyRoll = Math.max(-0.24, Math.min(0.24, a.bodyRoll + aRightDot * joltMag * 1.4));

            const bFwdDot = Math.sin(b.heading) * -res.normalX + Math.cos(b.heading) * -res.normalZ;
            const bRightDot = Math.cos(b.heading) * -res.normalX - Math.sin(b.heading) * -res.normalZ;
            b.bodyPitch = Math.max(-0.2, Math.min(0.2, b.bodyPitch - bFwdDot * joltMag));
            b.bodyRoll = Math.max(-0.24, Math.min(0.24, b.bodyRoll + bRightDot * joltMag * 1.4));

            // Visceral contact-point metal sparks & carbon/paint debris shards!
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
                if (res.impactSpeed > 7) {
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

    // Ground Vehicle OBB vs On-Foot Player & Pedestrians (clean bumper knockback, zero clipping!)
    for (let i = 0; i < n; i++) {
      const v = this.vehicles[i];
      if (v.kind === 'helicopter') continue;

      const sinH = Math.sin(v.heading);
      const cosH = Math.cos(v.heading);
      const vSpeedMag = Math.hypot(v.vx, v.vz);
      const exW = v.halfW + 0.55;
      const exL = v.halfL + 0.55;

      // On-foot player check
      if (!this.activeVehicle && Math.abs(this.py - v.y) < 2.2) {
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

      // Pedestrian bumper check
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
            if (vSpeedMag > 6.5) {
              ped.hp = 0;
              ped.koTimer = 14;
              ped.fleeing = true;
              if (v === this.activeVehicle) {
                this.sound.playCrash(0.45);
                this.wanted = addWantedHeat(this.wanted, ped.isPolice ? 85 : 35);
              }
            } else {
              ped.fleeing = true;
            }
          }
        }
      }
    }

    // Final Post-Collision Visual Transform Sync (guarantees ZERO 1-frame clipping on any rendered vehicle!)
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

  private updateWanted(dt: number) {
    let minPoliceDist = 999;
    const focusX = this.activeVehicle ? this.activeVehicle.x : this.px;
    const focusZ = this.activeVehicle ? this.activeVehicle.z : this.pz;

    for (const v of this.vehicles) {
      if (v.isPolice && v !== this.activeVehicle) {
        const d = Math.hypot(v.x - focusX, v.z - focusZ);
        if (d < minPoliceDist) minPoliceDist = d;
      }
    }
    for (const p of this.peds) {
      if (p.isPolice && p.koTimer <= 0) {
        const d = Math.hypot(p.x - focusX, p.z - focusZ);
        if (d < minPoliceDist) minPoliceDist = d;
      }
    }

    if (this.wanted.stars > this.stats.maxWanted) {
      this.stats.maxWanted = this.wanted.stars;
    }

    const res = stepWantedSystem(this.wanted, minPoliceDist, dt);
    this.wanted = res.next;
    if (res.escaped) {
      this.pCash += 3500;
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

        // Advance seamlessly to next mission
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

    const tx = inCar ? this.activeVehicle!.x : this.px;
    const ty = inCar ? this.activeVehicle!.y + (isHeli ? 2.6 : 1.55) : this.py + 1.52;
    const tz = inCar ? this.activeVehicle!.z : this.pz;

    // Dynamic FOV kick with high speed / nitro!
    const targetFov = inCar ? 60 + Math.min(18, speed * 0.28) : this.rightMouseDown ? 48 : 60;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-7 * dt));
      this.camera.updateProjectionMatrix();
    }

    let dist = inCar ? (isHeli ? 14.5 : 8.2) : this.rightMouseDown ? 3.1 : 5.2;
    let heightOff = inCar ? (isHeli ? 5.2 : 2.9) : 1.25;
    if (this.cameraMode === 'cinematic') {
      dist *= 1.45;
      heightOff *= 1.35;
    } else if (this.cameraMode === 'hood' && inCar) {
      dist = 0.2;
      heightOff = isHeli ? 1.8 : 1.35;
    }

    // Desired orbital offset
    const cosP = Math.cos(this.camPitch);
    const sinP = Math.sin(this.camPitch);
    let desiredX = tx - Math.sin(this.camYaw) * dist * cosP;
    let desiredZ = tz - Math.cos(this.camYaw) * dist * cosP;
    let desiredY = ty + heightOff + dist * sinP;

    // Shoulder offset when on foot with mouse-lock or aiming so center crosshair is crystal-clear!
    if (!inCar && (this.rightMouseDown || this.mouseAimLocked)) {
      const shoulder = this.rightMouseDown ? 0.68 : 0.42;
      desiredX += Math.cos(this.camYaw) * shoulder;
      desiredZ -= Math.sin(this.camYaw) * shoulder;
    }

    // Prevent camera from clipping under terrain
    const groundUnderCam = groundHeightAt(desiredX, desiredZ);
    desiredY = Math.max(groundUnderCam + 0.9, desiredY);

    // Smooth exponential damping (extra responsive when mouse-locked!)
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

    // Decaying trauma^2 camera shake on heavy impacts & shots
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

    // Format clock HH:MM
    const totalM = Math.floor(this.worldClockMinutes);
    const hh = String(Math.floor(totalM / 60) % 24).padStart(2, '0');
    const mm = String(totalM % 60).padStart(2, '0');

    // Contextual interact prompt when near a drivable vehicle on foot
    let interactPrompt: string | null = null;
    if (!this.activeVehicle) {
      const near = this.findNearestVehicle(8.2);
      if (near) {
        interactPrompt =
          near.kind === 'helicopter' ? `[E] Fly ${near.name}` : `[E] Drive ${near.name}`;
      }
    }

    // Build minimap blips
    const blips: MinimapBlip[] = [];
    for (const v of this.vehicles) {
      if (v === this.activeVehicle) continue;
      blips.push({
        x: v.x,
        z: v.z,
        kind: v.isPolice ? 'police' : v.kind === 'helicopter' ? 'helicopter' : 'vehicle',
        heading: v.heading,
      });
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
      : this.activeVehicle.speed < -0.5
      ? 'R'
      : speedKmh < 32
      ? '1'
      : speedKmh < 68
      ? '2'
      : speedKmh < 115
      ? '3'
      : speedKmh < 165
      ? '4'
      : speedKmh < 215
      ? '5'
      : '6';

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
      wantedCooldownRatio: this.wanted.stars > 0 ? Math.min(1, this.wanted.cooldownTimer / 20) : 0,
      weapon: this.pWeapon,
      ammo: this.pAmmo[this.pWeapon],
      maxAmmo: this.pMaxAmmo[this.pWeapon],
      inVehicle: Boolean(this.activeVehicle),
      vehicleName: this.activeVehicle ? this.activeVehicle.name : '',
      vehicleKind: this.activeVehicle ? this.activeVehicle.kind : null,
      speedKmh,
      altitudeM: Math.max(0, Math.round(this.py)),
      gear,
      nitroRatio: this.nitroRatio,
      vehicleHealth: this.activeVehicle ? Math.round(this.activeVehicle.health) : 100,
      interactPrompt,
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
