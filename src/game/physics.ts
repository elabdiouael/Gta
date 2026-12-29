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
    if (currentY > c.maxY + 0.5) continue; // Flying over building!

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
        // Center is inside AABB: push out along nearest face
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
      // Strong braking
      speed -= effectiveAccel * 1.85 * dt;
    } else {
      // Reverse
      speed += input.throttle * effectiveAccel * 0.65 * dt;
    }
  } else {
    // Natural rolling resistance
    const drag = Math.sign(speed) * Math.min(Math.abs(speed), (4.5 + Math.abs(speed) * 0.25) * dt);
    speed -= drag;
  }

  if (input.handbrake) {
    const brakeDecel = Math.sign(speed) * Math.min(Math.abs(speed), 19 * dt);
    speed -= brakeDecel;
  }

  speed = Math.max(-maxSpeed * 0.35, Math.min(effectiveMax, speed));

  // Smooth steering wheel angle
  const targetSteer = input.steerInput * 0.52;
  const steerLerp = 1 - Math.exp(-10 * dt);
  const steerAngle = input.steerAngle + (targetSteer - input.steerAngle) * steerLerp;

  // Speed-sensitive yaw rate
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

  // Realistic suspension pitch (squat under accel, dive under brake) and roll (lean in corners)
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
  normalX: number; // Points from B toward A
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
  // Forward vector = (sinH, cosH), Right vector = (cosH, -sinH)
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

/**
 * Exact 2D Oriented Bounding Box (SAT) Vehicle-to-Vehicle Rigid-Body Crash Solver.
 * Prevents any bumper/trunk clipping, computes realistic mass-weighted impulse rebound,
 * Coulomb side-scrape friction, and off-center rotational torque (PIT maneuvers & T-bone spinouts!).
 */
export function resolveVehicleOBBCollision(
  a: VehicleBodyState,
  b: VehicleBodyState
): VehicleCollisionResult {
  // Fast broad-phase circle reject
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

  // Ensure normal points strictly from B toward A
  if (dxCenter * bestNx + dzCenter * bestNz < 0) {
    bestNx = -bestNx;
    bestNz = -bestNz;
  }

  const invMassA = 1 / Math.max(200, a.mass);
  const invMassB = 1 / Math.max(200, b.mass);
  const invMassSum = invMassA + invMassB;

  // 1. Positional Separation (100% resolves overlap + tiny 0.02m buffer so cars NEVER ghost inside each other!)
  const sep = minOverlap + 0.02;
  a.x += bestNx * sep * (invMassA / invMassSum);
  a.z += bestNz * sep * (invMassA / invMassSum);
  b.x -= bestNx * sep * (invMassB / invMassSum);
  b.z -= bestNz * sep * (invMassB / invMassSum);

  // 2. Approximate true world Contact Point (deepest penetrating corner between A & B)
  let bestContactX = (a.x + b.x) * 0.5;
  let bestContactZ = (a.z + b.z) * 0.5;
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
  bestContactX = (deepA.x + deepB.x) * 0.5;
  bestContactZ = (deepA.z + deepB.z) * 0.5;

  // Lever arms from vehicle centers to contact point
  const rAx = bestContactX - a.x;
  const rAz = bestContactZ - a.z;
  const rBx = bestContactX - b.x;
  const rBz = bestContactZ - b.z;

  // Rotational inertia for rectangular chassis: I = m * (w^2 + l^2) / 3
  const invIA = 1 / (a.mass * ((a.halfW * a.halfW + a.halfL * a.halfL) * 0.65));
  const invIB = 1 / (b.mass * ((b.halfW * b.halfW + b.halfL * b.halfL) * 0.65));

  // Velocity at contact point including yaw spin (omega x r in XZ plane -> (omega * rz, -omega * rx))
  const vAx = a.vx + a.angularVel * rAz;
  const vAz = a.vz - a.angularVel * rAx;
  const vBx = b.vx + b.angularVel * rBz;
  const vBz = b.vz - b.angularVel * rBx;

  const rvx = vAx - vBx;
  const rvz = vAz - vBz;
  const velAlongNormal = rvx * bestNx + rvz * bestNz;

  let impactSpeed = Math.max(0, -velAlongNormal);

  if (velAlongNormal < 0) {
    // Automotive metal restitution (0.26 = realistic crunch + rebound without bouncy-ball feel)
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

    // Off-center impact spins the struck car realistically (PIT maneuver / T-bone spinout!)
    // Torque in Y = r.z * impX - r.x * impZ
    a.angularVel = Math.max(-5.5, Math.min(5.5, a.angularVel + (rAz * impX - rAx * impZ) * invIA * 0.9));
    b.angularVel = Math.max(-5.5, Math.min(5.5, b.angularVel - (rBz * impX - rBx * impZ) * invIB * 0.9));

    // Tangential Coulomb scraping friction (real sideswipe drag!)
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

  // Mass-weighted structural damage (heavier SUV deals more damage to lighter sports car!)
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
  dt: number;
}

export interface VehicleRigidDriveOutput {
  vx: number;
  vz: number;
  speed: number; // Signed forward speed along heading
  heading: number;
  angularVel: number;
  steerAngle: number;
  bodyPitch: number;
  bodyRoll: number;
  isDrifting: boolean;
}

/**
 * Real 2D Velocity-Vector Automotive Dynamics:
 * Separates forward traction from lateral tire grip so high-speed drifts, handbrake slides,
 * and post-crash sideways skids / spinouts behave like real physics instead of moving on rails!
 */
export function stepVehicleRigidDrive(input: VehicleRigidDriveInput): VehicleRigidDriveOutput {
  const { dt, maxSpeed, accel, handling } = input;
  const effectiveMax = input.nitro ? maxSpeed * 1.28 : maxSpeed;
  const effectiveAccel = input.nitro ? accel * 1.55 : accel;

  const fx = Math.sin(input.heading);
  const fz = Math.cos(input.heading);
  const rx = Math.cos(input.heading);
  const rz = -Math.sin(input.heading);

  // Decompose current world velocity into forward & lateral tire frame
  let vFwd = input.vx * fx + input.vz * fz;
  let vLat = input.vx * rx + input.vz * rz;
  const prevFwd = vFwd;

  // Longitudinal engine / brake / rolling resistance forces
  if (input.throttle > 0.01) {
    const accelFactor = Math.max(0.22, 1 - Math.max(0, vFwd) / (effectiveMax * 1.15));
    vFwd += input.throttle * effectiveAccel * accelFactor * dt;
  } else if (input.throttle < -0.01) {
    if (vFwd > 1.5) {
      vFwd -= effectiveAccel * 1.9 * dt;
    } else {
      vFwd += input.throttle * effectiveAccel * 0.65 * dt;
    }
  } else {
    const drag = Math.sign(vFwd) * Math.min(Math.abs(vFwd), (4.2 + Math.abs(vFwd) * 0.22) * dt);
    vFwd -= drag;
  }

  if (input.handbrake) {
    const brakeDecel = Math.sign(vFwd) * Math.min(Math.abs(vFwd), 18 * dt);
    vFwd -= brakeDecel;
  }

  vFwd = Math.max(-maxSpeed * 0.35, Math.min(effectiveMax, vFwd));

  // Smooth steering rack angle
  const targetSteer = input.steerInput * 0.52;
  const steerAngle = input.steerAngle + (targetSteer - input.steerAngle) * (1 - Math.exp(-10 * dt));

  const absFwd = Math.abs(vFwd);
  const speedTurnScale = Math.min(1, absFwd / 6.0) * (1 / (1 + absFwd * 0.015));
  const driftMult = input.handbrake && absFwd > 8 ? 1.5 : 1.0;
  const reverseSign = vFwd >= -0.05 ? 1 : -1;

  // Combine driver steering yaw rate with crash-induced angular momentum (which decays smoothly via tire grip)
  const steerYawRate = -steerAngle * handling * speedTurnScale * driftMult * reverseSign;
  const angularVel = input.angularVel * Math.exp(-4.6 * dt);
  const heading = input.heading + (steerYawRate + angularVel) * dt;

  // Recompute basis after yaw step so steering generates realistic lateral slip!
  const nFx = Math.sin(heading);
  const nFz = Math.cos(heading);
  const nRx = Math.cos(heading);
  const nRz = -Math.sin(heading);

  // Project pre-grip world vector into new heading frame, then damp lateral slip via tire friction
  const rawVx = fx * vFwd + rx * vLat;
  const rawVz = fz * vFwd + rz * vLat;
  const newFwd = rawVx * nFx + rawVz * nFz;
  const rawLat = rawVx * nRx + rawVz * nRz;

  // Lower lateral tire grip during handbrake drift so the tail swings out smoothly!
  const lateralGrip = input.handbrake ? 2.1 : 7.8;
  const dampedLat = rawLat * Math.exp(-lateralGrip * dt);

  const outVx = nFx * newFwd + nRx * dampedLat;
  const outVz = nFz * newFwd + nRz * dampedLat;

  const isDrifting =
    Math.abs(dampedLat) > 2.6 ||
    (input.handbrake && absFwd > 9 && Math.abs(input.steerInput) > 0.2) ||
    (absFwd > 26 && Math.abs(steerAngle) > 0.36);

  // Realistic suspension pitch (squat/dive) & lateral body roll from real tire slip + G-forces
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
  role: 'pursuer' | 'flanker';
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
 * Smart Tactical Police Pursuit Controller:
 * Instead of blindly ramming full-throttle straight into the player's rear bumper ("dakhel fle7za9"),
 * pursuers maintain safe braking distance / pace behind or pull alongside on a side lane,
 * while flankers swing wide to intercept ahead or box the player in cleanly!
 */
export function computePolicePursuitSteering(input: PolicePursuitInput): PolicePursuitCommand {
  const dx = input.targetX - input.px;
  const dz = input.targetZ - input.pz;
  const dist = Math.hypot(dx, dz);
  const targetSpeedMag = Math.hypot(input.targetVx, input.targetVz);

  // Side vector perpendicular to target's heading so police pull ALONGSIDE rather than into rear bumper!
  const sideX = Math.cos(input.targetHeading);
  const sideZ = -Math.sin(input.targetHeading);
  const fwdX = Math.sin(input.targetHeading);
  const fwdZ = Math.cos(input.targetHeading);

  // Determine which side of target the cruiser is currently on (+1 right, -1 left)
  const relSide = dx * sideX + dz * sideZ >= 0 ? -1 : 1;

  let aimX = input.targetX;
  let aimZ = input.targetZ;

  if (input.role === 'flanker') {
    // Flanker leads ahead + pulls into an adjacent lane (5.8m offset) to box/intercept smoothly!
    const leadTime = Math.min(1.6, dist / 28);
    aimX = input.targetX + input.targetVx * leadTime + sideX * relSide * 5.8;
    aimZ = input.targetZ + input.targetVz * leadTime + sideZ * relSide * 5.8;
  } else {
    // Pursuer trails behind at a tactical gap (11m behind) or pulls parallel if close!
    if (input.inVehicle) {
      if (dist < 14) {
        // Pull cleanly alongside at +4.8m lateral offset instead of rear-ending!
        aimX = input.targetX + fwdX * 2.5 + sideX * relSide * 4.8;
        aimZ = input.targetZ + fwdZ * 2.5 + sideZ * relSide * 4.8;
      } else {
        aimX = input.targetX - fwdX * 9.5 + sideX * relSide * 2.2;
        aimZ = input.targetZ - fwdZ * 9.5 + sideZ * relSide * 2.2;
      }
    } else {
      // Target on foot: stop safely 8.5m away instead of running them over endlessly
      aimX = input.targetX + sideX * relSide * 4.5;
      aimZ = input.targetZ + sideZ * relSide * 4.5;
    }
  }

  const desiredHeading = Math.atan2(aimX - input.px, aimZ - input.pz);
  const chaseCap = Math.min(input.maxSpeed * 0.78, 22 + input.wantedStars * 5.5);

  let targetSpeed = chaseCap;
  let braking = false;

  // Check if directly behind target bumper and too close -> brake & pace!
  const fwdToTargetDot =
    (Math.sin(input.pHeading) * dx + Math.cos(input.pHeading) * dz) / Math.max(dist, 0.01);

  if (!input.inVehicle && dist < 9.5) {
    targetSpeed = 0;
    braking = true;
  } else if (dist < 8.5 && fwdToTargetDot > 0.65) {
    // Never slam into the rear bumper: actively brake to match or fall below player speed!
    targetSpeed = Math.max(0, targetSpeedMag * 0.72 - 4);
    braking = true;
  } else if (dist < 15 && input.role === 'pursuer' && fwdToTargetDot > 0.7) {
    // Pace cleanly behind/alongside player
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
  const heat = Math.min(500, state.heat + heatDelta);
  let stars = state.stars;
  if (heat >= 400) stars = Math.max(stars, 5);
  else if (heat >= 280) stars = Math.max(stars, 4);
  else if (heat >= 170) stars = Math.max(stars, 3);
  else if (heat >= 85) stars = Math.max(stars, 2);
  else if (heat >= 25) stars = Math.max(stars, 1);

  return {
    stars,
    heat,
    cooldownTimer: stars > 0 ? 18 : 0,
    spotted: true,
  };
}

export function stepWantedSystem(
  state: WantedState,
  policeDistance: number,
  dt: number
): { next: WantedState; escaped: boolean } {
  if (state.stars <= 0) {
    return { next: { stars: 0, heat: Math.max(0, state.heat - 5 * dt), cooldownTimer: 0, spotted: false }, escaped: false };
  }

  const spotted = policeDistance < 72;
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
  turnRate: number; // rad/s
  breathTime: number;
  aiming: boolean;
  recoil: number; // 0..1
  meleeProgress: number; // 0..1
  rollProgress: number; // 0..1
  landCompression: number; // 0..1
  verticalVelocity: number;
}

/**
 * Computes anatomically grounded procedural joint angles for our 14-part humanoid rig.
 * Uses distance-synced stride phase, pelvis counter-rotation, heel-strike to toe-off knee/ankle curves,
 * forward acceleration lean, turn banking, recoil kick, combat roll, and breathing idle sway.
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

  // Baseline neutral anatomical standing pose
  let pelvisY = 0.96;
  let pelvisPitch = 0;
  let pelvisRoll = 0;
  let pelvisYaw = 0;
  let spinePitch = 0;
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
  let leftElbowX = -0.18;

  let rightShoulderX = 0.04;
  let rightShoulderZ = -0.14;
  let rightElbowX = -0.18;

  let bodyScaleX = 1;
  let bodyScaleY = 1;

  if (locomotion === 'idle') {
    const breath = Math.sin(breathTime * 2.1);
    const sway = Math.sin(breathTime * 0.85);
    pelvisY = 0.96 + breath * 0.008;
    pelvisRoll = sway * 0.025;
    spinePitch = 0.02 + breath * 0.018;
    spineYaw = -sway * 0.04;
    headYaw = Math.sin(breathTime * 0.55) * 0.12;
    headPitch = Math.sin(breathTime * 0.4) * 0.04;
    leftShoulderX = 0.04 + sway * 0.03;
    rightShoulderX = 0.04 - sway * 0.03;
    leftElbowX = -0.22 - breath * 0.03;
    rightElbowX = -0.22 - breath * 0.03;
  } else if (locomotion === 'walk' || locomotion === 'jog' || locomotion === 'sprint') {
    const s = Math.sin(stridePhase);
    const c = Math.cos(stridePhase);
    const dbl = Math.cos(stridePhase * 2);

    const amp = 0.38 + speedNorm * 0.62; // Leg swing amplitude scales smoothly with speed
    const armAmp = 0.32 + speedNorm * 0.72;
    const bobAmp = 0.026 + speedNorm * 0.058;

    // Double-frequency vertical center-of-mass bounce (lowest at passing, highest at push-off)
    pelvisY = 0.95 - speedNorm * 0.045 - dbl * bobAmp;
    // Forward athletic lean into sprint
    pelvisPitch = 0.04 + speedNorm * 0.24;
    spinePitch = 0.03 + speedNorm * 0.18;
    // Natural pelvis counter-rotation vs upper torso twist
    pelvisYaw = s * (0.08 + speedNorm * 0.12);
    spineYaw = -s * (0.12 + speedNorm * 0.2);
    // Lateral lean into sharp turns
    pelvisRoll = Math.max(-0.22, Math.min(0.22, -turnRate * 0.08 * (0.4 + speedNorm)));
    headYaw = Math.max(-0.35, Math.min(0.35, turnRate * 0.11)) - spineYaw * 0.5;
    headPitch = -spinePitch * 0.65;

    // Left leg: swing + authentic knee flexion during recovery phase (when swinging forward)
    leftHipX = -s * amp;
    const leftSwing = Math.max(0, -c);
    const leftPush = Math.max(0, s);
    leftKneeX = 0.12 + leftSwing * (0.65 + speedNorm * 0.75) + leftPush * 0.2;
    leftAnkleX = -leftHipX * 0.35 - leftSwing * 0.3;

    // Right leg: 180 deg out of phase
    rightHipX = s * amp;
    const rightSwing = Math.max(0, c);
    const rightPush = Math.max(0, -s);
    rightKneeX = 0.12 + rightSwing * (0.65 + speedNorm * 0.75) + rightPush * 0.2;
    rightAnkleX = -rightHipX * 0.35 - rightSwing * 0.3;

    // Counter-swinging arms with dynamic elbow tuck at sprint
    leftShoulderX = s * armAmp;
    rightShoulderX = -s * armAmp;
    leftShoulderZ = 0.14 + speedNorm * 0.08;
    rightShoulderZ = -0.14 - speedNorm * 0.08;
    leftElbowX = -0.35 - speedNorm * 0.85 - Math.max(0, -s) * 0.35;
    rightElbowX = -0.35 - speedNorm * 0.85 - Math.max(0, s) * 0.35;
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
    // Full tucked forward combat somersault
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
    // Crisp martial-arts windup -> punch strike -> recovery curve
    const t = Math.max(0, Math.min(1, meleeProgress));
    const strike = t < 0.28 ? -t / 0.28 : t < 0.52 ? ((t - 0.28) / 0.24) * 2 - 1 : 1 - (t - 0.52) / 0.48;
    pelvisY = 0.91;
    pelvisYaw = -strike * 0.35;
    spineYaw = strike * 0.65;
    spinePitch = 0.14;
    leftHipX = -0.25;
    leftKneeX = 0.32;
    rightHipX = 0.22;
    rightKneeX = 0.24;
    // Right hand throws cross punch, left hand guards chin
    rightShoulderX = -1.45 * Math.max(0, strike) + 0.35 * Math.max(0, -strike);
    rightElbowX = -0.15 - (1 - Math.max(0, strike)) * 1.1;
    leftShoulderX = -0.75;
    leftElbowX = -1.35;
  }

  // Landing impact knee absorption & squash
  if (landCompression > 0.01 && locomotion !== 'roll') {
    pelvisY -= landCompression * 0.2;
    leftHipX -= landCompression * 0.35;
    rightHipX -= landCompression * 0.35;
    leftKneeX += landCompression * 0.65;
    rightKneeX += landCompression * 0.65;
    spinePitch += landCompression * 0.22;
    bodyScaleX = 1 + landCompression * 0.11;
    bodyScaleY = 1 - landCompression * 0.11;
  }

  // Weapon aiming / firing upper-body additive override (works seamlessly while walking or sprinting!)
  if (aiming && locomotion !== 'roll' && locomotion !== 'swim') {
    spineYaw = 0.24;
    headYaw = -0.2;
    rightShoulderX = -1.48 - recoil * 0.36;
    rightShoulderZ = -0.05;
    rightElbowX = -0.12 - recoil * 0.24;
    leftShoulderX = -1.22 - recoil * 0.18;
    leftShoulderZ = 0.32;
    leftElbowX = -0.68;
  }

  return {
    pelvisY,
    pelvisPitch,
    pelvisRoll,
    pelvisYaw,
    spinePitch,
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
  dragUpVelocity: number; // Smoothed upward mouse drag (>= 0)
  maxRange?: number;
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

/**
 * Resolves a 3D weapon shot against humanoid characters with Free Fire / GTA-style
 * close-range torso ("flkerch") aim-lock (20 DMG) and upward mouse-drag headshot (100 DMG).
 */
export function resolveShotHitbox(
  input: ShotHitboxInput,
  targets: ShotTarget[]
): ShotHitboxResult {
  const maxRange = input.maxRange ?? 72;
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

    // Vector from ray origin to character center torso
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

    // Close/mid-range soft aim-lock snaps cleanly to torso; long-range requires tighter aim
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
      damage: 100,
      hitX: bestTarget.x,
      hitY: bestTarget.y + 1.66,
      hitZ: bestTarget.z,
      distance: bestProj,
    };
  }

  // Default close/mid-range torso/belly lock ("flkerch") -> 20 DMG
  return {
    hit: true,
    targetId: bestTarget.id,
    hitZone: 'body',
    damage: 20,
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

/**
 * Pure tactical rule determining when SC-PD officers step out of their patrol cruiser to pursue on foot.
 */
export function shouldPoliceExitVehicle(input: PoliceDisembarkInput): boolean {
  if (input.wantedStars <= 0 || input.occupantsInCar <= 0) return false;
  // Player on foot: officers pull up within 24m and step out once cruiser slows below 9.5 m/s!
  if (!input.targetInVehicle && input.distToTarget <= 24 && Math.abs(input.cruiserSpeed) <= 9.5) {
    return true;
  }
  // Player stopped/pinned in vehicle: officers box in and exit on foot to arrest/engage
  if (
    input.targetInVehicle &&
    input.targetSpeed < 4.5 &&
    input.distToTarget <= 15 &&
    Math.abs(input.cruiserSpeed) <= 6.5
  ) {
    return true;
  }
  // Disabled or heavily crashed patrol car within combat radius: officers bail out!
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

/**
 * Computes driver-side ejection position & wanted heat when the player carjacks an occupied vehicle.
 */
export function computeCarjackOutcome(input: CarjackInput): CarjackOutcome {
  // Left (driver) side vector in Three.js (+Z forward, +Y up => left is +X rotated by heading)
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


