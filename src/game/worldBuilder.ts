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
  getTrafficSignalState: () => {
    nsGo: boolean;
    ewGo: boolean;
    nsPhase: 'green' | 'amber' | 'red';
    ewPhase: 'green' | 'amber' | 'red';
  };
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

      float skyHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float skyNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), f.x),
          mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float skyFbm(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        for (int i = 0; i < 4; i++) {
          v += a * skyNoise(p);
          p = p * 2.08 + vec2(13.7, 7.3);
          a *= 0.48;
        }
        return v;
      }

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

        // Photorealistic sunlit layered cloud wisps above horizon
        if (h > 0.025) {
          vec2 cloudUv = dir.xz / (h + 0.16) * 0.95;
          float n = skyFbm(cloudUv);
          float cloudDensity = smoothstep(0.47, 0.76, n) * smoothstep(0.025, 0.14, h) * smoothstep(0.92, 0.28, h);
          vec3 cloudShadow = mix(midColor * 0.62, horizonColor * 0.78, 0.45);
          vec3 cloudLit = mix(horizonColor * 1.15, sunColor * 1.28, pow(sunDot, 2.2) * 0.75 + 0.25);
          vec3 cloudCol = mix(cloudShadow, cloudLit, smoothstep(0.48, 0.78, n + sunDot * 0.18));
          col = mix(col, cloudCol, cloudDensity * 0.72);
        }

        float sunGlow = pow(sunDot, 10.0) * 0.48;
        float sunHalo = pow(sunDot, 48.0) * 0.68;
        float sunDisc = smoothstep(0.9962, 0.9988, sunDot) * 1.5;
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

  // 5. Photorealistic 1024px Clean Dark Satin Asphalt Road Grid
  const roadMatNS = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.asphaltMap,
    normalMap: textures.asphaltNormalMap,
    normalScale: new THREE.Vector2(0.14, 0.14),
    roughnessMap: textures.asphaltRoughness,
    roughness: 0.92,
    metalness: 0.08,
    clearcoat: 0.14,
    clearcoatRoughness: 0.28,
    envMapIntensity: 1.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const interMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.intersectionMap,
    normalMap: textures.asphaltNormalMap,
    normalScale: new THREE.Vector2(0.14, 0.14),
    roughnessMap: textures.asphaltRoughness,
    roughness: 0.92,
    metalness: 0.08,
    clearcoat: 0.14,
    clearcoatRoughness: 0.28,
    envMapIntensity: 1.0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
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
    road.position.set(-44, 0.062, rz);
    road.receiveShadow = true;
    group.add(road);
  }

  // Dedicated Seamless PBR Intersection Asphalt Pads (eliminates ugly overlapping yellow lines!)
  const interGeo = new THREE.PlaneGeometry(18.6, 18.6);
  interGeo.rotateX(-Math.PI * 0.5);
  for (const rx of nsRoadsX) {
    for (const rz of ewRoadsZ) {
      const pad = new THREE.Mesh(interGeo, interMat);
      pad.position.set(rx, 0.078, rz);
      pad.receiveShadow = true;
      group.add(pad);
    }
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
    blvdReflector.position.set(0, 0.084, -10);
    const refMat = blvdReflector.material as THREE.ShaderMaterial;
    refMat.transparent = true;
    refMat.opacity = 0.24;
    group.add(blvdReflector);
    planarReflectors.push(blvdReflector);
  }

  // Architectural Sandstone-Granite Sidewalk Deck with Subtle Beveled Grout
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.sidewalkMap,
    normalMap: textures.sidewalkNormalMap,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughness: 0.84,
    metalness: 0.04,
  });
  textures.sidewalkMap.repeat.set(36, 36);
  textures.sidewalkNormalMap.repeat.set(36, 36);
  const downtownDeck = new THREE.Mesh(new THREE.PlaneGeometry(460, 520), sidewalkMat);
  downtownDeck.rotation.x = -Math.PI * 0.5;
  downtownDeck.position.set(58, 0.02, 22);
  downtownDeck.receiveShadow = true;
  group.add(downtownDeck);

  // Atlas Harbor Dockside Concrete Apron Deck (west of channel x = -222..-375)
  const harborDeck = new THREE.Mesh(new THREE.PlaneGeometry(148, 430), sidewalkMat);
  harborDeck.rotation.x = -Math.PI * 0.5;
  harborDeck.position.set(-296, 0.02, -8);
  harborDeck.receiveShadow = true;
  group.add(harborDeck);

  // =========================================================================
  // 5A-1. TERRAIN-CONFORMING 3D OBSERVATORY RIDGE MOUNTAIN HIGHWAY & GUARDRAILS!
  // =========================================================================
  const hwySegs = 44;
  const hwyZStart = -252;
  const hwyZEnd = -462;
  const hwyWidth = 17.6;
  const hwyPos: number[] = [];
  const hwyUv: number[] = [];
  const hwyIdx: number[] = [];
  for (let i = 0; i <= hwySegs; i++) {
    const t = i / hwySegs;
    const hz = hwyZStart + (hwyZEnd - hwyZStart) * t;
    const hyL = groundHeightAt(-hwyWidth * 0.5, hz) + 0.09;
    const hyC = groundHeightAt(0, hz) + 0.095;
    const hyR = groundHeightAt(hwyWidth * 0.5, hz) + 0.09;
    hwyPos.push(-hwyWidth * 0.5, hyL, hz, 0, hyC, hz, hwyWidth * 0.5, hyR, hz);
    hwyUv.push(0, t * 11, 0.5, t * 11, 1, t * 11);
    if (i < hwySegs) {
      const r0 = i * 3;
      const r1 = (i + 1) * 3;
      hwyIdx.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
      hwyIdx.push(r0 + 1, r0 + 2, r1 + 1, r0 + 2, r1 + 2, r1 + 1);
    }
  }
  const mountainHwyGeo = new THREE.BufferGeometry();
  mountainHwyGeo.setAttribute('position', new THREE.Float32BufferAttribute(hwyPos, 3));
  mountainHwyGeo.setAttribute('uv', new THREE.Float32BufferAttribute(hwyUv, 2));
  mountainHwyGeo.setIndex(hwyIdx);
  mountainHwyGeo.computeVertexNormals();
  const mountainHwyMesh = new THREE.Mesh(mountainHwyGeo, roadMatNS);
  mountainHwyMesh.receiveShadow = true;
  group.add(mountainHwyMesh);

  // Observatory Overlook Asphalt Turnaround Roundabout Plaza
  const overlookPlaza = new THREE.Mesh(new THREE.CircleGeometry(21, 28), interMat);
  overlookPlaza.rotation.x = -Math.PI * 0.5;
  overlookPlaza.position.set(0, groundHeightAt(0, -462) + 0.1, -462);
  overlookPlaza.receiveShadow = true;
  group.add(overlookPlaza);

  // Galvanized Steel Highway Guardrails + Glowing Amber Reflector Posts along Mountain Ascent!
  const guardSteelMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.85,
    roughness: 0.28,
  });
  const reflectorAmberMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  const railPostCount = 36;
  const postGeo = new THREE.BoxGeometry(0.18, 0.85, 0.18);
  postGeo.translate(0, 0.42, 0);
  const railBeamGeo = new THREE.BoxGeometry(0.12, 0.28, 10.6);
  railBeamGeo.translate(0, 0.62, 0);
  const guardUnitGeo = mergeGeometries([postGeo, railBeamGeo])!;
  const reflGeo = new THREE.BoxGeometry(0.2, 0.14, 0.12);
  reflGeo.translate(0, 0.82, 0);

  const guardInst = new THREE.InstancedMesh(guardUnitGeo, guardSteelMat, railPostCount);
  const reflInst = new THREE.InstancedMesh(reflGeo, reflectorAmberMat, railPostCount);
  const streetDummy = new THREE.Object3D();
  let grIdx = 0;
  for (let s = 0; s < railPostCount / 2; s++) {
    const gz = -262 - s * 10.2;
    const gyNext = groundHeightAt(0, gz - 5.1);
    const gyPrev = groundHeightAt(0, gz + 5.1);
    const pitchSlope = Math.atan2(gyNext - gyPrev, 10.2);
    for (const side of [-1, 1]) {
      const gx = side * 9.35;
      const gy = groundHeightAt(gx, gz);
      streetDummy.position.set(gx, gy, gz);
      streetDummy.rotation.set(pitchSlope, 0, 0);
      streetDummy.scale.setScalar(1);
      streetDummy.updateMatrix();
      guardInst.setMatrixAt(grIdx, streetDummy.matrix);
      reflInst.setMatrixAt(grIdx, streetDummy.matrix);
      grIdx++;
    }
  }
  guardInst.computeBoundingSphere();
  reflInst.computeBoundingSphere();
  group.add(guardInst, reflInst);

  // =========================================================================
  // 5A-PRO. UE5 STREET ARCHITECTURE: 3D BEVELED CURBS, PBR CROSSWALKS,
  // LIVE 3-COLOR NS/EW TRAFFIC LIGHT GANTRIES, OVERHEAD HIGHWAY SIGNS & PROPS!
  // =========================================================================
  const curbShape = new THREE.Shape();
  curbShape.moveTo(-0.22, 0);
  curbShape.lineTo(0.22, 0);
  curbShape.lineTo(0.22, 0.17);
  curbShape.lineTo(-0.15, 0.17);
  curbShape.lineTo(-0.22, 0.11);
  curbShape.closePath();
  const curbBlockLen = 68.4;
  const curbGeo = new THREE.ExtrudeGeometry(curbShape, {
    depth: curbBlockLen,
    bevelEnabled: false,
  });
  curbGeo.translate(0, 0, -curbBlockLen * 0.5);
  curbGeo.computeVertexNormals();

  const curbMat = new THREE.MeshStandardMaterial({
    color: 0xb7bcc4,
    roughness: 0.82,
    metalness: 0.06,
  });

  const curbMatrices: THREE.Matrix4[] = [];

  // NS Boulevard 3D Raised Curbs across full city grid
  const cityNsX = [-264, -88, 0, 88, 176, 264];
  const cityEwZ = [-176, -88, 0, 88, 176, 264];
  for (const rx of cityNsX) {
    for (let iz = 0; iz < cityEwZ.length - 1; iz++) {
      const zMid = (cityEwZ[iz] + cityEwZ[iz + 1]) * 0.5;
      for (const side of [-1, 1]) {
        // Leave Grand Palais Red Carpet entrance opening open at x = -9.2, z in [0..88]
        if (rx === 0 && side === -1 && zMid > 0 && zMid < 88) continue;
        // Leave Solaris Customs Downtown & Westside garage driveways cleanly open!
        if (rx === 88 && side === 1 && zMid > 0 && zMid < 88) continue;
        if (rx === -88 && side === -1 && zMid < 0 && zMid > -88) continue;
        streetDummy.position.set(rx + side * 9.2, 0.02, zMid);
        streetDummy.rotation.set(0, side === 1 ? 0 : Math.PI, 0);
        streetDummy.scale.setScalar(1);
        streetDummy.updateMatrix();
        curbMatrices.push(streetDummy.matrix.clone());
      }
    }
  }
  // EW Avenue 3D Raised Curbs
  const ewCurbSpansX = [-88, 0, 88, 176, 264];
  for (const rz of [-176, -88, 0, 88, 176, 264]) {
    for (let ix = 0; ix < ewCurbSpansX.length - 1; ix++) {
      const xMid = (ewCurbSpansX[ix] + ewCurbSpansX[ix + 1]) * 0.5;
      for (const side of [-1, 1]) {
        streetDummy.position.set(xMid, 0.02, rz + side * 9.2);
        streetDummy.rotation.set(0, side === 1 ? -Math.PI * 0.5 : Math.PI * 0.5, 0);
        streetDummy.scale.setScalar(1);
        streetDummy.updateMatrix();
        curbMatrices.push(streetDummy.matrix.clone());
      }
    }
  }
  const curbInstanced = new THREE.InstancedMesh(curbGeo, curbMat, curbMatrices.length);
  curbInstanced.receiveShadow = true;
  curbInstanced.castShadow = !isSoftwareGl;
  curbMatrices.forEach((m, i) => curbInstanced.setMatrixAt(i, m));
  curbInstanced.computeBoundingSphere();
  group.add(curbInstanced);

  // Landscaped Boulevard Center Medians on Neon Blvd (x = 176) & Vice Promenade (z = 264)
  const medianStoneGeo = new THREE.BoxGeometry(1.55, 0.19, 54);
  medianStoneGeo.translate(0, 0.095, 0);
  const medianTurfGeo = new THREE.BoxGeometry(1.05, 0.22, 51);
  medianTurfGeo.translate(0, 0.11, 0);
  const turfMat = new THREE.MeshStandardMaterial({ color: 0x246b3a, roughness: 0.88 });
  for (const zSpan of [-132, -44, 44, 132, 220]) {
    const mStone = new THREE.Mesh(medianStoneGeo, curbMat);
    mStone.position.set(176, 0.05, zSpan);
    const mTurf = new THREE.Mesh(medianTurfGeo, turfMat);
    mTurf.position.set(176, 0.05, zSpan);
    group.add(mStone, mTurf);
  }

  // PBR-Lit Weathered Zebra Crosswalks + White Stop Bars across Major City Intersections!
  const stripeGeo = new THREE.PlaneGeometry(0.95, 3.8);
  stripeGeo.rotateX(-Math.PI * 0.5);
  const stopBarGeo = new THREE.PlaneGeometry(7.8, 0.55);
  stopBarGeo.rotateX(-Math.PI * 0.5);
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xdbe2ec,
    roughness: 0.62,
    metalness: 0.04,
  });

  const crossIntersections: { x: number; z: number }[] = [];
  for (const rx of [-264, -88, 0, 88, 176, 264]) {
    for (const rz of [-176, -88, 0, 88, 176, 264]) {
      crossIntersections.push({ x: rx, z: rz });
    }
  }

  const crosswalkMesh = new THREE.InstancedMesh(stripeGeo, stripeMat, crossIntersections.length * 20);
  crosswalkMesh.receiveShadow = true;
  const stopBarMesh = new THREE.InstancedMesh(stopBarGeo, stripeMat, crossIntersections.length * 4);
  stopBarMesh.receiveShadow = true;

  let cwIdx = 0;
  let sbIdx = 0;
  for (const inter of crossIntersections) {
    for (let s = -2; s <= 2; s++) {
      streetDummy.position.set(inter.x + s * 2.8, 0.092, inter.z - 11.4);
      streetDummy.rotation.set(0, 0, 0);
      streetDummy.scale.setScalar(1);
      streetDummy.updateMatrix();
      crosswalkMesh.setMatrixAt(cwIdx++, streetDummy.matrix);

      streetDummy.position.set(inter.x + s * 2.8, 0.092, inter.z + 11.4);
      streetDummy.updateMatrix();
      crosswalkMesh.setMatrixAt(cwIdx++, streetDummy.matrix);

      streetDummy.position.set(inter.x - 11.4, 0.092, inter.z + s * 2.8);
      streetDummy.rotation.set(0, Math.PI * 0.5, 0);
      streetDummy.updateMatrix();
      crosswalkMesh.setMatrixAt(cwIdx++, streetDummy.matrix);

      streetDummy.position.set(inter.x + 11.4, 0.092, inter.z + s * 2.8);
      streetDummy.updateMatrix();
      crosswalkMesh.setMatrixAt(cwIdx++, streetDummy.matrix);
    }

    streetDummy.position.set(inter.x + 4.4, 0.093, inter.z - 14.3);
    streetDummy.rotation.set(0, 0, 0);
    streetDummy.updateMatrix();
    stopBarMesh.setMatrixAt(sbIdx++, streetDummy.matrix);

    streetDummy.position.set(inter.x - 4.4, 0.093, inter.z + 14.3);
    streetDummy.updateMatrix();
    stopBarMesh.setMatrixAt(sbIdx++, streetDummy.matrix);

    streetDummy.position.set(inter.x - 14.3, 0.093, inter.z - 4.4);
    streetDummy.rotation.set(0, Math.PI * 0.5, 0);
    streetDummy.updateMatrix();
    stopBarMesh.setMatrixAt(sbIdx++, streetDummy.matrix);

    streetDummy.position.set(inter.x + 14.3, 0.093, inter.z + 4.4);
    streetDummy.updateMatrix();
    stopBarMesh.setMatrixAt(sbIdx++, streetDummy.matrix);
  }
  crosswalkMesh.computeBoundingSphere();
  stopBarMesh.computeBoundingSphere();
  group.add(crosswalkMesh, stopBarMesh);

  // Live Cycling 3-Lens (Red / Amber / Green) Synchronized NS & EW Cantilevered Traffic Light Gantries!
  const gantrySteelMat = new THREE.MeshStandardMaterial({
    color: 0x252c36,
    metalness: 0.82,
    roughness: 0.3,
  });
  const mastGeo = new THREE.CylinderGeometry(0.14, 0.19, 7.6, 10);
  mastGeo.translate(0, 3.8, 0);
  const armGeo = new THREE.CylinderGeometry(0.09, 0.12, 8.6, 8);
  armGeo.rotateZ(Math.PI * 0.5);
  armGeo.translate(-4.2, 7.1, 0);
  const boxGeo = new THREE.BoxGeometry(0.46, 1.42, 0.44);
  boxGeo.translate(-6.2, 6.75, 0);
  const boxGeo2 = new THREE.BoxGeometry(0.46, 1.42, 0.44);
  boxGeo2.translate(-3.4, 6.75, 0);
  const gantryFrameGeo = mergeGeometries([mastGeo, armGeo, boxGeo, boxGeo2])!;

  const makeSignalLensPair = (yPos: number) => {
    const f1 = new THREE.CylinderGeometry(0.13, 0.13, 0.08, 12);
    f1.rotateX(Math.PI * 0.5);
    f1.translate(-6.2, yPos, 0.23);
    const f2 = f1.clone();
    f2.translate(2.8, 0, 0);
    const b1 = f1.clone();
    b1.translate(0, 0, -0.46);
    const b2 = f2.clone();
    b2.translate(0, 0, -0.46);
    return mergeGeometries([f1, f2, b1, b2])!;
  };

  const redLensesMerged = makeSignalLensPair(7.16);
  const amberLensesMerged = makeSignalLensPair(6.75);
  const greenLensesMerged = makeSignalLensPair(6.34);

  const nsGreenMat = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 2.6, roughness: 0.15 });
  const nsAmberMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.08, roughness: 0.15 });
  const nsRedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.08, roughness: 0.15 });

  const ewGreenMat = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.08, roughness: 0.15 });
  const ewAmberMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.08, roughness: 0.15 });
  const ewRedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.6, roughness: 0.15 });

  const signalIntersections: { x: number; z: number }[] = [];
  for (const rx of [-88, 0, 88, 176]) {
    for (const rz of [-88, 0, 88, 176, 264]) {
      signalIntersections.push({ x: rx, z: rz });
    }
  }

  const nsGantryCount = signalIntersections.length;
  const ewGantryCount = signalIntersections.length;
  const gantryFrames = new THREE.InstancedMesh(gantryFrameGeo, gantrySteelMat, nsGantryCount + ewGantryCount);
  const nsGantryReds = new THREE.InstancedMesh(redLensesMerged, nsRedMat, nsGantryCount);
  const nsGantryAmbers = new THREE.InstancedMesh(amberLensesMerged, nsAmberMat, nsGantryCount);
  const nsGantryGreens = new THREE.InstancedMesh(greenLensesMerged, nsGreenMat, nsGantryCount);

  const ewGantryReds = new THREE.InstancedMesh(redLensesMerged, ewRedMat, ewGantryCount);
  const ewGantryAmbers = new THREE.InstancedMesh(amberLensesMerged, ewAmberMat, ewGantryCount);
  const ewGantryGreens = new THREE.InstancedMesh(greenLensesMerged, ewGreenMat, ewGantryCount);

  let frameIdx = 0;
  signalIntersections.forEach((inter, idx) => {
    // NE corner overhanging NS traffic lanes
    streetDummy.position.set(inter.x + 10.6, 0, inter.z - 10.6);
    streetDummy.rotation.set(0, 0, 0);
    streetDummy.scale.setScalar(1);
    streetDummy.updateMatrix();
    gantryFrames.setMatrixAt(frameIdx++, streetDummy.matrix);
    nsGantryReds.setMatrixAt(idx, streetDummy.matrix);
    nsGantryAmbers.setMatrixAt(idx, streetDummy.matrix);
    nsGantryGreens.setMatrixAt(idx, streetDummy.matrix);

    // NW corner rotated 90 deg overhanging EW traffic lanes!
    streetDummy.position.set(inter.x - 10.6, 0, inter.z - 10.6);
    streetDummy.rotation.set(0, Math.PI * 0.5, 0);
    streetDummy.updateMatrix();
    gantryFrames.setMatrixAt(frameIdx++, streetDummy.matrix);
    ewGantryReds.setMatrixAt(idx, streetDummy.matrix);
    ewGantryAmbers.setMatrixAt(idx, streetDummy.matrix);
    ewGantryGreens.setMatrixAt(idx, streetDummy.matrix);
  });
  gantryFrames.computeBoundingSphere();
  nsGantryReds.computeBoundingSphere();
  nsGantryAmbers.computeBoundingSphere();
  nsGantryGreens.computeBoundingSphere();
  ewGantryReds.computeBoundingSphere();
  ewGantryAmbers.computeBoundingSphere();
  ewGantryGreens.computeBoundingSphere();
  group.add(
    gantryFrames,
    nsGantryReds,
    nsGantryAmbers,
    nsGantryGreens,
    ewGantryReds,
    ewGantryAmbers,
    ewGantryGreens
  );

  // =========================================================================
  // 5A-2. OVERHEAD HIGHWAY DIRECTIONAL GANTRY BRIDGES & SOLARIS CUSTOMS BAYS!
  // =========================================================================
  const makeHighwaySignTexture = (leftTitle: string, leftSub: string, rightTitle: string, rightSub: string) => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#064e3b';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 5;
    ctx.strokeRect(5, 5, 502, 118);
    ctx.beginPath();
    ctx.moveTo(256, 14);
    ctx.lineTo(256, 114);
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(leftTitle, 128, 54);
    ctx.fillText(rightTitle, 384, 54);

    ctx.fillStyle = '#fbbf24';
    ctx.font = '700 18px monospace';
    ctx.fillText(leftSub, 128, 92);
    ctx.fillText(rightSub, 384, 92);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  const hwySigns = [
    {
      x: 0,
      z: -124,
      rotY: 0,
      tex: makeHighwaySignTexture('↑ OBSERVATORY RIDGE', 'RT-1 NORTH · 350M', '← ATLAS HARBOR', 'DOCKS & BRIDGE'),
    },
    {
      x: 0,
      z: 124,
      rotY: Math.PI,
      tex: makeHighwaySignTexture('↑ VICE PROMENADE', 'OCEAN BEACH · 140M', '← NEON BOULEVARD', 'SUPERCAR ROW'),
    },
  ];

  for (const hs of hwySigns) {
    const hg = new THREE.Group();
    hg.position.set(hs.x, 0, hs.z);
    hg.rotation.y = hs.rotY;
    for (const sx of [-10.4, 10.4]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 8.2, 10), gantrySteelMat);
      leg.position.set(sx, 4.1, 0);
      hg.add(leg);
    }
    const crossTruss = new THREE.Mesh(new THREE.BoxGeometry(21.4, 0.55, 0.55), gantrySteelMat);
    crossTruss.position.set(0, 7.8, 0);
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(13.6, 2.5, 0.24),
      new THREE.MeshStandardMaterial({
        map: hs.tex,
        emissiveMap: hs.tex,
        emissive: 0xffffff,
        emissiveIntensity: 0.28,
        roughness: 0.35,
      })
    );
    signBoard.position.set(0, 7.6, 0.22);
    hg.add(crossTruss, signBoard);
    group.add(hg);
  }

  // Solaris Customs 3D Drive-In Tuning Garages (Pay & Spray / Repair / Respray / Clear Heat!)
  const customsCyanMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 2.4,
    roughness: 0.15,
  });
  const customsAmberMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 2.1,
    roughness: 0.15,
  });
  const customsWallMat = new THREE.MeshStandardMaterial({
    color: 0x18202c,
    roughness: 0.48,
    metalness: 0.38,
  });

  for (const cg of layout.customsGarages) {
    const cGroup = new THREE.Group();
    cGroup.position.set(cg.x, 0, cg.z);
    cGroup.rotation.y = cg.heading; // +Z in local space points straight out toward avenue!

    // Asphalt driveway apron linking avenue to workshop bay
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 24), interMat);
    apron.rotation.x = -Math.PI * 0.5;
    apron.position.set(0, 0.075, 5.5);
    apron.receiveShadow = true;
    cGroup.add(apron);

    // Open-front architectural workshop shell (left wall, right wall, back wall, roof)
    for (const sx of [-5.4, 5.4]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.8, 6.2, 13.5), customsWallMat);
      sideWall.position.set(sx, 3.1, -0.5);
      sideWall.castShadow = !isSoftwareGl;
      cGroup.add(sideWall);
    }
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(11.6, 6.2, 1.0), customsWallMat);
    backWall.position.set(0, 3.1, -7.0);
    const roofDeck = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.7, 14.4), customsWallMat);
    roofDeck.position.set(0, 6.45, -0.4);
    cGroup.add(backWall, roofDeck);

    // Glowing Neon Cyan & Amber Portal Frame + Hydraulic 2-Post Lift Columns
    const topNeon = new THREE.Mesh(new THREE.BoxGeometry(12.3, 0.32, 0.35), customsCyanMat);
    topNeon.position.set(0, 6.0, 6.4);
    const botPad = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 7.6), customsAmberMat);
    botPad.rotation.x = -Math.PI * 0.5;
    botPad.position.set(0, 0.095, 0.2);
    cGroup.add(topNeon, botPad);

    for (const sx of [-5.2, 5.2]) {
      const sideNeon = new THREE.Mesh(new THREE.BoxGeometry(0.28, 6.0, 0.32), customsCyanMat);
      sideNeon.position.set(sx, 3.0, 6.4);
      cGroup.add(sideNeon);
    }
    for (const sx of [-2.8, 2.8]) {
      const liftPost = new THREE.Mesh(new THREE.BoxGeometry(0.38, 4.2, 0.38), customsAmberMat);
      liftPost.position.set(sx, 2.1, -1.2);
      cGroup.add(liftPost);
    }

    group.add(cGroup);
  }

  // Instanced Urban Street Props: Illuminated Glass Transit Bus Shelters, Fire Hydrants & Benches!
  if (layout.busStops.length > 0) {
    const shelterFrameGeo = mergeGeometries([
      new THREE.BoxGeometry(3.8, 0.14, 1.55).translate(0, 2.55, 0),
      new THREE.BoxGeometry(0.12, 2.55, 0.12).translate(-1.75, 1.27, -0.65),
      new THREE.BoxGeometry(0.12, 2.55, 0.12).translate(1.75, 1.27, -0.65),
      new THREE.BoxGeometry(2.4, 0.1, 0.45).translate(-0.3, 0.52, -0.35),
    ])!;
    const shelterGlassGeo = new THREE.BoxGeometry(3.5, 2.2, 0.06);
    shelterGlassGeo.translate(0, 1.32, -0.65);
    const shelterAdGeo = new THREE.BoxGeometry(0.08, 1.85, 1.15);
    shelterAdGeo.translate(1.75, 1.32, -0.05);

    const shelterGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      roughness: 0.08,
      metalness: 0.2,
      transparent: true,
      opacity: 0.38,
    });
    const shelterAdMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.25,
      roughness: 0.25,
    });

    const bsFrames = new THREE.InstancedMesh(shelterFrameGeo, gantrySteelMat, layout.busStops.length);
    const bsGlass = new THREE.InstancedMesh(shelterGlassGeo, shelterGlassMat, layout.busStops.length);
    const bsAds = new THREE.InstancedMesh(shelterAdGeo, shelterAdMat, layout.busStops.length);
    layout.busStops.forEach((bs, idx) => {
      streetDummy.position.set(bs.x, 0.02, bs.z);
      streetDummy.rotation.set(0, bs.rot, 0);
      streetDummy.scale.setScalar(1);
      streetDummy.updateMatrix();
      bsFrames.setMatrixAt(idx, streetDummy.matrix);
      bsGlass.setMatrixAt(idx, streetDummy.matrix);
      bsAds.setMatrixAt(idx, streetDummy.matrix);
    });
    bsFrames.computeBoundingSphere();
    bsGlass.computeBoundingSphere();
    bsAds.computeBoundingSphere();
    group.add(bsFrames, bsGlass, bsAds);
  }

  if (layout.hydrants.length > 0) {
    const hydrantGeo = mergeGeometries([
      new THREE.CylinderGeometry(0.14, 0.17, 0.68, 10).translate(0, 0.34, 0),
      new THREE.SphereGeometry(0.14, 10, 8).translate(0, 0.68, 0),
      new THREE.CylinderGeometry(0.06, 0.06, 0.38, 8).rotateZ(Math.PI * 0.5).translate(0, 0.48, 0),
    ])!;
    const hydrantMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.38,
      metalness: 0.35,
    });
    const hydrantInst = new THREE.InstancedMesh(hydrantGeo, hydrantMat, layout.hydrants.length);
    layout.hydrants.forEach((h, idx) => {
      streetDummy.position.set(h.x, 0.02, h.z);
      streetDummy.rotation.set(0, 0, 0);
      streetDummy.scale.setScalar(1);
      streetDummy.updateMatrix();
      hydrantInst.setMatrixAt(idx, streetDummy.matrix);
    });
    hydrantInst.computeBoundingSphere();
    group.add(hydrantInst);
  }

  if (layout.benches.length > 0) {
    const benchGeo = mergeGeometries([
      new THREE.BoxGeometry(1.9, 0.09, 0.52).translate(0, 0.46, 0),
      new THREE.BoxGeometry(1.9, 0.44, 0.08).translate(0, 0.72, -0.22),
      new THREE.BoxGeometry(0.1, 0.45, 0.48).translate(-0.78, 0.225, 0),
      new THREE.BoxGeometry(0.1, 0.45, 0.48).translate(0.78, 0.225, 0),
    ])!;
    const benchWoodMat = new THREE.MeshStandardMaterial({ color: 0x7c4d2b, roughness: 0.74 });
    const benchInst = new THREE.InstancedMesh(benchGeo, benchWoodMat, layout.benches.length);
    layout.benches.forEach((b, idx) => {
      streetDummy.position.set(b.x, 0.02, b.z);
      streetDummy.rotation.set(0, b.rot, 0);
      streetDummy.scale.setScalar(1);
      streetDummy.updateMatrix();
      benchInst.setMatrixAt(idx, streetDummy.matrix);
    });
    benchInst.computeBoundingSphere();
    group.add(benchInst);
  }

  // Instanced Cast-Iron Road Manhole Covers along Solaris Avenue & Cross Streets
  const manholeGeo = new THREE.CylinderGeometry(0.48, 0.5, 0.03, 14);
  const manholeMat = new THREE.MeshStandardMaterial({
    color: 0x2d323b,
    metalness: 0.78,
    roughness: 0.42,
  });
  const manholePts: [number, number][] = [];
  for (const rx of [-88, 0, 88, 176]) {
    for (let z = -150; z <= 150; z += 36) {
      if (Math.abs(z % 88) < 14) continue;
      manholePts.push([rx + ((z / 36) % 2 === 0 ? 3.8 : -3.8), z]);
    }
  }
  const manholeInstanced = new THREE.InstancedMesh(manholeGeo, manholeMat, manholePts.length);
  manholePts.forEach(([mx, mz], i) => {
    streetDummy.position.set(mx, 0.072, mz);
    streetDummy.rotation.set(0, 0, 0);
    streetDummy.scale.setScalar(1);
    streetDummy.updateMatrix();
    manholeInstanced.setMatrixAt(i, streetDummy.matrix);
  });
  manholeInstanced.computeBoundingSphere();
  group.add(manholeInstanced);

  // Architectural Dark-Steel Sidewalk Bollards lining Solaris Avenue!
  const bollardGeo = new THREE.CylinderGeometry(0.085, 0.1, 0.92, 10);
  bollardGeo.translate(0, 0.46, 0);
  const bollardPts: [number, number][] = [];
  for (let bz = -140; bz <= 140; bz += 12) {
    if (Math.abs(((bz % 88) + 88) % 88) < 14 || Math.abs(((bz % 88) + 88) % 88) > 74) continue;
    bollardPts.push([10.35, bz]);
    if (!(bz > 14 && bz < 74)) {
      bollardPts.push([-10.35, bz]);
    }
  }
  const bollardInstanced = new THREE.InstancedMesh(bollardGeo, gantrySteelMat, bollardPts.length);
  bollardPts.forEach(([bx, bz], i) => {
    streetDummy.position.set(bx, 0.02, bz);
    streetDummy.rotation.set(0, 0, 0);
    streetDummy.scale.setScalar(1);
    streetDummy.updateMatrix();
    bollardInstanced.setMatrixAt(i, streetDummy.matrix);
  });
  bollardInstanced.computeBoundingSphere();
  group.add(bollardInstanced);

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
  // Architectural detail materials for multi-tier UE5 buildings
  const podiumStoneMat = new THREE.MeshStandardMaterial({
    color: 0x222934,
    roughness: 0.48,
    metalness: 0.22,
  });
  const warmLobbyGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x162436,
    emissive: 0xffb866,
    emissiveIntensity: 0.26,
    roughness: 0.08,
    metalness: 0.55,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });
  const steelTrimMat = new THREE.MeshStandardMaterial({
    color: 0x3b4658,
    roughness: 0.32,
    metalness: 0.78,
  });
  const limestoneLedgeMat = new THREE.MeshStandardMaterial({
    color: 0xe6dac8,
    roughness: 0.58,
    metalness: 0.08,
  });
  const balconyGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x2c4b68,
    roughness: 0.1,
    metalness: 0.4,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.72,
  });
  const beaconRedMat = new THREE.MeshStandardMaterial({
    color: 0xff3b30,
    emissive: 0xff2d20,
    emissiveIntensity: 2.6,
    roughness: 0.15,
  });

  const unitBox = withAoUv(new THREE.BoxGeometry(1, 1, 1));
  const unitCyl = new THREE.CylinderGeometry(0.18, 0.42, 1, 8);
  const beaconGeo = new THREE.SphereGeometry(0.42, 8, 8);

  for (const b of layout.buildings) {
    const groundY = Math.max(0, groundHeightAt(b.x, b.z));

    if (b.id === 'solaris_spire') {
      const spireGroup = new THREE.Group();
      spireGroup.position.set(b.x, groundY, b.z);

      // Grand 3-story lobby podium base
      const lobby = new THREE.Mesh(new THREE.BoxGeometry(b.w + 2.4, 8, b.d + 2.4), podiumStoneMat);
      lobby.position.y = 4;
      const lobbyGlow = new THREE.Mesh(new THREE.BoxGeometry(b.w + 2.6, 5.2, b.d + 2.6), warmLobbyGlassMat);
      lobbyGlow.position.y = 3.2;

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
      const ring1 = new THREE.Mesh(new THREE.BoxGeometry(b.w + 1.4, 2.2, b.d + 1.4), goldRingMat);
      ring1.position.y = 72;
      const ring2 = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.76, 2.0, b.d * 0.76), goldRingMat);
      ring2.position.y = 114;

      const mast = new THREE.Mesh(
        new THREE.CylinderGeometry(0.35, 1.4, 30, 8),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.16 })
      );
      mast.position.y = 132 + 15;
      const spireBeacon = new THREE.Mesh(beaconGeo, beaconRedMat);
      spireBeacon.position.y = 162.5;

      spireGroup.add(lobby, lobbyGlow, base, mid, crown, ring1, ring2, mast, spireBeacon);
      group.add(spireGroup);
      continue;
    }

    if (b.id === 'solaris_observatory') {
      const obsGroup = new THREE.Group();
      obsGroup.position.set(b.x, groundY, b.z);
      const hall = new THREE.Mesh(withAoUv(new THREE.BoxGeometry(b.w, 12, b.d)), artDecoMat);
      hall.position.y = 6;
      const cornice = new THREE.Mesh(new THREE.BoxGeometry(b.w + 1.4, 1.1, b.d + 1.4), limestoneLedgeMat);
      cornice.position.y = 12;
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(11, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.28 })
      );
      dome.position.y = 12.2;
      obsGroup.add(hall, cornice, dome);
      group.add(obsGroup);
      continue;
    }

    const bGroup = new THREE.Group();
    bGroup.position.set(b.x, groundY, b.z);
    group.add(bGroup);

    const isSky = b.style === 'skyscraper' || b.style === 'landmark';
    const isDeco = b.style === 'artdeco' || b.style === 'tower';
    const mat = isSky ? skyscraperMat : isDeco ? artDecoMat : warehouseMat;

    if (isSky) {
      // 1. Sculpted Ground-Floor Commercial Lobby Podium + Glowing Storefront Glass + Canopy
      const podiumH = Math.min(5.6, b.h * 0.16);
      const podium = new THREE.Mesh(unitBox, podiumStoneMat);
      podium.scale.set(b.w + 0.9, podiumH, b.d + 0.9);
      podium.position.y = podiumH * 0.5;
      podium.receiveShadow = true;

      const lobbyGlass = new THREE.Mesh(unitBox, warmLobbyGlassMat);
      lobbyGlass.scale.set(b.w + 1.05, podiumH * 0.62, b.d - 2.6);
      lobbyGlass.position.y = podiumH * 0.44;
      const lobbyGlass2 = new THREE.Mesh(unitBox, warmLobbyGlassMat);
      lobbyGlass2.scale.set(b.w - 2.6, podiumH * 0.62, b.d + 1.05);
      lobbyGlass2.position.y = podiumH * 0.44;

      const canopy = new THREE.Mesh(unitBox, steelTrimMat);
      canopy.scale.set(b.w + 2.2, 0.45, b.d + 2.2);
      canopy.position.y = podiumH + 0.18;
      bGroup.add(podium, lobbyGlass, lobbyGlass2, canopy);

      // Architectural vertical granite storefront divider piers (breaks up lobby glass into realistic retail bays!)
      const baysX = Math.max(2, Math.floor(b.w / 6.2));
      for (let i = 1; i < baysX; i++) {
        const px = -b.w * 0.5 + (i / baysX) * b.w;
        for (const sz of [-1, 1]) {
          const pier = new THREE.Mesh(unitBox, podiumStoneMat);
          pier.scale.set(0.65, podiumH, 0.8);
          pier.position.set(px, podiumH * 0.5, sz * (b.d * 0.5 + 0.35));
          bGroup.add(pier);
        }
      }
      const baysZ = Math.max(2, Math.floor(b.d / 6.2));
      for (let i = 1; i < baysZ; i++) {
        const pz = -b.d * 0.5 + (i / baysZ) * b.d;
        for (const sx of [-1, 1]) {
          const pier = new THREE.Mesh(unitBox, podiumStoneMat);
          pier.scale.set(0.8, podiumH, 0.65);
          pier.position.set(sx * (b.w * 0.5 + 0.35), podiumH * 0.5, pz);
          bGroup.add(pier);
        }
      }

      // 2. Multi-Tier Stepped Tower Massing (Main Shaft + Setback Upper Crown!)
      const hasSetback = b.h >= 38;
      const mainH = hasSetback ? b.h * 0.76 : b.h - podiumH;
      const mainShaft = new THREE.Mesh(unitBox, mat);
      mainShaft.scale.set(b.w, mainH, b.d);
      mainShaft.position.y = podiumH + mainH * 0.5;
      mainShaft.castShadow = !isSoftwareGl && b.h < 90;
      mainShaft.receiveShadow = true;
      bGroup.add(mainShaft);

      // 3D Structural Corner Steel Pilasters along all 4 vertical corners
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const pilaster = new THREE.Mesh(unitBox, steelTrimMat);
          pilaster.scale.set(0.95, mainH + podiumH, 0.95);
          pilaster.position.set(sx * (b.w * 0.5 + 0.1), (mainH + podiumH) * 0.5, sz * (b.d * 0.5 + 0.1));
          bGroup.add(pilaster);
        }
      }

      // Horizontal architectural floor-slab spandrel bands
      for (let ly = podiumH + 18; ly < podiumH + mainH - 4; ly += 20) {
        const band = new THREE.Mesh(unitBox, steelTrimMat);
        band.scale.set(b.w + 0.55, 0.65, b.d + 0.55);
        band.position.y = ly;
        bGroup.add(band);
      }

      let topY = podiumH + mainH;
      let topW = b.w;
      let topD = b.d;

      if (hasSetback) {
        const setbackH = b.h - topY;
        topW = b.w * 0.76;
        topD = b.d * 0.76;
        const setbackLedge = new THREE.Mesh(unitBox, steelTrimMat);
        setbackLedge.scale.set(b.w + 0.9, 0.9, b.d + 0.9);
        setbackLedge.position.y = topY;

        const upperTier = new THREE.Mesh(unitBox, mat);
        upperTier.scale.set(topW, setbackH, topD);
        upperTier.position.y = topY + setbackH * 0.5;
        upperTier.castShadow = !isSoftwareGl && b.h < 90;
        bGroup.add(setbackLedge, upperTier);
        topY += setbackH;
      }

      // 3. Detailed Rooftop Parapet Crown + Mechanical Penthouse + HVAC Units + Telecom Spire!
      const parapet = new THREE.Mesh(unitBox, steelTrimMat);
      parapet.scale.set(topW + 0.7, 1.15, topD + 0.7);
      parapet.position.y = topY + 0.4;
      const penthouse = new THREE.Mesh(unitBox, roofCapMat);
      penthouse.scale.set(topW * 0.58, Math.min(4.4, b.h * 0.08), topD * 0.58);
      penthouse.position.y = topY + Math.min(2.2, b.h * 0.04);
      const hvac = new THREE.Mesh(unitBox, steelTrimMat);
      hvac.scale.set(topW * 0.24, 1.8, topD * 0.22);
      hvac.position.set(topW * 0.26, topY + 0.9, -topD * 0.22);
      bGroup.add(parapet, penthouse, hvac);

      if (b.h >= 52) {
        const spireH = Math.min(18, b.h * 0.22);
        const spire = new THREE.Mesh(unitCyl, steelTrimMat);
        spire.scale.set(1, spireH, 1);
        spire.position.y = topY + Math.min(4.4, b.h * 0.08) + spireH * 0.5;
        const redLight = new THREE.Mesh(beaconGeo, beaconRedMat);
        redLight.position.y = topY + Math.min(4.4, b.h * 0.08) + spireH + 0.2;
        bGroup.add(spire, redLight);
      }
    } else if (isDeco) {
      // ART-DECO / COASTAL LUXURY HOTEL — Recessed Ground Lobby + Wrap-Around Balconies + Stepped Cornices!
      const lobbyH = Math.min(4.6, b.h * 0.22);
      const base = new THREE.Mesh(unitBox, podiumStoneMat);
      base.scale.set(b.w + 0.6, lobbyH, b.d + 0.6);
      base.position.y = lobbyH * 0.5;
      const storefront = new THREE.Mesh(unitBox, warmLobbyGlassMat);
      storefront.scale.set(b.w + 0.72, lobbyH * 0.58, b.d - 2.2);
      storefront.position.y = lobbyH * 0.44;
      const awning = new THREE.Mesh(unitBox, limestoneLedgeMat);
      awning.scale.set(b.w + 1.8, 0.55, b.d + 1.8);
      awning.position.y = lobbyH + 0.2;
      bGroup.add(base, storefront, awning);

      const upperH = b.h - lobbyH;
      const mainBody = new THREE.Mesh(unitBox, mat);
      mainBody.scale.set(b.w, upperH, b.d);
      mainBody.position.y = lobbyH + upperH * 0.5;
      mainBody.castShadow = !isSoftwareGl;
      mainBody.receiveShadow = true;
      bGroup.add(mainBody);

      // 3D Protruding Floor Cornices + Glass Balcony Railings!
      for (let by = lobbyH + 5.2; by < b.h - 2.2; by += 6.2) {
        const ledge = new THREE.Mesh(unitBox, limestoneLedgeMat);
        ledge.scale.set(b.w + 1.35, 0.36, b.d + 1.35);
        ledge.position.y = by;
        const rail = new THREE.Mesh(unitBox, balconyGlassMat);
        rail.scale.set(b.w + 1.25, 0.95, b.d + 1.25);
        rail.position.y = by + 0.62;
        bGroup.add(ledge, rail);
      }

      // Stepped Art-Deco Rooftop Crown Parapet
      const crown1 = new THREE.Mesh(unitBox, limestoneLedgeMat);
      crown1.scale.set(b.w + 1.2, 1.1, b.d + 1.2);
      crown1.position.y = b.h + 0.4;
      const crown2 = new THREE.Mesh(unitBox, mat);
      crown2.scale.set(b.w * 0.72, 2.8, b.d * 0.72);
      crown2.position.y = b.h + 1.9;
      bGroup.add(crown1, crown2);
    } else {
      // INDUSTRIAL HARBOR WAREHOUSE — Clerestory Skylight Monitor + Loading Bays + Structural Trim!
      const body = new THREE.Mesh(unitBox, mat);
      body.scale.set(b.w, b.h, b.d);
      body.position.y = b.h * 0.5;
      body.castShadow = !isSoftwareGl;
      body.receiveShadow = true;
      const roofMonitor = new THREE.Mesh(unitBox, roofCapMat);
      roofMonitor.scale.set(b.w * 0.55, 2.4, b.d * 0.78);
      roofMonitor.position.y = b.h + 1.2;
      const bayDoor = new THREE.Mesh(unitBox, podiumStoneMat);
      bayDoor.scale.set(b.w + 0.25, Math.min(4.8, b.h * 0.45), b.d * 0.42);
      bayDoor.position.y = Math.min(2.4, b.h * 0.225);
      bGroup.add(body, roofMonitor, bayDoor);
    }

    if (b.district === 'Neon Boulevard' || b.style === 'landmark') {
      const neonMat = new THREE.MeshStandardMaterial({
        color: b.accentHex,
        emissive: b.accentHex,
        emissiveIntensity: 1.75,
        roughness: 0.16,
      });
      const stripW = isSky && b.h >= 38 ? b.w * 0.76 + 0.5 : b.w + 0.5;
      const stripD = isSky && b.h >= 38 ? b.d * 0.76 + 0.5 : b.d + 0.5;
      const strip = new THREE.Mesh(unitBox, neonMat);
      strip.scale.set(stripW, 0.85, stripD);
      strip.position.y = b.h - 0.8;
      bGroup.add(strip);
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

  // Architectural Stone Planter Curbs + Dark Soil Beds around sidewalk palm trees (grounded in concrete!)
  const planterGeo = new THREE.BoxGeometry(2.1, 0.24, 2.1);
  planterGeo.translate(0, 0.12, 0);
  const soilGeo = new THREE.BoxGeometry(1.68, 0.26, 1.68);
  soilGeo.translate(0, 0.13, 0);
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.96 });
  const palmPlanters = new THREE.InstancedMesh(planterGeo, curbMat, palmCount);
  const palmSoils = new THREE.InstancedMesh(soilGeo, soilMat, palmCount);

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

    // Place planter box only for urban flat-sidewalk palms (not beach sand)
    if (gy < 0.2 && p.z < 270 && p.x < 280) {
      dummy.scale.setScalar(1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
    } else {
      dummy.scale.setScalar(0.0001);
      dummy.updateMatrix();
    }
    palmPlanters.setMatrixAt(idx, dummy.matrix);
    palmSoils.setMatrixAt(idx, dummy.matrix);
  });
  palmTrunks.computeBoundingSphere();
  palmCrowns.computeBoundingSphere();
  palmPlanters.computeBoundingSphere();
  palmSoils.computeBoundingSphere();
  group.add(palmTrunks, palmCrowns, palmPlanters, palmSoils);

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

  // 14. Mission Checkpoint Volumetric Light Beacon (soft Fresnel edge falloff!)
  const beaconGroup = new THREE.Group();
  const pillarMat = createVolumetricBeamMaterial(0xfbbf24, 0.26);
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 95, 20, 1, true), pillarMat);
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
    // Wet damp satin sheen asphalt vs dry matte asphalt (applied to both roads and intersections)
    for (const rMat of [roadMatNS, interMat]) {
      rMat.roughnessMap = settings.wetRoad ? textures.asphaltRoughness : null;
      rMat.roughness = 0.92;
      rMat.metalness = settings.wetRoad ? 0.08 : 0.03;
      rMat.clearcoat = settings.wetRoad ? 0.14 : 0.0;
      rMat.envMapIntensity = settings.wetRoad ? 1.05 : 0.48;
      rMat.needsUpdate = true;
    }
  };

  applyTimeOfDay('golden', scene);

  let nsPhase: 'green' | 'amber' | 'red' = 'green';
  let ewPhase: 'green' | 'amber' | 'red' = 'red';

  const updateWater = (elapsed: number) => {
    textures.asphaltBump.offset.x = (elapsed * 0.025) % 1;
    textures.asphaltBump.offset.y = (elapsed * 0.018) % 1;
    waterMesh.position.y = WATER_LEVEL + Math.sin(elapsed * 1.4) * 0.08;
    dustPoints.position.y = Math.sin(elapsed * 0.45) * 0.65;
    dustPoints.rotation.y = elapsed * 0.015;

    // Synchronized 28s Urban Intersection Traffic Signal Cycle
    const cycle = elapsed % 28;
    if (cycle < 11) {
      nsPhase = 'green';
      ewPhase = 'red';
    } else if (cycle < 14) {
      nsPhase = 'amber';
      ewPhase = 'red';
    } else if (cycle < 25) {
      nsPhase = 'red';
      ewPhase = 'green';
    } else {
      nsPhase = 'red';
      ewPhase = 'amber';
    }

    nsGreenMat.emissiveIntensity = nsPhase === 'green' ? 2.8 : 0.07;
    nsAmberMat.emissiveIntensity = nsPhase === 'amber' ? 2.8 : 0.07;
    nsRedMat.emissiveIntensity = nsPhase === 'red' ? 2.8 : 0.07;

    ewGreenMat.emissiveIntensity = ewPhase === 'green' ? 2.8 : 0.07;
    ewAmberMat.emissiveIntensity = ewPhase === 'amber' ? 2.8 : 0.07;
    ewRedMat.emissiveIntensity = ewPhase === 'red' ? 2.8 : 0.07;
  };

  const getTrafficSignalState = () => ({
    nsGo: nsPhase === 'green',
    ewGo: ewPhase === 'green',
    nsPhase,
    ewPhase,
  });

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
    getTrafficSignalState,
  };
}
