import * as THREE from 'three';
import { VehicleBrand } from './types';
import { ProceduralTextureSet } from './textures';
import { createVolumetricBeamMaterial } from './shaders';

export interface VehicleRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontSteerPivots: THREE.Group[];
  wheels: THREE.Object3D[];
  brakeLightMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  headlightBeams: THREE.Mesh[];
  sirenRedMat?: THREE.MeshStandardMaterial;
  sirenBlueMat?: THREE.MeshStandardMaterial;
  mainRotor?: THREE.Group;
  tailRotor?: THREE.Group;
  contactShadow: THREE.Mesh;
}

let sharedTireMat: THREE.MeshStandardMaterial | null = null;
let sharedGlassMat: THREE.MeshPhysicalMaterial | null = null;
let sharedChromeMat: THREE.MeshStandardMaterial | null = null;
let sharedBrakeDiscMat: THREE.MeshStandardMaterial | null = null;
let sharedBeamMat: THREE.ShaderMaterial | null = null;

function initSharedMaterials() {
  if (sharedTireMat) return;
  sharedTireMat = new THREE.MeshStandardMaterial({
    color: 0x12151b,
    roughness: 0.85,
    metalness: 0.08,
  });
  sharedGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x09131f,
    roughness: 0.05,
    metalness: 0.9,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.6,
  });
  sharedChromeMat = new THREE.MeshStandardMaterial({
    color: 0xe8eef6,
    roughness: 0.1,
    metalness: 0.98,
  });
  sharedBrakeDiscMat = new THREE.MeshStandardMaterial({
    color: 0x8f98a6,
    roughness: 0.32,
    metalness: 0.9,
  });
  sharedBeamMat = createVolumetricBeamMaterial(0xfff1cc, 0.065);
}

/**
 * Extrudes a sculpted 2D automotive side profile (x = rear-to-front, y = height)
 * with smooth chamfered bevels so cars read as authentic 3D Blender/UE5 models — never boxy blocks.
 * After rotateY(-Math.PI/2), +X in 2D shape aligns cleanly with +Z (vehicle forward).
 */
function buildExtrudedSideProfile(
  shape: THREE.Shape,
  width: number,
  bevelSize = 0.11,
  bevelThickness = 0.14
): THREE.BufferGeometry {
  const innerDepth = Math.max(0.2, width - bevelThickness * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments: 4,
    curveSegments: 10,
  });
  geo.translate(0, 0, -innerDepth * 0.5);
  geo.rotateY(-Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Detailed Forged Multi-Spoke Alloy Wheel with Cross-Drilled Brake Disc & Painted Brembo Caliper.
 */
function buildWheelAssembly(
  radius: number,
  width: number,
  rimColorHex: number,
  caliperColorHex: number,
  castShadow: boolean
): { spinGroup: THREE.Group; caliperGroup: THREE.Group } {
  const spinGroup = new THREE.Group();

  // Tire tread + rounded sidewall torus
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 20);
  tireGeo.rotateZ(Math.PI * 0.5);
  const tire = new THREE.Mesh(tireGeo, sharedTireMat!);
  tire.castShadow = castShadow;
  tire.receiveShadow = true;
  spinGroup.add(tire);

  const rimMat = new THREE.MeshStandardMaterial({
    color: rimColorHex,
    roughness: 0.16,
    metalness: 0.92,
  });

  // Outer forged alloy lip ring (both sides)
  const rimR = radius * 0.68;
  const lipGeo = new THREE.TorusGeometry(rimR, radius * 0.06, 8, 20);
  lipGeo.rotateY(Math.PI * 0.5);
  const lipOut = new THREE.Mesh(lipGeo, rimMat);
  lipOut.position.x = width * 0.45;
  const lipIn = lipOut.clone();
  lipIn.position.x = -width * 0.45;
  spinGroup.add(lipOut, lipIn);

  // Inner dark wheel barrel
  const barrelGeo = new THREE.CylinderGeometry(rimR * 0.94, rimR * 0.94, width * 0.86, 16);
  barrelGeo.rotateZ(Math.PI * 0.5);
  const barrel = new THREE.Mesh(barrelGeo, sharedTireMat!);
  spinGroup.add(barrel);

  // 5 Forged Y-Spokes + Center-Lock Hub on outer face
  const spokeGeo = new THREE.BoxGeometry(0.035, rimR * 1.85, 0.055);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI;
    const spokeA = new THREE.Mesh(spokeGeo, rimMat);
    spokeA.rotation.x = a;
    spokeA.position.x = width * 0.42;
    spinGroup.add(spokeA);
    const spokeB = new THREE.Mesh(spokeGeo, rimMat);
    spokeB.rotation.x = a;
    spokeB.position.x = -width * 0.42;
    spinGroup.add(spokeB);
  }

  const hubGeo = new THREE.CylinderGeometry(radius * 0.17, radius * 0.17, width * 0.96, 12);
  hubGeo.rotateZ(Math.PI * 0.5);
  const hub = new THREE.Mesh(hubGeo, rimMat);
  spinGroup.add(hub);

  // Cross-drilled steel brake rotor disc (spins with wheel)
  const discGeo = new THREE.CylinderGeometry(rimR * 0.78, rimR * 0.78, 0.05, 16);
  discGeo.rotateZ(Math.PI * 0.5);
  const disc = new THREE.Mesh(discGeo, sharedBrakeDiscMat!);
  spinGroup.add(disc);

  // Non-spinning Brembo brake caliper mounted behind spokes!
  const caliperGroup = new THREE.Group();
  const caliperMat = new THREE.MeshStandardMaterial({
    color: caliperColorHex,
    roughness: 0.25,
    metalness: 0.55,
  });
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(width * 0.52, rimR * 0.58, rimR * 0.34), caliperMat);
  caliper.position.set(0, 0.04, -rimR * 0.48);
  caliperGroup.add(caliper);

  return { spinGroup, caliperGroup };
}

export function createVehicleRig(
  brand: VehicleBrand,
  colorHex: number,
  textures: ProceduralTextureSet,
  castShadow = true
): VehicleRig {
  initSharedMaterials();

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const carbonMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.carbonMap,
    roughness: 0.28,
    metalness: 0.35,
    clearcoat: 0.85,
    clearcoatRoughness: 0.15,
  });

  // High-gloss automotive clearcoat paint (responds brilliantly to HDRI IBL!)
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    roughness: 0.14,
    metalness: 0.65,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.55,
  });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    emissive: 0xff1e2e,
    emissiveIntensity: 0.85,
    roughness: 0.18,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xf0f9ff,
    emissiveIntensity: 2.2,
    roughness: 0.1,
  });

  const headlightBeams: THREE.Mesh[] = [];

  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
  });

  const isHeli = brand === 'h160_heli';
  const shadowW = isHeli ? 5.8 : 3.35;
  const shadowL = isHeli ? 8.8 : 5.95;
  const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(shadowW, shadowL), shadowMat);
  contactShadow.rotation.x = -Math.PI * 0.5;
  contactShadow.position.y = 0.025;
  root.add(contactShadow);

  const setShadows = <T extends THREE.Mesh>(m: T): T => {
    m.castShadow = castShadow;
    m.receiveShadow = true;
    return m;
  };

  // --- AIRBUS H160 SOLARIS VIP HELICOPTER ---
  if (isHeli) {
    const goldAccentMat = new THREE.MeshPhysicalMaterial({
      color: 0xf59e0b,
      roughness: 0.2,
      metalness: 0.8,
      clearcoat: 0.9,
    });

    // Aerodynamic Landing Skids
    for (const sx of [-1.22, 1.22]) {
      const skid = setShadows(new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 4.6, 10), carbonMat));
      skid.rotation.x = Math.PI * 0.5;
      skid.position.set(sx, 0.07, 0.2);
      bodyGroup.add(skid);
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.6, 8), goldAccentMat);
      tip.rotation.x = Math.PI * 0.25;
      tip.position.set(sx, 0.24, 2.65);
      bodyGroup.add(tip);
    }
    for (const sz of [-0.95, 1.15]) {
      for (const sx of [-1, 1]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.92, 8), carbonMat);
        strut.position.set(sx * 0.98, 0.48, sz);
        strut.rotation.z = sx * 0.36;
        bodyGroup.add(strut);
      }
    }

    // Sculpted Curved Extruded VIP Fuselage
    const heliShape = new THREE.Shape();
    heliShape.moveTo(-2.1, 0.85);
    heliShape.lineTo(1.7, 0.78);
    heliShape.quadraticCurveTo(3.45, 0.88, 3.55, 1.45);
    heliShape.quadraticCurveTo(3.15, 2.35, 1.45, 2.62);
    heliShape.lineTo(-1.35, 2.62);
    heliShape.quadraticCurveTo(-2.25, 2.38, -2.35, 1.65);
    heliShape.closePath();

    const fuselageGeo = buildExtrudedSideProfile(heliShape, 2.18, 0.16, 0.22);
    const fuselage = setShadows(new THREE.Mesh(fuselageGeo, paintMat));
    bodyGroup.add(fuselage);

    // Panoramic Wraparound Cockpit Canopy Glass
    const canopyShape = new THREE.Shape();
    canopyShape.moveTo(0.8, 1.32);
    canopyShape.lineTo(3.25, 1.32);
    canopyShape.quadraticCurveTo(3.1, 2.25, 1.45, 2.48);
    canopyShape.lineTo(0.8, 2.45);
    canopyShape.closePath();
    const canopyGeo = buildExtrudedSideProfile(canopyShape, 2.02, 0.08, 0.1);
    const canopy = new THREE.Mesh(canopyGeo, sharedGlassMat!);
    canopy.position.z = 0.06;
    bodyGroup.add(canopy);

    // Gold Luxury Trim Stripe
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.16, 4.35), goldAccentMat);
    stripe.position.set(0, 1.25, 0.25);
    bodyGroup.add(stripe);

    // Carbon Twin-Turbine Cowling & Exhausts
    const cowling = setShadows(new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.52, 2.6), carbonMat));
    cowling.position.set(0, 2.75, -0.15);
    bodyGroup.add(cowling);

    // Sleek Tapered Tail Boom & Canted Fenestron Shrouded Tail Fan!
    const boom = setShadows(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.44, 5.1, 12), paintMat));
    boom.rotation.x = Math.PI * 0.5;
    boom.position.set(0, 1.85, -4.2);
    bodyGroup.add(boom);

    const shroud = setShadows(new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.14, 10, 24), goldAccentMat));
    shroud.rotation.y = Math.PI * 0.5;
    shroud.position.set(0, 2.1, -6.55);
    bodyGroup.add(shroud);

    const finTop = setShadows(new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.35, 0.72), paintMat));
    finTop.position.set(0, 3.05, -6.78);
    finTop.rotation.x = -0.3;
    bodyGroup.add(finTop);

    // LED Nose Searchlight
    const searchlight = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.22, 12), headlightMat);
    searchlight.rotation.x = Math.PI * 0.5;
    searchlight.position.set(0, 0.96, 3.42);
    bodyGroup.add(searchlight);

    // 5-Blade Composite Main Rotor
    const mainRotor = new THREE.Group();
    mainRotor.position.set(0, 3.22, 0.15);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.55, 10), sharedChromeMat!);
    mast.position.y = -0.22;
    mainRotor.add(mast);

    const bladeGeo = new THREE.BoxGeometry(0.24, 0.035, 4.7);
    bladeGeo.translate(0, 0, 2.35);
    for (let b = 0; b < 5; b++) {
      const blade = new THREE.Mesh(bladeGeo, carbonMat);
      blade.rotation.y = (b / 5) * Math.PI * 2;
      mainRotor.add(blade);
    }
    bodyGroup.add(mainRotor);

    // Shrouded Fenestron Tail Fan Blades
    const tailRotor = new THREE.Group();
    tailRotor.position.set(0, 2.1, -6.55);
    const tBladeGeo = new THREE.BoxGeometry(0.04, 1.24, 0.11);
    for (let t = 0; t < 4; t++) {
      const tb = new THREE.Mesh(tBladeGeo, sharedChromeMat!);
      tb.rotation.x = (t / 4) * Math.PI;
      tailRotor.add(tb);
    }
    bodyGroup.add(tailRotor);

    return {
      root,
      bodyGroup,
      frontSteerPivots: [],
      wheels: [],
      brakeLightMat,
      headlightMat,
      headlightBeams,
      mainRotor,
      tailRotor,
      contactShadow,
    };
  }

  // --- GROUND REAL-BRAND SCULPTED VEHICLES (Two-Tier Wide Haunches + Narrow Tapered Cockpit!) ---
  let bodyW = 2.08;
  let cabinRatio = 0.72;
  let bodyL = 4.72;
  let wheelR = 0.37;
  let wheelW = 0.31;
  let axleFrontZ = 1.46;
  let axleRearZ = -1.44;
  let rimColor = 0xdbe3ee;
  let caliperColor = 0xef4444;

  // Lower muscular wide fender/haunch silhouette (full width)
  const lowerShape = new THREE.Shape();
  // Upper narrow tapered cockpit & fastback greenhouse (cabinRatio * bodyW)
  const cabinShape = new THREE.Shape();
  // Painted sleek roof spine / pillar arch over glass
  const roofShape = new THREE.Shape();

  if (brand === 'lamborghini') {
    bodyW = 2.18;
    cabinRatio = 0.7;
    bodyL = 4.86;
    wheelR = 0.38;
    wheelW = 0.34;
    axleFrontZ = 1.5;
    axleRearZ = -1.48;
    rimColor = 0x1e2430;
    caliperColor = 0xff6a00;

    lowerShape.moveTo(-2.4, 0.28);
    lowerShape.lineTo(2.4, 0.22);
    lowerShape.lineTo(2.46, 0.44);
    lowerShape.lineTo(1.78, 0.72);
    lowerShape.lineTo(0.85, 0.82);
    lowerShape.lineTo(-1.15, 0.88);
    lowerShape.lineTo(-2.34, 0.88);
    lowerShape.lineTo(-2.44, 0.52);
    lowerShape.closePath();

    cabinShape.moveTo(-1.35, 0.78);
    cabinShape.lineTo(1.02, 0.76);
    cabinShape.lineTo(-0.04, 1.18);
    cabinShape.lineTo(-0.98, 1.14);
    cabinShape.closePath();

    roofShape.moveTo(-1.22, 1.06);
    roofShape.lineTo(-0.02, 1.2);
    roofShape.lineTo(0.28, 1.1);
    roofShape.lineTo(-0.96, 1.15);
    roofShape.closePath();
  } else if (brand === 'ferrari') {
    bodyW = 2.14;
    cabinRatio = 0.71;
    bodyL = 4.78;
    wheelR = 0.37;
    wheelW = 0.33;
    axleFrontZ = 1.46;
    axleRearZ = -1.44;
    rimColor = 0xd9b35b;
    caliperColor = 0xfacc15;

    lowerShape.moveTo(-2.36, 0.28);
    lowerShape.lineTo(2.34, 0.24);
    lowerShape.quadraticCurveTo(2.48, 0.48, 2.18, 0.66);
    lowerShape.quadraticCurveTo(1.52, 0.82, 0.92, 0.84);
    lowerShape.lineTo(-1.45, 0.88);
    lowerShape.lineTo(-2.34, 0.84);
    lowerShape.lineTo(-2.42, 0.48);
    lowerShape.closePath();

    cabinShape.moveTo(-1.42, 0.8);
    cabinShape.lineTo(0.96, 0.78);
    cabinShape.quadraticCurveTo(0.32, 1.2, -0.25, 1.21);
    cabinShape.quadraticCurveTo(-0.95, 1.16, -1.42, 0.8);
    cabinShape.closePath();

    roofShape.moveTo(-0.95, 1.12);
    roofShape.quadraticCurveTo(-0.22, 1.23, 0.32, 1.14);
    roofShape.lineTo(-0.95, 1.14);
    roofShape.closePath();
  } else if (brand === 'porsche') {
    bodyW = 2.08;
    cabinRatio = 0.73;
    bodyL = 4.62;
    wheelR = 0.37;
    wheelW = 0.32;
    axleFrontZ = 1.38;
    axleRearZ = -1.36;
    rimColor = 0x262d38;
    caliperColor = 0xdc2626;

    lowerShape.moveTo(-2.26, 0.28);
    lowerShape.lineTo(2.26, 0.26);
    lowerShape.quadraticCurveTo(2.38, 0.56, 2.02, 0.72);
    lowerShape.quadraticCurveTo(1.38, 0.84, 0.94, 0.86);
    lowerShape.lineTo(-2.18, 0.86);
    lowerShape.lineTo(-2.32, 0.48);
    lowerShape.closePath();

    cabinShape.moveTo(-1.68, 0.82);
    cabinShape.lineTo(0.94, 0.8);
    cabinShape.quadraticCurveTo(0.36, 1.28, -0.22, 1.29);
    cabinShape.quadraticCurveTo(-1.05, 1.2, -1.68, 0.82);
    cabinShape.closePath();

    roofShape.moveTo(-1.15, 1.15);
    roofShape.quadraticCurveTo(-0.22, 1.31, 0.32, 1.18);
    roofShape.lineTo(-1.15, 1.17);
    roofShape.closePath();
  } else if (brand === 'bugatti') {
    bodyW = 2.2;
    cabinRatio = 0.7;
    bodyL = 4.92;
    wheelR = 0.38;
    wheelW = 0.35;
    axleFrontZ = 1.52;
    axleRearZ = -1.48;
    rimColor = 0xe2e8f0;
    caliperColor = 0x0ea5e9;

    lowerShape.moveTo(-2.44, 0.28);
    lowerShape.lineTo(2.42, 0.24);
    lowerShape.quadraticCurveTo(2.5, 0.56, 2.15, 0.74);
    lowerShape.quadraticCurveTo(1.5, 0.86, 0.95, 0.88);
    lowerShape.lineTo(-2.36, 0.88);
    lowerShape.lineTo(-2.48, 0.48);
    lowerShape.closePath();

    cabinShape.moveTo(-1.55, 0.82);
    cabinShape.lineTo(0.98, 0.8);
    cabinShape.quadraticCurveTo(0.28, 1.25, -0.32, 1.23);
    cabinShape.quadraticCurveTo(-1.05, 1.14, -1.55, 0.82);
    cabinShape.closePath();

    roofShape.moveTo(-1.0, 1.14);
    roofShape.quadraticCurveTo(-0.28, 1.26, 0.28, 1.16);
    roofShape.lineTo(-1.0, 1.16);
    roofShape.closePath();
  } else if (brand === 'g63') {
    bodyW = 2.14;
    cabinRatio = 0.88;
    bodyL = 4.82;
    wheelR = 0.44;
    wheelW = 0.34;
    axleFrontZ = 1.52;
    axleRearZ = -1.46;
    rimColor = 0x1a1f29;
    caliperColor = 0xef4444;

    lowerShape.moveTo(-2.36, 0.46);
    lowerShape.lineTo(2.38, 0.46);
    lowerShape.lineTo(2.4, 1.14);
    lowerShape.lineTo(2.26, 1.24);
    lowerShape.lineTo(-2.34, 1.24);
    lowerShape.closePath();

    cabinShape.moveTo(-2.22, 1.2);
    cabinShape.lineTo(0.96, 1.2);
    cabinShape.lineTo(0.68, 1.94);
    cabinShape.lineTo(-2.22, 1.94);
    cabinShape.closePath();

    roofShape.moveTo(-2.24, 1.9);
    roofShape.lineTo(0.72, 1.9);
    roofShape.lineTo(0.68, 1.98);
    roofShape.lineTo(-2.24, 1.98);
    roofShape.closePath();
  } else {
    bodyW = 2.02;
    cabinRatio = 0.78;
    bodyL = 4.84;
    wheelR = 0.38;
    wheelW = 0.29;
    axleFrontZ = 1.48;
    axleRearZ = -1.44;
    rimColor = brand === 'charger_police' ? 0x1e2530 : 0xcbd5e1;
    caliperColor = 0xdc2626;

    lowerShape.moveTo(-2.38, 0.3);
    lowerShape.lineTo(2.36, 0.28);
    lowerShape.quadraticCurveTo(2.44, 0.62, 2.28, 0.84);
    lowerShape.lineTo(1.06, 0.94);
    lowerShape.lineTo(-2.36, 0.94);
    lowerShape.lineTo(-2.42, 0.48);
    lowerShape.closePath();

    cabinShape.moveTo(-1.75, 0.9);
    cabinShape.lineTo(1.02, 0.88);
    cabinShape.quadraticCurveTo(0.55, 1.42, 0.15, 1.46);
    cabinShape.lineTo(-0.88, 1.46);
    cabinShape.quadraticCurveTo(-1.45, 1.2, -1.75, 0.9);
    cabinShape.closePath();

    roofShape.moveTo(-0.92, 1.42);
    roofShape.lineTo(0.18, 1.42);
    roofShape.lineTo(0.15, 1.48);
    roofShape.lineTo(-0.92, 1.48);
    roofShape.closePath();
  }

  // 1. Wide Sculpted Lower Body Shell (flared haunches + hood + rear deck)
  const lowerGeo = buildExtrudedSideProfile(lowerShape, bodyW, 0.1, 0.14);
  const lowerMesh = setShadows(new THREE.Mesh(lowerGeo, paintMat));
  bodyGroup.add(lowerMesh);

  // 2. Narrow Tapered Panoramic Glass Greenhouse Cabin
  const cabinGeo = buildExtrudedSideProfile(cabinShape, bodyW * cabinRatio, 0.06, 0.1);
  const cabinMesh = setShadows(new THREE.Mesh(cabinGeo, sharedGlassMat!));
  bodyGroup.add(cabinMesh);

  // 3. Painted Sculpted Roof Crown Cap over the Glass Greenhouse
  const roofGeo = buildExtrudedSideProfile(
    roofShape,
    bodyW * (cabinRatio - 0.04),
    0.03,
    0.06
  );
  const roofMesh = setShadows(
    new THREE.Mesh(
      roofGeo,
      brand === 'charger_police'
        ? new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.18, clearcoat: 0.9 })
        : paintMat
    )
  );
  bodyGroup.add(roofMesh);

  // 4. Sculpted Dark Carbon Wheel Arch Housings so forged wheels & Brembo calipers pop!
  const archWellMat = new THREE.MeshStandardMaterial({ color: 0x090b10, roughness: 0.95 });
  for (const wz of [axleFrontZ, axleRearZ]) {
    for (const side of [-1, 1]) {
      const well = new THREE.Mesh(
        new THREE.CylinderGeometry(wheelR + 0.06, wheelR + 0.06, 0.24, 16, 1, false, 0, Math.PI),
        archWellMat
      );
      well.rotation.z = Math.PI * 0.5;
      well.rotation.x = Math.PI * 0.5;
      well.position.set(side * (bodyW * 0.5 - 0.12), wheelR + 0.02, wz);
      bodyGroup.add(well);
    }
  }

  // Carbon Fiber Underbody Splitter, Side Skirts & Rear Diffuser
  const skirtY = brand === 'g63' ? 0.42 : 0.25;
  const splitter = setShadows(new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.08, 0.09, bodyL + 0.12), carbonMat));
  splitter.position.set(0, skirtY, 0);
  bodyGroup.add(splitter);

  // Rear Carbon Diffuser Fins
  for (let f = -2; f <= 2; f++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.36), carbonMat);
    fin.position.set(f * 0.28, skirtY + 0.08, -bodyL * 0.49);
    bodyGroup.add(fin);
  }

  // Sculpted Side Mirrors
  const mirrorY = brand === 'g63' ? 1.3 : 0.94;
  const mirrorZ = brand === 'g63' ? 0.8 : 0.52;
  for (const side of [-1, 1]) {
    const mirrorArm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.15), paintMat);
    mirrorArm.position.set(side * (bodyW * 0.53), mirrorY, mirrorZ);
    bodyGroup.add(mirrorArm);
  }

  // --- BRAND-SPECIFIC ICONIC DESIGN SIGNATURES ---
  let sirenRedMat: THREE.MeshStandardMaterial | undefined;
  let sirenBlueMat: THREE.MeshStandardMaterial | undefined;

  if (brand === 'lamborghini') {
    // Signature Lamborghini Y-Shaped LED DRL Headlights
    for (const side of [-1, 1]) {
      const yStem = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.055, 0.06), headlightMat);
      yStem.position.set(side * 0.68, 0.55, bodyL * 0.49);
      const yTop = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.06), headlightMat);
      yTop.position.set(side * 0.82, 0.61, bodyL * 0.48);
      yTop.rotation.z = side * 0.55;
      const yBot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.06), headlightMat);
      yBot.position.set(side * 0.82, 0.49, bodyL * 0.48);
      yBot.rotation.z = -side * 0.55;
      bodyGroup.add(yStem, yTop, yBot);

      // Rear Y-shaped crimson LEDs
      const ryStem = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.065, 0.06), brakeLightMat);
      ryStem.position.set(side * 0.68, 0.78, -bodyL * 0.495);
      bodyGroup.add(ryStem);

      // Side Carbon Air Intake Blades
      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 1.05), carbonMat);
      intake.position.set(side * (bodyW * 0.5 + 0.01), 0.62, -0.35);
      bodyGroup.add(intake);
    }

    // Active Carbon Rear Wing + High-Mount Twin Hexagonal Exhausts
    const wing = setShadows(new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.96, 0.06, 0.38), carbonMat));
    wing.position.set(0, 1.08, -bodyL * 0.46);
    wing.rotation.x = 0.08;
    for (const sx of [-0.62, 0.62]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.22), carbonMat);
      strut.position.set(sx, 0.96, -bodyL * 0.44);
      bodyGroup.add(strut);
    }
    bodyGroup.add(wing);

    const exGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.16, 6);
    exGeo.rotateX(Math.PI * 0.5);
    for (const sx of [-0.22, 0.22]) {
      const ex = new THREE.Mesh(exGeo, sharedChromeMat!);
      ex.position.set(sx, 0.78, -bodyL * 0.5);
      bodyGroup.add(ex);
    }
  } else if (brand === 'ferrari') {
    // Sleek L-shaped Ferrari LED Headlights
    for (const side of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.08), headlightMat);
      hl.position.set(side * 0.68, 0.6, bodyL * 0.48);
      hl.rotation.y = side * -0.22;
      bodyGroup.add(hl);

      // Scuderia Ferrari Yellow Shield Badge on Front Fenders!
      const shield = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.13, 0.11),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.25, metalness: 0.3 })
      );
      shield.position.set(side * (bodyW * 0.5 + 0.01), 0.74, 0.92);
      bodyGroup.add(shield);
    }

    // Iconic Quad Rounded-Square Ferrari Taillights + Twin Center Titanium Exhausts
    for (const sx of [-0.74, -0.44, 0.44, 0.74]) {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.08), brakeLightMat);
      tl.position.set(sx, 0.76, -bodyL * 0.495);
      bodyGroup.add(tl);
    }
    const exGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.18, 12);
    exGeo.rotateX(Math.PI * 0.5);
    for (const sx of [-0.18, 0.18]) {
      const ex = new THREE.Mesh(exGeo, sharedChromeMat!);
      ex.position.set(sx, 0.62, -bodyL * 0.5);
      bodyGroup.add(ex);
    }
  } else if (brand === 'porsche') {
    // Classic 911 Oval Headlights with 4-Point LED DRLs
    for (const side of [-1, 1]) {
      const oval = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 14), headlightMat);
      oval.rotation.x = Math.PI * 0.38;
      oval.position.set(side * 0.68, 0.66, bodyL * 0.45);
      bodyGroup.add(oval);
    }
    // Signature Full-Width Porsche Crimson Rear LED Bar
    const rearBar = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.88, 0.075, 0.07), brakeLightMat);
    rearBar.position.set(0, 0.78, -bodyL * 0.495);
    bodyGroup.add(rearBar);

    // Tall Swan-Neck Carbon GT3 RS Aero Wing with Endplates!
    const wing = setShadows(new THREE.Mesh(new THREE.BoxGeometry(bodyW * 1.04, 0.06, 0.42), carbonMat));
    wing.position.set(0, 1.32, -bodyL * 0.44);
    bodyGroup.add(wing);
    for (const side of [-1, 1]) {
      const ep = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.5), carbonMat);
      ep.position.set(side * (bodyW * 0.52), 1.28, -bodyL * 0.44);
      const swan = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.48, 0.2), carbonMat);
      swan.position.set(side * 0.48, 1.08, -bodyL * 0.4);
      bodyGroup.add(ep, swan);
    }
  } else if (brand === 'bugatti') {
    // Two-Tone Carbon Rear Quarter + Iconic Chrome C-Line Side Arc!
    const rearCarbon = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.02, 0.66, 2.15), carbonMat);
    rearCarbon.position.set(0, 0.64, -1.25);
    bodyGroup.add(rearCarbon);

    const cArcGeo = new THREE.TorusGeometry(0.46, 0.032, 8, 18, Math.PI * 1.15);
    cArcGeo.rotateY(Math.PI * 0.5);
    for (const side of [-1, 1]) {
      const arc = new THREE.Mesh(cArcGeo, sharedChromeMat!);
      arc.position.set(side * (bodyW * 0.5 + 0.015), 0.76, -0.08);
      bodyGroup.add(arc);

      // Slim Bugatti Quad-LED Headlights
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 0.07), headlightMat);
      hl.position.set(side * 0.72, 0.58, bodyL * 0.485);
      bodyGroup.add(hl);
    }
    // Iconic Front Horseshoe Grille
    const horseshoe = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.04, 8, 16, Math.PI * 1.3), sharedChromeMat!);
    horseshoe.position.set(0, 0.48, bodyL * 0.495);
    bodyGroup.add(horseshoe);

    // Razor-Thin Full-Width Bugatti Rear Lightbar
    const tl = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.9, 0.06, 0.07), brakeLightMat);
    tl.position.set(0, 0.74, -bodyL * 0.5);
    bodyGroup.add(tl);
  } else if (brand === 'g63') {
    // Iconic Panamericana Vertical Chrome Slat Grille!
    const grilleBg = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.42, 0.08), carbonMat);
    grilleBg.position.set(0, 0.95, bodyL * 0.495);
    bodyGroup.add(grilleBg);
    for (let s = -4; s <= 4; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.36, 0.1), sharedChromeMat!);
      slat.position.set(s * 0.12, 0.95, bodyL * 0.5);
      bodyGroup.add(slat);
    }

    // Circular Halo LED Headlights + Corner Hood Turn Signals
    for (const side of [-1, 1]) {
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.036, 8, 18), headlightMat);
      halo.position.set(side * 0.78, 0.95, bodyL * 0.5);
      bodyGroup.add(halo);

      // Iconic G-Wagon Dual Chrome Side-Exit AMG Exhausts!
      const sidePipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.55, 10), sharedChromeMat!);
      sidePipe.rotation.x = Math.PI * 0.5;
      sidePipe.position.set(side * (bodyW * 0.52), 0.42, -0.55);
      bodyGroup.add(sidePipe);

      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.15, 0.08), brakeLightMat);
      tl.position.set(side * 0.74, 0.92, -bodyL * 0.495);
      bodyGroup.add(tl);
    }

    // Rear-Mounted G-Class Spare Tire with Chrome Ring!
    const spareTire = setShadows(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 18), paintMat));
    spareTire.rotation.x = Math.PI * 0.5;
    spareTire.position.set(0, 1.16, -bodyL * 0.51);
    const spareRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.035, 8, 20), sharedChromeMat!);
    spareRing.position.set(0, 1.16, -bodyL * 0.51);
    bodyGroup.add(spareTire, spareRing);

    // Roof LED Bar
    const roofBar = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.09, 0.14), headlightMat);
    roofBar.position.set(0, 2.02, 0.62);
    bodyGroup.add(roofBar);
  } else {
    // DODGE CHARGER SC-PD / EXECUTIVE SEDAN
    for (const side of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.08), headlightMat);
      hl.position.set(side * 0.66, 0.68, bodyL * 0.495);
      bodyGroup.add(hl);
    }
    const racetrackTail = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.88, 0.12, 0.08), brakeLightMat);
    racetrackTail.position.set(0, 0.82, -bodyL * 0.495);
    bodyGroup.add(racetrackTail);

    if (brand === 'charger_police') {
      const whiteMat = new THREE.MeshPhysicalMaterial({
        color: 0xf8fafc,
        roughness: 0.18,
        metalness: 0.25,
        clearcoat: 0.95,
      });
      const doorBand = new THREE.Mesh(new THREE.BoxGeometry(bodyW + 0.025, 0.64, 1.95), whiteMat);
      doorBand.position.set(0, 0.66, -0.05);
      bodyGroup.add(doorBand);

      const pushBar = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.48, 0.24), carbonMat);
      pushBar.position.set(0, 0.62, bodyL * 0.51);
      bodyGroup.add(pushBar);

      sirenRedMat = new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xef4444,
        emissiveIntensity: 0.5,
        roughness: 0.15,
      });
      sirenBlueMat = new THREE.MeshStandardMaterial({
        color: 0x3b82f6,
        emissive: 0x3b82f6,
        emissiveIntensity: 0.5,
        roughness: 0.15,
      });
      const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.06, 0.26), carbonMat);
      barBase.position.set(0, 1.54, -0.15);
      const redPod = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.22), sirenRedMat);
      redPod.position.set(-0.32, 1.6, -0.15);
      const bluePod = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.22), sirenBlueMat);
      bluePod.position.set(0.32, 1.6, -0.15);
      bodyGroup.add(barBase, redPod, bluePod);
    }
  }

  // Subtle Forward Volumetric Headlight Cones (apex at lens, widening smoothly forward to +Z!)
  if (brand !== 'sedan') {
    const beamGeo = new THREE.ConeGeometry(0.82, 6.8, 14, 1, true);
    // ConeGeometry apex is at +Y, wide base at -Y; rotateX(+PI/2) puts apex at -Z and wide base at +Z!
    beamGeo.rotateX(Math.PI * 0.5);
    beamGeo.translate(0, 0, 3.4);
    for (const side of [-1, 1]) {
      const beam = new THREE.Mesh(beamGeo, sharedBeamMat!);
      beam.position.set(side * 0.68, brand === 'g63' ? 0.88 : 0.54, bodyL * 0.5);
      beam.rotation.x = 0.06;
      bodyGroup.add(beam);
      headlightBeams.push(beam);
    }
  }

  // 4 Articulated Multi-Spoke Forged Wheels + Brembo Brake Calipers
  const trackX = bodyW * 0.5 - 0.08;
  const frontSteerPivots: THREE.Group[] = [];
  const wheels: THREE.Object3D[] = [];

  const wheelDefs = [
    { x: -trackX, z: axleFrontZ, front: true },
    { x: trackX, z: axleFrontZ, front: true },
    { x: -trackX, z: axleRearZ, front: false },
    { x: trackX, z: axleRearZ, front: false },
  ];

  for (const wd of wheelDefs) {
    const { spinGroup, caliperGroup } = buildWheelAssembly(wheelR, wheelW, rimColor, caliperColor, castShadow);
    wheels.push(spinGroup);

    const holder = new THREE.Group();
    holder.position.set(wd.x, wheelR, wd.z);
    holder.add(spinGroup, caliperGroup);
    root.add(holder);

    if (wd.front) {
      frontSteerPivots.push(holder);
    }
  }

  return {
    root,
    bodyGroup,
    frontSteerPivots,
    wheels,
    brakeLightMat,
    headlightMat,
    headlightBeams,
    sirenRedMat,
    sirenBlueMat,
    contactShadow,
  };
}
