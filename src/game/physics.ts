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
