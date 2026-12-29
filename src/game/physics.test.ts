import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAYER_SPAWN,
  STUNT_RAMPS,
  generateWorldLayout,
  getDistrictAt,
  groundHeightAt,
  isOnRoad,
} from './worldData';
import {
  addWantedHeat,
  computeHumanoidPose,
  resolveCircleAABB,
  stepVehicleKinematics,
  stepWantedSystem,
} from './physics';

test('world layout spawns player on open road clear of all building colliders', () => {
  const layout = generateWorldLayout();
  assert.ok(layout.buildings.length > 40, 'World should contain rich city architecture');
  assert.ok(layout.vehicles.length >= 15, 'World should contain hero vehicles, helicopters, police, and traffic');

  const res = resolveCircleAABB(PLAYER_SPAWN.x, PLAYER_SPAWN.z, 1.2, layout.colliders);
  assert.equal(res.hit, false, 'Player spawn must not collide with any building');
  assert.equal(isOnRoad(PLAYER_SPAWN.x, PLAYER_SPAWN.z), true, 'Player spawns on Solaris Avenue');
  assert.equal(getDistrictAt(PLAYER_SPAWN.x, PLAYER_SPAWN.z).id, 'downtown');
});

test('terrain height reflects flat downtown, rising northern canyon, ocean bay, and stunt ramps', () => {
  assert.equal(groundHeightAt(0, 0), 0);
  assert.ok(groundHeightAt(0, -470) >= 25, 'Observatory Ridge should rise above city level');
  assert.ok(groundHeightAt(0, 420) < -1.6, 'Southern ocean bay should dip below water level');

  const ramp = STUNT_RAMPS[0];
  const baseH = groundHeightAt(ramp.x, ramp.z);
  assert.ok(baseH > 1.5, 'Center of stunt ramp should elevate ground height');
});

test('district routing resolves all 6 distinct districts', () => {
  assert.equal(getDistrictAt(0, 0).id, 'downtown');
  assert.equal(getDistrictAt(100, 260).id, 'beach');
  assert.equal(getDistrictAt(180, 0).id, 'neon');
  assert.equal(getDistrictAt(-260, 0).id, 'harbor');
  assert.equal(getDistrictAt(0, -350).id, 'canyon');
  assert.equal(getDistrictAt(-350, 300).id, 'airfield');
});

test('AABB collision pushes actor smoothly outside wall without NaN', () => {
  const colliders = [
    { id: 'box', minX: 10, maxX: 20, minZ: -5, maxZ: 5, maxY: 20, kind: 'building' as const },
  ];
  const res = resolveCircleAABB(9.6, 0, 1.0, colliders, 12, 0);
  assert.equal(res.hit, true);
  assert.ok(res.x <= 9.001, 'Circle should be pushed cleanly outside minX - radius');
  assert.equal(res.normalX, -1);
  assert.ok(res.impactSpeed > 10);
});

test('vehicle kinematics accelerates, steers, drifts, and applies nitro boost cleanly', () => {
  let state = {
    speed: 0,
    heading: 0,
    steerAngle: 0,
    throttle: 1,
    steerInput: 0.6,
    handbrake: false,
    nitro: true,
    maxSpeed: 60,
    accel: 25,
    handling: 2.8,
    dt: 0.05,
  };
  let last = stepVehicleKinematics(state);
  for (let i = 0; i < 40; i++) {
    last = stepVehicleKinematics({
      ...state,
      speed: last.speed,
      heading: last.heading,
      steerAngle: last.steerAngle,
    });
  }
  assert.ok(last.speed > 40, 'Vehicle should reach high speed under nitro throttle');
  assert.notEqual(last.heading, 0, 'Vehicle should turn when steering');
  assert.ok(Math.abs(last.bodyRoll) > 0.02, 'Vehicle should exhibit cornering body roll');

  const drift = stepVehicleKinematics({
    ...state,
    speed: 25,
    heading: 0,
    steerAngle: 0.4,
    steerInput: 1,
    handbrake: true,
    nitro: false,
  });
  assert.equal(drift.isDrifting, true, 'Handbrake turn at speed triggers drifting');
});

test('wanted system escalates stars with heat and cools down when evading police', () => {
  let wanted = { stars: 0, heat: 0, cooldownTimer: 0, spotted: false };
  wanted = addWantedHeat(wanted, 35);
  assert.equal(wanted.stars, 1);
  wanted = addWantedHeat(wanted, 160);
  assert.equal(wanted.stars, 3);

  // Spotted keeps timer high
  let step = stepWantedSystem(wanted, 30, 5);
  assert.equal(step.escaped, false);
  assert.equal(step.next.stars, 3);

  // Far from police drains timer until escape
  let cur = step.next;
  let escaped = false;
  for (let i = 0; i < 40; i++) {
    const s = stepWantedSystem(cur, 150, 1);
    cur = s.next;
    if (s.escaped) {
      escaped = true;
      break;
    }
  }
  assert.equal(escaped, true);
  assert.equal(cur.stars, 0);
});

test('articulated humanoid pose produces realistic finite joint angles across locomotion states', () => {
  const states: Array<'idle' | 'walk' | 'sprint' | 'jump' | 'roll' | 'swim' | 'melee'> = [
    'idle',
    'walk',
    'sprint',
    'jump',
    'roll',
    'swim',
    'melee',
  ];

  for (const loc of states) {
    const pose = computeHumanoidPose({
      locomotion: loc,
      stridePhase: 1.2,
      speedNorm: loc === 'sprint' ? 1 : loc === 'walk' ? 0.35 : 0,
      turnRate: 0.5,
      breathTime: 2.3,
      aiming: loc === 'walk',
      recoil: 0.2,
      meleeProgress: 0.4,
      rollProgress: 0.5,
      landCompression: 0.1,
      verticalVelocity: 4,
    });
    for (const [key, value] of Object.entries(pose)) {
      assert.ok(Number.isFinite(value), `Joint ${key} in state ${loc} must be finite`);
    }
  }

  const sprintA = computeHumanoidPose({
    locomotion: 'sprint',
    stridePhase: Math.PI * 0.5,
    speedNorm: 1,
    turnRate: 0,
    breathTime: 0,
    aiming: false,
    recoil: 0,
    meleeProgress: 0,
    rollProgress: 0,
    landCompression: 0,
    verticalVelocity: 0,
  });
  // Opposite legs and arms must counter-swing during sprint
  assert.ok(sprintA.leftHipX * sprintA.rightHipX < 0, 'Left and right hips counter-swing');
  assert.ok(sprintA.leftShoulderX * sprintA.leftHipX < 0, 'Arms counter-swing opposite legs');
});
