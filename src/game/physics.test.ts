import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CUSTOMS_GARAGES,
  DELIVERABLE_VEHICLES,
  PLAYER_SPAWN,
  STUNT_RAMPS,
  generateWorldLayout,
  getDistrictAt,
  groundHeightAt,
  isOnRoad,
} from './worldData';
import {
  addWantedHeat,
  computeCarjackOutcome,
  computeHumanoidPose,
  computePolicePursuitSteering,
  resolveCircleAABB,
  resolveShotHitbox,
  resolveVehicleOBBCollision,
  shouldPoliceExitVehicle,
  stepPlayerLocomotion,
  stepVehicleKinematics,
  stepVehicleRigidDrive,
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

test('OBB car-to-car collision separates bumpers cleanly, transfers momentum, and induces off-center spin torque', () => {
  // Car A rams rear-right quarter of Car B (off-center PIT impact)
  const carA = {
    x: 0.7,
    z: -4.2,
    vx: 0,
    vz: 24,
    heading: 0,
    angularVel: 0,
    halfW: 1.08,
    halfL: 2.42,
    mass: 1650,
  };
  const carB = {
    x: 0,
    z: 0,
    vx: 0,
    vz: 4,
    heading: 0,
    angularVel: 0,
    halfW: 1.08,
    halfL: 2.42,
    mass: 2050,
  };

  const res = resolveVehicleOBBCollision(carA, carB);
  assert.equal(res.hit, true, 'Overlapping car bumpers must collide');
  assert.ok(res.impactSpeed > 15, 'Relative closing impact speed should be captured');
  assert.ok(carB.vz > 8, 'Struck car B must gain forward momentum from impact');
  assert.ok(carA.vz < 20, 'Striking car A must lose forward velocity on crash');
  assert.ok(Math.abs(carB.angularVel) > 0.05, 'Off-center quarter-panel hit must induce realistic spin torque');
  assert.ok(res.damageA > 0 && res.damageB > 0, 'Hard collision should compute structural damage');

  // Immediately re-checking collision after separation should report zero overlap!
  const after = resolveVehicleOBBCollision(carA, carB);
  assert.equal(after.hit, false, 'Separated OBBs must never remain clipping inside each other');
});

test('rigid-body vehicle drive preserves crash sideways skid and damps lateral slip via tire grip', () => {
  const skid = stepVehicleRigidDrive({
    vx: 10, // Hit sideways!
    vz: 18,
    heading: 0,
    angularVel: 1.5,
    steerAngle: 0,
    throttle: 0.5,
    steerInput: 0,
    handbrake: false,
    nitro: false,
    maxSpeed: 64,
    accel: 28,
    handling: 2.9,
    dt: 0.05,
  });
  assert.ok(skid.vx > 5 && skid.vx < 10, 'Tire lateral grip should partially damp sideways skid without teleporting');
  assert.ok(Math.abs(skid.angularVel) < 1.5, 'Tire friction should gradually damp crash spin rate');
  assert.equal(skid.isDrifting, true, 'Heavy lateral velocity registers as drifting/skidding');
});

test('tactical police pursuit brakes cleanly instead of slamming into rear bumper when close', () => {
  const closeRear = computePolicePursuitSteering({
    px: 0,
    pz: -6.2,
    pHeading: 0,
    targetX: 0,
    targetZ: 0,
    targetVx: 0,
    targetVz: 10,
    targetHeading: 0,
    role: 'pursuer',
    wantedStars: 3,
    maxSpeed: 58,
    inVehicle: true,
  });
  assert.equal(closeRear.braking, true, 'Police directly behind bumper within 8.5m must actively brake');
  assert.ok(closeRear.targetSpeed < 10, 'Braking police cruiser must slow below target speed to avoid rear-ending');

  const farChase = computePolicePursuitSteering({
    px: 0,
    pz: -45,
    pHeading: 0,
    targetX: 0,
    targetZ: 0,
    targetVx: 0,
    targetVz: 18,
    targetHeading: 0,
    role: 'flanker',
    wantedStars: 3,
    maxSpeed: 58,
    inVehicle: true,
  });
  assert.equal(farChase.braking, false, 'Distant flanker cruiser should accelerate to intercept');
  assert.ok(farChase.targetSpeed > 25, 'Distant flanker should pursue at high speed');
});

test('close-range shot locks to belly (20 dmg) by default and climbs to headshot (100 dmg) when dragging mouse up', () => {
  const targets = [{ id: 'ped_0', x: 0, y: 0, z: 12, ko: false }];

  // Neutral close-range shot -> snaps cleanly to torso/belly ("flkerch") for 20 damage
  const bodyHit = resolveShotHitbox(
    {
      rayOriginX: 0,
      rayOriginY: 1.4,
      rayOriginZ: 0,
      rayDirX: 0.04,
      rayDirY: -0.02,
      rayDirZ: 1,
      playerX: 0,
      playerZ: 0,
      dragUpVelocity: 0,
    },
    targets
  );
  assert.equal(bodyHit.hit, true);
  assert.equal(bodyHit.hitZone, 'body');
  assert.equal(bodyHit.damage, 20);
  assert.ok(bodyHit.hitY < 1.3, 'Body lock should target belly/torso height');

  // Same shot while dragging mouse upward -> climbs smoothly to HEAD for 100 damage (instant KO!)
  const dragHead = resolveShotHitbox(
    {
      rayOriginX: 0,
      rayOriginY: 1.4,
      rayOriginZ: 0,
      rayDirX: 0.04,
      rayDirY: -0.02,
      rayDirZ: 1,
      playerX: 0,
      playerZ: 0,
      dragUpVelocity: 0.65,
    },
    targets
  );
  assert.equal(dragHead.hit, true);
  assert.equal(dragHead.hitZone, 'head');
  assert.equal(dragHead.damage, 100);
  assert.ok(dragHead.hitY >= 1.6, 'Drag headshot should snap impact to head height');

  // Direct manual head aim without drag velocity also scores 100 damage headshot
  const manualHead = resolveShotHitbox(
    {
      rayOriginX: 0,
      rayOriginY: 1.66,
      rayOriginZ: 0,
      rayDirX: 0,
      rayDirY: 0,
      rayDirZ: 1,
      playerX: 0,
      playerZ: 0,
      dragUpVelocity: 0,
    },
    targets
  );
  assert.equal(manualHead.hit, true);
  assert.equal(manualHead.hitZone, 'head');
  assert.equal(manualHead.damage, 100);
});

test('police exit patrol cars when closing in on foot or disabled, and carjacking ejects occupied drivers', () => {
  assert.equal(
    shouldPoliceExitVehicle({
      wantedStars: 1,
      occupantsInCar: 2,
      distToTarget: 14,
      cruiserSpeed: 4,
      targetSpeed: 2,
      targetInVehicle: false,
      cruiserHealth: 100,
      cruiserStunTimer: 0,
    }),
    true,
    'Officers must step out of patrol cruiser when near an on-foot wanted suspect'
  );

  assert.equal(
    shouldPoliceExitVehicle({
      wantedStars: 2,
      occupantsInCar: 2,
      distToTarget: 45,
      cruiserSpeed: 22,
      targetSpeed: 20,
      targetInVehicle: true,
      cruiserHealth: 100,
      cruiserStunTimer: 0,
    }),
    false,
    'Officers should remain inside cruiser during high-speed highway pursuit'
  );

  const civJack = computeCarjackOutcome({
    vehicleX: 10,
    vehicleZ: 20,
    vehicleHeading: 0,
    hasDriver: true,
    isPolice: false,
  });
  assert.equal(civJack.ejectedDriver, true);
  assert.equal(civJack.ejectedIsPolice, false);
  assert.ok(civJack.ejectX > 11.5, 'Driver must be pulled out beside the driver-side door');
  assert.equal(civJack.wantedHeatDelta, 40);

  const copJack = computeCarjackOutcome({
    vehicleX: 0,
    vehicleZ: 0,
    vehicleHeading: 0,
    hasDriver: true,
    isPolice: true,
  });
  assert.equal(copJack.ejectedIsPolice, true);
  assert.equal(copJack.wantedHeatDelta, 95);
});

test('8-way player locomotion decomposes strafe/backward velocity, detects 180 pivots, and enforces crouch stealth speed', () => {
  // Aiming north (camYaw = PI) while backing up (+Z) and strafing right (+X)
  const strafeBack = stepPlayerLocomotion({
    vx: 2.2,
    vz: 2.8,
    heading: Math.PI,
    moveX: 0.707,
    moveZ: 0.707,
    moveMag: 1,
    camYaw: Math.PI,
    sprinting: false,
    walking: false,
    crouching: false,
    aiming: true,
    inWater: false,
    grounded: true,
    rollTimer: 0,
    slideTimer: 0,
    vaultTimer: 0,
    dt: 0.05,
  });
  assert.ok(strafeBack.forwardNorm < -0.1, 'Backing up while facing camera should yield negative forwardNorm');
  assert.ok(strafeBack.strafeNorm > 0.1, 'Moving right while facing north should yield positive strafeNorm');

  // High-speed 180 sprint reversal triggers pivot flag
  const pivot = stepPlayerLocomotion({
    vx: 0,
    vz: 9.0,
    heading: 0,
    moveX: 0,
    moveZ: -1,
    moveMag: 1,
    camYaw: 0,
    sprinting: true,
    walking: false,
    crouching: false,
    aiming: false,
    inWater: false,
    grounded: true,
    rollTimer: 0,
    slideTimer: 0,
    vaultTimer: 0,
    dt: 0.05,
  });
  assert.equal(pivot.pivoting, true, 'Reversing direction at high sprint speed triggers pivot plant');

  // Crouch stealth speed cap
  let crouchVx = 0;
  let crouchVz = 0;
  for (let i = 0; i < 30; i++) {
    const c = stepPlayerLocomotion({
      vx: crouchVx,
      vz: crouchVz,
      heading: 0,
      moveX: 0,
      moveZ: 1,
      moveMag: 1,
      camYaw: 0,
      sprinting: false,
      walking: false,
      crouching: true,
      aiming: false,
      inWater: false,
      grounded: true,
      rollTimer: 0,
      slideTimer: 0,
      vaultTimer: 0,
      dt: 0.05,
    });
    crouchVx = c.vx;
    crouchVz = c.vz;
  }
  assert.ok(crouchVz > 2.0 && crouchVz < 3.0, 'Crouched stealth movement should settle around ~2.65 m/s');
});

test('upgraded humanoid poses (crouch, slide, vault, knockdown, 3-hit combo) produce valid lowered silhouettes', () => {
  const standing = computeHumanoidPose({
    locomotion: 'idle',
    stridePhase: 0,
    speedNorm: 0,
    turnRate: 0,
    breathTime: 0,
    aiming: false,
    recoil: 0,
    meleeProgress: 0,
    rollProgress: 0,
    landCompression: 0,
    verticalVelocity: 0,
  });
  const crouched = computeHumanoidPose({
    locomotion: 'crouch',
    stridePhase: 0,
    speedNorm: 0,
    turnRate: 0,
    breathTime: 0,
    aiming: true,
    twoHandedWeapon: true,
    recoil: 0,
    meleeProgress: 0,
    rollProgress: 0,
    landCompression: 0,
    verticalVelocity: 0,
  });
  const sliding = computeHumanoidPose({
    locomotion: 'slide',
    stridePhase: 0,
    speedNorm: 1,
    turnRate: 0,
    breathTime: 0,
    aiming: false,
    recoil: 0,
    meleeProgress: 0,
    rollProgress: 0,
    slideProgress: 0.5,
    landCompression: 0,
    verticalVelocity: 0,
  });
  const ragdoll = computeHumanoidPose({
    locomotion: 'knockdown',
    stridePhase: 0,
    speedNorm: 0,
    turnRate: 0,
    breathTime: 0,
    aiming: false,
    recoil: 0,
    meleeProgress: 0,
    rollProgress: 0,
    knockdownProgress: 1,
    landCompression: 0,
    verticalVelocity: 0,
  });

  assert.ok(crouched.pelvisY < standing.pelvisY - 0.25, 'Crouch pose must lower pelvis center of mass');
  assert.ok(sliding.pelvisY < crouched.pelvisY, 'Power-slide drops lower than crouch');
  assert.ok(ragdoll.pelvisY < 0.25, 'Ragdoll knockdown settles cleanly near ground level');
});

test('6-speed gearbox shifts up at high speed, roadblock holds position, and stealth crouch reduces police sight range', () => {
  const highSpeedDrive = stepVehicleRigidDrive({
    vx: 0,
    vz: 58,
    heading: 0,
    angularVel: 0,
    steerAngle: 0,
    throttle: 1,
    steerInput: 0,
    handbrake: false,
    nitro: false,
    maxSpeed: 72,
    accel: 32,
    handling: 3.0,
    dt: 0.05,
  });
  assert.ok(highSpeedDrive.gear >= 5, 'High forward velocity should shift into 5th or 6th gear');
  assert.ok(highSpeedDrive.rpmRatio > 0.2 && highSpeedDrive.rpmRatio <= 1, 'RPM ratio stays normalized');

  const roadblockCmd = computePolicePursuitSteering({
    px: 0,
    pz: 100,
    pHeading: Math.PI * 0.5,
    targetX: 0,
    targetZ: 0,
    targetVx: 0,
    targetVz: 25,
    targetHeading: 0,
    role: 'roadblock',
    wantedStars: 3,
    maxSpeed: 58,
    inVehicle: true,
  });
  assert.equal(roadblockCmd.braking, true, 'Distant roadblock unit holds stationary barricade');
  assert.equal(roadblockCmd.targetSpeed, 0);

  // At 55m distance, standing player is spotted (< 76m), while crouching player (0.62x = 47m) evades sight!
  const wanted2 = addWantedHeat({ stars: 0, heat: 0, cooldownTimer: 0, spotted: false }, 95);
  const standingCheck = stepWantedSystem(wanted2, 55, 1.0, 1.0);
  const crouchedCheck = stepWantedSystem(wanted2, 55, 1.0, 0.62);
  assert.equal(standingCheck.next.spotted, true);
  assert.equal(crouchedCheck.next.spotted, false, 'Crouch stealth shrinks police detection radius');
});

test('world layout includes Moroccan Petit Taxi, SWAT Tactical G-Units, Solaris Customs bays, and Mechanic catalog', () => {
  const layout = generateWorldLayout();
  assert.ok(layout.vehicles.some((v) => v.brand === 'petit_taxi'), 'Fleet includes Petit Taxi Solaris');
  assert.ok(layout.vehicles.some((v) => v.brand === 'swat_suv'), 'Fleet includes SWAT Tactical G-Unit');
  assert.equal(CUSTOMS_GARAGES.length, 2, 'Two Solaris Customs tuning bays exist');
  assert.ok(DELIVERABLE_VEHICLES.length >= 8, 'Mechanic Delivery catalog offers full fleet');

  for (const cg of CUSTOMS_GARAGES) {
    const driveInCheck = resolveCircleAABB(cg.x, cg.z, 2.0, layout.colliders);
    assert.equal(driveInCheck.hit, false, `Customs bay ${cg.id} center must be clear of building colliders`);
  }
});


