import * as THREE from 'three';
import { HumanoidPose, WeaponId } from './types';

export interface HumanoidAppearance {
  jacketColor: number;
  shirtColor: number;
  pantsColor: number;
  skinColor: number;
  hairColor: number;
  shoeColor: number;
  isPolice?: boolean;
  isProtagonist?: boolean;
}

export interface HumanoidRig {
  root: THREE.Group;
  bodyScaleGroup: THREE.Group;
  pelvis: THREE.Group;
  spine: THREE.Group;
  headGroup: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  leftAnkle: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  rightAnkle: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  pistolMesh: THREE.Group;
  carbineMesh: THREE.Group;
  muzzleFlash: THREE.Mesh;
  contactShadow: THREE.Mesh;
  applyPose: (pose: HumanoidPose, dt: number) => void;
  setSeatedPose: (steerAngle?: number) => void;
  setWeapon: (weapon: WeaponId) => void;
  triggerMuzzleFlash: () => void;
  updateMuzzleFlash: (dt: number) => void;
}

/**
 * Shared Blender-sculpted anatomical LatheGeometry library reused across all characters
 * (protagonist, SC-PD officers, civilians, and seated car drivers) for organic silhouettes & fast rendering.
 */
let sharedSculptedGeos: {
  pelvis: THREE.LatheGeometry;
  torso: THREE.LatheGeometry;
  collar: THREE.LatheGeometry;
  neck: THREE.LatheGeometry;
  head: THREE.LatheGeometry;
  hairVolume: THREE.SphereGeometry;
  hairFront: THREE.SphereGeometry;
  ear: THREE.SphereGeometry;
  nose: THREE.ConeGeometry;
  eye: THREE.SphereGeometry;
  brow: THREE.BoxGeometry;
  shadesFrame: THREE.BoxGeometry;
  shadesLens: THREE.BoxGeometry;
  upperArm: THREE.LatheGeometry;
  forearm: THREE.LatheGeometry;
  handPalm: THREE.BoxGeometry;
  handFingers: THREE.BoxGeometry;
  thigh: THREE.LatheGeometry;
  shin: THREE.LatheGeometry;
  shoeUpper: THREE.LatheGeometry;
  shoeSole: THREE.BoxGeometry;
  jointShoulder: THREE.SphereGeometry;
  jointKnee: THREE.SphereGeometry;
  jointElbow: THREE.SphereGeometry;
  badge: THREE.CylinderGeometry;
  capCrown: THREE.LatheGeometry;
  capBrim: THREE.CylinderGeometry;
  shadowDisc: THREE.CircleGeometry;
} | null = null;

function createEllipticalLathe(
  pts: [number, number][],
  segments: number,
  scaleX: number,
  scaleZ: number
): THREE.LatheGeometry {
  const vecs = pts.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(vecs, segments);
  geo.scale(scaleX, 1, scaleZ);
  geo.computeVertexNormals();
  return geo;
}

function getSharedSculptedGeos() {
  if (sharedSculptedGeos) return sharedSculptedGeos;

  // Anatomical tapered pelvis / hips
  const pelvis = createEllipticalLathe(
    [
      [0.01, -0.09],
      [0.14, -0.07],
      [0.17, -0.01],
      [0.165, 0.06],
      [0.15, 0.1],
      [0.01, 0.105],
    ],
    18,
    1.0,
    0.68
  );

  // Athletic V-taper sculpted torso / tailored jacket (seamless jacket hem draping over waist -> chest -> shoulders)
  const torso = createEllipticalLathe(
    [
      [0.01, -0.045],
      [0.168, -0.035],
      [0.174, 0.08],
      [0.194, 0.22],
      [0.214, 0.34],
      [0.212, 0.415],
      [0.168, 0.468],
      [0.086, 0.495],
      [0.01, 0.5],
    ],
    20,
    1.04,
    0.68
  );

  // Tailored standing jacket collar
  const collar = createEllipticalLathe(
    [
      [0.085, 0.0],
      [0.098, 0.03],
      [0.092, 0.075],
      [0.078, 0.08],
    ],
    16,
    1.0,
    0.92
  );

  // Anatomical neck with trapezius flare at base
  const neck = createEllipticalLathe(
    [
      [0.082, 0.0],
      [0.06, 0.04],
      [0.056, 0.105],
      [0.06, 0.125],
    ],
    14,
    1.0,
    0.94
  );

  // Realistic organic cranium + tapered jaw & chin (no sphere-head look!)
  const head = createEllipticalLathe(
    [
      [0.008, -0.005], // chin point
      [0.054, 0.015], // jawline
      [0.088, 0.052], // lower cheeks
      [0.102, 0.102], // cheekbones
      [0.108, 0.155], // temples / brow
      [0.104, 0.205], // upper skull
      [0.076, 0.242], // crown curve
      [0.01, 0.256], // top apex
    ],
    20,
    0.92,
    1.04
  );

  // Sculpted muscular upper arm (wide deltoid -> bicep curve -> narrow elbow)
  const upperArm = createEllipticalLathe(
    [
      [0.044, -0.28],
      [0.048, -0.22],
      [0.058, -0.14],
      [0.063, -0.06],
      [0.06, 0.0],
      [0.01, 0.02],
    ],
    14,
    1.0,
    0.94
  );

  // Sculpted forearm (muscular upper forearm tapering gracefully to wrist)
  const forearm = createEllipticalLathe(
    [
      [0.031, -0.26],
      [0.035, -0.19],
      [0.047, -0.09],
      [0.05, -0.02],
      [0.044, 0.01],
    ],
    14,
    1.0,
    0.92
  );

  // Athletic tapered thigh (quadriceps curve down to knee)
  const thigh = createEllipticalLathe(
    [
      [0.058, -0.42],
      [0.068, -0.32],
      [0.085, -0.18],
      [0.095, -0.05],
      [0.088, 0.025],
    ],
    16,
    0.98,
    1.05
  );

  // Anatomical lower leg (gastrocnemius calf contour tapering to ankle)
  const shin = createEllipticalLathe(
    [
      [0.038, -0.41],
      [0.044, -0.31],
      [0.063, -0.16],
      [0.061, -0.06],
      [0.056, 0.01],
    ],
    16,
    0.95,
    1.04
  );

  // Sculpted sneaker / tactical boot upper
  const shoeUpper = createEllipticalLathe(
    [
      [0.048, 0.0],
      [0.056, 0.035],
      [0.052, 0.07],
      [0.042, 0.095],
    ],
    14,
    0.92,
    1.85
  );

  // Peaked SC-PD Police Officer Cap Crown
  const capCrown = createEllipticalLathe(
    [
      [0.104, 0.0],
      [0.106, 0.028],
      [0.124, 0.062],
      [0.118, 0.082],
      [0.02, 0.088],
    ],
    18,
    0.98,
    1.06
  );

  sharedSculptedGeos = {
    pelvis,
    torso,
    collar,
    neck,
    head,
    hairVolume: new THREE.SphereGeometry(0.114, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.72),
    hairFront: new THREE.SphereGeometry(0.082, 12, 8),
    ear: new THREE.SphereGeometry(0.022, 8, 8),
    nose: new THREE.ConeGeometry(0.015, 0.042, 6),
    eye: new THREE.SphereGeometry(0.012, 8, 8),
    brow: new THREE.BoxGeometry(0.032, 0.008, 0.012),
    shadesFrame: new THREE.BoxGeometry(0.17, 0.042, 0.022),
    shadesLens: new THREE.BoxGeometry(0.068, 0.038, 0.018),
    upperArm,
    forearm,
    handPalm: new THREE.BoxGeometry(0.042, 0.072, 0.062),
    handFingers: new THREE.BoxGeometry(0.038, 0.058, 0.046),
    thigh,
    shin,
    shoeUpper,
    shoeSole: new THREE.BoxGeometry(0.102, 0.026, 0.235),
    jointShoulder: new THREE.SphereGeometry(0.056, 12, 10),
    jointKnee: new THREE.SphereGeometry(0.058, 12, 10),
    jointElbow: new THREE.SphereGeometry(0.048, 10, 8),
    badge: new THREE.CylinderGeometry(0.026, 0.022, 0.012, 6),
    capCrown,
    capBrim: new THREE.CylinderGeometry(0.112, 0.118, 0.014, 14, 1, false, -Math.PI * 0.42, Math.PI * 0.84),
    shadowDisc: new THREE.CircleGeometry(0.55, 16),
  };
  return sharedSculptedGeos;
}

export function createHumanoidRig(
  appearance: HumanoidAppearance,
  contactShadowMap: THREE.Texture,
  castShadow = true
): HumanoidRig {
  const g = getSharedSculptedGeos();
  const root = new THREE.Group();
  const bodyScaleGroup = new THREE.Group();
  root.add(bodyScaleGroup);

  // Rich PBR fabric, leather, and skin shading
  const jacketMat = new THREE.MeshPhysicalMaterial({
    color: appearance.jacketColor,
    roughness: appearance.isPolice ? 0.56 : 0.48,
    metalness: 0.08,
    clearcoat: appearance.isProtagonist ? 0.22 : 0.08,
    clearcoatRoughness: 0.45,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: appearance.shirtColor,
    roughness: 0.78,
    metalness: 0.02,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: appearance.pantsColor,
    roughness: 0.8,
    metalness: 0.05,
  });
  const skinMat = new THREE.MeshPhysicalMaterial({
    color: appearance.skinColor,
    roughness: 0.52,
    metalness: 0.01,
    sheen: 0.25,
    sheenRoughness: 0.7,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: appearance.hairColor,
    roughness: 0.74,
    metalness: 0.06,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: appearance.shoeColor,
    roughness: 0.42,
    metalness: 0.14,
  });
  const soleMat = new THREE.MeshStandardMaterial({
    color: appearance.isPolice ? 0x0b0e14 : 0xe2e8f0,
    roughness: 0.65,
    metalness: 0.04,
  });
  const darkLeatherMat = new THREE.MeshStandardMaterial({
    color: 0x11151d,
    roughness: 0.34,
    metalness: 0.22,
  });
  const goldHardwareMat = new THREE.MeshStandardMaterial({
    color: appearance.isPolice ? 0xf5b942 : 0x94a3b8,
    roughness: 0.18,
    metalness: 0.92,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x0b0e14,
    roughness: 0.12,
    metalness: 0.1,
  });
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: 0x09121e,
    roughness: 0.05,
    metalness: 0.75,
    clearcoat: 1.0,
  });

  const setShadows = (m: THREE.Mesh) => {
    m.castShadow = castShadow;
    m.receiveShadow = true;
    return m;
  };

  // Contact shadow disc grounded at y = 0.025
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowMap,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(g.shadowDisc, shadowMat);
  contactShadow.rotation.x = -Math.PI * 0.5;
  contactShadow.position.y = 0.025;
  root.add(contactShadow);

  // =========================================================================
  // 1. SCULPTED PELVIS & BELT / POLICE DUTY RIG
  // =========================================================================
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.95, 0);
  bodyScaleGroup.add(pelvis);

  const pelvisMesh = setShadows(new THREE.Mesh(g.pelvis, pantsMat));
  pelvis.add(pelvisMesh);

  // Leather belt + metallic center buckle
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.02, 8, 18), darkLeatherMat);
  belt.rotation.x = Math.PI * 0.5;
  belt.scale.set(1.16, 0.8, 1);
  belt.position.y = 0.065;
  pelvis.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.036, 0.02), goldHardwareMat);
  buckle.position.set(0, 0.065, 0.125);
  pelvis.add(buckle);

  if (appearance.isPolice) {
    // Duty pouches & thigh holster detail
    for (const px of [-0.155, 0.155]) {
      const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.085, 0.065), darkLeatherMat);
      pouch.position.set(px, 0.04, 0.02);
      pelvis.add(pouch);
    }
  }

  // =========================================================================
  // 2. ATHLETIC SCULPTED TORSO, JACKET LAPELS & TACTICAL DETAILS
  // =========================================================================
  const spine = new THREE.Group();
  spine.position.set(0, 0.075, 0);
  pelvis.add(spine);

  const torsoMesh = setShadows(new THREE.Mesh(g.torso, jacketMat));
  spine.add(torsoMesh);

  // Front open-jacket V-shirt panel + twin sculpted lapels
  const shirtPanel = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.37, 0.03), shirtMat);
  shirtPanel.position.set(0, 0.25, 0.124);
  spine.add(shirtPanel);

  for (const side of [-1, 1]) {
    const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.22, 0.024), jacketMat);
    lapel.position.set(side * 0.068, 0.34, 0.132);
    lapel.rotation.z = side * 0.22;
    spine.add(lapel);
  }

  // Tailored jacket collar
  const collarMesh = setShadows(new THREE.Mesh(g.collar, jacketMat));
  collarMesh.position.set(0, 0.465, -0.005);
  spine.add(collarMesh);

  if (appearance.isPolice) {
    // Tactical Kevlar vest plate + Gold SC-PD Chest Shield + Shoulder Radio Mic!
    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.24), darkLeatherMat);
    vest.position.set(0, 0.27, 0.01);
    spine.add(vest);

    const badge = new THREE.Mesh(g.badge, goldHardwareMat);
    badge.rotation.x = Math.PI * 0.5;
    badge.position.set(0.095, 0.34, 0.136);
    spine.add(badge);

    // Shoulder radio mic
    const radioMic = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.055, 0.032), darkLeatherMat);
    radioMic.position.set(-0.14, 0.42, 0.085);
    spine.add(radioMic);

    // Silver shoulder epaulettes
    for (const side of [-1, 1]) {
      const ep = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.016, 0.042), goldHardwareMat);
      ep.position.set(side * 0.165, 0.465, 0);
      spine.add(ep);
    }
  } else if (appearance.isProtagonist) {
    // Sleek metallic center zip on tailored leather jacket
    const zip = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.36, 0.018), goldHardwareMat);
    zip.position.set(0, 0.24, 0.142);
    spine.add(zip);
  }

  // =========================================================================
  // 3. SCULPTED ANATOMICAL HEAD, FACE FEATURES & HAIR / POLICE CAP
  // =========================================================================
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.49, 0);
  spine.add(headGroup);

  const neckMesh = setShadows(new THREE.Mesh(g.neck, skinMat));
  neckMesh.position.set(0, -0.015, 0);
  headGroup.add(neckMesh);

  const headMesh = setShadows(new THREE.Mesh(g.head, skinMat));
  headMesh.position.set(0, 0.08, 0.008);
  headGroup.add(headMesh);

  // Sculpted Ears + Nose Bridge + Eyes + Eyebrows
  const nose = new THREE.Mesh(g.nose, skinMat);
  nose.rotation.x = Math.PI * 0.42;
  nose.position.set(0, 0.185, 0.115);
  headGroup.add(nose);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(g.ear, skinMat);
    ear.scale.set(0.6, 1.3, 0.9);
    ear.position.set(side * 0.098, 0.185, 0.0);
    headGroup.add(ear);

    const eye = new THREE.Mesh(g.eye, eyeMat);
    eye.position.set(side * 0.036, 0.205, 0.098);
    headGroup.add(eye);

    const brow = new THREE.Mesh(g.brow, hairMat);
    brow.position.set(side * 0.036, 0.226, 0.102);
    brow.rotation.z = -side * 0.08;
    headGroup.add(brow);
  }

  if (appearance.isPolice) {
    // Authentic Peaked SC-PD Police Cap with glossy black visor brim & gold shield!
    const capCrown = setShadows(new THREE.Mesh(g.capCrown, jacketMat));
    capCrown.position.set(0, 0.245, 0.004);
    capCrown.rotation.x = -0.06;
    headGroup.add(capCrown);

    const capBrim = new THREE.Mesh(g.capBrim, darkLeatherMat);
    capBrim.position.set(0, 0.248, 0.052);
    capBrim.rotation.x = 0.14;
    headGroup.add(capBrim);

    const capBand = new THREE.Mesh(new THREE.TorusGeometry(0.102, 0.008, 6, 18), goldHardwareMat);
    capBand.rotation.x = Math.PI * 0.5;
    capBand.position.set(0, 0.258, 0.008);
    headGroup.add(capBand);

    const capShield = new THREE.Mesh(g.badge, goldHardwareMat);
    capShield.scale.setScalar(0.72);
    capShield.rotation.x = Math.PI * 0.5;
    capShield.position.set(0, 0.292, 0.118);
    headGroup.add(capShield);
  } else {
    // Sculpted layered modern hair silhouette covering crown and nape cleanly
    const hairCrown = setShadows(new THREE.Mesh(g.hairVolume, hairMat));
    hairCrown.scale.set(1.02, 1.14, 1.13);
    hairCrown.position.set(0, 0.226, -0.008);
    hairCrown.rotation.x = -0.18;
    headGroup.add(hairCrown);

    const hairWave = setShadows(new THREE.Mesh(g.hairFront, hairMat));
    hairWave.scale.set(1.08, 0.52, 0.88);
    hairWave.position.set(0, 0.312, 0.036);
    hairWave.rotation.x = 0.15;
    headGroup.add(hairWave);

    if (appearance.isProtagonist) {
      // Sleek metallic-frame Solaris aviator sunglasses
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.168, 0.01, 0.018), goldHardwareMat);
      bridge.position.set(0, 0.214, 0.112);
      headGroup.add(bridge);
      for (const side of [-1, 1]) {
        const lens = new THREE.Mesh(g.shadesLens, lensMat);
        lens.position.set(side * 0.042, 0.204, 0.112);
        headGroup.add(lens);
      }
    }
  }

  // =========================================================================
  // 4. SCULPTED ARTICULATED LEGS & BOOTS/SNEAKERS
  // =========================================================================
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.11, -0.04, 0);
    pelvis.add(hip);

    const thigh = setShadows(new THREE.Mesh(g.thigh, pantsMat));
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    hip.add(knee);

    const kneeCap = new THREE.Mesh(g.jointKnee, pantsMat);
    knee.add(kneeCap);

    const shin = setShadows(new THREE.Mesh(g.shin, pantsMat));
    knee.add(shin);

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.415, 0);
    knee.add(ankle);

    // Sculpted athletic sneaker / boot with distinct sole midsole
    const shoeUpper = setShadows(new THREE.Mesh(g.shoeUpper, shoeMat));
    shoeUpper.position.set(0, -0.068, 0.048);
    const shoeSole = setShadows(new THREE.Mesh(g.shoeSole, soleMat));
    shoeSole.position.set(0, -0.072, 0.052);
    ankle.add(shoeUpper, shoeSole);

    return { hip, knee, ankle };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // =========================================================================
  // 5. SCULPTED ARTICULATED ARMS, ELBOWS & REALISTIC HANDS
  // =========================================================================
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.214, 0.39, 0);
    spine.add(shoulder);

    const deltoid = setShadows(new THREE.Mesh(g.jointShoulder, jacketMat));
    deltoid.scale.set(1.0, 0.96, 0.95);
    shoulder.add(deltoid);

    const upperArm = setShadows(new THREE.Mesh(g.upperArm, jacketMat));
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.28, 0);
    shoulder.add(elbow);

    const forearmMat = appearance.isProtagonist || appearance.isPolice ? jacketMat : skinMat;
    const elbowCap = new THREE.Mesh(g.jointElbow, forearmMat);
    elbow.add(elbowCap);

    const forearm = setShadows(new THREE.Mesh(g.forearm, forearmMat));
    elbow.add(forearm);

    // Sculpted hand (palm + slightly curled fingers)
    const handGroup = new THREE.Group();
    handGroup.position.set(0, -0.285, 0.012);
    const palm = setShadows(new THREE.Mesh(g.handPalm, skinMat));
    const fingers = setShadows(new THREE.Mesh(g.handFingers, skinMat));
    fingers.position.set(0, -0.05, 0.014);
    fingers.rotation.x = 0.25;
    handGroup.add(palm, fingers);
    elbow.add(handGroup);

    return { shoulder, elbow };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // =========================================================================
  // 6. DETAILED SERVICE PISTOL & TACTICAL CARBINE ATTACHMENTS
  // =========================================================================
  const weaponMetal = new THREE.MeshStandardMaterial({
    color: 0x1b2230,
    roughness: 0.24,
    metalness: 0.88,
  });
  const weaponAccent = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.3,
    metalness: 0.65,
  });

  const pistolMesh = new THREE.Group();
  pistolMesh.position.set(0, -0.295, 0.05);
  pistolMesh.rotation.x = Math.PI * 0.5;
  const pSlide = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.052, 0.22), weaponMetal);
  pSlide.position.set(0, 0.04, 0.08);
  const pGrip = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.11, 0.052), darkLeatherMat);
  pGrip.position.set(0, -0.02, 0.01);
  pGrip.rotation.x = 0.22;
  pistolMesh.add(pSlide, pGrip);
  pistolMesh.visible = false;
  rightArm.elbow.add(pistolMesh);

  const carbineMesh = new THREE.Group();
  carbineMesh.position.set(0, -0.295, 0.06);
  carbineMesh.rotation.x = Math.PI * 0.5;
  const cBody = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.082, 0.48), weaponMetal);
  cBody.position.set(0, 0.045, 0.16);
  const cBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.28, 8), weaponMetal);
  cBarrel.rotation.x = Math.PI * 0.5;
  cBarrel.position.set(0, 0.055, 0.48);
  const cMag = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.15, 0.052), weaponAccent);
  cMag.position.set(0, -0.05, 0.18);
  cMag.rotation.x = -0.18;
  carbineMesh.add(cBody, cBarrel, cMag);
  carbineMesh.visible = false;
  rightArm.elbow.add(carbineMesh);

  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    transparent: true,
    opacity: 0.92,
  });
  const muzzleFlash = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.26, 7), flashMat);
  muzzleFlash.position.set(0, -0.295, 0.45);
  muzzleFlash.rotation.x = Math.PI * 0.5;
  muzzleFlash.visible = false;
  rightArm.elbow.add(muzzleFlash);

  let flashTimer = 0;

  const damp = (cur: number, target: number, lambda: number, dt: number) =>
    cur + (target - cur) * (1 - Math.exp(-lambda * dt));

  const applyPose = (pose: HumanoidPose, dt: number) => {
    const k = 18;
    pelvis.position.y = damp(pelvis.position.y, pose.pelvisY, k, dt);
    pelvis.rotation.x = damp(pelvis.rotation.x, pose.pelvisPitch, k, dt);
    pelvis.rotation.z = damp(pelvis.rotation.z, pose.pelvisRoll, k, dt);
    pelvis.rotation.y = damp(pelvis.rotation.y, pose.pelvisYaw, k, dt);

    spine.rotation.x = damp(spine.rotation.x, pose.spinePitch, k, dt);
    spine.rotation.y = damp(spine.rotation.y, pose.spineYaw, k, dt);

    headGroup.rotation.y = damp(headGroup.rotation.y, pose.headYaw, k, dt);
    headGroup.rotation.x = damp(headGroup.rotation.x, pose.headPitch, k, dt);

    leftLeg.hip.rotation.x = damp(leftLeg.hip.rotation.x, pose.leftHipX, k, dt);
    leftLeg.hip.rotation.z = damp(leftLeg.hip.rotation.z, pose.leftHipZ, k, dt);
    leftLeg.knee.rotation.x = damp(leftLeg.knee.rotation.x, pose.leftKneeX, k, dt);
    leftLeg.ankle.rotation.x = damp(leftLeg.ankle.rotation.x, pose.leftAnkleX, k, dt);

    rightLeg.hip.rotation.x = damp(rightLeg.hip.rotation.x, pose.rightHipX, k, dt);
    rightLeg.hip.rotation.z = damp(rightLeg.hip.rotation.z, pose.rightHipZ, k, dt);
    rightLeg.knee.rotation.x = damp(rightLeg.knee.rotation.x, pose.rightKneeX, k, dt);
    rightLeg.ankle.rotation.x = damp(rightLeg.ankle.rotation.x, pose.rightAnkleX, k, dt);

    leftArm.shoulder.rotation.x = damp(leftArm.shoulder.rotation.x, pose.leftShoulderX, k, dt);
    leftArm.shoulder.rotation.z = damp(leftArm.shoulder.rotation.z, pose.leftShoulderZ, k, dt);
    leftArm.elbow.rotation.x = damp(leftArm.elbow.rotation.x, pose.leftElbowX, k, dt);

    rightArm.shoulder.rotation.x = damp(rightArm.shoulder.rotation.x, pose.rightShoulderX, k, dt);
    rightArm.shoulder.rotation.z = damp(rightArm.shoulder.rotation.z, pose.rightShoulderZ, k, dt);
    rightArm.elbow.rotation.x = damp(rightArm.elbow.rotation.x, pose.rightElbowX, k, dt);

    bodyScaleGroup.scale.x = damp(bodyScaleGroup.scale.x, pose.bodyScaleX, 14, dt);
    bodyScaleGroup.scale.z = damp(bodyScaleGroup.scale.z, pose.bodyScaleX, 14, dt);
    bodyScaleGroup.scale.y = damp(bodyScaleGroup.scale.y, pose.bodyScaleY, 14, dt);
  };

  /**
   * Snaps the articulated human into a natural seated driving posture (hands gripping steering wheel!).
   */
  const setSeatedPose = (steerAngle = 0) => {
    contactShadow.visible = false;
    pelvis.position.set(0, 0.12, 0);
    pelvis.rotation.set(0, 0, 0);
    spine.rotation.set(-0.18, 0, 0);
    headGroup.rotation.set(0.12, -steerAngle * 0.45, 0);

    // Legs bent naturally toward pedals
    leftLeg.hip.rotation.set(-1.35, 0, 0.08);
    leftLeg.knee.rotation.set(1.25, 0, 0);
    leftLeg.ankle.rotation.set(0.1, 0, 0);

    rightLeg.hip.rotation.set(-1.35, 0, -0.08);
    rightLeg.knee.rotation.set(1.25, 0, 0);
    rightLeg.ankle.rotation.set(0.1, 0, 0);

    // Both arms reaching forward onto the steering wheel (subtle steering twist!)
    leftArm.shoulder.rotation.set(-1.02 - steerAngle * 0.25, 0, 0.18);
    leftArm.elbow.rotation.set(-0.55, 0, 0);

    rightArm.shoulder.rotation.set(-1.02 + steerAngle * 0.25, 0, -0.18);
    rightArm.elbow.rotation.set(-0.55, 0, 0);

    bodyScaleGroup.scale.set(0.84, 0.84, 0.84);
    pistolMesh.visible = false;
    carbineMesh.visible = false;
    muzzleFlash.visible = false;
  };

  const setWeapon = (weapon: WeaponId) => {
    pistolMesh.visible = weapon === 'pistol';
    carbineMesh.visible = weapon === 'carbine';
    muzzleFlash.position.z = weapon === 'carbine' ? 0.62 : 0.34;
  };

  const triggerMuzzleFlash = () => {
    flashTimer = 0.055;
    muzzleFlash.visible = true;
    muzzleFlash.rotation.y = Math.random() * Math.PI * 2;
  };

  const updateMuzzleFlash = (dt: number) => {
    if (flashTimer > 0) {
      flashTimer -= dt;
      if (flashTimer <= 0) muzzleFlash.visible = false;
    }
  };

  return {
    root,
    bodyScaleGroup,
    pelvis,
    spine,
    headGroup,
    leftHip: leftLeg.hip,
    leftKnee: leftLeg.knee,
    leftAnkle: leftLeg.ankle,
    rightHip: rightLeg.hip,
    rightKnee: rightLeg.knee,
    rightAnkle: rightLeg.ankle,
    leftShoulder: leftArm.shoulder,
    leftElbow: leftArm.elbow,
    rightShoulder: rightArm.shoulder,
    rightElbow: rightArm.elbow,
    pistolMesh,
    carbineMesh,
    muzzleFlash,
    contactShadow,
    applyPose,
    setSeatedPose,
    setWeapon,
    triggerMuzzleFlash,
    updateMuzzleFlash,
  };
}
