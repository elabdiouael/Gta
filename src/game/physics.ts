import { AABBCollider, HumanoidPose, LocomotionState } from './types';

export interface CircleCollisionResult {
  x: number;
  z: number;
  hit: boolean;
  normalX: number;
  normalZ: number;
  impactSpeed: number;
}

export function resolveCircleAABB(
  x: number,
  z: number,
  radius: number,
  colliders: AABBCollider[],
  vx = 0,
  vz = 0,
  currentY = 0
): CircleCollisionResult {
  let outX = x;
  let outZ = z;
  let hit = false;
  let normalX = 0;
  let normalZ = 0;
  let maxImpact = 0;

  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (currentY > c.maxY + 0.5) continue; // Flying or vaulting over obstacle!

    const closestX = Math.max(c.minX, Math.min(outX, c.maxX));
    const closestZ = Math.max(c.minZ, Math.min(outZ, c.maxZ));
    const dx = outX - closestX;
    const dz = outZ - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < radius * radius) {
      hit = true;
      let nx = 0;
      let nz = 0;
      let overlap = 0;

      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        nx = dx / dist;
        nz = dz / dist;
        overlap = radius - dist;
      } else {
        const dLeft = Math.abs(outX - c.minX);
        const dRight = Math.abs(c.maxX - outX);
        const dTop = Math.abs(outZ - c.minZ);
        const dBottom = Math.abs(c.maxZ - outZ);
        const minPen = Math.min(dLeft, dRight, dTop, dBottom);
        if (minPen === dLeft) {
          nx = -1;
          overlap = dLeft + radius;
        } else if (minPen === dRight) {
          nx = 1;
          overlap = dRight + radius;
        } else if (minPen === dTop) {
          nz = -1;
          overlap = dTop + radius;
        } else {
          nz = 1;
          overlap = dBottom + radius;
        }
      }

      outX += nx * overlap;
      outZ += nz * overlap;
      normalX = nx;
      normalZ = nz;

      const intoWall = -(vx * nx + vz * nz);
      if (intoWall > maxImpact) maxImpact = intoWall;
    }
  }

  return { x: outX, z: outZ, hit, normalX, normalZ, impactSpeed: maxImpact };
}

export interface PlayerLocomotionInput {
  vx: number;
  vz: number;
  heading: number;
  moveX: number;
  moveZ: number;
  moveMag: number;
  camYaw: number;
  sprinting: boolean;
  walking: boolean;
  crouching: boolean;
  aiming: boolean;
  inWater: boolean;
  grounded: boolean;
  rollTimer: number;
  slideTimer: number;
  vaultTimer: number;
  dt: number;
}

export interface PlayerLocomotionOutput {
  vx: number;
  vz: number;
  heading: number;
  turnRate: number;
  forwardNorm: number; // -1..1 in character local facing space
  strafeNorm: number; // -1..1 in character local right space
  accelLean: number; // -1..1 forward acceleration vs braking plant lean
  horizSpeed: number;
  pivoting: boolean;
}

/**
 * Next-Gen GTA On-Foot Character Locomotion Solver:
 * - Asymmetric responsive acceleration vs high-traction foot-plant braking
 * - 180-degree high-speed sprint pivot detection & momentum transfer
 * - True 8-way local velocity decomposition (forward/backward/left-strafe/right-strafe)
 *   for zero-moonwalk aiming & mouse-locked combat footwork
 * - Crouch stealth gait, high-speed tactical slide, dodge roll & car-hood parkour vaulting
 */
export function stepPlayerLocomotion(input: PlayerLocomotionInput): PlayerLocomotionOutput {
  const { dt } = input;
  const prevSpeed = Math.hypot(input.vx, input.vz);

  let targetSpeed = 0;
  let dirX = input.moveX;
  let dirZ = input.moveZ;

  if (input.vaultTimer > 0) {
    targetSpeed = 7.4;
    dirX = Math.sin(input.heading);
    dirZ = Math.cos(input.heading);
  } else if (input.slideTimer > 0) {
    // High-speed decaying tactical asphalt slide
    const slideFactor = Math.max(0.35, Math.min(1, input.slideTimer / 0.55));
    targetSpeed = 10.8 * slideFactor;
    dirX = Math.sin(input.heading);
    dirZ = Math.cos(input.heading);
  } else if (input.rollTimer > 0) {
    targetSpeed = 9.2;
    dirX = Math.sin(input.heading);
    dirZ = Math.cos(input.heading);
  } else if (input.moveMag > 0.01) {
    if (input.inWater) targetSpeed = 3.9;
    else if (input.crouching) targetSpeed = input.aiming ? 2.15 : 2.65;
    else if (input.aiming) targetSpeed = input.sprinting ? 5.2 : 3.45;
    else if (input.sprinting) targetSpeed = 10.2;
    else if (input.walking) targetSpeed = 2.65;
    else targetSpeed = 6.0;
  }

  // Detect sharp 180-degree sprint reversal pivot
  let pivoting = false;
  if (
    input.grounded &&
    !input.aiming &&
    input.moveMag > 0.2 &&
    prevSpeed > 5.2 &&
    input.rollTimer <= 0 &&
    input.slideTimer <= 0
  ) {
    const dot = (input.vx * dirX + input.vz * dirZ) / Math.max(prevSpeed, 0.001);
    if (dot < -0.55) {
      pivoting = true;
    }
  }

  // Asymmetric responsive ground acceleration vs crisp stop-plant deceleration
  const isAccelerating = targetSpeed > prevSpeed - 0.2 && input.moveMag > 0.05;
  const accelK = !input.grounded
    ? 4.2
    : input.slideTimer > 0
    ? 7.5
    : pivoting
    ? 17.5
    : isAccelerating
    ? 15.5
    : 19.0;

  const dampAlpha = 1 - Math.exp(-accelK * dt);
  const vx = input.vx + (dirX * targetSpeed - input.vx) * dampAlpha;
  const vz = input.vz + (dirZ * targetSpeed - input.vz) * dampAlpha;
  const horizSpeed = Math.hypot(vx, vz);

  // Compute heading & angular turn rate
  let desiredHeading = input.heading;
  if (input.aiming && input.rollTimer <= 0 && input.slideTimer <= 0 && input.vaultTimer <= 0) {
    desiredHeading = input.camYaw;
  } else if (input.moveMag > 0.05 && input.rollTimer <= 0 && input.slideTimer <= 0 && input.vaultTimer <= 0) {
    desiredHeading = Math.atan2(dirX, dirZ);
  }

  let diff = desiredHeading - input.heading;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;

  const turnSpeedK = input.aiming ? 22 : pivoting ? 18 : 14.5;
  const rotStep = diff * (1 - Math.exp(-turnSpeedK * dt));
  const heading = input.heading + rotStep;
  const turnRate = rotStep / Math.max(dt, 0.001);

  // Decompose world velocity into character local basis: Forward (sinH, cosH) & Right (-cosH, sinH)
  const fwdBasisX = Math.sin(heading);
  const fwdBasisZ = Math.cos(heading);
  const rightBasisX = -Math.cos(heading);
  const rightBasisZ = Math.sin(heading);

  const localFwd = vx * fwdBasisX + vz * fwdBasisZ;
  const localRight = vx * rightBasisX + vz * rightBasisZ;

  const forwardNorm = Math.max(-1, Math.min(1, localFwd / 10.2));
  const strafeNorm = Math.max(-1, Math.min(1, localRight / 5.5));

  const rawAccel = (horizSpeed - prevSpeed) / Math.max(dt, 0.001);
  const accelLean = Math.max(-1, Math.min(1, rawAccel / 24));

  return {
    vx,
    vz,
    heading,
    turnRate,
    forwardNorm,
    strafeNorm,
    accelLean,
    horizSpeed,
    pivoting,
  };
}

export interface VehicleKinematicsInput {
  speed: number;
  heading: number;
  steerAngle: number;
  throttle: number; // -1..1
  steerInput: number; // -1..1
  handbrake: boolean;
  nitro: boolean;
  maxSpeed: number;
  accel: number;
  handling: number;
  dt: number;
}

export interface VehicleKinematicsOutput {
  speed: number;
  heading: number;
  steerAngle: number;
  vx: number;
  vz: number;
  bodyPitch: number;
  bodyRoll: number;
  isDrifting: boolean;
}

export function stepVehicleKinematics(input: VehicleKinematicsInput): VehicleKinematicsOutput {
  const { dt, maxSpeed, accel, handling } = input;
  const effectiveMax = input.nitro ? maxSpeed * 1.28 : maxSpeed;
  const effectiveAccel = input.nitro ? accel * 1.55 : accel;

  let speed = input.speed;
  const prevSpeed = speed;

  if (input.throttle > 0.01) {
    const accelFactor = Math.max(0.22, 1 - Math.max(0, speed) / (effectiveMax * 1.15));
    speed += input.throttle * effectiveAccel * accelFactor * dt;
  } else if (input.throttle < -0.01) {
    if (speed > 1.5) {
      speed -= effectiveAccel * 1.85 * dt;
    } else {
      speed += input.throttle * effectiveAccel * 0.65 * dt;
    }
  } else {
    const drag = Math.sign(speed) * Math.min(Math.abs(speed), (4.5 + Math.abs(speed) * 0.25) * dt);
    speed -= drag;
  }

  if (input.handbrake) {
    const brakeDecel = Math.sign(speed) * Math.min(Math.abs(speed), 19 * dt);
    speed -= brakeDecel;
  }

  speed = Math.max(-maxSpeed * 0.35, Math.min(effectiveMax, speed));

  const targetSteer = input.steerInput * 0.52;
  const steerLerp = 1 - Math.exp(-10 * dt);
  const steerAngle = input.steerAngle + (targetSteer - input.steerAngle) * steerLerp;

  const absSpeed = Math.abs(speed);
  const speedTurnScale = Math.min(1, absSpeed / 6.5) * (1 / (1 + absSpeed * 0.016));
  const driftMultiplier = input.handbrake && absSpeed > 8 ? 1.55 : 1.0;
  const reverseSign = speed >= -0.05 ? 1 : -1;

  const yawDelta = -steerAngle * handling * speedTurnScale * driftMultiplier * reverseSign * dt;
  const heading = input.heading + yawDelta;

  const isDrifting =
    (input.handbrake && absSpeed > 9 && Math.abs(input.steerInput) > 0.2) ||
    (absSpeed > 26 && Math.abs(steerAngle) > 0.36);

  const forwardX = Math.sin(heading);
  const forwardZ = Math.cos(heading);
  const vx = forwardX * speed;
  const vz = forwardZ * speed;

  const longAccel = (speed - prevSpeed) / Math.max(dt, 0.001);
  const bodyPitch = Math.max(-0.085, Math.min(0.085, -longAccel * 0.0028));
  const lateralG = steerAngle * Math.min(absSpeed, 45) * 0.0085 * reverseSign;
  const bodyRoll = Math.max(-0.14, Math.min(0.14, lateralG * (isDrifting ? 1.35 : 1.0)));

  return {
    speed,
    heading,
    steerAngle,
    vx,
    vz,
    bodyPitch,
    bodyRoll,
    isDrifting,
  };
}

export interface VehicleBodyState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  angularVel: number;
  halfW: number;
  halfL: number;
  mass: number;
}

export interface VehicleCollisionResult {
  hit: boolean;
  normalX: number;
  normalZ: number;
  penetration: number;
  impactSpeed: number;
  contactX: number;
  contactZ: number;
  damageA: number;
  damageB: number;
}

function getOBBCorners(b: VehicleBodyState): Array<{ x: number; z: number }> {
  const sinH = Math.sin(b.heading);
  const cosH = Math.cos(b.heading);
  const fx = sinH * b.halfL;
  const fz = cosH * b.halfL;
  const rx = cosH * b.halfW;
  const rz = -sinH * b.halfW;
  return [
    { x: b.x + fx + rx, z: b.z + fz + rz },
    { x: b.x + fx - rx, z: b.z + fz - rz },
    { x: b.x - fx - rx, z: b.z - fz - rz },
    { x: b.x - fx + rx, z: b.z - fz + rz },
  ];
}

function projectCorners(corners: Array<{ x: number; z: number }>, ax: number, az: number): [number, number] {
  let min = corners[0].x * ax + corners[0].z * az;
  let max = min;
  for (let i = 1; i < 4; i++) {
    const p = corners[i].x * ax + corners[i].z * az;
    if (p < min) min = p;
    if (p > max) max = p;
  }
  return [min, max];
}

export function resolveVehicleOBBCollision(
  a: VehicleBodyState,
  b: VehicleBodyState
): VehicleCollisionResult {
  const maxR = Math.hypot(a.halfW, a.halfL) + Math.hypot(b.halfW, b.halfL) + 0.1;
  const dxCenter = a.x - b.x;
  const dzCenter = a.z - b.z;
  if (dxCenter * dxCenter + dzCenter * dzCenter > maxR * maxR) {
    return { hit: false, normalX: 0, normalZ: 0, penetration: 0, impactSpeed: 0, contactX: 0, contactZ: 0, damageA: 0, damageB: 0 };
  }

  const cornersA = getOBBCorners(a);
  const cornersB = getOBBCorners(b);

  const axes = [
    { x: Math.sin(a.heading), z: Math.cos(a.heading) },
    { x: Math.cos(a.heading), z: -Math.sin(a.heading) },
    { x: Math.sin(b.heading), z: Math.cos(b.heading) },
    { x: Math.cos(b.heading), z: -Math.sin(b.heading) },
  ];

  let minOverlap = Infinity;
  let bestNx = 0;
  let bestNz = 0;

  for (let i = 0; i < 4; i++) {
    const ax = axes[i].x;
    const az = axes[i].z;
    const [minA, maxA] = projectCorners(cornersA, ax, az);
    const [minB, maxB] = projectCorners(cornersB, ax, az);
    const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
    if (overlap <= 0) {
      return { hit: false, normalX: 0, normalZ: 0, penetration: 0, impactSpeed: 0, contactX: 0, contactZ: 0, damageA: 0, damageB: 0 };
    }
    if (overlap < minOverlap) {
      minOverlap = overlap;
      bestNx = ax;
      bestNz = az;
    }
  }

  if (dxCenter * bestNx + dzCenter * bestNz < 0) {
    bestNx = -bestNx;
    bestNz = -bestNz;
  }

  const invMassA = 1 / Math.max(200, a.mass);
  const invMassB = 1 / Math.max(200, b.mass);
  const invMassSum = invMassA + invMassB;

  const sep = minOverlap + 0.02;
  a.x += bestNx * sep * (invMassA / invMassSum);
  a.z += bestNz * sep * (invMassA / invMassSum);
  b.x -= bestNx * sep * (invMassB / invMassSum);
  b.z -= bestNz * sep * (invMassB / invMassSum);

  let minProjA = Infinity;
  let maxProjB = -Infinity;
  let deepA = cornersA[0];
  let deepB = cornersB[0];
  for (let i = 0; i < 4; i++) {
    const pA = cornersA[i].x * bestNx + cornersA[i].z * bestNz;
    if (pA < minProjA) {
      minProjA = pA;
      deepA = cornersA[i];
    }
    const pB = cornersB[i].x * bestNx + cornersB[i].z * bestNz;
    if (pB > maxProjB) {
      maxProjB = pB;
      deepB = cornersB[i];
    }
  }
  const bestContactX = (deepA.x + deepB.x) * 0.5;
  const bestContactZ = (deepA.z + deepB.z) * 0.5;

  const rAx = bestContactX - a.x;
  const rAz = bestContactZ - a.z;
  const rBx = bestContactX - b.x;
  const rBz = bestContactZ - b.z;

  const invIA = 1 / (a.mass * ((a.halfW * a.halfW + a.halfL * a.halfL) * 0.65));
  const invIB = 1 / (b.mass * ((b.halfW * b.halfW + b.halfL * b.halfL) * 0.65));

  const vAx = a.vx + a.angularVel * rAz;
  const vAz = a.vz - a.angularVel * rAx;
  const vBx = b.vx + b.angularVel * rBz;
  const vBz = b.vz - b.angularVel * rBx;

  const rvx = vAx - vBx;
  const rvz = vAz - vBz;
  const velAlongNormal = rvx * bestNx + rvz * bestNz;

  const impactSpeed = Math.max(0, -velAlongNormal);

  if (velAlongNormal < 0) {
    const restitution = 0.26;
    const rACrossN = rAx * bestNz - rAz * bestNx;
    const rBCrossN = rBx * bestNz - rBz * bestNx;

    const denom = invMassSum + rACrossN * rACrossN * invIA + rBCrossN * rBCrossN * invIB;
    const j = (-(1 + restitution) * velAlongNormal) / Math.max(1e-5, denom);

    const impX = j * bestNx;
    const impZ = j * bestNz;

    a.vx += impX * invMassA;
    a.vz += impZ * invMassA;
    b.vx -= impX * invMassB;
    b.vz -= impZ * invMassB;

    a.angularVel = Math.max(-5.5, Math.min(5.5, a.angularVel + (rAz * impX - rAx * impZ) * invIA * 0.9));
    b.angularVel = Math.max(-5.5, Math.min(5.5, b.angularVel - (rBz * impX - rBx * impZ) * invIB * 0.9));

    const tx = -bestNz;
    const tz = bestNx;
    const velAlongTan = rvx * tx + rvz * tz;
    const rACrossT = rAx * tz - rAz * tx;
    const rBCrossT = rBx * tz - rBz * tx;
    const denomT = invMassSum + rACrossT * rACrossT * invIA + rBCrossT * rBCrossT * invIB;
    const jtRaw = -velAlongTan / Math.max(1e-5, denomT);
    const maxFriction = j * 0.42;
    const jt = Math.max(-maxFriction, Math.min(maxFriction, jtRaw));

    const fImpX = jt * tx;
    const fImpZ = jt * tz;
    a.vx += fImpX * invMassA;
    a.vz += fImpZ * invMassA;
    b.vx -= fImpX * invMassB;
    b.vz -= fImpZ * invMassB;
  }

  const baseDmg = impactSpeed > 4 ? (impactSpeed - 4) * 1.15 : 0;
  const damageA = Math.min(34, baseDmg * (b.mass / (a.mass + b.mass)) * 2);
  const damageB = Math.min(34, baseDmg * (a.mass / (a.mass + b.mass)) * 2);

  return {
    hit: true,
    normalX: bestNx,
    normalZ: bestNz,
    penetration: minOverlap,
    impactSpeed,
    contactX: bestContactX,
    contactZ: bestContactZ,
    damageA,
    damageB,
  };
}

export interface VehicleRigidDriveInput {
  vx: number;
  vz: number;
  heading: number;
  angularVel: number;
  steerAngle: number;
  throttle: number;
  steerInput: number;
  handbrake: boolean;
  nitro: boolean;
  maxSpeed: number;
  accel: number;
  handling: number;
  health?: number;
  dt: number;
}

export interface VehicleRigidDriveOutput {
  vx: number;
  vz: number;
  speed: number;
  heading: number;
  angularVel: number;
  steerAngle: number;
  bodyPitch: number;
  bodyRoll: number;
  isDrifting: boolean;
  gear: number;
  rpmRatio: number;
}

/**
 * Upgraded 2D Velocity-Vector Automotive Dynamics with 6-Speed Gearbox Torque Curve,
 * Counter-Steer Drift Stabilization, Burnout Launch, and Engine Health Scaling.
 */
export function stepVehicleRigidDrive(input: VehicleRigidDriveInput): VehicleRigidDriveOutput {
  const { dt, maxSpeed, accel, handling } = input;
  const healthFactor = input.health !== undefined && input.health < 35 ? 0.72 + (input.health / 35) * 0.28 : 1.0;
  const effectiveMax = (input.nitro ? maxSpeed * 1.3 : maxSpeed) * healthFactor;
  const effectiveAccel = (input.nitro ? accel * 1.58 : accel) * healthFactor;

  const fx = Math.sin(input.heading);
  const fz = Math.cos(input.heading);
  const rx = Math.cos(input.heading);
  const rz = -Math.sin(input.heading);

  let vFwd = input.vx * fx + input.vz * fz;
  let vLat = input.vx * rx + input.vz * rz;
  const prevFwd = vFwd;

  // 6-speed gearbox ratio simulation
  const speedRatio = Math.max(0, Math.min(1, Math.abs(vFwd) / Math.max(1, maxSpeed)));
  const gearThresholds = [0, 0.16, 0.34, 0.54, 0.74, 0.9];
  let gear = vFwd < -0.5 ? -1 : 1;
  if (gear > 0) {
    for (let g = 5; g >= 0; g--) {
      if (speedRatio >= gearThresholds[g]) {
        gear = g + 1;
        break;
      }
    }
  }
  const lowThresh = gear > 0 ? gearThresholds[gear - 1] : 0;
  const highThresh = gear > 0 && gear < 6 ? gearThresholds[gear] : 1.05;
  const gearSpan = Math.max(0.1, highThresh - lowThresh);
  const rpmRatio =
    gear < 0
      ? Math.min(1, 0.28 + (Math.abs(vFwd) / (maxSpeed * 0.35)) * 0.65)
      : Math.min(1, Math.max(0.18, 0.24 + ((speedRatio - lowThresh) / gearSpan) * 0.74 + (input.throttle > 0 ? 0.08 : 0)));

  // Torque boost in lower gears for punchy supercar launch
  const gearTorque = gear <= 2 ? 1.12 : gear <= 4 ? 1.02 : 0.94;

  if (input.throttle > 0.01) {
    const accelFactor = Math.max(0.24, 1 - Math.max(0, vFwd) / (effectiveMax * 1.16)) * gearTorque;
    vFwd += input.throttle * effectiveAccel * accelFactor * dt;
  } else if (input.throttle < -0.01) {
    if (vFwd > 1.5) {
      vFwd -= effectiveAccel * 2.05 * dt;
    } else {
      vFwd += input.throttle * effectiveAccel * 0.68 * dt;
    }
  } else {
    const drag = Math.sign(vFwd) * Math.min(Math.abs(vFwd), (4.0 + Math.abs(vFwd) * 0.22) * dt);
    vFwd -= drag;
  }

  if (input.handbrake) {
    const brakeDecel = Math.sign(vFwd) * Math.min(Math.abs(vFwd), 16.5 * dt);
    vFwd -= brakeDecel;
  }

  vFwd = Math.max(-maxSpeed * 0.36, Math.min(effectiveMax, vFwd));

  // Speed-sensitive steering angle + quick counter-steer rack response
  const absFwd = Math.abs(vFwd);
  const highSpeedLock = 1 / (1 + Math.max(0, absFwd - 28) * 0.008);
  const targetSteer = input.steerInput * 0.54 * highSpeedLock;
  const steerAngle = input.steerAngle + (targetSteer - input.steerAngle) * (1 - Math.exp(-12 * dt));

  const speedTurnScale = Math.min(1, absFwd / 5.5) * (1 / (1 + absFwd * 0.014));
  const driftMult = input.handbrake && absFwd > 7.5 ? 1.55 : 1.0;
  const reverseSign = vFwd >= -0.05 ? 1 : -1;

  const steerYawRate = -steerAngle * handling * speedTurnScale * driftMult * reverseSign;
  const angularVel = input.angularVel * Math.exp(-4.8 * dt);
  const heading = input.heading + (steerYawRate + angularVel) * dt;

  const nFx = Math.sin(heading);
  const nFz = Math.cos(heading);
  const nRx = Math.cos(heading);
  const nRz = -Math.sin(heading);

  const rawVx = fx * vFwd + rx * vLat;
  const rawVz = fz * vFwd + rz * vLat;
  const newFwd = rawVx * nFx + rawVz * nFz;
  const rawLat = rawVx * nRx + rawVz * nRz;

  // Progressive tire lateral slip grip: buttery handbrake power-slides with clean recovery
  const lateralGrip = input.handbrake ? 1.95 : Math.abs(rawLat) > 4.5 ? 5.6 : 8.2;
  const dampedLat = rawLat * Math.exp(-lateralGrip * dt);

  const outVx = nFx * newFwd + nRx * dampedLat;
  const outVz = nFz * newFwd + nRz * dampedLat;

  const isDrifting =
    Math.abs(dampedLat) > 2.4 ||
    (input.handbrake && absFwd > 8.5 && Math.abs(input.steerInput) > 0.18) ||
    (absFwd > 25 && Math.abs(steerAngle) > 0.35);

  const longAccel = (newFwd - prevFwd) / Math.max(dt, 0.001);
  const bodyPitch = Math.max(-0.095, Math.min(0.095, -longAccel * 0.0028));
  const lateralG = steerAngle * Math.min(absFwd, 45) * 0.0082 * reverseSign + dampedLat * 0.014;
  const bodyRoll = Math.max(-0.16, Math.min(0.16, lateralG));

  return {
    vx: outVx,
    vz: outVz,
    speed: newFwd,
    heading,
    angularVel,
    steerAngle,
    bodyPitch,
    bodyRoll,
    isDrifting,
    gear,
    rpmRatio,
  };
}

export interface PolicePursuitInput {
  px: number;
  pz: number;
  pHeading: number;
  targetX: number;
  targetZ: number;
  targetVx: number;
  targetVz: number;
  targetHeading: number;
  role: 'pursuer' | 'flanker' | 'interceptor' | 'roadblock';
  wantedStars: number;
  maxSpeed: number;
  inVehicle: boolean;
}

export interface PolicePursuitCommand {
  desiredHeading: number;
  targetSpeed: number;
  braking: boolean;
}

/**
 * Multi-Unit Tactical SC-PD Pursuit AI:
 * - 'pursuer': Paces behind or pulls alongside on an adjacent lane (never blindly rear-ends!)
 * - 'flanker': Leads ahead + wide lateral offset to box in at intersections
 * - 'interceptor': Aggressive PIT-position maneuver at 3+ stars (targets rear quarter panel!)
 * - 'roadblock': Holds angled barricade stance across avenue until suspect breaches close range!
 */
export function computePolicePursuitSteering(input: PolicePursuitInput): PolicePursuitCommand {
  const dx = input.targetX - input.px;
  const dz = input.targetZ - input.pz;
  const dist = Math.hypot(dx, dz);
  const targetSpeedMag = Math.hypot(input.targetVx, input.targetVz);

  if (input.role === 'roadblock' && dist > 20) {
    // Hold angled roadblock barricade across avenue until suspect breaks past!
    return {
      desiredHeading: input.pHeading,
      targetSpeed: 0,
      braking: true,
    };
  }

  const sideX = Math.cos(input.targetHeading);
  const sideZ = -Math.sin(input.targetHeading);
  const fwdX = Math.sin(input.targetHeading);
  const fwdZ = Math.cos(input.targetHeading);

  const relSide = dx * sideX + dz * sideZ >= 0 ? -1 : 1;

  let aimX = input.targetX;
  let aimZ = input.targetZ;

  if (input.role === 'flanker') {
    const leadTime = Math.min(1.7, dist / 26);
    aimX = input.targetX + input.targetVx * leadTime + sideX * relSide * 6.0;
    aimZ = input.targetZ + input.targetVz * leadTime + sideZ * relSide * 6.0;
  } else if (input.role === 'interceptor' && input.inVehicle && input.wantedStars >= 3) {
    // Tactical PIT position: aim for suspect's rear-left or rear-right quarter panel when close
    if (dist < 16) {
      aimX = input.targetX - fwdX * 1.8 + sideX * relSide * 2.3;
      aimZ = input.targetZ - fwdZ * 1.8 + sideZ * relSide * 2.3;
    } else {
      const leadTime = Math.min(1.2, dist / 32);
      aimX = input.targetX + input.targetVx * leadTime + sideX * relSide * 3.5;
      aimZ = input.targetZ + input.targetVz * leadTime + sideZ * relSide * 3.5;
    }
  } else {
    if (input.inVehicle) {
      if (dist < 14) {
        aimX = input.targetX + fwdX * 2.5 + sideX * relSide * 4.8;
        aimZ = input.targetZ + fwdZ * 2.5 + sideZ * relSide * 4.8;
      } else {
        aimX = input.targetX - fwdX * 9.5 + sideX * relSide * 2.2;
        aimZ = input.targetZ - fwdZ * 9.5 + sideZ * relSide * 2.2;
      }
    } else {
      aimX = input.targetX + sideX * relSide * 4.8;
      aimZ = input.targetZ + sideZ * relSide * 4.8;
    }
  }

  const desiredHeading = Math.atan2(aimX - input.px, aimZ - input.pz);
  const chaseCap = Math.min(input.maxSpeed * 0.88, 23 + input.wantedStars * 6.2);

  let targetSpeed = chaseCap;
  let braking = false;

  const fwdToTargetDot =
    (Math.sin(input.pHeading) * dx + Math.cos(input.pHeading) * dz) / Math.max(dist, 0.01);

  if (!input.inVehicle && dist < 10.5) {
    targetSpeed = 0;
    braking = true;
  } else if (dist < 8.5 && fwdToTargetDot > 0.65 && input.role !== 'interceptor') {
    targetSpeed = Math.max(0, targetSpeedMag * 0.72 - 4);
    braking = true;
  } else if (dist < 15 && input.role === 'pursuer' && fwdToTargetDot > 0.7) {
    targetSpeed = Math.min(chaseCap, Math.max(6, targetSpeedMag + 3.5));
  }

  return { desiredHeading, targetSpeed, braking };
}

export interface WantedState {
  stars: number;
  heat: number;
  cooldownTimer: number;
  spotted: boolean;
}

export function addWantedHeat(state: WantedState, heatDelta: number): WantedState {
  const heat = Math.min(550, state.heat + heatDelta);
  let stars = state.stars;
  if (heat >= 400) stars = Math.max(stars, 5);
  else if (heat >= 280) stars = Math.max(stars, 4);
  else if (heat >= 170) stars = Math.max(stars, 3);
  else if (heat >= 85) stars = Math.max(stars, 2);
  else if (heat >= 25) stars = Math.max(stars, 1);

  return {
    stars,
    heat,
    cooldownTimer: stars > 0 ? 16 + stars * 2 : 0,
    spotted: true,
  };
}

export function stepWantedSystem(
  state: WantedState,
  policeDistance: number,
  dt: number,
  stealthMultiplier = 1.0
): { next: WantedState; escaped: boolean } {
  if (state.stars <= 0) {
    return {
      next: { stars: 0, heat: Math.max(0, state.heat - 5 * dt), cooldownTimer: 0, spotted: false },
      escaped: false,
    };
  }

  const sightRadius = (68 + state.stars * 4) * stealthMultiplier;
  const spotted = policeDistance < sightRadius;
  if (spotted) {
    return {
      next: {
        ...state,
        cooldownTimer: 16 + state.stars * 2,
        spotted: true,
      },
      escaped: false,
    };
  }

  const nextTimer = state.cooldownTimer - dt;
  if (nextTimer <= 0) {
    return {
      next: {
        stars: 0,
        heat: 0,
        cooldownTimer: 0,
        spotted: false,
      },
      escaped: true,
    };
  }

  return {
    next: {
      ...state,
      cooldownTimer: nextTimer,
      spotted: false,
    },
    escaped: false,
  };
}

export interface HumanoidPoseInput {
  locomotion: LocomotionState;
  stridePhase: number;
  speedNorm: number; // 0..1 (1 = full sprint)
  forwardNorm?: number; // -1..1 signed forward gait direction
  strafeNorm?: number; // -1..1 signed lateral strafe direction
  accelLean?: number; // -1..1 acceleration/braking pitch
  turnRate: number; // rad/s
  breathTime: number;
  lookYaw?: number;
  lookPitch?: number;
  aiming: boolean;
  twoHandedWeapon?: boolean;
  recoil: number; // 0..1
  meleeProgress: number; // 0..1
  meleeComboStep?: number; // 0, 1, 2
  rollProgress: number; // 0..1
  slideProgress?: number; // 0..1
  vaultProgress?: number; // 0..1
  knockdownProgress?: number; // 0..1
  landCompression: number; // 0..1
  verticalVelocity: number;
}

/**
 * Computes anatomically grounded procedural joint angles for our upgraded humanoid rig.
 * Supports 8-way directional strafing & backward walking, contrapposto idle, crouch stealth,
 * tactical power-slide, car-hood parkour vault, 3-hit martial arts melee combo, and ragdoll knockdown.
 */
export function computeHumanoidPose(input: HumanoidPoseInput): HumanoidPose {
  const {
    locomotion,
    stridePhase,
    speedNorm,
    turnRate,
    breathTime,
    aiming,
    recoil,
    meleeProgress,
    rollProgress,
    landCompression,
    verticalVelocity,
  } = input;

  const fwdDir = input.forwardNorm !== undefined ? (input.forwardNorm < -0.08 ? -1 : 1) : 1;
  const strafe = input.strafeNorm ?? 0;
  const accelLean = input.accelLean ?? 0;
  const lookYaw = Math.max(-0.55, Math.min(0.55, input.lookYaw ?? 0));
  const lookPitch = Math.max(-0.35, Math.min(0.35, input.lookPitch ?? 0));

  let pelvisX = 0;
  let pelvisY = 0.96;
  let pelvisPitch = 0;
  let pelvisRoll = 0;
  let pelvisYaw = 0;
  let spinePitch = 0;
  let spineRoll = 0;
  let spineYaw = 0;
  let headYaw = 0;
  let headPitch = 0;

  let leftHipX = 0;
  let leftHipZ = 0.03;
  let leftKneeX = 0.05;
  let leftAnkleX = -0.04;

  let rightHipX = 0;
  let rightHipZ = -0.03;
  let rightKneeX = 0.05;
  let rightAnkleX = -0.04;

  let leftShoulderX = 0.04;
  let leftShoulderZ = 0.14;
  let leftElbowX = -0.2;

  let rightShoulderX = 0.04;
  let rightShoulderZ = -0.14;
  let rightElbowX = -0.2;

  let bodyScaleX = 1;
  let bodyScaleY = 1;

  if (locomotion === 'idle') {
    const breath = Math.sin(breathTime * 2.1);
    const sway = Math.sin(breathTime * 0.85);
    pelvisX = sway * 0.018;
    pelvisY = 0.96 + breath * 0.008;
    pelvisRoll = sway * 0.03;
    spinePitch = 0.02 + breath * 0.018;
    spineRoll = -sway * 0.022;
    spineYaw = -sway * 0.04 + lookYaw * 0.25;
    headYaw = Math.sin(breathTime * 0.55) * 0.08 + lookYaw * 0.65;
    headPitch = Math.sin(breathTime * 0.4) * 0.03 + lookPitch * 0.65;
    leftKneeX = 0.04 + Math.max(0, sway) * 0.06;
    rightKneeX = 0.04 + Math.max(0, -sway) * 0.06;
    leftShoulderX = 0.04 + sway * 0.03;
    rightShoulderX = 0.04 - sway * 0.03;
    leftElbowX = -0.22 - breath * 0.03;
    rightElbowX = -0.22 - breath * 0.03;
  } else if (locomotion === 'crouch' || locomotion === 'crouch_walk') {
    const moving = locomotion === 'crouch_walk' && speedNorm > 0.02;
    const phase = stridePhase * fwdDir;
    const s = moving ? Math.sin(phase) : 0;
    const c = moving ? Math.cos(phase) : 0;
    const breath = Math.sin(breathTime * 2.2);

    pelvisY = 0.65 + (moving ? -Math.cos(phase * 2) * 0.028 : breath * 0.006);
    pelvisPitch = 0.14;
    spinePitch = 0.26;
    spineYaw = -s * 0.12 + lookYaw * 0.2;
    headYaw = lookYaw * 0.55;
    headPitch = -0.28 + lookPitch * 0.5;

    leftHipX = -0.78 - s * 0.36;
    leftKneeX = 1.12 + Math.max(0, -c) * 0.38;
    leftAnkleX = -0.32;

    rightHipX = -0.78 + s * 0.36;
    rightKneeX = 1.12 + Math.max(0, c) * 0.38;
    rightAnkleX = -0.32;

    leftHipZ = 0.08 + strafe * 0.18 * c;
    rightHipZ = -0.08 + strafe * 0.18 * c;

    leftShoulderX = -0.25 + s * 0.28;
    rightShoulderX = -0.25 - s * 0.28;
    leftElbowX = -0.65;
    rightElbowX = -0.65;
  } else if (locomotion === 'walk' || locomotion === 'jog' || locomotion === 'sprint') {
    const phase = stridePhase * fwdDir;
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    const armLag = Math.sin(phase - 0.28);
    const dbl = Math.cos(phase * 2);

    const amp = 0.38 + speedNorm * 0.64;
    const armAmp = 0.34 + speedNorm * 0.74;
    const bobAmp = 0.024 + speedNorm * 0.056;

    // Lateral weight transfer + strafe hip shift
    pelvisX = s * 0.022 + strafe * 0.04;
    pelvisY = 0.95 - speedNorm * 0.048 - dbl * bobAmp;

    // Forward athletic lean + dynamic acceleration/braking pitch
    pelvisPitch = (0.04 + speedNorm * 0.22) * fwdDir + accelLean * 0.12;
    spinePitch = (0.03 + speedNorm * 0.19) * fwdDir + accelLean * 0.14;

    // Counter-rotating pelvis vs shoulders
    pelvisYaw = s * (0.09 + speedNorm * 0.13) - strafe * 0.22;
    spineYaw = -s * (0.13 + speedNorm * 0.22) + strafe * 0.15;

    // Banking into sharp turns & lateral strafes
    const bankAngle = Math.max(-0.24, Math.min(0.24, -turnRate * 0.08 * (0.4 + speedNorm) - strafe * 0.11));
    pelvisRoll = bankAngle;
    spineRoll = bankAngle * 0.55;

    headYaw = Math.max(-0.42, Math.min(0.42, turnRate * 0.11 + lookYaw * 0.45)) - spineYaw * 0.5;
    headPitch = -spinePitch * 0.65 + lookPitch * 0.35;

    // Left leg: swing + recovery knee bend + heel-strike dorsiflexion to toe push-off
    leftHipX = -s * amp;
    const leftSwing = Math.max(0, -c);
    const leftHeelStrike = Math.max(0, s) * (1 - leftSwing);
    leftKneeX = 0.11 + leftSwing * (0.68 + speedNorm * 0.78) + Math.max(0, s) * 0.16;
    leftAnkleX = -leftHipX * 0.32 - leftSwing * 0.26 + leftHeelStrike * 0.18;

    // Right leg: 180 deg out of phase
    rightHipX = s * amp;
    const rightSwing = Math.max(0, c);
    const rightHeelStrike = Math.max(0, -s) * (1 - rightSwing);
    rightKneeX = 0.11 + rightSwing * (0.68 + speedNorm * 0.78) + Math.max(0, -s) * 0.16;
    rightAnkleX = -rightHipX * 0.32 - rightSwing * 0.26 + rightHeelStrike * 0.18;

    // Lateral strafe hip abduction/adduction crossover step
    const strafeStep = strafe * 0.26;
    leftHipZ = 0.03 + Math.max(-0.18, s * strafeStep);
    rightHipZ = -0.03 + Math.min(0.18, s * strafeStep);

    // Counter-swinging arms with natural secondary forearm phase lag
    leftShoulderX = s * armAmp;
    rightShoulderX = -s * armAmp;
    leftShoulderZ = 0.14 + speedNorm * 0.08;
    rightShoulderZ = -0.14 - speedNorm * 0.08;
    leftElbowX = -0.34 - speedNorm * 0.88 - Math.max(0, -armLag) * 0.38;
    rightElbowX = -0.34 - speedNorm * 0.88 - Math.max(0, armLag) * 0.38;
  } else if (locomotion === 'slide') {
    // High-speed low-profile tactical baseball/parkour slide!
    const t = Math.max(0, Math.min(1, input.slideProgress ?? 0.5));
    const settle = Math.sin(t * Math.PI);
    pelvisY = 0.36 + (1 - settle) * 0.12;
    pelvisPitch = -0.68;
    pelvisYaw = 0.28;
    spinePitch = 0.35;
    headPitch = 0.22;
    // Lead right leg extended forward, left leg tucked beneath
    rightHipX = -0.55;
    rightKneeX = 0.18;
    rightAnkleX = 0.25;
    leftHipX = -0.95;
    leftKneeX = 1.55;
    leftHipZ = 0.32;
    // Left hand trailing near asphalt for balance, right arm ready
    leftShoulderX = 0.45;
    leftShoulderZ = 0.52;
    leftElbowX = -0.25;
    rightShoulderX = -0.85;
    rightElbowX = -0.65;
  } else if (locomotion === 'vault') {
    // Athletic one-handed car-hood parkour vault!
    const t = Math.max(0, Math.min(1, input.vaultProgress ?? 0.5));
    const arc = Math.sin(t * Math.PI);
    pelvisY = 0.98 + arc * 0.34;
    pelvisPitch = 0.24 * arc;
    pelvisRoll = -0.38 * arc;
    spinePitch = 0.28 * arc;
    // Legs tucked sideways over the car hood
    leftHipX = -0.95 * arc;
    leftKneeX = 1.35 * arc;
    rightHipX = -0.82 * arc;
    rightKneeX = 1.2 * arc;
    leftHipZ = 0.35 * arc;
    rightHipZ = 0.25 * arc;
    // Left palm planted down on hood, right arm counter-balancing high
    leftShoulderX = -0.65 * arc;
    leftShoulderZ = 0.25;
    leftElbowX = -0.15;
    rightShoulderX = -1.1 * arc;
    rightShoulderZ = -0.55 * arc;
    rightElbowX = -0.55;
  } else if (locomotion === 'jump' || locomotion === 'fall') {
    const rising = verticalVelocity > 0;
    pelvisY = rising ? 1.02 : 0.94;
    pelvisPitch = rising ? -0.08 : 0.14;
    spinePitch = rising ? 0.06 : 0.18;
    leftHipX = rising ? -0.58 : -0.36;
    leftKneeX = rising ? 0.95 : 0.62;
    rightHipX = rising ? -0.18 : -0.52;
    rightKneeX = rising ? 0.42 : 0.85;
    leftShoulderX = rising ? -0.75 : -1.15;
    rightShoulderX = rising ? -0.55 : -1.15;
    leftShoulderZ = 0.38;
    rightShoulderZ = -0.38;
    leftElbowX = -0.65;
    rightElbowX = -0.65;
    if (rising) {
      bodyScaleX = 0.93;
      bodyScaleY = 1.09;
    }
  } else if (locomotion === 'roll') {
    const t = Math.max(0, Math.min(1, rollProgress));
    pelvisY = 0.56 + Math.sin(t * Math.PI) * 0.18;
    pelvisPitch = t * Math.PI * 2;
    spinePitch = 0.65;
    leftHipX = -1.25;
    leftKneeX = 1.65;
    rightHipX = -1.15;
    rightKneeX = 1.55;
    leftShoulderX = -0.9;
    rightShoulderX = -0.9;
    leftElbowX = -1.3;
    rightElbowX = -1.3;
  } else if (locomotion === 'swim') {
    const stroke = Math.sin(stridePhase * 0.8);
    const kick = Math.sin(stridePhase * 1.6);
    pelvisY = 0.72;
    pelvisPitch = 1.15;
    spinePitch = 0.2;
    headPitch = -0.75;
    leftHipX = kick * 0.35;
    rightHipX = -kick * 0.35;
    leftKneeX = 0.25 + Math.max(0, -kick) * 0.35;
    rightKneeX = 0.25 + Math.max(0, kick) * 0.35;
    leftShoulderX = -1.4 + stroke * 0.95;
    rightShoulderX = -1.4 - stroke * 0.95;
    leftShoulderZ = 0.35;
    rightShoulderZ = -0.35;
    leftElbowX = -0.5;
    rightElbowX = -0.5;
  } else if (locomotion === 'melee') {
    // 3-Hit Martial Arts Combo: 0 = Left Jab, 1 = Right Power Cross, 2 = Heavy Hook/Uppercut!
    const t = Math.max(0, Math.min(1, meleeProgress));
    const combo = (input.meleeComboStep ?? 1) % 3;
    const strike = t < 0.26 ? -t / 0.26 : t < 0.52 ? ((t - 0.26) / 0.26) * 2 - 1 : 1 - (t - 0.52) / 0.48;
    pelvisY = 0.9;
    spinePitch = 0.16;
    leftHipX = -0.28;
    leftKneeX = 0.36;
    rightHipX = 0.24;
    rightKneeX = 0.26;

    if (combo === 0) {
      // Fast Left Lead Jab
      pelvisYaw = strike * 0.28;
      spineYaw = -strike * 0.55;
      leftShoulderX = -1.45 * Math.max(0, strike) + 0.25 * Math.max(0, -strike);
      leftElbowX = -0.14 - (1 - Math.max(0, strike)) * 1.1;
      rightShoulderX = -0.78;
      rightElbowX = -1.35;
    } else if (combo === 1) {
      // Heavy Right Cross
      pelvisYaw = -strike * 0.38;
      spineYaw = strike * 0.68;
      rightShoulderX = -1.5 * Math.max(0, strike) + 0.35 * Math.max(0, -strike);
      rightElbowX = -0.12 - (1 - Math.max(0, strike)) * 1.15;
      leftShoulderX = -0.75;
      leftElbowX = -1.35;
    } else {
      // Knockout Uppercut / Hook
      pelvisY = 0.86 + Math.max(0, strike) * 0.12;
      pelvisYaw = -strike * 0.48;
      spineYaw = strike * 0.82;
      spinePitch = 0.08 - Math.max(0, strike) * 0.18;
      rightShoulderX = -1.65 * Math.max(0, strike) + 0.4 * Math.max(0, -strike);
      rightShoulderZ = -0.32;
      rightElbowX = -0.68;
      leftShoulderX = -0.7;
      leftElbowX = -1.3;
    }
  } else if (locomotion === 'knockdown') {
    // Organic Ragdoll Collapse onto Ground (knees buckle, torso drops onto asphalt, arms splay naturally!)
    const k = Math.max(0, Math.min(1, input.knockdownProgress ?? 1));
    const ease = 1 - Math.pow(1 - k, 3);
    pelvisY = 0.96 - ease * 0.78; // Drops smoothly down to y = 0.18 on ground
    pelvisPitch = ease * 1.46; // Lies flat horizontally
    pelvisRoll = ease * 0.28;
    spinePitch = ease * 0.12;
    spineYaw = ease * 0.22;
    headYaw = ease * 0.45;
    headPitch = -ease * 0.25;
    leftHipX = -ease * 0.35;
    leftHipZ = ease * 0.26;
    leftKneeX = ease * 0.65;
    rightHipX = ease * 0.15;
    rightHipZ = -ease * 0.22;
    rightKneeX = ease * 0.38;
    leftShoulderX = -ease * 0.45;
    leftShoulderZ = ease * 0.85;
    leftElbowX = -ease * 0.55;
    rightShoulderX = ease * 0.25;
    rightShoulderZ = -ease * 0.75;
    rightElbowX = -ease * 0.7;
  }

  // Landing impact knee absorption & squash
  if (landCompression > 0.01 && locomotion !== 'roll' && locomotion !== 'slide' && locomotion !== 'knockdown') {
    pelvisY -= landCompression * 0.2;
    leftHipX -= landCompression * 0.35;
    rightHipX -= landCompression * 0.35;
    leftKneeX += landCompression * 0.65;
    rightKneeX += landCompression * 0.65;
    spinePitch += landCompression * 0.22;
    bodyScaleX = 1 + landCompression * 0.11;
    bodyScaleY = 1 - landCompression * 0.11;
  }

  // Weapon aiming / firing upper-body additive override (distinct Pistol vs Two-Handed Rifle/Shotgun cheek weld!)
  if (
    aiming &&
    locomotion !== 'roll' &&
    locomotion !== 'swim' &&
    locomotion !== 'vault' &&
    locomotion !== 'knockdown'
  ) {
    if (input.twoHandedWeapon) {
      spineYaw = 0.34;
      headYaw = -0.3 + lookYaw * 0.2;
      headPitch = 0.08 + lookPitch * 0.45;
      rightShoulderX = -1.36 + lookPitch * 0.5 - recoil * 0.28;
      rightShoulderZ = -0.14;
      rightElbowX = -0.36 - recoil * 0.18;
      leftShoulderX = -1.32 + lookPitch * 0.5 - recoil * 0.24;
      leftShoulderZ = 0.48;
      leftElbowX = -0.52;
    } else {
      spineYaw = 0.22;
      headYaw = -0.18 + lookYaw * 0.2;
      headPitch = lookPitch * 0.45;
      rightShoulderX = -1.48 + lookPitch * 0.5 - recoil * 0.38;
      rightShoulderZ = -0.05;
      rightElbowX = -0.12 - recoil * 0.24;
      leftShoulderX = -1.24 + lookPitch * 0.5 - recoil * 0.18;
      leftShoulderZ = 0.34;
      leftElbowX = -0.66;
    }
  }

  return {
    pelvisX,
    pelvisY,
    pelvisPitch,
    pelvisRoll,
    pelvisYaw,
    spinePitch,
    spineRoll,
    spineYaw,
    headYaw,
    headPitch,
    leftHipX,
    leftHipZ,
    leftKneeX,
    leftAnkleX,
    rightHipX,
    rightHipZ,
    rightKneeX,
    rightAnkleX,
    leftShoulderX,
    leftShoulderZ,
    leftElbowX,
    rightShoulderX,
    rightShoulderZ,
    rightElbowX,
    bodyScaleX,
    bodyScaleY,
  };
}

export interface ShotTarget {
  id: string;
  x: number;
  y: number;
  z: number;
  ko: boolean;
}

export interface ShotHitboxInput {
  rayOriginX: number;
  rayOriginY: number;
  rayOriginZ: number;
  rayDirX: number;
  rayDirY: number;
  rayDirZ: number;
  playerX: number;
  playerZ: number;
  dragUpVelocity: number;
  maxRange?: number;
  baseBodyDamage?: number;
  headDamage?: number;
}

export interface ShotHitboxResult {
  hit: boolean;
  targetId: string | null;
  hitZone: 'head' | 'body' | 'none';
  damage: number;
  hitX: number;
  hitY: number;
  hitZ: number;
  distance: number;
}

export function resolveShotHitbox(
  input: ShotHitboxInput,
  targets: ShotTarget[]
): ShotHitboxResult {
  const maxRange = input.maxRange ?? 72;
  const bodyDamage = input.baseBodyDamage ?? 20;
  const headDamage = input.headDamage ?? 100;
  const dirLen = Math.hypot(input.rayDirX, input.rayDirY, input.rayDirZ) || 1;
  const dx = input.rayDirX / dirLen;
  const dy = input.rayDirY / dirLen;
  const dz = input.rayDirZ / dirLen;

  let bestTarget: ShotTarget | null = null;
  let bestScore = Infinity;
  let bestProj = 0;
  let bestRayY = 0;
  let bestHorizErr = 0;
  let bestPlayerDist = 0;

  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    if (t.ko) continue;

    const toX = t.x - input.rayOriginX;
    const toY = t.y + 1.15 - input.rayOriginY;
    const toZ = t.z - input.rayOriginZ;

    const proj = toX * dx + toY * dy + toZ * dz;
    if (proj <= 0.3 || proj > maxRange) continue;

    const rayX = input.rayOriginX + dx * proj;
    const rayY = input.rayOriginY + dy * proj;
    const rayZ = input.rayOriginZ + dz * proj;

    const horizErr = Math.hypot(t.x - rayX, t.z - rayZ);
    const distToPlayer = Math.hypot(t.x - input.playerX, t.z - input.playerZ);

    const lockRadius = distToPlayer <= 28 ? 1.38 : 0.82;
    const minY = t.y - (distToPlayer <= 28 ? 0.55 : 0.05);
    const maxY = t.y + (distToPlayer <= 28 ? 2.45 : 2.05);

    if (horizErr <= lockRadius && rayY >= minY && rayY <= maxY) {
      const score = horizErr * 4 + proj * 0.12;
      if (score < bestScore) {
        bestScore = score;
        bestTarget = t;
        bestProj = proj;
        bestRayY = rayY;
        bestHorizErr = horizErr;
        bestPlayerDist = distToPlayer;
      }
    }
  }

  if (!bestTarget) {
    return {
      hit: false,
      targetId: null,
      hitZone: 'none',
      damage: 0,
      hitX: input.rayOriginX + dx * maxRange,
      hitY: input.rayOriginY + dy * maxRange,
      hitZ: input.rayOriginZ + dz * maxRange,
      distance: maxRange,
    };
  }

  const headZoneDirect =
    bestRayY >= bestTarget.y + 1.44 && bestRayY <= bestTarget.y + 2.04 && bestHorizErr <= 0.78;
  const dragHeadshot =
    bestPlayerDist <= 38 && input.dragUpVelocity >= 0.42 && bestRayY >= bestTarget.y + 0.5;

  if (headZoneDirect || dragHeadshot) {
    return {
      hit: true,
      targetId: bestTarget.id,
      hitZone: 'head',
      damage: headDamage,
      hitX: bestTarget.x,
      hitY: bestTarget.y + 1.66,
      hitZ: bestTarget.z,
      distance: bestProj,
    };
  }

  return {
    hit: true,
    targetId: bestTarget.id,
    hitZone: 'body',
    damage: bodyDamage,
    hitX: bestTarget.x,
    hitY: bestTarget.y + 1.08,
    hitZ: bestTarget.z,
    distance: bestProj,
  };
}

export interface PoliceDisembarkInput {
  wantedStars: number;
  occupantsInCar: number;
  distToTarget: number;
  cruiserSpeed: number;
  targetSpeed: number;
  targetInVehicle: boolean;
  cruiserHealth: number;
  cruiserStunTimer: number;
}

export function shouldPoliceExitVehicle(input: PoliceDisembarkInput): boolean {
  if (input.wantedStars <= 0 || input.occupantsInCar <= 0) return false;
  if (!input.targetInVehicle && input.distToTarget <= 24 && Math.abs(input.cruiserSpeed) <= 9.5) {
    return true;
  }
  if (
    input.targetInVehicle &&
    input.targetSpeed < 4.5 &&
    input.distToTarget <= 15 &&
    Math.abs(input.cruiserSpeed) <= 6.5
  ) {
    return true;
  }
  if ((input.cruiserHealth < 38 || input.cruiserStunTimer > 0.35) && input.distToTarget <= 36) {
    return true;
  }
  return false;
}

export interface CarjackInput {
  vehicleX: number;
  vehicleZ: number;
  vehicleHeading: number;
  hasDriver: boolean;
  isPolice: boolean;
}

export interface CarjackOutcome {
  ejectedDriver: boolean;
  ejectedIsPolice: boolean;
  ejectX: number;
  ejectZ: number;
  ejectHeading: number;
  wantedHeatDelta: number;
}

export function computeCarjackOutcome(input: CarjackInput): CarjackOutcome {
  const leftX = Math.cos(input.vehicleHeading);
  const leftZ = -Math.sin(input.vehicleHeading);
  const ejectDist = 2.35;

  return {
    ejectedDriver: input.hasDriver,
    ejectedIsPolice: input.hasDriver && input.isPolice,
    ejectX: input.vehicleX + leftX * ejectDist,
    ejectZ: input.vehicleZ + leftZ * ejectDist,
    ejectHeading: input.vehicleHeading + Math.PI * 0.5,
    wantedHeatDelta: input.isPolice ? 95 : input.hasDriver ? 40 : 0,
  };
}
