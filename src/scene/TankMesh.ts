import * as THREE from 'three';
import {
  COLORS,
  FLOOR_BASE_Y,
  TANK_HALF,
  TANK_SIZE,
  WATER_LEVEL_Y,
} from '../config/constants';

export function getSandHeight(x: number, z: number): number {
  const wave1 = Math.sin(x * 0.28) * Math.cos(z * 0.32) * 0.38;
  const wave2 = Math.sin(x * 0.65 + z * 0.45) * 0.14;
  return FLOOR_BASE_Y + 0.35 + wave1 + wave2;
}

const CAUSTICS_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CAUSTICS_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uTint;
  uniform float uIntensity;
  varying vec2 vUv;

  float causticPattern(vec2 uv, float t) {
    vec2 p = uv * 9.0;
    float c1 = sin(p.x * 1.4 + t * 1.1 + sin(p.y * 1.6 - t * 0.8));
    float c2 = cos(p.y * 1.7 - t * 0.9 + cos(p.x * 1.3 + t * 1.2));
    float c3 = sin((p.x + p.y) * 1.1 - t * 0.7);
    float v = (c1 + c2 + c3) / 3.0;
    return pow(clamp(1.0 - abs(v), 0.0, 1.0), 5.0);
  }

  void main() {
    float c = causticPattern(vUv, uTime) + 0.5 * causticPattern(vUv * 1.35 + 0.2, -uTime * 0.8);
    vec2 edge = smoothstep(0.0, 0.08, vUv) * smoothstep(1.0, 0.92, vUv);
    float alpha = clamp(c * 0.44 * uIntensity * edge.x * edge.y, 0.0, 0.6);
    gl_FragColor = vec4(uTint, alpha);
  }
`;

const WATER_SURFACE_VERT = /* glsl */ `
  uniform float uTime;
  varying float vWave;

  void main() {
    vec3 pos = position;
    float w1 = sin(pos.x * 0.65 + uTime * 1.6) * 0.10;
    float w2 = cos(pos.y * 0.85 - uTime * 1.3) * 0.08;
    pos.z += w1 + w2;
    vWave = w1 + w2;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const WATER_SURFACE_FRAG = /* glsl */ `
  uniform vec3 uTint;
  varying float vWave;

  void main() {
    vec3 deepColor = uTint * 0.35;
    vec3 crestColor = mix(uTint, vec3(1.0), 0.35);
    float highlight = smoothstep(-0.14, 0.16, vWave);
    vec3 color = mix(deepColor, crestColor, highlight * 0.72);
    gl_FragColor = vec4(color, 0.34);
  }
`;

const LIGHT_SHAFT_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const LIGHT_SHAFT_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOffset;
  uniform vec3 uTint;
  uniform float uIntensity;
  varying vec2 vUv;

  void main() {
    float horiz = sin(vUv.x * 3.14159265);
    float vert = pow(vUv.y, 1.4) * smoothstep(0.0, 0.25, vUv.y);
    float shimmer = 0.75 + 0.25 * sin(uTime * 1.2 + uOffset + vUv.x * 6.0);
    float alpha = horiz * vert * shimmer * 0.11 * uIntensity;
    gl_FragColor = vec4(uTint, alpha);
  }
`;

interface WaterRipple {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
}

export class TankMesh {
  public readonly group: THREE.Group;
  private readonly timeUniforms: Array<{ value: number }> = [];
  private readonly tintUniforms: Array<{ value: THREE.Color }> = [];
  private readonly intensityUniforms: Array<{ value: number }> = [];

  private readonly rippleGeo: THREE.RingGeometry;
  private readonly ripples: WaterRipple[] = [];

  constructor() {
    this.group = new THREE.Group();
    this.rippleGeo = new THREE.RingGeometry(0.18, 0.3, 32);
    this.rippleGeo.rotateX(-Math.PI / 2);

    this.buildFrame();
    this.buildSandAndCaustics();
    this.buildWaterSurface();
    this.buildLightShafts();
    this.buildGlassWalls();
  }

  /** تولید حلقه موج دایره‌ای روی سطح آب هنگام ریختن غذا */
  public spawnRipple(x: number, z: number): void {
    const cx = THREE.MathUtils.clamp(x, -TANK_HALF.x + 1.0, TANK_HALF.x - 1.0);
    const cz = THREE.MathUtils.clamp(z, -TANK_HALF.z + 1.0, TANK_HALF.z - 1.0);

    for (let ring = 0; ring < 2; ring++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xb8f3ff,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.rippleGeo, mat);
      mesh.position.set(cx, WATER_LEVEL_Y + 0.06, cz);
      mesh.renderOrder = 6;
      this.group.add(mesh);

      this.ripples.push({
        mesh,
        material: mat,
        age: -ring * 0.18, // حلقه دوم با تاخیر جزئی ظاهر می‌شود
        maxAge: 1.35,
      });
    }
  }

  private buildFrame(): void {
    const frameMat = new THREE.MeshStandardMaterial({
      color: COLORS.frame,
      roughness: 0.45,
      metalness: 0.6,
    });

    const t = 0.18;
    const { width, height, depth } = TANK_SIZE;

    const pillarGeo = new THREE.BoxGeometry(t, height + t, t);
    const corners: Array<[number, number]> = [
      [-TANK_HALF.x, -TANK_HALF.z],
      [TANK_HALF.x, -TANK_HALF.z],
      [-TANK_HALF.x, TANK_HALF.z],
      [TANK_HALF.x, TANK_HALF.z],
    ];
    for (const [cx, cz] of corners) {
      const pillar = new THREE.Mesh(pillarGeo, frameMat);
      pillar.position.set(cx, 0, cz);
      this.group.add(pillar);
    }

    const horizXGeo = new THREE.BoxGeometry(width + t, t, t);
    const horizZGeo = new THREE.BoxGeometry(t, t, depth + t);
    for (const y of [-TANK_HALF.y, TANK_HALF.y]) {
      for (const z of [-TANK_HALF.z, TANK_HALF.z]) {
        const bar = new THREE.Mesh(horizXGeo, frameMat);
        bar.position.set(0, y, z);
        this.group.add(bar);
      }
      for (const x of [-TANK_HALF.x, TANK_HALF.x]) {
        const bar = new THREE.Mesh(horizZGeo, frameMat);
        bar.position.set(x, y, 0);
        this.group.add(bar);
      }
    }

    const baseGeo = new THREE.BoxGeometry(width, 0.2, depth);
    const base = new THREE.Mesh(baseGeo, frameMat);
    base.position.set(0, -TANK_HALF.y - 0.05, 0);
    this.group.add(base);
  }

  private buildSandAndCaustics(): void {
    const sandGeo = new THREE.PlaneGeometry(
      TANK_SIZE.width - 0.16,
      TANK_SIZE.depth - 0.16,
      48,
      32
    );
    sandGeo.rotateX(-Math.PI / 2);

    const pos = sandGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, getSandHeight(x, z));
    }
    sandGeo.computeVertexNormals();

    const sandMat = new THREE.MeshStandardMaterial({
      color: COLORS.sand,
      roughness: 0.92,
      metalness: 0.02,
    });
    const sandMesh = new THREE.Mesh(sandGeo, sandMat);
    sandMesh.receiveShadow = true;
    this.group.add(sandMesh);

    const uTime = { value: 0 };
    const uTint = { value: new THREE.Color(0x8cebff) };
    const uIntensity = { value: 1.0 };
    this.timeUniforms.push(uTime);
    this.tintUniforms.push(uTint);
    this.intensityUniforms.push(uIntensity);

    const causticsGeo = sandGeo.clone();
    const causticsMat = new THREE.ShaderMaterial({
      vertexShader: CAUSTICS_VERT,
      fragmentShader: CAUSTICS_FRAG,
      uniforms: { uTime, uTint, uIntensity },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const causticsMesh = new THREE.Mesh(causticsGeo, causticsMat);
    causticsMesh.position.y = 0.03;
    causticsMesh.renderOrder = 1;
    this.group.add(causticsMesh);
  }

  private buildWaterSurface(): void {
    const uTime = { value: 0 };
    const uTint = { value: new THREE.Color(0x8cebff) };
    this.timeUniforms.push(uTime);
    this.tintUniforms.push(uTint);

    const surfaceGeo = new THREE.PlaneGeometry(
      TANK_SIZE.width - 0.16,
      TANK_SIZE.depth - 0.16,
      40,
      28
    );
    const surfaceMat = new THREE.ShaderMaterial({
      vertexShader: WATER_SURFACE_VERT,
      fragmentShader: WATER_SURFACE_FRAG,
      uniforms: { uTime, uTint },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const surfaceMesh = new THREE.Mesh(surfaceGeo, surfaceMat);
    surfaceMesh.rotation.x = -Math.PI / 2;
    surfaceMesh.position.y = WATER_LEVEL_Y;
    surfaceMesh.renderOrder = 2;
    this.group.add(surfaceMesh);
  }

  private buildLightShafts(): void {
    const configs = [
      { x: -5.5, z: -2.0, width: 4.5, rotY: 0.25, offset: 0.0 },
      { x: 0.5, z: 1.0, width: 5.5, rotY: -0.2, offset: 2.1 },
      { x: 5.8, z: -1.5, width: 4.0, rotY: 0.35, offset: 4.3 },
    ];

    for (const cfg of configs) {
      const uTime = { value: 0 };
      const uTint = { value: new THREE.Color(0x8cebff) };
      const uIntensity = { value: 1.0 };
      this.timeUniforms.push(uTime);
      this.tintUniforms.push(uTint);
      this.intensityUniforms.push(uIntensity);

      const shaftGeo = new THREE.PlaneGeometry(cfg.width, TANK_SIZE.height - 1.2);
      const shaftMat = new THREE.ShaderMaterial({
        vertexShader: LIGHT_SHAFT_VERT,
        fragmentShader: LIGHT_SHAFT_FRAG,
        uniforms: {
          uTime,
          uTint,
          uIntensity,
          uOffset: { value: cfg.offset },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });

      const shaft = new THREE.Mesh(shaftGeo, shaftMat);
      shaft.position.set(cfg.x, 0.2, cfg.z);
      shaft.rotation.set(0, cfg.rotY, -0.14);
      shaft.renderOrder = 3;
      this.group.add(shaft);
    }
  }

  private buildGlassWalls(): void {
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: COLORS.glass,
      transparent: true,
      opacity: 0.13,
      roughness: 0.08,
      metalness: 0.05,
      reflectivity: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const { width, height, depth } = TANK_SIZE;
    const walls: Array<{
      geo: THREE.PlaneGeometry;
      pos: [number, number, number];
      rotY: number;
    }> = [
      { geo: new THREE.PlaneGeometry(width, height), pos: [0, 0, TANK_HALF.z], rotY: 0 },
      { geo: new THREE.PlaneGeometry(width, height), pos: [0, 0, -TANK_HALF.z], rotY: Math.PI },
      { geo: new THREE.PlaneGeometry(depth, height), pos: [TANK_HALF.x, 0, 0], rotY: Math.PI / 2 },
      { geo: new THREE.PlaneGeometry(depth, height), pos: [-TANK_HALF.x, 0, 0], rotY: -Math.PI / 2 },
    ];

    for (const w of walls) {
      const panel = new THREE.Mesh(w.geo, glassMat);
      panel.position.set(...w.pos);
      panel.rotation.y = w.rotY;
      panel.renderOrder = 10;
      this.group.add(panel);
    }
  }

  public update(
    delta: number,
    elapsedTime: number,
    lightTint: THREE.Color,
    shaftIntensity: number
  ): void {
    for (const u of this.timeUniforms) {
      u.value = elapsedTime;
    }
    for (const u of this.tintUniforms) {
      u.value.copy(lightTint);
    }
    for (const u of this.intensityUniforms) {
      u.value = shaftIntensity;
    }

    // به‌روزرسانی و محو کردن حلقه‌های موج روی سطح آب
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.age += delta;
      if (r.age < 0) {
        r.mesh.visible = false;
        continue;
      }
      r.mesh.visible = true;
      const p = r.age / r.maxAge;
      if (p >= 1) {
        this.group.remove(r.mesh);
        r.material.dispose();
        this.ripples.splice(i, 1);
        continue;
      }
      const scale = 1.0 + p * 8.5;
      r.mesh.scale.setScalar(scale);
      r.material.opacity = (1.0 - p) * (1.0 - p) * 0.72;
      r.material.color.copy(lightTint);
    }
  }
}