import * as THREE from 'three';
import { FLOOR_BASE_Y, WATER_LEVEL_Y } from '../config/constants';

const BUBBLE_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  varying float vAlpha;

  void main() {
    vAlpha = aAlpha;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    // مقیاس‌پذیری پرسپکتیو: حباب‌های نزدیک‌تر به دوربین بزرگ‌تر دیده می‌شوند
    gl_PointSize = clamp(aSize * (300.0 / max(-mvPosition.z, 1.0)), 2.5, 24.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const BUBBLE_FRAG = /* glsl */ `
  varying float vAlpha;

  void main() {
    vec2 c = gl_PointCoord - vec2(0.5);
    float r = length(c);
    if (r > 0.5) discard;

    // شبیه‌سازی لبه شیشه‌ای (Fresnel Rim) و نقطه بازتاب نور خورشید
    float rim = smoothstep(0.18, 0.48, r);
    float spec = smoothstep(0.16, 0.02, length(c - vec2(-0.15, -0.15)));
    vec3 color = mix(vec3(0.68, 0.93, 1.0), vec3(1.0), spec * 0.85);
    float alpha = (rim * 0.54 + spec * 0.72 + 0.08) * vAlpha;
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.85));
  }
`;

interface BubbleState {
  originX: number;
  originY: number;
  originZ: number;
  y: number;
  speed: number;
  wobblePhase: number;
  wobbleAmp: number;
  baseSize: number;
}

export class BubbleParticles {
  public readonly points: THREE.Points;
  private readonly count: number;
  private readonly emitters: readonly THREE.Vector3[];
  private readonly states: BubbleState[] = [];
  private readonly positions: Float32Array;
  private readonly sizes: Float32Array;
  private readonly alphas: Float32Array;
  private readonly geometry: THREE.BufferGeometry;

  constructor(emitters: readonly THREE.Vector3[], count = 220) {
    this.count = count;
    this.emitters =
      emitters.length > 0 ? emitters : [new THREE.Vector3(0, FLOOR_BASE_Y + 0.4, 0)];

    this.positions = new Float32Array(count * 3);
    this.sizes = new Float32Array(count);
    this.alphas = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const state = this.createBubbleState(true);
      this.states.push(state);
      this.writeParticleAttributes(i, state, 0);
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(this.positions, 3)
    );
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    this.geometry.setAttribute(
      'aAlpha',
      new THREE.BufferAttribute(this.alphas, 1)
    );

    const material = new THREE.ShaderMaterial({
      vertexShader: BUBBLE_VERT,
      fragmentShader: BUBBLE_FRAG,
      transparent: true,
      depthWrite: false,
    });

    this.points = new THREE.Points(this.geometry, material);
    // رندر بعد از اشیای مات و قبل از دیواره‌های شیشه‌ای (renderOrder = 10)
    this.points.renderOrder = 5;
  }

  private createBubbleState(randomInitialHeight: boolean): BubbleState {
    const emitter =
      this.emitters[Math.floor(Math.random() * this.emitters.length)];
    const spread = 0.42;
    const originX = emitter.x + THREE.MathUtils.randFloatSpread(spread);
    const originY = emitter.y;
    const originZ = emitter.z + THREE.MathUtils.randFloatSpread(spread);

    const y = randomInitialHeight
      ? THREE.MathUtils.randFloat(originY, WATER_LEVEL_Y - 0.15)
      : originY;

    return {
      originX,
      originY,
      originZ,
      y,
      speed: THREE.MathUtils.randFloat(1.3, 2.7),
      wobblePhase: Math.random() * Math.PI * 2,
      wobbleAmp: THREE.MathUtils.randFloat(0.12, 0.38),
      baseSize: THREE.MathUtils.randFloat(0.32, 0.9),
    };
  }

  private writeParticleAttributes(
    i: number,
    b: BubbleState,
    elapsedTime: number
  ): void {
    const progress = THREE.MathUtils.clamp(
      (b.y - b.originY) / Math.max(WATER_LEVEL_Y - b.originY, 0.1),
      0,
      1
    );

    const wobbleX = Math.sin(elapsedTime * 2.4 + b.wobblePhase + b.y * 0.8) * b.wobbleAmp * (0.4 + progress);
    const wobbleZ = Math.cos(elapsedTime * 1.9 + b.wobblePhase + b.y * 0.7) * b.wobbleAmp * (0.4 + progress);

    const i3 = i * 3;
    this.positions[i3] = b.originX + wobbleX;
    this.positions[i3 + 1] = b.y;
    this.positions[i3 + 2] = b.originZ + wobbleZ;

    // انبساط جزئی حباب با کاهش فشار آب هنگام بالا آمدن
    this.sizes[i] = b.baseSize * (1.0 + progress * 0.35);

    // محو شدن نرم در ابتدا و هنگام ترکیدن در سطح آب
    const fadeIn = THREE.MathUtils.smoothstep(progress, 0.0, 0.08);
    const fadeOut = 1.0 - THREE.MathUtils.smoothstep(progress, 0.88, 1.0);
    this.alphas[i] = fadeIn * fadeOut;
  }

  public update(delta: number, elapsedTime: number): void {
    for (let i = 0; i < this.count; i++) {
      const b = this.states[i];
      b.y += b.speed * delta;

      if (b.y >= WATER_LEVEL_Y - 0.1) {
        const respawned = this.createBubbleState(false);
        this.states[i] = respawned;
        this.writeParticleAttributes(i, respawned, elapsedTime);
      } else {
        this.writeParticleAttributes(i, b, elapsedTime);
      }
    }

    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
  }
}