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
  setWeapon: (weapon: WeaponId) => void;
  triggerMuzzleFlash: () => void;
  updateMuzzleFlash: (dt: number) => void;
}

// Shared reusable geometries across all articulated humanoids (player, police, pedestrians)
let sharedHumanGeos: {
  pelvis: THREE.BoxGeometry;
  torso: THREE.BoxGeometry;
  jacketCollar: THREE.CylinderGeometry;
  neck: THREE.CylinderGeometry;
  head: THREE.SphereGeometry;
  hairCap: THREE.SphereGeometry;
  shades: THREE.BoxGeometry;
  upperLimb: THREE.CapsuleGeometry;
  forearm: THREE.CapsuleGeometry;
  hand: THREE.SphereGeometry;
  thigh: THREE.CapsuleGeometry;
  shin: THREE.CapsuleGeometry;
  shoe: THREE.BoxGeometry;
  badge: THREE.BoxGeometry;
  capBrim: THREE.BoxGeometry;
  shadowDisc: THREE.CircleGeometry;
} | null = null;

function getSharedHumanGeos() {
  if (sharedHumanGeos) return sharedHumanGeos;
  sharedHumanGeos = {
    pelvis: new THREE.BoxGeometry(0.32, 0.16, 0.21),
    torso: new THREE.BoxGeometry(0.38, 0.44, 0.23),
    jacketCollar: new THREE.CylinderGeometry(0.11, 0.13, 0.08, 10),
    neck: new THREE.CylinderGeometry(0.055, 0.065, 0.11, 8),
    head: new THREE.SphereGeometry(0.115, 14, 12),
    hairCap: new THREE.SphereGeometry(0.122, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
    shades: new THREE.BoxGeometry(0.17, 0.045, 0.055),
    upperLimb: new THREE.CapsuleGeometry(0.052, 0.21, 6, 8),
    forearm: new THREE.CapsuleGeometry(0.044, 0.19, 6, 8),
    hand: new THREE.SphereGeometry(0.042, 8, 8),
    thigh: new THREE.CapsuleGeometry(0.072, 0.31, 6, 8),
    shin: new THREE.CapsuleGeometry(0.056, 0.3, 6, 8),
    shoe: new THREE.BoxGeometry(0.1, 0.08, 0.22),
    badge: new THREE.BoxGeometry(0.06, 0.06, 0.02),
    capBrim: new THREE.BoxGeometry(0.16, 0.02, 0.12),
    shadowDisc: new THREE.CircleGeometry(0.55, 16),
  };
  return sharedHumanGeos;
}

export function createHumanoidRig(
  appearance: HumanoidAppearance,
  contactShadowMap: THREE.Texture,
  castShadow = true
): HumanoidRig {
  const g = getSharedHumanGeos();
  const root = new THREE.Group();
  const bodyScaleGroup = new THREE.Group();
  root.add(bodyScaleGroup);

  const jacketMat = new THREE.MeshStandardMaterial({
    color: appearance.jacketColor,
    roughness: 0.62,
    metalness: 0.08,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: appearance.shirtColor,
    roughness: 0.78,
    metalness: 0.02,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: appearance.pantsColor,
    roughness: 0.82,
    metalness: 0.04,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: appearance.skinColor,
    roughness: 0.58,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: appearance.hairColor,
    roughness: 0.85,
    metalness: 0.05,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: appearance.shoeColor,
    roughness: 0.45,
    metalness: 0.12,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: appearance.isPolice ? 0xf59e0b : 0x111827,
    roughness: 0.2,
    metalness: 0.85,
  });

  const setShadows = (m: THREE.Mesh) => {
    m.castShadow = castShadow;
    m.receiveShadow = true;
    return m;
  };

  // Contact shadow disc grounded at y = 0.02
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowMap,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(g.shadowDisc, shadowMat);
  contactShadow.rotation.x = -Math.PI * 0.5;
  contactShadow.position.y = 0.025;
  root.add(contactShadow);

  // Pelvis (center of mass at y ~ 0.96m)
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.96, 0);
  bodyScaleGroup.add(pelvis);

  const pelvisMesh = setShadows(new THREE.Mesh(g.pelvis, pantsMat));
  pelvis.add(pelvisMesh);

  // Belt detail
  const beltMesh = new THREE.Mesh(new THREE.BoxGeometry(0.335, 0.045, 0.225), accentMat);
  beltMesh.position.y = 0.05;
  pelvis.add(beltMesh);

  // Spine & Upper Torso (athletic V-taper bomber jacket)
  const spine = new THREE.Group();
  spine.position.set(0, 0.08, 0);
  pelvis.add(spine);

  const torsoMesh = setShadows(new THREE.Mesh(g.torso, jacketMat));
  torsoMesh.position.set(0, 0.24, 0);
  torsoMesh.scale.set(1.06, 1.0, 1.04);
  spine.add(torsoMesh);

  // Sculpted upper chest / back yoke for realistic athletic silhouette
  const chestYoke = setShadows(new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.19, 0.25), jacketMat));
  chestYoke.position.set(0, 0.36, 0);
  spine.add(chestYoke);

  // Front shirt lapel V-stripe for clear front silhouette read
  const shirtPanel = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.36, 0.02), shirtMat);
  shirtPanel.position.set(0, 0.24, 0.122);
  spine.add(shirtPanel);

  // Jacket collar
  const collar = new THREE.Mesh(g.jacketCollar, jacketMat);
  collar.position.set(0, 0.46, 0);
  spine.add(collar);

  if (appearance.isPolice) {
    const badge = new THREE.Mesh(g.badge, accentMat);
    badge.position.set(0.1, 0.32, 0.13);
    spine.add(badge);
  } else if (appearance.isProtagonist) {
    // Sleek athletic shoulder piping & subtle tactical back detail
    const stripeL = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.32, 0.26), accentMat);
    stripeL.position.set(-0.17, 0.25, 0);
    spine.add(stripeL);
    const stripeR = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.32, 0.26), accentMat);
    stripeR.position.set(0.17, 0.25, 0);
    spine.add(stripeR);
  }

  // Head & Neck
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.48, 0);
  spine.add(headGroup);

  const neckMesh = setShadows(new THREE.Mesh(g.neck, skinMat));
  neckMesh.position.set(0, 0.05, 0);
  headGroup.add(neckMesh);

  const headMesh = setShadows(new THREE.Mesh(g.head, skinMat));
  headMesh.position.set(0, 0.175, 0);
  headMesh.scale.set(0.92, 1.08, 0.96);
  headGroup.add(headMesh);

  const hairMesh = setShadows(new THREE.Mesh(g.hairCap, appearance.isPolice ? jacketMat : hairMat));
  hairMesh.position.set(0, 0.195, -0.008);
  hairMesh.rotation.x = -0.18;
  headGroup.add(hairMesh);

  if (appearance.isPolice) {
    const capBrim = new THREE.Mesh(g.capBrim, accentMat);
    capBrim.position.set(0, 0.23, 0.09);
    headGroup.add(capBrim);
  } else if (appearance.isProtagonist) {
    // Iconic Solaris aviator sunglasses
    const shades = new THREE.Mesh(g.shades, accentMat);
    shades.position.set(0, 0.185, 0.092);
    headGroup.add(shades);
  }

  const jointSphereGeo = new THREE.SphereGeometry(0.068, 10, 8);
  const smallJointGeo = new THREE.SphereGeometry(0.054, 10, 8);

  // Helper to construct articulated leg with seamless knee joint sphere
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.105, -0.04, 0);
    pelvis.add(hip);

    const thigh = setShadows(new THREE.Mesh(g.thigh, pantsMat));
    thigh.position.set(0, -0.21, 0);
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.43, 0);
    hip.add(knee);

    const kneeCap = new THREE.Mesh(jointSphereGeo, pantsMat);
    knee.add(kneeCap);

    const shin = setShadows(new THREE.Mesh(g.shin, pantsMat));
    shin.position.set(0, -0.21, 0);
    knee.add(shin);

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.43, 0);
    knee.add(ankle);

    const shoe = setShadows(new THREE.Mesh(g.shoe, shoeMat));
    shoe.position.set(0, -0.03, 0.05);
    ankle.add(shoe);

    return { hip, knee, ankle };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // Helper to construct articulated arm with sculpted deltoid shoulder & elbow joint spheres
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.245, 0.4, 0);
    spine.add(shoulder);

    const deltoid = setShadows(new THREE.Mesh(jointSphereGeo, jacketMat));
    deltoid.scale.set(1.05, 1.0, 1.05);
    shoulder.add(deltoid);

    const upperArm = setShadows(new THREE.Mesh(g.upperLimb, jacketMat));
    upperArm.position.set(0, -0.145, 0);
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.295, 0);
    shoulder.add(elbow);

    const elbowCap = new THREE.Mesh(smallJointGeo, appearance.isProtagonist ? jacketMat : skinMat);
    elbow.add(elbowCap);

    const forearm = setShadows(new THREE.Mesh(g.forearm, appearance.isProtagonist ? jacketMat : skinMat));
    forearm.position.set(0, -0.135, 0);
    elbow.add(forearm);

    const hand = setShadows(new THREE.Mesh(g.hand, skinMat));
    hand.position.set(0, -0.275, 0.01);
    elbow.add(hand);

    return { shoulder, elbow };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Attach weapons to right hand (hidden when unarmed)
  const weaponMetal = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.28,
    metalness: 0.85,
  });
  const weaponAccent = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.3,
    metalness: 0.6,
  });

  const pistolMesh = new THREE.Group();
  pistolMesh.position.set(0, -0.28, 0.05);
  pistolMesh.rotation.x = Math.PI * 0.5;
  const pSlide = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.055, 0.22), weaponMetal);
  pSlide.position.set(0, 0.04, 0.08);
  const pGrip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.11, 0.055), weaponMetal);
  pGrip.position.set(0, -0.02, 0.01);
  pGrip.rotation.x = 0.22;
  pistolMesh.add(pSlide, pGrip);
  pistolMesh.visible = false;
  rightArm.elbow.add(pistolMesh);

  const carbineMesh = new THREE.Group();
  carbineMesh.position.set(0, -0.28, 0.06);
  carbineMesh.rotation.x = Math.PI * 0.5;
  const cBody = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, 0.48), weaponMetal);
  cBody.position.set(0, 0.045, 0.16);
  const cBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.26, 8), weaponMetal);
  cBarrel.rotation.x = Math.PI * 0.5;
  cBarrel.position.set(0, 0.055, 0.48);
  const cMag = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.15, 0.055), weaponAccent);
  cMag.position.set(0, -0.05, 0.18);
  cMag.rotation.x = -0.18;
  carbineMesh.add(cBody, cBarrel, cMag);
  carbineMesh.visible = false;
  rightArm.elbow.add(carbineMesh);

  // Muzzle flash cone
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    transparent: true,
    opacity: 0.92,
  });
  const muzzleFlash = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.26, 7), flashMat);
  muzzleFlash.position.set(0, -0.28, 0.45);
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
    setWeapon,
    triggerMuzzleFlash,
    updateMuzzleFlash,
  };
}
