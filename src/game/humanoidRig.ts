import * as THREE from 'three';
import { HumanoidPose, WeaponId } from './types';

export type HumanoidHairStyle =
  | 'quiff'
  | 'fade'
  | 'afro'
  | 'ponytail'
  | 'bald'
  | 'cap'
  | 'swat_helmet';

export type HumanoidOutfitStyle = 'bomber' | 'hoodie' | 'suit' | 'sport' | 'police' | 'swat';

export interface HumanoidAppearance {
  jacketColor: number;
  shirtColor: number;
  pantsColor: number;
  skinColor: number;
  hairColor: number;
  shoeColor: number;
  accentColor?: number;
  hairStyle?: HumanoidHairStyle;
  outfitStyle?: HumanoidOutfitStyle;
  hasSunglasses?: boolean;
  hasBeard?: boolean;
  hasChain?: boolean;
  hasBackpack?: boolean;
  heightScale?: number;
  isPolice?: boolean;
  isSwat?: boolean;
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
  shotgunMesh: THREE.Group;
  muzzleFlash: THREE.Mesh;
  contactShadow: THREE.Mesh;
  applyPose: (pose: HumanoidPose, dt: number) => void;
  setSeatedPose: (steerAngle?: number) => void;
  setWeapon: (weapon: WeaponId) => void;
  triggerMuzzleFlash: () => void;
  triggerHitFlinch: (pitchKick?: number, yawKick?: number) => void;
  updateMuzzleFlash: (dt: number) => void;
}

/**
 * Shared Blender-sculpted anatomical LatheGeometry library reused across all characters
 * (protagonist, SC-PD officers, SWAT tactical units, diverse civilians, and seated drivers).
 */
let sharedSculptedGeos: {
  pelvis: THREE.LatheGeometry;
  torso: THREE.LatheGeometry;
  collar: THREE.LatheGeometry;
  hoodDrape: THREE.TorusGeometry;
  neck: THREE.LatheGeometry;
  head: THREE.LatheGeometry;
  beardJaw: THREE.SphereGeometry;
  mouthLine: THREE.BoxGeometry;
  hairVolume: THREE.SphereGeometry;
  hairFront: THREE.SphereGeometry;
  hairAfro: THREE.SphereGeometry;
  hairBun: THREE.SphereGeometry;
  ear: THREE.SphereGeometry;
  nose: THREE.ConeGeometry;
  eyeSclera: THREE.SphereGeometry;
  eyePupil: THREE.SphereGeometry;
  brow: THREE.BoxGeometry;
  shadesFrame: THREE.BoxGeometry;
  shadesLens: THREE.BoxGeometry;
  upperArm: THREE.LatheGeometry;
  forearm: THREE.LatheGeometry;
  wristCuff: THREE.CylinderGeometry;
  handPalm: THREE.BoxGeometry;
  handFingers: THREE.BoxGeometry;
  handThumb: THREE.BoxGeometry;
  thigh: THREE.LatheGeometry;
  cargoPocket: THREE.BoxGeometry;
  shin: THREE.LatheGeometry;
  shoeUpper: THREE.LatheGeometry;
  shoeSole: THREE.BoxGeometry;
  shoeToe: THREE.SphereGeometry;
  shoeHeel: THREE.BoxGeometry;
  jointShoulder: THREE.SphereGeometry;
  jointKnee: THREE.SphereGeometry;
  jointElbow: THREE.SphereGeometry;
  kneePad: THREE.BoxGeometry;
  pauldron: THREE.SphereGeometry;
  badge: THREE.CylinderGeometry;
  capCrown: THREE.LatheGeometry;
  capBrim: THREE.CylinderGeometry;
  swatHelmet: THREE.SphereGeometry;
  swatVisor: THREE.CylinderGeometry;
  goldChain: THREE.TorusGeometry;
  backpack: THREE.BoxGeometry;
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

  const pelvis = createEllipticalLathe(
    [
      [0.01, -0.09],
      [0.142, -0.07],
      [0.172, -0.01],
      [0.168, 0.06],
      [0.152, 0.1],
      [0.01, 0.105],
    ],
    18,
    1.0,
    0.7
  );

  const torso = createEllipticalLathe(
    [
      [0.01, -0.045],
      [0.168, -0.035],
      [0.176, 0.08],
      [0.198, 0.22],
      [0.218, 0.34],
      [0.215, 0.415],
      [0.17, 0.468],
      [0.088, 0.495],
      [0.01, 0.5],
    ],
    20,
    1.05,
    0.7
  );

  const collar = createEllipticalLathe(
    [
      [0.085, 0.0],
      [0.1, 0.032],
      [0.094, 0.078],
      [0.078, 0.082],
    ],
    16,
    1.0,
    0.92
  );

  const neck = createEllipticalLathe(
    [
      [0.082, 0.0],
      [0.061, 0.04],
      [0.057, 0.105],
      [0.061, 0.125],
    ],
    14,
    1.0,
    0.94
  );

  const head = createEllipticalLathe(
    [
      [0.008, -0.005],
      [0.056, 0.016],
      [0.089, 0.054],
      [0.103, 0.104],
      [0.109, 0.156],
      [0.105, 0.206],
      [0.078, 0.244],
      [0.01, 0.258],
    ],
    20,
    0.93,
    1.04
  );

  const upperArm = createEllipticalLathe(
    [
      [0.045, -0.28],
      [0.049, -0.22],
      [0.06, -0.14],
      [0.065, -0.06],
      [0.061, 0.0],
      [0.01, 0.02],
    ],
    14,
    1.0,
    0.94
  );

  const forearm = createEllipticalLathe(
    [
      [0.032, -0.26],
      [0.036, -0.19],
      [0.048, -0.09],
      [0.051, -0.02],
      [0.045, 0.01],
    ],
    14,
    1.0,
    0.92
  );

  const thigh = createEllipticalLathe(
    [
      [0.059, -0.42],
      [0.07, -0.32],
      [0.087, -0.18],
      [0.097, -0.05],
      [0.089, 0.025],
    ],
    16,
    0.98,
    1.06
  );

  const shin = createEllipticalLathe(
    [
      [0.039, -0.41],
      [0.045, -0.31],
      [0.065, -0.16],
      [0.062, -0.06],
      [0.057, 0.01],
    ],
    16,
    0.95,
    1.05
  );

  const shoeUpper = createEllipticalLathe(
    [
      [0.048, 0.0],
      [0.057, 0.036],
      [0.053, 0.074],
      [0.043, 0.1],
    ],
    14,
    0.94,
    1.88
  );

  const capCrown = createEllipticalLathe(
    [
      [0.104, 0.0],
      [0.106, 0.028],
      [0.125, 0.064],
      [0.118, 0.084],
      [0.02, 0.09],
    ],
    18,
    0.98,
    1.06
  );

  sharedSculptedGeos = {
    pelvis,
    torso,
    collar,
    hoodDrape: new THREE.TorusGeometry(0.115, 0.038, 8, 16, Math.PI * 1.25),
    neck,
    head,
    beardJaw: new THREE.SphereGeometry(0.095, 14, 10, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.48),
    mouthLine: new THREE.BoxGeometry(0.036, 0.007, 0.014),
    hairVolume: new THREE.SphereGeometry(0.115, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.72),
    hairFront: new THREE.SphereGeometry(0.084, 12, 8),
    hairAfro: new THREE.SphereGeometry(0.136, 16, 14),
    hairBun: new THREE.SphereGeometry(0.048, 10, 10),
    ear: new THREE.SphereGeometry(0.022, 8, 8),
    nose: new THREE.ConeGeometry(0.015, 0.044, 6),
    eyeSclera: new THREE.SphereGeometry(0.014, 8, 8),
    eyePupil: new THREE.SphereGeometry(0.0085, 8, 8),
    brow: new THREE.BoxGeometry(0.033, 0.008, 0.012),
    shadesFrame: new THREE.BoxGeometry(0.172, 0.042, 0.022),
    shadesLens: new THREE.BoxGeometry(0.068, 0.038, 0.018),
    upperArm,
    forearm,
    wristCuff: new THREE.CylinderGeometry(0.036, 0.034, 0.028, 10),
    handPalm: new THREE.BoxGeometry(0.042, 0.072, 0.062),
    handFingers: new THREE.BoxGeometry(0.038, 0.058, 0.046),
    handThumb: new THREE.BoxGeometry(0.018, 0.042, 0.022),
    thigh,
    cargoPocket: new THREE.BoxGeometry(0.028, 0.12, 0.095),
    shin,
    shoeUpper,
    shoeSole: new THREE.BoxGeometry(0.106, 0.028, 0.242),
    shoeToe: new THREE.SphereGeometry(0.052, 10, 8),
    shoeHeel: new THREE.BoxGeometry(0.096, 0.055, 0.042),
    jointShoulder: new THREE.SphereGeometry(0.058, 12, 10),
    jointKnee: new THREE.SphereGeometry(0.059, 12, 10),
    jointElbow: new THREE.SphereGeometry(0.048, 10, 8),
    kneePad: new THREE.BoxGeometry(0.092, 0.11, 0.048),
    pauldron: new THREE.SphereGeometry(0.076, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
    badge: new THREE.CylinderGeometry(0.026, 0.022, 0.012, 6),
    capCrown,
    capBrim: new THREE.CylinderGeometry(0.112, 0.118, 0.014, 14, 1, false, -Math.PI * 0.42, Math.PI * 0.84),
    swatHelmet: new THREE.SphereGeometry(0.126, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.66),
    swatVisor: new THREE.CylinderGeometry(0.122, 0.122, 0.068, 16, 1, true, -Math.PI * 0.36, Math.PI * 0.72),
    goldChain: new THREE.TorusGeometry(0.078, 0.0075, 6, 18, Math.PI * 1.15),
    backpack: new THREE.BoxGeometry(0.24, 0.32, 0.13),
    shadowDisc: new THREE.CircleGeometry(0.56, 16),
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
  const baseScale = appearance.heightScale ?? 1.0;
  root.add(bodyScaleGroup);

  const isLaw = Boolean(appearance.isPolice || appearance.isSwat);
  const outfit: HumanoidOutfitStyle =
    appearance.outfitStyle ??
    (appearance.isSwat
      ? 'swat'
      : appearance.isPolice
      ? 'police'
      : appearance.isProtagonist
      ? 'bomber'
      : 'sport');

  const hairStyle: HumanoidHairStyle =
    appearance.hairStyle ??
    (appearance.isSwat ? 'swat_helmet' : appearance.isPolice ? 'cap' : 'quiff');

  // Rich PBR fabric, leather, tactical armor, and skin shading
  const jacketMat = new THREE.MeshPhysicalMaterial({
    color: appearance.jacketColor,
    roughness: appearance.isSwat ? 0.68 : outfit === 'bomber' ? 0.36 : isLaw ? 0.54 : 0.58,
    metalness: outfit === 'bomber' ? 0.14 : 0.06,
    clearcoat: appearance.isProtagonist ? 0.34 : outfit === 'suit' ? 0.14 : 0.06,
    clearcoatRoughness: 0.38,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: appearance.shirtColor,
    roughness: 0.76,
    metalness: 0.02,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: appearance.pantsColor,
    roughness: 0.78,
    metalness: 0.05,
  });
  const skinMat = new THREE.MeshPhysicalMaterial({
    color: appearance.skinColor,
    roughness: 0.5,
    metalness: 0.01,
    sheen: 0.28,
    sheenRoughness: 0.68,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: appearance.hairColor,
    roughness: 0.72,
    metalness: 0.06,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: appearance.shoeColor,
    roughness: 0.38,
    metalness: 0.16,
  });
  const soleMat = new THREE.MeshStandardMaterial({
    color: isLaw ? 0x0b0e14 : 0xf1f5f9,
    roughness: 0.62,
    metalness: 0.04,
  });
  const darkLeatherMat = new THREE.MeshStandardMaterial({
    color: 0x11151d,
    roughness: 0.34,
    metalness: 0.24,
  });
  const tacticalArmorMat = new THREE.MeshStandardMaterial({
    color: appearance.isSwat ? 0x181f2a : 0x11151d,
    roughness: 0.45,
    metalness: 0.32,
  });
  const goldHardwareMat = new THREE.MeshStandardMaterial({
    color: appearance.accentColor ?? (isLaw || appearance.isProtagonist ? 0xf5b942 : 0x94a3b8),
    roughness: 0.18,
    metalness: 0.92,
  });
  const scleraMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.2,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.08,
    metalness: 0.12,
  });
  const lipMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(appearance.skinColor).multiplyScalar(0.72),
    roughness: 0.48,
  });
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: appearance.isSwat ? 0x070d16 : 0x09121e,
    roughness: 0.05,
    metalness: 0.82,
    clearcoat: 1.0,
    transparent: Boolean(appearance.isSwat),
    opacity: appearance.isSwat ? 0.88 : 1.0,
  });
  const weaponMetal = new THREE.MeshStandardMaterial({
    color: 0x1b2230,
    roughness: 0.24,
    metalness: 0.88,
  });
  const weaponAccent = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.34,
    metalness: 0.55,
  });

  const setShadows = (m: THREE.Mesh) => {
    m.castShadow = castShadow;
    m.receiveShadow = true;
    return m;
  };

  // Ground contact shadow disc
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowMap,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(g.shadowDisc, shadowMat);
  contactShadow.rotation.x = -Math.PI * 0.5;
  contactShadow.position.y = 0.025;
  root.add(contactShadow);

  // =========================================================================
  // 1. SCULPTED PELVIS, BELT, DUTY GEAR & VISIBLE SIDEARM HOLSTER
  // =========================================================================
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.95, 0);
  bodyScaleGroup.add(pelvis);

  const pelvisMesh = setShadows(new THREE.Mesh(g.pelvis, pantsMat));
  pelvis.add(pelvisMesh);

  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.146, 0.021, 8, 18), darkLeatherMat);
  belt.rotation.x = Math.PI * 0.5;
  belt.scale.set(1.16, 0.82, 1);
  belt.position.y = 0.065;
  pelvis.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.036, 0.022), goldHardwareMat);
  buckle.position.set(0, 0.065, 0.126);
  pelvis.add(buckle);

  let holsteredPistol: THREE.Group | null = null;
  if (isLaw || appearance.isProtagonist) {
    // Sculpted hip holster + holstered pistol grip visible when pistol isn't drawn!
    const holsterBox = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.12, 0.075), darkLeatherMat);
    holsterBox.position.set(0.165, 0.015, 0.015);
    pelvis.add(holsterBox);

    holsteredPistol = new THREE.Group();
    const hpGrip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.075, 0.048), weaponMetal);
    hpGrip.position.set(0.168, 0.082, -0.005);
    hpGrip.rotation.x = -0.25;
    holsteredPistol.add(hpGrip);
    holsteredPistol.visible = false;
    pelvis.add(holsteredPistol);
  }

  if (isLaw) {
    for (const px of [-0.158, -0.11]) {
      const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.082, 0.062), tacticalArmorMat);
      pouch.position.set(px, 0.04, 0.035);
      pelvis.add(pouch);
    }
    // Collapsible police baton on left hip
    const baton = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.24, 8), darkLeatherMat);
    baton.position.set(-0.165, -0.04, -0.03);
    baton.rotation.x = 0.22;
    pelvis.add(baton);
  }

  // =========================================================================
  // 2. ATHLETIC SCULPTED TORSO, DIVERSE OUTFIT STYLES & TACTICAL DETAILS
  // =========================================================================
  const spine = new THREE.Group();
  spine.position.set(0, 0.075, 0);
  pelvis.add(spine);

  const torsoMesh = setShadows(new THREE.Mesh(g.torso, jacketMat));
  spine.add(torsoMesh);

  // Inner shirt panel
  const shirtPanel = new THREE.Mesh(new THREE.BoxGeometry(0.114, 0.37, 0.032), shirtMat);
  shirtPanel.position.set(0, 0.25, 0.125);
  spine.add(shirtPanel);

  // Tailored jacket lapels (bomber, suit, police)
  if (outfit !== 'hoodie') {
    for (const side of [-1, 1]) {
      const lapel = new THREE.Mesh(
        new THREE.BoxGeometry(outfit === 'suit' ? 0.054 : 0.048, 0.23, 0.025),
        jacketMat
      );
      lapel.position.set(side * 0.068, 0.34, 0.133);
      lapel.rotation.z = side * (outfit === 'suit' ? 0.28 : 0.22);
      spine.add(lapel);
    }
  }

  const collarMesh = setShadows(new THREE.Mesh(g.collar, jacketMat));
  collarMesh.position.set(0, 0.465, -0.005);
  spine.add(collarMesh);

  if (outfit === 'hoodie') {
    // Sculpted streetwear hood draped around neck + front kangaroo pocket
    const hood = new THREE.Mesh(g.hoodDrape, jacketMat);
    hood.rotation.x = Math.PI * 0.62;
    hood.rotation.z = -Math.PI * 0.12;
    hood.position.set(0, 0.47, -0.03);
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.035), jacketMat);
    pocket.position.set(0, 0.1, 0.13);
    spine.add(hood, pocket);
  } else if (outfit === 'suit') {
    // Executive silk necktie
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.27, 0.018), goldHardwareMat);
    tie.position.set(0, 0.26, 0.143);
    spine.add(tie);
  } else if (outfit === 'bomber') {
    // Ribbed bomber waist hem + sleek center zipper
    const zip = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.36, 0.018), goldHardwareMat);
    zip.position.set(0, 0.24, 0.143);
    spine.add(zip);
  }

  if (appearance.hasChain || appearance.isProtagonist) {
    const chain = new THREE.Mesh(g.goldChain, goldHardwareMat);
    chain.rotation.x = Math.PI * 0.34;
    chain.rotation.z = -Math.PI * 0.08;
    chain.position.set(0, 0.425, 0.095);
    spine.add(chain);
  }

  if (appearance.hasBackpack) {
    const pack = setShadows(new THREE.Mesh(g.backpack, darkLeatherMat));
    pack.position.set(0, 0.26, -0.17);
    spine.add(pack);
  }

  let slungLongGun: THREE.Group | null = null;
  if (appearance.isProtagonist || appearance.isSwat) {
    // Visible back-slung carbine when player is unarmed or holding pistol!
    slungLongGun = new THREE.Group();
    slungLongGun.position.set(-0.02, 0.26, -0.155);
    slungLongGun.rotation.z = 0.62;
    const sgBody = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.46, 0.075), weaponMetal);
    const sgBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.24, 8), weaponMetal);
    sgBarrel.position.set(0, 0.32, 0.01);
    const sgMag = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.13), weaponAccent);
    sgMag.position.set(0, 0.04, 0.06);
    slungLongGun.add(sgBody, sgBarrel, sgMag);
    slungLongGun.visible = Boolean(appearance.isProtagonist);
    spine.add(slungLongGun);
  }

  if (isLaw) {
    // Tactical Kevlar Plate Carrier + Gold SC-PD Shield + Radio Mic
    const vest = new THREE.Mesh(
      new THREE.BoxGeometry(appearance.isSwat ? 0.35 : 0.32, 0.29, appearance.isSwat ? 0.27 : 0.24),
      tacticalArmorMat
    );
    vest.position.set(0, 0.27, 0.01);
    spine.add(vest);

    const badge = new THREE.Mesh(g.badge, goldHardwareMat);
    badge.rotation.x = Math.PI * 0.5;
    badge.position.set(0.098, 0.345, appearance.isSwat ? 0.15 : 0.138);
    spine.add(badge);

    const radioMic = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.056, 0.032), darkLeatherMat);
    radioMic.position.set(-0.142, 0.42, 0.09);
    spine.add(radioMic);

    if (appearance.isSwat) {
      // 3 Front Tactical Carbine Magazine Pouches on SWAT plate carrier
      for (const mx of [-0.08, 0, 0.08]) {
        const magPouch = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.11, 0.038), darkLeatherMat);
        magPouch.position.set(mx, 0.2, 0.155);
        spine.add(magPouch);
      }
    } else {
      for (const side of [-1, 1]) {
        const ep = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.016, 0.042), goldHardwareMat);
        ep.position.set(side * 0.165, 0.465, 0);
        spine.add(ep);
      }
    }
  }

  // =========================================================================
  // 3. SCULPTED ANATOMICAL HEAD, MULTI-LAYERED EYES, BEARD & HAIRSTYLES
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

  const nose = new THREE.Mesh(g.nose, skinMat);
  nose.rotation.x = Math.PI * 0.42;
  nose.position.set(0, 0.185, 0.116);
  headGroup.add(nose);

  const mouth = new THREE.Mesh(g.mouthLine, lipMat);
  mouth.position.set(0, 0.132, 0.098);
  headGroup.add(mouth);

  if (appearance.hasBeard || appearance.isProtagonist) {
    const beard = new THREE.Mesh(g.beardJaw, hairMat);
    beard.scale.set(0.94, 0.88, 1.04);
    beard.position.set(0, 0.162, 0.016);
    headGroup.add(beard);
  }

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(g.ear, skinMat);
    ear.scale.set(0.6, 1.3, 0.9);
    ear.position.set(side * 0.099, 0.185, 0.0);
    headGroup.add(ear);

    const sclera = new THREE.Mesh(g.eyeSclera, scleraMat);
    sclera.scale.set(1.15, 0.85, 0.75);
    sclera.position.set(side * 0.036, 0.205, 0.096);
    headGroup.add(sclera);

    const pupil = new THREE.Mesh(g.eyePupil, eyeMat);
    pupil.position.set(side * 0.036, 0.205, 0.104);
    headGroup.add(pupil);

    const brow = new THREE.Mesh(g.brow, hairMat);
    brow.position.set(side * 0.036, 0.226, 0.104);
    brow.rotation.z = -side * 0.08;
    headGroup.add(brow);
  }

  if (hairStyle === 'swat_helmet') {
    // Armored Ballistic SWAT Helmet + Tinted Tactical Visor + Side Rails
    const helmet = setShadows(new THREE.Mesh(g.swatHelmet, tacticalArmorMat));
    helmet.scale.set(1.02, 1.05, 1.1);
    helmet.position.set(0, 0.215, -0.005);
    helmet.rotation.x = -0.12;
    headGroup.add(helmet);

    const visor = new THREE.Mesh(g.swatVisor, lensMat);
    visor.position.set(0, 0.208, 0.012);
    headGroup.add(visor);
  } else if (hairStyle === 'cap') {
    const capCrown = setShadows(new THREE.Mesh(g.capCrown, isLaw ? jacketMat : darkLeatherMat));
    capCrown.position.set(0, 0.245, 0.004);
    capCrown.rotation.x = -0.06;
    headGroup.add(capCrown);

    const capBrim = new THREE.Mesh(g.capBrim, darkLeatherMat);
    capBrim.position.set(0, 0.248, 0.052);
    capBrim.rotation.x = 0.14;
    headGroup.add(capBrim);

    if (isLaw) {
      const capBand = new THREE.Mesh(new THREE.TorusGeometry(0.102, 0.008, 6, 18), goldHardwareMat);
      capBand.rotation.x = Math.PI * 0.5;
      capBand.position.set(0, 0.258, 0.008);
      const capShield = new THREE.Mesh(g.badge, goldHardwareMat);
      capShield.scale.setScalar(0.72);
      capShield.rotation.x = Math.PI * 0.5;
      capShield.position.set(0, 0.292, 0.118);
      headGroup.add(capBand, capShield);
    }
  } else if (hairStyle === 'afro') {
    const afro = setShadows(new THREE.Mesh(g.hairAfro, hairMat));
    afro.scale.set(1.06, 1.02, 1.08);
    afro.position.set(0, 0.255, -0.012);
    headGroup.add(afro);
  } else if (hairStyle === 'ponytail') {
    const crown = setShadows(new THREE.Mesh(g.hairVolume, hairMat));
    crown.scale.set(1.0, 1.12, 1.1);
    crown.position.set(0, 0.224, -0.008);
    crown.rotation.x = -0.18;
    const bun = setShadows(new THREE.Mesh(g.hairBun, hairMat));
    bun.position.set(0, 0.23, -0.135);
    headGroup.add(crown, bun);
  } else if (hairStyle !== 'bald') {
    const hairCrown = setShadows(new THREE.Mesh(g.hairVolume, hairMat));
    hairCrown.scale.set(1.02, hairStyle === 'fade' ? 1.05 : 1.14, 1.13);
    hairCrown.position.set(0, 0.226, -0.008);
    hairCrown.rotation.x = -0.18;
    headGroup.add(hairCrown);

    if (hairStyle === 'quiff') {
      const hairWave = setShadows(new THREE.Mesh(g.hairFront, hairMat));
      hairWave.scale.set(1.08, 0.54, 0.9);
      hairWave.position.set(0, 0.314, 0.038);
      hairWave.rotation.x = 0.15;
      headGroup.add(hairWave);
    }
  }

  if ((appearance.hasSunglasses || appearance.isProtagonist) && hairStyle !== 'swat_helmet') {
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.168, 0.01, 0.018), goldHardwareMat);
    bridge.position.set(0, 0.214, 0.114);
    headGroup.add(bridge);
    for (const side of [-1, 1]) {
      const lens = new THREE.Mesh(g.shadesLens, lensMat);
      lens.position.set(side * 0.042, 0.204, 0.114);
      headGroup.add(lens);
    }
  }

  // =========================================================================
  // 4. SCULPTED ARTICULATED LEGS, KNEE PADS & TWO-TONE SNEAKERS / BOOTS
  // =========================================================================
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.112, -0.04, 0);
    pelvis.add(hip);

    const thigh = setShadows(new THREE.Mesh(g.thigh, pantsMat));
    hip.add(thigh);

    if (appearance.isProtagonist || appearance.isSwat) {
      const pocket = new THREE.Mesh(g.cargoPocket, pantsMat);
      pocket.position.set(side * 0.088, -0.2, 0.01);
      hip.add(pocket);
    }

    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    hip.add(knee);

    const kneeCap = new THREE.Mesh(g.jointKnee, pantsMat);
    knee.add(kneeCap);

    if (appearance.isSwat) {
      const pad = new THREE.Mesh(g.kneePad, tacticalArmorMat);
      pad.position.set(0, -0.01, 0.056);
      knee.add(pad);
    }

    const shin = setShadows(new THREE.Mesh(g.shin, pantsMat));
    knee.add(shin);

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.415, 0);
    knee.add(ankle);

    // Sculpted high-top sneaker / tactical combat boot with toe cap, heel counter & sole
    const shoeUpper = setShadows(new THREE.Mesh(g.shoeUpper, shoeMat));
    shoeUpper.position.set(0, -0.068, 0.048);
    const shoeSole = setShadows(new THREE.Mesh(g.shoeSole, soleMat));
    shoeSole.position.set(0, -0.073, 0.052);
    const shoeToe = new THREE.Mesh(g.shoeToe, isLaw ? shoeMat : soleMat);
    shoeToe.scale.set(0.95, 0.55, 1.15);
    shoeToe.position.set(0, -0.062, 0.132);
    const shoeHeel = new THREE.Mesh(g.shoeHeel, darkLeatherMat);
    shoeHeel.position.set(0, -0.045, -0.045);
    ankle.add(shoeUpper, shoeSole, shoeToe, shoeHeel);

    return { hip, knee, ankle };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // =========================================================================
  // 5. SCULPTED ARTICULATED ARMS, PAULDRONS, CUFFS & DETAILED HANDS
  // =========================================================================
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.216, 0.39, 0);
    spine.add(shoulder);

    const deltoid = setShadows(new THREE.Mesh(g.jointShoulder, jacketMat));
    deltoid.scale.set(1.0, 0.96, 0.95);
    shoulder.add(deltoid);

    if (appearance.isSwat) {
      const pauldron = new THREE.Mesh(g.pauldron, tacticalArmorMat);
      pauldron.position.set(side * 0.015, 0.01, 0);
      pauldron.rotation.z = -side * 0.35;
      shoulder.add(pauldron);
    }

    const upperArm = setShadows(new THREE.Mesh(g.upperArm, jacketMat));
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.28, 0);
    shoulder.add(elbow);

    const longSleeve =
      appearance.isProtagonist || isLaw || outfit === 'hoodie' || outfit === 'suit' || outfit === 'bomber';
    const forearmMat = longSleeve ? jacketMat : skinMat;
    const elbowCap = new THREE.Mesh(g.jointElbow, forearmMat);
    elbow.add(elbowCap);

    const forearm = setShadows(new THREE.Mesh(g.forearm, forearmMat));
    elbow.add(forearm);

    if (longSleeve) {
      const cuff = new THREE.Mesh(g.wristCuff, outfit === 'suit' ? shirtMat : darkLeatherMat);
      cuff.position.set(0, -0.248, 0);
      elbow.add(cuff);
    }

    const handMat = appearance.isSwat ? darkLeatherMat : skinMat;
    const handGroup = new THREE.Group();
    handGroup.position.set(0, -0.285, 0.012);
    const palm = setShadows(new THREE.Mesh(g.handPalm, handMat));
    const fingers = setShadows(new THREE.Mesh(g.handFingers, handMat));
    fingers.position.set(0, -0.05, 0.014);
    fingers.rotation.x = 0.25;
    const thumb = new THREE.Mesh(g.handThumb, handMat);
    thumb.position.set(-side * 0.022, -0.018, 0.034);
    thumb.rotation.x = -0.35;
    handGroup.add(palm, fingers, thumb);
    elbow.add(handGroup);

    return { shoulder, elbow };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // =========================================================================
  // 6. DETAILED PISTOL, TACTICAL CARBINE & 12-GAUGE COMBAT SHOTGUN
  // =========================================================================
  const pistolMesh = new THREE.Group();
  pistolMesh.position.set(0, -0.295, 0.05);
  pistolMesh.rotation.x = Math.PI * 0.5;
  const pSlide = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.052, 0.23), weaponMetal);
  pSlide.position.set(0, 0.04, 0.085);
  const pBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.05, 8), goldHardwareMat);
  pBarrel.rotation.x = Math.PI * 0.5;
  pBarrel.position.set(0, 0.042, 0.21);
  const pGrip = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.11, 0.052), darkLeatherMat);
  pGrip.position.set(0, -0.02, 0.01);
  pGrip.rotation.x = 0.22;
  pistolMesh.add(pSlide, pBarrel, pGrip);
  pistolMesh.visible = false;
  rightArm.elbow.add(pistolMesh);

  const carbineMesh = new THREE.Group();
  carbineMesh.position.set(0, -0.295, 0.06);
  carbineMesh.rotation.x = Math.PI * 0.5;
  const cBody = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.084, 0.5), weaponMetal);
  cBody.position.set(0, 0.045, 0.16);
  const cOptic = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.042, 0.09), darkLeatherMat);
  cOptic.position.set(0, 0.105, 0.14);
  const cBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.3, 8), weaponMetal);
  cBarrel.rotation.x = Math.PI * 0.5;
  cBarrel.position.set(0, 0.055, 0.5);
  const cStock = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.1, 0.18), darkLeatherMat);
  cStock.position.set(0, 0.03, -0.14);
  const cMag = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.16, 0.054), weaponAccent);
  cMag.position.set(0, -0.052, 0.19);
  cMag.rotation.x = -0.2;
  carbineMesh.add(cBody, cOptic, cBarrel, cStock, cMag);
  carbineMesh.visible = false;
  rightArm.elbow.add(carbineMesh);

  const shotgunMesh = new THREE.Group();
  shotgunMesh.position.set(0, -0.295, 0.06);
  shotgunMesh.rotation.x = Math.PI * 0.5;
  const sReceiver = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.082, 0.34), weaponMetal);
  sReceiver.position.set(0, 0.042, 0.11);
  const sTopBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.44, 10), weaponMetal);
  sTopBarrel.rotation.x = Math.PI * 0.5;
  sTopBarrel.position.set(0, 0.064, 0.46);
  const sMagTube = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.38, 10), weaponMetal);
  sMagTube.rotation.x = Math.PI * 0.5;
  sMagTube.position.set(0, 0.03, 0.43);
  const sPump = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.2, 10), weaponAccent);
  sPump.rotation.x = Math.PI * 0.5;
  sPump.position.set(0, 0.03, 0.38);
  const sStock = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.11, 0.22), darkLeatherMat);
  sStock.position.set(0, 0.01, -0.14);
  sStock.rotation.x = 0.18;
  shotgunMesh.add(sReceiver, sTopBarrel, sMagTube, sPump, sStock);
  shotgunMesh.visible = false;
  rightArm.elbow.add(shotgunMesh);

  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    transparent: true,
    opacity: 0.94,
  });
  const muzzleFlash = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.28, 7), flashMat);
  muzzleFlash.position.set(0, -0.295, 0.45);
  muzzleFlash.rotation.x = Math.PI * 0.5;
  muzzleFlash.visible = false;
  rightArm.elbow.add(muzzleFlash);

  let flashTimer = 0;
  let flinchPitch = 0;
  let flinchYaw = 0;

  const damp = (cur: number, target: number, lambda: number, dt: number) =>
    cur + (target - cur) * (1 - Math.exp(-lambda * dt));

  const applyPose = (pose: HumanoidPose, dt: number) => {
    const k = 20;
    flinchPitch *= Math.exp(-14 * dt);
    flinchYaw *= Math.exp(-14 * dt);

    pelvis.position.x = damp(pelvis.position.x, pose.pelvisX ?? 0, k, dt);
    pelvis.position.y = damp(pelvis.position.y, pose.pelvisY, k, dt);
    pelvis.rotation.x = damp(pelvis.rotation.x, pose.pelvisPitch, k, dt);
    pelvis.rotation.z = damp(pelvis.rotation.z, pose.pelvisRoll, k, dt);
    pelvis.rotation.y = damp(pelvis.rotation.y, pose.pelvisYaw, k, dt);

    spine.rotation.x = damp(spine.rotation.x, pose.spinePitch + flinchPitch, k, dt);
    spine.rotation.z = damp(spine.rotation.z, pose.spineRoll ?? 0, k, dt);
    spine.rotation.y = damp(spine.rotation.y, pose.spineYaw + flinchYaw, k, dt);

    headGroup.rotation.y = damp(headGroup.rotation.y, pose.headYaw - flinchYaw * 0.5, k, dt);
    headGroup.rotation.x = damp(headGroup.rotation.x, pose.headPitch + flinchPitch * 0.65, k, dt);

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

    bodyScaleGroup.scale.x = damp(bodyScaleGroup.scale.x, pose.bodyScaleX * baseScale, 14, dt);
    bodyScaleGroup.scale.z = damp(bodyScaleGroup.scale.z, pose.bodyScaleX * baseScale, 14, dt);
    bodyScaleGroup.scale.y = damp(bodyScaleGroup.scale.y, pose.bodyScaleY * baseScale, 14, dt);
  };

  const setSeatedPose = (steerAngle = 0) => {
    contactShadow.visible = false;
    pelvis.position.set(0, 0.12, 0);
    pelvis.rotation.set(0, 0, 0);
    spine.rotation.set(-0.18, 0, 0);
    headGroup.rotation.set(0.12, -steerAngle * 0.45, 0);

    leftLeg.hip.rotation.set(-1.35, 0, 0.08);
    leftLeg.knee.rotation.set(1.25, 0, 0);
    leftLeg.ankle.rotation.set(0.1, 0, 0);

    rightLeg.hip.rotation.set(-1.35, 0, -0.08);
    rightLeg.knee.rotation.set(1.25, 0, 0);
    rightLeg.ankle.rotation.set(0.1, 0, 0);

    leftArm.shoulder.rotation.set(-1.02 - steerAngle * 0.25, 0, 0.18);
    leftArm.elbow.rotation.set(-0.55, 0, 0);

    rightArm.shoulder.rotation.set(-1.02 + steerAngle * 0.25, 0, -0.18);
    rightArm.elbow.rotation.set(-0.55, 0, 0);

    bodyScaleGroup.scale.set(0.84, 0.84, 0.84);
    pistolMesh.visible = false;
    carbineMesh.visible = false;
    shotgunMesh.visible = false;
    muzzleFlash.visible = false;
    if (slungLongGun) slungLongGun.visible = false;
  };

  const setWeapon = (weapon: WeaponId) => {
    pistolMesh.visible = weapon === 'pistol';
    carbineMesh.visible = weapon === 'carbine';
    shotgunMesh.visible = weapon === 'shotgun';
    muzzleFlash.position.z = weapon === 'carbine' || weapon === 'shotgun' ? 0.68 : 0.36;
    muzzleFlash.scale.setScalar(weapon === 'shotgun' ? 1.45 : 1.0);

    if (holsteredPistol) {
      holsteredPistol.visible = weapon !== 'pistol';
    }
    if (slungLongGun && (appearance.isProtagonist || appearance.isSwat)) {
      slungLongGun.visible = weapon !== 'carbine' && weapon !== 'shotgun';
    }
  };

  const triggerMuzzleFlash = () => {
    flashTimer = 0.055;
    muzzleFlash.visible = true;
    muzzleFlash.rotation.y = Math.random() * Math.PI * 2;
  };

  const triggerHitFlinch = (pitchKick = -0.34, yawKick = (Math.random() - 0.5) * 0.45) => {
    flinchPitch = pitchKick;
    flinchYaw = yawKick;
  };

  const updateMuzzleFlash = (dt: number) => {
    if (flashTimer > 0) {
      flashTimer -= dt;
      if (flashTimer <= 0) muzzleFlash.visible = false;
    }
  };

  bodyScaleGroup.scale.setScalar(baseScale);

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
    shotgunMesh,
    muzzleFlash,
    contactShadow,
    applyPose,
    setSeatedPose,
    setWeapon,
    triggerMuzzleFlash,
    triggerHitFlinch,
    updateMuzzleFlash,
  };
}
