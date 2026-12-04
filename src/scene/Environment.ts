import * as THREE from 'three';
import { FLOOR_BASE_Y, TANK_HALF, WATER_LEVEL_Y } from '../config/constants';
import { getSandHeight } from './TankMesh';

export interface RockObstacle {
  center: THREE.Vector3;
  radius: number;
}

const SEAWEED_PALETTE = [0x1e8f5a, 0x28a86b, 0x16785c, 0x3db876];
const CORAL_PALETTE = [0xff5e7e, 0x9b5de5, 0x00d4c8, 0xff8c42];

const PLANKTON_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  varying float vTwinkle;

  void main() {
    vTwinkle = 0.55 + 0.45 * sin(uTime * 1.8 + aPhase);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * (220.0 / max(-mvPosition.z, 1.0)), 1.5, 8.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const PLANKTON_FRAG = /* glsl */ `
  uniform float uNightFactor;
  varying float vTwinkle;

  void main() {
    float r = length(gl_PointCoord - vec2(0.5));
    if (r > 0.5) discard;
    float soft = smoothstep(0.5, 0.05, r);
    vec3 dayColor = vec3(0.72, 0.92, 0.98);
    vec3 nightColor = vec3(0.35, 1.0, 0.92);
    vec3 col = mix(dayColor, nightColor, uNightFactor);
    float alpha = soft * vTwinkle * mix(0.28, 0.72, uNightFactor);
    gl_FragColor = vec4(col, alpha);
  }
`;

function createRockGeometry(radius: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(radius, 1);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      1.0 +
      0.22 * Math.sin(x * 2.4 + seed) * Math.cos(y * 2.1 - seed) +
      0.14 * Math.sin(z * 3.1 + seed * 1.7);
    pos.setXYZ(i, x * n, y * n * 0.72, z * n);
  }

  geo.computeVertexNormals();
  return geo;
}

function createSeaweedBladeGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(0.32, 1.0, 1, 10);
  geo.translate(0, 0.5, 0);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const x = pos.getX(i);
    const taper = 1.0 - Math.pow(y, 1.6) * 0.88;
    const curl = Math.sin(y * Math.PI) * 0.08;
    pos.setX(i, x * taper + curl);
  }

  geo.computeVertexNormals();
  return geo;
}

export class Environment {
  public readonly group = new THREE.Group();
  public readonly bubbleEmitters: THREE.Vector3[] = [];
  public readonly rockObstacles: RockObstacle[] = [];

  private readonly timeUniform = { value: 0 };
  private readonly nightUniform = { value: 0 };
  private readonly coralMaterials: THREE.MeshStandardMaterial[] = [];

  // ذرات معلق پلانکتون (Marine Snow)
  private readonly planktonCount = 260;
  private readonly planktonPositions: Float32Array;
  private readonly planktonSpeeds: Float32Array;
  private planktonGeo!: THREE.BufferGeometry;

  constructor() {
    this.planktonPositions = new Float32Array(this.planktonCount * 3);
    this.planktonSpeeds = new Float32Array(this.planktonCount * 3);

    this.buildRocks();
    this.buildAirStones();
    this.buildCorals();
    this.buildSeaweed();
    this.buildPlankton();
  }

  private buildRocks(): void {
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x5c666e,
      roughness: 0.9,
      metalness: 0.05,
      flatShading: true,
    });

    const rockConfigs: Array<{ x: number; z: number; r: number; seed: number; tint: number }> = [
      { x: -7.5, z: -3.2, r: 2.1, seed: 1.1, tint: 0x546068 },
      { x: -5.4, z: -4.1, r: 1.35, seed: 2.4, tint: 0x626b70 },
      { x: -8.6, z: -1.6, r: 1.1, seed: 3.7, tint: 0x4b5861 },
      { x: 6.8, z: -2.8, r: 2.3, seed: 4.5, tint: 0x59636b },
      { x: 8.8, z: -1.4, r: 1.25, seed: 5.9, tint: 0x4e5963 },
      { x: 5.1, z: -4.2, r: 1.05, seed: 6.3, tint: 0x676f75 },
      { x: -0.8, z: -4.8, r: 1.65, seed: 7.2, tint: 0x566066 },
      { x: 1.1, z: -4.3, r: 1.0, seed: 8.8, tint: 0x626a70 },
      { x: -3.2, z: 3.6, r: 0.95, seed: 9.4, tint: 0x5b646b },
      { x: 4.2, z: 3.8, r: 1.15, seed: 10.6, tint: 0x525d66 },
    ];

    for (const cfg of rockConfigs) {
      const geo = createRockGeometry(cfg.r, cfg.seed);
      const mat = rockMat.clone();
      mat.color.setHex(cfg.tint);
      const rock = new THREE.Mesh(geo, mat);

      const sandY = getSandHeight(cfg.x, cfg.z);
      rock.position.set(cfg.x, sandY + cfg.r * 0.35, cfg.z);
      rock.rotation.y = cfg.seed * 1.3;
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.group.add(rock);

      this.rockObstacles.push({
        center: rock.position.clone(),
        radius: cfg.r * 1.05,
      });
    }
  }

  private buildAirStones(): void {
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x2f3b44,
      roughness: 0.95,
      metalness: 0.1,
    });

    const locations: Array<[number, number]> = [
      [-6.2, -2.1],
      [0.4, -3.5],
      [6.4, -1.6],
    ];

    const geo = new THREE.CylinderGeometry(0.45, 0.55, 0.28, 12);

    for (const [x, z] of locations) {
      const y = getSandHeight(x, z);
      const stone = new THREE.Mesh(geo, stoneMat);
      stone.position.set(x, y + 0.1, z);
      stone.receiveShadow = true;
      this.group.add(stone);

      this.bubbleEmitters.push(new THREE.Vector3(x, y + 0.26, z));
    }
  }

  /** مرجان‌های شاخه‌ای با درخشش زیست‌تاب در حالت شب */
  private buildCorals(): void {
    const coralSpots: Array<{ x: number; z: number; colorIdx: number; scale: number }> = [
      { x: -6.8, z: -1.6, colorIdx: 0, scale: 1.05 },
      { x: -4.4, z: -3.2, colorIdx: 1, scale: 0.85 },
      { x: 5.4, z: -1.9, colorIdx: 2, scale: 1.1 },
      { x: 7.7, z: -0.6, colorIdx: 3, scale: 0.9 },
      { x: -1.9, z: -3.7, colorIdx: 2, scale: 0.8 },
      { x: 2.4, z: -3.6, colorIdx: 0, scale: 0.95 },
      { x: -3.8, z: 3.1, colorIdx: 1, scale: 0.75 },
      { x: 3.4, z: 3.3, colorIdx: 3, scale: 0.82 },
    ];

    const branchGeo = new THREE.CylinderGeometry(0.05, 0.12, 1.0, 6);
    branchGeo.translate(0, 0.5, 0);

    for (const spot of coralSpots) {
      const hex = CORAL_PALETTE[spot.colorIdx % CORAL_PALETTE.length];
      const mat = new THREE.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 0.08,
        roughness: 0.65,
        metalness: 0.05,
        flatShading: true,
      });
      this.coralMaterials.push(mat);

      const cluster = new THREE.Group();
      const baseY = getSandHeight(spot.x, spot.z) - 0.05;
      cluster.position.set(spot.x, baseY, spot.z);

      const branchCount = 7;
      for (let b = 0; b < branchCount; b++) {
        const branch = new THREE.Mesh(branchGeo, mat);
        const angle = (b / branchCount) * Math.PI * 2 + spot.x;
        const tilt = THREE.MathUtils.randFloat(0.22, 0.58);
        const h = THREE.MathUtils.randFloat(0.75, 1.55) * spot.scale;

        branch.rotation.set(Math.cos(angle) * tilt, angle, Math.sin(angle) * tilt);
        branch.scale.set(spot.scale, h, spot.scale);
        branch.castShadow = true;
        branch.receiveShadow = true;
        cluster.add(branch);

        // شاخک فرعی روی هر شاخه
        const sub = new THREE.Mesh(branchGeo, mat);
        sub.position.set(0, 0.55, 0);
        sub.rotation.set(0.45, 0.8, 0.35);
        sub.scale.set(0.65, 0.55, 0.65);
        branch.add(sub);
      }

      this.group.add(cluster);
    }
  }

  private buildSeaweed(): void {
    const clusterCenters: Array<{ x: number; z: number; blades: number }> = [
      { x: -8.2, z: -4.4, blades: 14 },
      { x: -6.0, z: -5.2, blades: 12 },
      { x: -9.3, z: 1.8, blades: 10 },
      { x: -1.8, z: -5.5, blades: 12 },
      { x: 2.3, z: -5.3, blades: 11 },
      { x: 7.8, z: -4.3, blades: 15 },
      { x: 9.2, z: 1.4, blades: 10 },
      { x: 5.4, z: 4.5, blades: 8 },
    ];

    const totalBlades = clusterCenters.reduce((acc, c) => acc + c.blades, 0);
    const bladeGeo = createSeaweedBladeGeometry();
    const phases = new Float32Array(totalBlades);

    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.65,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });

    bladeMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.timeUniform;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
         attribute float aPhase;
         uniform float uTime;`
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float sway = transformed.y * transformed.y;
         transformed.x += sin(uTime * 1.8 + aPhase + transformed.y * 2.5) * 0.26 * sway;
         transformed.z += cos(uTime * 1.3 + aPhase + transformed.y * 2.0) * 0.16 * sway;`
      );
    };

    const instancedSeaweed = new THREE.InstancedMesh(
      bladeGeo,
      bladeMat,
      totalBlades
    );
    instancedSeaweed.castShadow = true;
    instancedSeaweed.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let idx = 0;

    for (const cluster of clusterCenters) {
      for (let i = 0; i < cluster.blades; i++) {
        const angle = Math.random() * Math.PI * 2;
        const radius = Math.random() * 1.35;
        const x = cluster.x + Math.cos(angle) * radius;
        const z = cluster.z + Math.sin(angle) * radius;
        const y = getSandHeight(x, z) - 0.05;

        const heightScale = THREE.MathUtils.randFloat(2.2, 5.2);
        const widthScale = THREE.MathUtils.randFloat(0.75, 1.3);

        dummy.position.set(x, y, z);
        dummy.rotation.set(
          THREE.MathUtils.randFloatSpread(0.18),
          Math.random() * Math.PI * 2,
          THREE.MathUtils.randFloatSpread(0.18)
        );
        dummy.scale.set(widthScale, heightScale, 1);
        dummy.updateMatrix();

        instancedSeaweed.setMatrixAt(idx, dummy.matrix);
        phases[idx] = Math.random() * Math.PI * 2;

        const hex = SEAWEED_PALETTE[idx % SEAWEED_PALETTE.length];
        color.setHex(hex).offsetHSL(
          THREE.MathUtils.randFloatSpread(0.03),
          THREE.MathUtils.randFloatSpread(0.08),
          THREE.MathUtils.randFloatSpread(0.06)
        );
        instancedSeaweed.setColorAt(idx, color);
        idx++;
      }
    }

    bladeGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
    instancedSeaweed.instanceMatrix.needsUpdate = true;
    if (instancedSeaweed.instanceColor) {
      instancedSeaweed.instanceColor.needsUpdate = true;
    }

    this.group.add(instancedSeaweed);
  }

  /** ذرات معلق پلانکتون (Marine Snow) در کل حجم آب */
  private buildPlankton(): void {
    const sizes = new Float32Array(this.planktonCount);
    const phases = new Float32Array(this.planktonCount);

    for (let i = 0; i < this.planktonCount; i++) {
      const i3 = i * 3;
      this.planktonPositions[i3] = THREE.MathUtils.randFloat(-TANK_HALF.x + 0.6, TANK_HALF.x - 0.6);
      this.planktonPositions[i3 + 1] = THREE.MathUtils.randFloat(FLOOR_BASE_Y + 0.8, WATER_LEVEL_Y - 0.4);
      this.planktonPositions[i3 + 2] = THREE.MathUtils.randFloat(-TANK_HALF.z + 0.6, TANK_HALF.z - 0.6);

      this.planktonSpeeds[i3] = THREE.MathUtils.randFloatSpread(0.22);
      this.planktonSpeeds[i3 + 1] = THREE.MathUtils.randFloat(-0.08, 0.1);
      this.planktonSpeeds[i3 + 2] = THREE.MathUtils.randFloatSpread(0.22);

      sizes[i] = THREE.MathUtils.randFloat(0.2, 0.55);
      phases[i] = Math.random() * Math.PI * 2;
    }

    this.planktonGeo = new THREE.BufferGeometry();
    this.planktonGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.planktonPositions, 3)
    );
    this.planktonGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    this.planktonGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const planktonMat = new THREE.ShaderMaterial({
      vertexShader: PLANKTON_VERT,
      fragmentShader: PLANKTON_FRAG,
      uniforms: {
        uTime: this.timeUniform,
        uNightFactor: this.nightUniform,
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const points = new THREE.Points(this.planktonGeo, planktonMat);
    points.renderOrder = 4;
    this.group.add(points);
  }

  public update(elapsedTime: number, delta: number, nightFactor: number): void {
    this.timeUniform.value = elapsedTime;
    this.nightUniform.value = nightFactor;

    // افزایش درخشش زیست‌تاب مرجان‌ها در حالت شب
    const coralEmissive = 0.08 + nightFactor * 1.25;
    for (let i = 0; i < this.coralMaterials.length; i++) {
      this.coralMaterials[i].emissiveIntensity = coralEmissive;
    }

    // حرکت شناور آرام پلانکتون‌ها در آب
    const maxX = TANK_HALF.x - 0.5;
    const maxZ = TANK_HALF.z - 0.5;
    const minY = FLOOR_BASE_Y + 0.7;
    const maxY = WATER_LEVEL_Y - 0.35;

    for (let i = 0; i < this.planktonCount; i++) {
      const i3 = i * 3;
      let x = this.planktonPositions[i3] + this.planktonSpeeds[i3] * delta;
      let y = this.planktonPositions[i3 + 1] + this.planktonSpeeds[i3 + 1] * delta;
      let z = this.planktonPositions[i3 + 2] + this.planktonSpeeds[i3 + 2] * delta;

      if (x > maxX) x = -maxX;
      else if (x < -maxX) x = maxX;
      if (y > maxY) y = minY;
      else if (y < minY) y = maxY;
      if (z > maxZ) z = -maxZ;
      else if (z < -maxZ) z = maxZ;

      this.planktonPositions[i3] = x;
      this.planktonPositions[i3 + 1] = y;
      this.planktonPositions[i3 + 2] = z;
    }
    (this.planktonGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }
}