import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { STUNT_RAMPS, WATER_LEVEL, WorldLayout, groundHeightAt } from './worldData';
import { ProceduralTextureSet } from './textures';
import { GraphicsSettings, TimeOfDay } from './types';
import {
  InteriorMappingUniforms,
  createInteriorMappingMaterial,
  createVolumetricBeamMaterial,
} from './shaders';

export interface BuiltWorld {
  group: THREE.Group;
  waterMesh: THREE.Mesh;
  skyscraperMat: THREE.MeshStandardMaterial;
  interiorUniforms: InteriorMappingUniforms;
  lampHeadMat: THREE.MeshStandardMaterial;
  beaconGroup: THREE.Group;
  beaconRing: THREE.Mesh;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  skyMesh: THREE.Mesh;
  skyUniforms: {
    topColor: { value: THREE.Color };
    midColor: { value: THREE.Color };
    horizonColor: { value: THREE.Color };
    bottomColor: { value: THREE.Color };
    sunDir: { value: THREE.Vector3 };
    sunColor: { value: THREE.Color };
  };
  applyTimeOfDay: (tod: TimeOfDay, scene: THREE.Scene) => void;
  applyGraphicsSettings: (settings: GraphicsSettings) => void;
  updateWater: (elapsed: number) => void;
}

/**
 * Ensures BoxGeometry has `uv1` populated so Three.js `aoMap` renders vertical ground-contact AO.
 */
function withAoUv(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (geo.attributes.uv && !geo.attributes.uv1) {
    geo.setAttribute('uv1', geo.attributes.uv.clone());
  }
  return geo;
}

/**
 * Builds a sculpted Moroccan-Andalusian horseshoe arch wall segment via ExtrudeGeometry
 * for the Grand Palais Solaris ("l9a3a dl3rrassat").
 */
function createAndalusianArchMesh(
  width: number,
  height: number,
  depth: number,
  material: THREE.Material
): THREE.Mesh {
  const shape = new THREE.Shape();
  const hw = width * 0.5;
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw, height);
  shape.lineTo(-hw, height);
  shape.closePath();

  // Horseshoe / pointed Moroccan gala arch cutout
  const hole = new THREE.Path();
  const aw = width * 0.34;
  const springY = height * 0.52;
  hole.moveTo(-aw, 0);
  hole.lineTo(-aw, springY);
  hole.bezierCurveTo(-aw * 1.15, springY + height * 0.24, -aw * 0.25, height * 0.86, 0, height * 0.88);
  hole.bezierCurveTo(aw * 0.25, height * 0.86, aw * 1.15, springY + height * 0.24, aw, springY);
  hole.lineTo(aw, 0);
  hole.closePath();
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.08,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, material);
}

export function buildOpenWorld(
  scene: THREE.Scene,
  layout: WorldLayout,
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean
): BuiltWorld {
  const group = new THREE.Group();
  scene.add(group);

  // 1. Atmospheric 3-Stop Coastal HDRI Sky Dome Shader + Radiant Sun Disc
  const skyUniforms = {
    topColor: { value: new THREE.Color(0x13427a) },
    midColor: { value: new THREE.Color(0x3b7cb8) },
    horizonColor: { value: new THREE.Color(0xf7b97e) },
    bottomColor: { value: new THREE.Color(0xd99b66) },
    sunDir: { value: new THREE.Vector3(0.55, 0.34, -0.76).normalize() },
    sunColor: { value: new THREE.Color(0xfff1cc) },
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vLocalDir;
      void main() {
        vLocalDir = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      uniform vec3 sunDir;
      uniform vec3 sunColor;
      varying vec3 vLocalDir;
      void main() {
        vec3 dir = normalize(vLocalDir);
        float h = dir.y;
        vec3 col;
        if (h >= 0.0) {
          vec3 lower = mix(horizonColor, midColor, smoothstep(0.0, 0.24, h));
          col = mix(lower, topColor, smoothstep(0.22, 0.78, h));
        } else {
          col = mix(horizonColor, bottomColor, pow(min(-h * 3.0, 1.0), 0.6));
        }
        float sunDot = max(dot(dir, normalize(sunDir)), 0.0);
        float sunGlow = pow(sunDot, 10.0) * 0.48;
        float sunHalo = pow(sunDot, 48.0) * 0.65;
        float sunDisc = smoothstep(0.9962, 0.9988, sunDot) * 1.45;
        col += sunColor * (sunGlow + sunHalo + sunDisc);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(1950, 28, 18), skyMat);
  scene.add(skyMesh);

  // 2. Lighting Rig (Warm directional key sun + cool sky/ground HemisphereLight)
  const hemiLight = new THREE.HemisphereLight(0x8ec5ff, 0x6b5848, 0.82);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffdfb0, 2.35);
  sunLight.position.set(160, 145, 95);
  if (!isSoftwareGl) {
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 420;
    const d = 120;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.035;
  }
  scene.add(sunLight);
  scene.add(sunLight.target);

  // 3. Sculpted Multi-Biome Terrain Mesh (1640m x 1640m)
  const terrainGeo = new THREE.PlaneGeometry(1640, 1640, 88, 88);
  terrainGeo.rotateX(-Math.PI * 0.5);
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const cTmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const rawH = groundHeightAt(x, z);
    const h = rawH > 0.1 && z > -240 && x > -440 ? 0 : rawH;
    posAttr.setY(i, h);

    if (h < -0.35) {
      cTmp.setHex(0xdcc296);
    } else if (z > 272 || x > 292) {
      cTmp.setHex(0xe5cfa3);
    } else if (z < -248 || x < -450) {
      cTmp.setHex(h > 18 ? 0xb56847 : h > 6 ? 0xc77d56 : 0xa37c5a);
    } else if (x > -80 && x < -10 && z > 8 && z < 80) {
      cTmp.setHex(0xdfd6c7); // Grand Palais marble courtyard terrace
    } else if (x < -215 && z > 175) {
      cTmp.setHex(0x636c63);
    } else {
      cTmp.setHex(0x9ea5ad);
    }
    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.04,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 4. Shimmering Solaris Bay Ocean Horizon
  const waterGeo = new THREE.PlaneGeometry(3600, 3600, 1, 1);
  waterGeo.rotateX(-Math.PI * 0.5);
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b526e,
    roughness: 0.1,
    metalness: 0.65,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    bumpMap: textures.asphaltBump,
    bumpScale: 0.09,
    envMapIntensity: 1.5,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = WATER_LEVEL;
  waterMesh.receiveShadow = true;
  group.add(waterMesh);

  // 5. Photorealistic Wet-Sheen Roughness-Mapped Asphalt Road Grid
  const roadMatNS = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.asphaltMap,
    bumpMap: textures.asphaltBump,
    bumpScale: 0.05,
    roughnessMap: textures.asphaltRoughness,
    roughness: 0.88,
    metalness: 0.14,
    clearcoat: 0.28,
    clearcoatRoughness: 0.28,
    envMapIntensity: 1.25,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const nsRoadsX = [-352, -264, -88, 0, 88, 176, 264];
  const nsLen = 540;
  const nsGeo = new THREE.PlaneGeometry(18, nsLen);
  nsGeo.rotateX(-Math.PI * 0.5);
  const nsUV = nsGeo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < nsUV.count; i++) {
    nsUV.setY(i, nsUV.getY(i) * 28);
  }
  for (const rx of nsRoadsX) {
    const road = new THREE.Mesh(nsGeo, roadMatNS);
    road.position.set(rx, 0.05, 16);
    road.receiveShadow = true;
    group.add(road);
  }

  const ewRoadsZ = [-176, -88, 0, 88, 176, 264];
  const ewLen = 640;
  const ewGeo = new THREE.PlaneGeometry(18, ewLen);
  ewGeo.rotateX(-Math.PI * 0.5);
  ewGeo.rotateY(Math.PI * 0.5);
  const ewUV = ewGeo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < ewUV.count; i++) {
    ewUV.setY(i, ewUV.getY(i) * 32);
  }
  for (const rz of ewRoadsZ) {
    const road = new THREE.Mesh(ewGeo, roadMatNS);
    road.position.set(-44, 0.065, rz);
    road.receiveShadow = true;
    group.add(road);
  }

  // Real-Time Planar Reflections Layer (GPU Reflector on Solaris Boulevard + Grand Palais Pools)
  const planarReflectors: THREE.Object3D[] = [];
  if (!isSoftwareGl) {
    const blvdMirrorGeo = new THREE.PlaneGeometry(14, 150);
    const blvdReflector = new Reflector(blvdMirrorGeo, {
      clipBias: 0.003,
      textureWidth: 512,
      textureHeight: 512,
      color: 0x3b485c,
    });
    blvdReflector.rotation.x = -Math.PI * 0.5;
    blvdReflector.position.set(0, 0.072, -10);
    const refMat = blvdReflector.material as THREE.ShaderMaterial;
    refMat.transparent = true;
    refMat.opacity = 0.28;
    group.add(blvdReflector);
    planarReflectors.push(blvdReflector);
  }

  // Textured Urban Sidewalk Deck
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.sidewalkMap,
    roughness: 0.8,
    metalness: 0.06,
  });
  textures.sidewalkMap.repeat.set(34, 34);
  const downtownDeck = new THREE.Mesh(new THREE.PlaneGeometry(580, 500), sidewalkMat);
  downtownDeck.rotation.x = -Math.PI * 0.5;
  downtownDeck.position.set(16, 0.02, 18);
  downtownDeck.receiveShadow = true;
  group.add(downtownDeck);

  // Instanced Zebra Crosswalks
  const stripeGeo = new THREE.PlaneGeometry(1.1, 4.2);
  stripeGeo.rotateX(-Math.PI * 0.5);
  const stripeMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
  const crossIntersections: { x: number; z: number }[] = [];
  for (const rx of [-88, 0, 88, 176]) {
    for (const rz of [-88, 0, 88, 176]) {
      crossIntersections.push({ x: rx, z: rz });
    }
  }
  const crosswalkMesh = new THREE.InstancedMesh(stripeGeo, stripeMat, crossIntersections.length * 10);
  const cwDummy = new THREE.Object3D();
  let cwIdx = 0;
  for (const inter of crossIntersections) {
    for (let s = -2; s <= 2; s++) {
      cwDummy.position.set(inter.x + s * 2.8, 0.095, inter.z - 12);
      cwDummy.rotation.set(0, 0, 0);
      cwDummy.updateMatrix();
      crosswalkMesh.setMatrixAt(cwIdx++, cwDummy.matrix);
      cwDummy.position.set(inter.x + s * 2.8, 0.095, inter.z + 12);
      cwDummy.updateMatrix();
      crosswalkMesh.setMatrixAt(cwIdx++, cwDummy.matrix);
    }
  }
  crosswalkMesh.computeBoundingSphere();
  group.add(crosswalkMesh);

  // Airfield Runway & Helipads
  const runwayMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.runwayMap,
    roughness: 0.82,
    metalness: 0.05,
  });
  const runway = new THREE.Mesh(new THREE.PlaneGeometry(42, 310), runwayMat);
  runway.rotation.x = -Math.PI * 0.5;
  runway.position.set(-352, 0.08, 355);
  runway.receiveShadow = true;
  group.add(runway);

  const helipadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.helipadMap,
    roughness: 0.7,
    metalness: 0.12,
  });
  for (const hp of [
    { x: 44, z: -44 },
    { x: -352, z: 240 },
  ]) {
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), helipadMat);
    pad.rotation.x = -Math.PI * 0.5;
    pad.position.set(hp.x, 0.09, hp.z);
    pad.receiveShadow = true;
    group.add(pad);
  }

  // =========================================================================
  // 5B. GRAND PALAIS SOLARIS ("L9A3A DL3RRASSAT" — MOROCCAN ROYAL GALA HALL!)
  // =========================================================================
  const palaisGroup = new THREE.Group();
  group.add(palaisGroup);

  const palaceMarbleMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.palaceMarbleMap,
    roughness: 0.24,
    metalness: 0.08,
    clearcoat: 0.5,
    clearcoatRoughness: 0.18,
  });
  const palaceGoldMat = new THREE.MeshPhysicalMaterial({
    color: 0xd9a136,
    emissive: 0x6b4508,
    emissiveIntensity: 0.22,
    roughness: 0.18,
    metalness: 0.92,
    clearcoat: 0.9,
  });
  const palaceGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff1c9,
    emissive: 0xffc65c,
    emissiveIntensity: 2.3,
    roughness: 0.15,
  });
  const redCarpetMat = new THREE.MeshStandardMaterial({
    color: 0x991122,
    roughness: 0.85,
    metalness: 0.04,
  });

  // Polished Cream Marble Forecourt Terrace (-76..-10, z: 12..76)
  const forecourt = new THREE.Mesh(new THREE.PlaneGeometry(66, 64), palaceMarbleMat);
  forecourt.rotation.x = -Math.PI * 0.5;
  forecourt.position.set(-43, 0.065, 44);
  forecourt.receiveShadow = true;
  palaisGroup.add(forecourt);

  // Royal Crimson Red Carpet leading from Solaris Avenue right into the Grand Gala Arch!
  const carpet = new THREE.Mesh(new THREE.PlaneGeometry(46, 7.2), redCarpetMat);
  carpet.rotation.x = -Math.PI * 0.5;
  carpet.position.set(-34, 0.082, 44);
  carpet.receiveShadow = true;
  palaisGroup.add(carpet);
  for (const gz of [40.2, 47.8]) {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(46, 0.06, 0.28), palaceGoldMat);
    trim.position.set(-34, 0.09, gz);
    palaisGroup.add(trim);
  }

  // Twin Symmetrical Mirror Reflecting Pools flanking the Crimson Carpet!
  const fallbackPoolMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b3b54,
    roughness: 0.06,
    metalness: 0.72,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.9,
  });
  for (const poolZ of [30.5, 57.5]) {
    // Gilded marble coping border
    const border = new THREE.Mesh(new THREE.BoxGeometry(17.2, 0.45, 7.6), palaceMarbleMat);
    border.position.set(-44, 0.22, poolZ);
    const goldRim = new THREE.Mesh(new THREE.BoxGeometry(16.6, 0.48, 7.0), palaceGoldMat);
    goldRim.position.set(-44, 0.24, poolZ);
    palaisGroup.add(border, goldRim);

    if (!isSoftwareGl) {
      const poolReflector = new Reflector(new THREE.PlaneGeometry(16, 6.4), {
        clipBias: 0.002,
        textureWidth: 512,
        textureHeight: 512,
        color: 0x5c9ab8,
      });
      poolReflector.rotation.x = -Math.PI * 0.5;
      poolReflector.position.set(-44, 0.5, poolZ);
      palaisGroup.add(poolReflector);
      planarReflectors.push(poolReflector);
    } else {
      const poolMirror = new THREE.Mesh(new THREE.PlaneGeometry(16, 6.4), fallbackPoolMat);
      poolMirror.rotation.x = -Math.PI * 0.5;
      poolMirror.position.set(-44, 0.5, poolZ);
      palaisGroup.add(poolMirror);
    }
  }

  // Grand Palais Main Gala Pavilion Hall (x = -65, z = 44) with 5 Sculpted Andalusian Horseshoe Arches!
  const mainHallBack = new THREE.Mesh(withAoUv(new THREE.BoxGeometry(15, 13.5, 48)), palaceMarbleMat);
  mainHallBack.position.set(-66.5, 6.75, 44);
  mainHallBack.castShadow = !isSoftwareGl;
  mainHallBack.receiveShadow = true;
  palaisGroup.add(mainHallBack);

  // Warm Illuminated Gala Ballroom Interior Wall visible through the marble arches!
  const ballroomGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(44, 10.5),
    new THREE.MeshStandardMaterial({
      color: 0xffe4b3,
      emissive: 0xffb347,
      emissiveIntensity: 1.55,
      roughness: 0.35,
    })
  );
  ballroomGlow.rotation.y = Math.PI * 0.5;
  ballroomGlow.position.set(-58.8, 5.4, 44);
  palaisGroup.add(ballroomGlow);

  // 5 Sculpted ExtrudeGeometry Andalusian Horseshoe Arches across the Grand Facade
  for (let i = 0; i < 5; i++) {
    const az = 26 + i * 9;
    const isCenter = i === 2;
    const arch = createAndalusianArchMesh(9, isCenter ? 14.5 : 11.5, 1.4, palaceMarbleMat);
    arch.rotation.y = Math.PI * 0.5;
    arch.position.set(-57, 0, az);
    arch.castShadow = !isSoftwareGl;
    arch.receiveShadow = true;
    palaisGroup.add(arch);

    // Sculpted Marble Column Pilasters & Gilded Capitals
    const colMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 10.5, 12), palaceMarbleMat);
    colMesh.position.set(-56.2, 5.25, az - 4.4);
    const capMesh = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.55, 1.15), palaceGoldMat);
    capMesh.position.set(-56.2, 10.6, az - 4.4);
    palaisGroup.add(colMesh, capMesh);
  }

  // Gilded Royal Roof Crown + Central Andalusian Cupola Dome & Gold Spire Finial
  const roofCrown = new THREE.Mesh(new THREE.BoxGeometry(17.5, 1.1, 50), palaceGoldMat);
  roofCrown.position.set(-65.5, 13.8, 44);
  palaisGroup.add(roofCrown);

  const galaDome = new THREE.Mesh(
    new THREE.SphereGeometry(7.2, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55),
    palaceMarbleMat
  );
  galaDome.position.set(-64, 14.0, 44);
  const domeTrim = new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.35, 10, 28), palaceGoldMat);
  domeTrim.rotation.x = Math.PI * 0.5;
  domeTrim.position.set(-64, 14.1, 44);
  const domeFinial = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.32, 4.5, 10), palaceGoldMat);
  domeFinial.position.set(-64, 22.8, 44);
  palaisGroup.add(galaDome, domeTrim, domeFinial);

  // Twin Side Colonnade Wings framing the Supercar Forecourt (North z=20 & South z=68)
  for (const wz of [20, 68]) {
    const wingRoof = new THREE.Mesh(new THREE.BoxGeometry(22, 1.0, 6.2), palaceMarbleMat);
    wingRoof.position.set(-46, 9.2, wz);
    const wingGold = new THREE.Mesh(new THREE.BoxGeometry(22.4, 0.45, 6.5), palaceGoldMat);
    wingGold.position.set(-46, 9.9, wz);
    palaisGroup.add(wingRoof, wingGold);
    for (let a = 0; a < 3; a++) {
      const archW = createAndalusianArchMesh(7.2, 9.0, 1.1, palaceMarbleMat);
      archW.position.set(-53 + a * 7.2, 0, wz === 20 ? 22.5 : 65.5);
      palaisGroup.add(archW);
    }
  }

  // Hanging Crystal Chandeliers + Volumetric Golden Gala Light Shafts + Entry Lantern Pillars!
  const volumetricBeams: THREE.Mesh[] = [];
  const chandelierBeamMat = createVolumetricBeamMaterial(0xffd27d, 0.2);

  for (const cz of [26, 35, 44, 53, 62]) {
    const tier1 = new THREE.Mesh(new THREE.TorusGeometry(cz === 44 ? 1.5 : 1.0, 0.14, 8, 16), palaceGoldMat);
    tier1.rotation.x = Math.PI * 0.5;
    tier1.position.set(-54.8, cz === 44 ? 9.8 : 8.2, cz);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(cz === 44 ? 0.72 : 0.48, 0), palaceGlowMat);
    core.position.set(-54.8, cz === 44 ? 9.5 : 7.9, cz);
    palaisGroup.add(tier1, core);

    // Volumetric golden light cone beneath each chandelier
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(cz === 44 ? 3.8 : 2.6, 9.5, 14, 1, true),
      chandelierBeamMat
    );
    cone.position.set(-54.8, 4.75, cz);
    palaisGroup.add(cone);
    volumetricBeams.push(cone);
  }

  // Brass Red-Carpet Entry Lantern Bollards
  for (let lx = -14; lx >= -50; lx -= 9) {
    for (const lz of [39.5, 48.5]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 2.4, 8), palaceGoldMat);
      post.position.set(lx, 1.2, lz);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), palaceGlowMat);
      orb.position.set(lx, 2.55, lz);
      palaisGroup.add(post, orb);
    }
  }

  // Vice Beach Wooden Pier
  const pierWood = new THREE.MeshStandardMaterial({ color: 0x8b6342, roughness: 0.85 });
  const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(12, 0.6, 115), pierWood);
  pierDeck.position.set(88, 1.1, 365);
  pierDeck.receiveShadow = true;
  group.add(pierDeck);
  for (let pz = 318; pz <= 415; pz += 14) {
    for (const px of [82.8, 93.2]) {
      const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.35, 5.5, 8), pierWood);
      piling.position.set(px, -1.3, pz);
      group.add(piling);
    }
  }

  // 6. Atlas Red-Steel Suspension Bridge
  const bridgeRedMat = new THREE.MeshStandardMaterial({ color: 0xc23b22, roughness: 0.4, metalness: 0.68 });
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.38, metalness: 0.82 });
  for (const bx of [-212, -174]) {
    for (const bz of [-11, 11]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(2.6, 36, 2.6), bridgeRedMat);
      pylon.position.set(bx, 18, bz);
      pylon.castShadow = !isSoftwareGl;
      group.add(pylon);
    }
    const crossBeamTop = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 24), bridgeRedMat);
    crossBeamTop.position.set(bx, 32, 0);
    const crossBeamMid = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.6, 24), bridgeRedMat);
    crossBeamMid.position.set(bx, 17, 0);
    group.add(crossBeamTop, crossBeamMid);
  }
  for (const bz of [-10.5, 10.5]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(58, 1.3, 0.6), bridgeRedMat);
    rail.position.set(-193, 1.2, bz);
    group.add(rail);
    const mainCable = new THREE.Mesh(new THREE.BoxGeometry(40, 0.45, 0.45), cableMat);
    mainCable.position.set(-193, 33, bz);
    group.add(mainCable);
  }

  // 7. Architectural Buildings with GLSL 3D Parallax Interior Mapping + Vertical Ground AO!
  const { material: skyscraperMat, uniforms: interiorUniforms } = createInteriorMappingMaterial(
    textures.skyscraperMap,
    textures.buildingAoMap
  );
  const artDecoMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.artDecoMap,
    aoMap: textures.buildingAoMap,
    aoMapIntensity: 0.65,
    roughness: 0.62,
    metalness: 0.1,
  });
  const warehouseMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    aoMap: textures.buildingAoMap,
    aoMapIntensity: 0.65,
    roughness: 0.76,
    metalness: 0.32,
  });
  const roofCapMat = new THREE.MeshStandardMaterial({
    color: 0x262f3c,
    roughness: 0.62,
    metalness: 0.28,
  });

  const unitBox = withAoUv(new THREE.BoxGeometry(1, 1, 1));

  for (const b of layout.buildings) {
    const groundY = Math.max(0, groundHeightAt(b.x, b.z));

    if (b.id === 'solaris_spire') {
      const spireGroup = new THREE.Group();
      spireGroup.position.set(b.x, groundY, b.z);

      const base = new THREE.Mesh(withAoUv(new THREE.BoxGeometry(b.w, 72, b.d)), skyscraperMat);
      base.position.y = 36;
      base.castShadow = !isSoftwareGl;
      base.receiveShadow = true;

      const mid = new THREE.Mesh(withAoUv(new THREE.BoxGeometry(b.w * 0.72, 42, b.d * 0.72)), skyscraperMat);
      mid.position.y = 72 + 21;
      mid.castShadow = !isSoftwareGl;

      const crown = new THREE.Mesh(withAoUv(new THREE.BoxGeometry(b.w * 0.44, 18, b.d * 0.44)), skyscraperMat);
      crown.position.y = 114 + 9;

      const goldRingMat = new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xffae24,
        emissiveIntensity: 1.5,
        roughness: 0.2,
        metalness: 0.85,
      });
      const ring1 = new THREE.Mesh(new THREE.BoxGeometry(b.w + 1.2, 2.2, b.d + 1.2), goldRingMat);
      ring1.position.y = 72;
      const ring2 = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.74, 2.0, b.d * 0.74), goldRingMat);
      ring2.position.y = 114;

      const mast = new THREE.Mesh(
        new THREE.CylinderGeometry(0.35, 1.4, 30, 8),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.16 })
      );
      mast.position.y = 132 + 15;

      spireGroup.add(base, mid, crown, ring1, ring2, mast);
      group.add(spireGroup);
      continue;
    }

    if (b.id === 'solaris_observatory') {
      const obsGroup = new THREE.Group();
      obsGroup.position.set(b.x, groundY, b.z);
      const hall = new THREE.Mesh(withAoUv(new THREE.BoxGeometry(b.w, 12, b.d)), artDecoMat);
      hall.position.y = 6;
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(11, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.25 })
      );
      dome.position.y = 12;
      obsGroup.add(hall, dome);
      group.add(obsGroup);
      continue;
    }

    const mat =
      b.style === 'skyscraper' || b.style === 'landmark'
        ? skyscraperMat
        : b.style === 'artdeco' || b.style === 'tower'
        ? artDecoMat
        : warehouseMat;

    const mesh = new THREE.Mesh(unitBox, mat);
    mesh.scale.set(b.w, b.h, b.d);
    mesh.position.set(b.x, groundY + b.h * 0.5, b.z);
    mesh.castShadow = !isSoftwareGl && b.h < 90;
    mesh.receiveShadow = true;
    group.add(mesh);

    const cap = new THREE.Mesh(unitBox, roofCapMat);
    cap.scale.set(b.w * 0.7, Math.min(4.2, b.h * 0.1), b.d * 0.7);
    cap.position.set(b.x, groundY + b.h + Math.min(2.1, b.h * 0.05), b.z);
    group.add(cap);

    if (b.district === 'Neon Boulevard' || b.style === 'landmark') {
      const neonMat = new THREE.MeshStandardMaterial({
        color: b.accentHex,
        emissive: b.accentHex,
        emissiveIntensity: 1.65,
        roughness: 0.18,
      });
      const strip = new THREE.Mesh(unitBox, neonMat);
      strip.scale.set(b.w + 0.4, 0.9, b.d + 0.4);
      strip.position.set(b.x, groundY + b.h - 1.2, b.z);
      group.add(strip);
    }
  }

  // 8. Volumetric Diagonal Sun God Rays slicing through Downtown Solaris & Grand Palais!
  const sunBeamMat = createVolumetricBeamMaterial(0xffd28a, 0.11);
  const raySpots = [
    { x: 18, y: 42, z: -72, rTop: 5, rBot: 20, h: 120 },
    { x: -12, y: 38, z: -36, rTop: 4.5, rBot: 17, h: 105 },
    { x: -38, y: 32, z: 36, rTop: 4, rBot: 16, h: 90 },
    { x: 46, y: 46, z: -98, rTop: 6, rBot: 22, h: 135 },
    { x: 14, y: 30, z: 12, rTop: 3.5, rBot: 14, h: 85 },
  ];
  for (const rs of raySpots) {
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(rs.rTop, rs.rBot, rs.h, 14, 1, true),
      sunBeamMat
    );
    shaft.position.set(rs.x, rs.y, rs.z);
    shaft.rotation.set(0.32, 0, -0.38);
    group.add(shaft);
    volumetricBeams.push(shaft);
  }

  // 9. Atmospheric Floating Golden Dust Motes Particles (THREE.Points)
  const dustCount = 360;
  const dustPositions = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPositions[i * 3] = (Math.sin(i * 19.7) * 0.5 + (Math.cos(i * 7.3) * 0.5)) * 180 - 15;
    dustPositions[i * 3 + 1] = 1.2 + ((i * 13.7) % 38);
    dustPositions[i * 3 + 2] = (Math.cos(i * 23.1) * 0.5 + Math.sin(i * 5.9) * 0.5) * 190 - 10;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xffe4a8,
    size: 0.42,
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  group.add(dustPoints);

  // 10. Instanced Tropical Palm Trees
  const palmCount = layout.palms.length;
  const trunkSeg1 = new THREE.CylinderGeometry(0.24, 0.36, 4.8, 8);
  trunkSeg1.translate(0, 2.4, 0);
  const trunkSeg2 = new THREE.CylinderGeometry(0.16, 0.24, 4.8, 8);
  trunkSeg2.rotateZ(-0.08);
  trunkSeg2.translate(0.2, 7.0, 0);
  const trunkGeo = mergeGeometries([trunkSeg1, trunkSeg2])!;
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7c5d43, roughness: 0.92 });
  const palmTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmCount);
  palmTrunks.castShadow = !isSoftwareGl;

  const frondGeos: THREE.BufferGeometry[] = [];
  for (let f = 0; f < 7; f++) {
    const angle = (f / 7) * Math.PI * 2;
    const inner = new THREE.BoxGeometry(0.68, 0.08, 2.2);
    inner.rotateX(-0.28);
    inner.translate(0, 0.32, 1.05);
    inner.rotateY(angle);
    inner.translate(0.38, 9.25, 0);
    frondGeos.push(inner);

    const outer = new THREE.BoxGeometry(0.52, 0.06, 2.3);
    outer.rotateX(0.42);
    outer.translate(0, 0.14, 2.95);
    outer.rotateY(angle);
    outer.translate(0.38, 9.25, 0);
    frondGeos.push(outer);
  }
  const crownGeo = mergeGeometries(frondGeos)!;
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x2f8545, roughness: 0.65 });
  const palmCrowns = new THREE.InstancedMesh(crownGeo, crownMat, palmCount);

  const dummy = new THREE.Object3D();
  const frondColor = new THREE.Color();
  layout.palms.forEach((p, idx) => {
    const gy = Math.max(0, groundHeightAt(p.x, p.z));
    dummy.position.set(p.x, gy, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    palmTrunks.setMatrixAt(idx, dummy.matrix);
    palmCrowns.setMatrixAt(idx, dummy.matrix);
    frondColor.setHSL(0.34 + (idx % 5) * 0.014, 0.54, 0.3 + (idx % 3) * 0.045);
    palmCrowns.setColorAt(idx, frondColor);
  });
  palmTrunks.computeBoundingSphere();
  palmCrowns.computeBoundingSphere();
  group.add(palmTrunks, palmCrowns);

  // 11. Instanced Streetlamps
  const lampCount = layout.streetlamps.length;
  const poleGeo = new THREE.CylinderGeometry(0.1, 0.14, 7.2, 6);
  poleGeo.translate(0, 3.6, 0);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2e3744, metalness: 0.78, roughness: 0.32 });
  const lampPoles = new THREE.InstancedMesh(poleGeo, poleMat, lampCount);

  const headGeo = new THREE.BoxGeometry(1.4, 0.22, 0.48);
  headGeo.translate(0.65, 7.15, 0);
  const lampHeadMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: 0xffc65c,
    emissiveIntensity: 1.4,
    roughness: 0.18,
  });
  const lampHeads = new THREE.InstancedMesh(headGeo, lampHeadMat, lampCount);

  layout.streetlamps.forEach((l, idx) => {
    dummy.position.set(l.x, 0, l.z);
    dummy.rotation.set(0, l.rot, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    lampPoles.setMatrixAt(idx, dummy.matrix);
    lampHeads.setMatrixAt(idx, dummy.matrix);
  });
  lampPoles.computeBoundingSphere();
  lampHeads.computeBoundingSphere();
  group.add(lampPoles, lampHeads);

  // 12. Instanced Atlas Harbor Cargo Containers
  const contGeo = new THREE.BoxGeometry(12.2, 3.0, 2.8);
  contGeo.translate(0, 1.5, 0);
  const contMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.48 });
  const contMesh = new THREE.InstancedMesh(contGeo, contMat, layout.containers.length);
  layout.containers.forEach((c, idx) => {
    dummy.position.set(c.x, c.y, c.z);
    dummy.rotation.set(0, c.rot, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    contMesh.setMatrixAt(idx, dummy.matrix);
    contMesh.setColorAt(idx, new THREE.Color(c.colorHex));
  });
  contMesh.computeBoundingSphere();
  group.add(contMesh);

  // 13. Mega Stunt Ramps
  const rampDeckMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65, metalness: 0.25 });
  const rampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });

  for (const r of STUNT_RAMPS) {
    const rampGroup = new THREE.Group();
    rampGroup.position.set(r.x, 0.05, r.z);
    rampGroup.rotation.y = r.heading;

    const shape = new THREE.Shape();
    shape.moveTo(-r.length * 0.5, 0);
    shape.lineTo(r.length * 0.5, 0);
    shape.lineTo(r.length * 0.5, r.height);
    shape.closePath();

    const wedgeGeo = new THREE.ExtrudeGeometry(shape, { depth: r.width, bevelEnabled: false });
    wedgeGeo.rotateY(-Math.PI * 0.5);
    wedgeGeo.translate(r.width * 0.5, 0, 0);
    const wedge = new THREE.Mesh(wedgeGeo, rampDeckMat);
    wedge.receiveShadow = true;
    rampGroup.add(wedge);

    const slopeLen = Math.hypot(r.length, r.height);
    const slopeAngle = Math.atan2(r.height, r.length);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.4, slopeLen), rampGlowMat);
      rail.position.set(side * (r.width * 0.5 - 0.16), r.height * 0.5 + 0.2, 0);
      rail.rotation.x = -slopeAngle;
      rampGroup.add(rail);
    }
    group.add(rampGroup);
  }

  // 14. Mission Checkpoint Light Beacon
  const beaconGroup = new THREE.Group();
  const pillarMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.26,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 95, 16, 1, true), pillarMat);
  pillar.position.y = 47.5;
  const beaconRing = new THREE.Mesh(
    new THREE.TorusGeometry(6.5, 0.42, 8, 28),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b })
  );
  beaconRing.rotation.x = Math.PI * 0.5;
  beaconRing.position.y = 1.2;
  beaconGroup.add(pillar, beaconRing);
  beaconGroup.visible = false;
  scene.add(beaconGroup);

  const applyTimeOfDay = (tod: TimeOfDay, targetScene: THREE.Scene) => {
    if (tod === 'golden') {
      skyUniforms.topColor.value.setHex(0x164a8a);
      skyUniforms.midColor.value.setHex(0x4b87c4);
      skyUniforms.horizonColor.value.setHex(0xf6bd85);
      skyUniforms.bottomColor.value.setHex(0xd49c72);
      skyUniforms.sunDir.value.set(0.42, 0.25, -0.87).normalize();
      skyUniforms.sunColor.value.setHex(0xfff0c4);
      targetScene.fog = new THREE.FogExp2(0xecc29c, 0.00105);
      sunLight.color.setHex(0xffd8a8);
      sunLight.intensity = 2.45;
      sunLight.position.set(160, 105, -180);
      hemiLight.color.setHex(0xa8d4ff);
      hemiLight.groundColor.setHex(0x755e4c);
      hemiLight.intensity = 0.88;
      interiorUniforms.uNightGlow.value = 0.72;
      interiorUniforms.uSkyTint.value.setHex(0xffd9b0);
      sunBeamMat.uniforms.uColor.value.setHex(0xffd28a);
      sunBeamMat.uniforms.uOpacity.value = 0.11;
      lampHeadMat.emissiveIntensity = 1.2;
    } else if (tod === 'noon') {
      skyUniforms.topColor.value.setHex(0x1264c4);
      skyUniforms.midColor.value.setHex(0x5ea8e8);
      skyUniforms.horizonColor.value.setHex(0xbde2fa);
      skyUniforms.bottomColor.value.setHex(0x8ec1e6);
      skyUniforms.sunDir.value.set(0.25, 0.85, -0.45).normalize();
      skyUniforms.sunColor.value.setHex(0xffffff);
      targetScene.fog = new THREE.FogExp2(0xb6dcf5, 0.0008);
      sunLight.color.setHex(0xfff8eb);
      sunLight.intensity = 2.7;
      sunLight.position.set(80, 220, -90);
      hemiLight.color.setHex(0xc4e6ff);
      hemiLight.groundColor.setHex(0x73706a);
      hemiLight.intensity = 0.96;
      interiorUniforms.uNightGlow.value = 0.35;
      interiorUniforms.uSkyTint.value.setHex(0xbbe0ff);
      sunBeamMat.uniforms.uColor.value.setHex(0xffffff);
      sunBeamMat.uniforms.uOpacity.value = 0.075;
      lampHeadMat.emissiveIntensity = 0.2;
    } else if (tod === 'sunset') {
      skyUniforms.topColor.value.setHex(0x1e1d52);
      skyUniforms.midColor.value.setHex(0x7d3f75);
      skyUniforms.horizonColor.value.setHex(0xf97b5c);
      skyUniforms.bottomColor.value.setHex(0x9e4756);
      skyUniforms.sunDir.value.set(-0.35, 0.14, -0.92).normalize();
      skyUniforms.sunColor.value.setHex(0xffb580);
      targetScene.fog = new THREE.FogExp2(0xdc7d6e, 0.0013);
      sunLight.color.setHex(0xff9c70);
      sunLight.intensity = 2.05;
      sunLight.position.set(-160, 58, -190);
      hemiLight.color.setHex(0xa882cc);
      hemiLight.groundColor.setHex(0x4a3240);
      hemiLight.intensity = 0.76;
      interiorUniforms.uNightGlow.value = 1.25;
      interiorUniforms.uSkyTint.value.setHex(0xff9975);
      sunBeamMat.uniforms.uColor.value.setHex(0xff9c6e);
      sunBeamMat.uniforms.uOpacity.value = 0.13;
      lampHeadMat.emissiveIntensity = 1.9;
    } else {
      skyUniforms.topColor.value.setHex(0x040814);
      skyUniforms.midColor.value.setHex(0x0d1b36);
      skyUniforms.horizonColor.value.setHex(0x1a3154);
      skyUniforms.bottomColor.value.setHex(0x091121);
      skyUniforms.sunDir.value.set(-0.4, 0.45, -0.78).normalize();
      skyUniforms.sunColor.value.setHex(0xb8d4ff);
      targetScene.fog = new THREE.FogExp2(0x12223d, 0.00145);
      sunLight.color.setHex(0x88b2f2);
      sunLight.intensity = 0.95;
      sunLight.position.set(-120, 150, -140);
      hemiLight.color.setHex(0x3f64a1);
      hemiLight.groundColor.setHex(0x1c2130);
      hemiLight.intensity = 0.65;
      interiorUniforms.uNightGlow.value = 1.75;
      interiorUniforms.uSkyTint.value.setHex(0x38bdf8);
      sunBeamMat.uniforms.uColor.value.setHex(0x7dd3fc);
      sunBeamMat.uniforms.uOpacity.value = 0.085;
      lampHeadMat.emissiveIntensity = 2.8;
    }
  };

  const applyGraphicsSettings = (settings: GraphicsSettings) => {
    interiorUniforms.uInteriorStrength.value = settings.interiorMapping ? 1.0 : 0.0;
    for (const beam of volumetricBeams) {
      beam.visible = settings.volumetricLight;
    }
    for (const ref of planarReflectors) {
      ref.visible = settings.planarReflections;
    }
    // Wet damp sheen asphalt vs dry matte asphalt
    roadMatNS.roughnessMap = settings.wetRoad ? textures.asphaltRoughness : null;
    roadMatNS.roughness = settings.wetRoad ? 0.88 : 0.9;
    roadMatNS.metalness = settings.wetRoad ? 0.14 : 0.04;
    roadMatNS.clearcoat = settings.wetRoad ? 0.28 : 0.0;
    roadMatNS.envMapIntensity = settings.wetRoad ? 1.25 : 0.5;
    roadMatNS.needsUpdate = true;
  };

  applyTimeOfDay('golden', scene);

  const updateWater = (elapsed: number) => {
    textures.asphaltBump.offset.x = (elapsed * 0.025) % 1;
    textures.asphaltBump.offset.y = (elapsed * 0.018) % 1;
    waterMesh.position.y = WATER_LEVEL + Math.sin(elapsed * 1.4) * 0.08;
    // Gentle atmospheric golden dust drift
    dustPoints.position.y = Math.sin(elapsed * 0.45) * 0.65;
    dustPoints.rotation.y = elapsed * 0.015;
  };

  return {
    group,
    waterMesh,
    skyscraperMat,
    interiorUniforms,
    lampHeadMat,
    beaconGroup,
    beaconRing,
    sunLight,
    hemiLight,
    skyMesh,
    skyUniforms,
    applyTimeOfDay,
    applyGraphicsSettings,
    updateWater,
  };
}
