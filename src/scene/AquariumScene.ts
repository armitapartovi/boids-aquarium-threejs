import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { COLORS, TANK_SIZE } from '../config/constants';

export type LightingPreset = 'day' | 'sunset' | 'night';

interface PresetValues {
  bg: THREE.Color;
  fog: THREE.Color;
  sunColor: THREE.Color;
  sunIntensity: number;
  sunPos: THREE.Vector3;
  hemiTop: THREE.Color;
  hemiBottom: THREE.Color;
  hemiIntensity: number;
  fillColor: THREE.Color;
  fillIntensity: number;
  causticsTint: THREE.Color;
  shaftIntensity: number;
  nightFactor: number;
  bloomStrength: number;
  bloomThreshold: number;
}

const LIGHTING_PRESETS: Record<LightingPreset, PresetValues> = {
  day: {
    bg: new THREE.Color(COLORS.background),
    fog: new THREE.Color(COLORS.fog),
    sunColor: new THREE.Color(0xdff6ff),
    sunIntensity: 2.1,
    sunPos: new THREE.Vector3(6, 22, 5),
    hemiTop: new THREE.Color(0x7fd4f5),
    hemiBottom: new THREE.Color(0x2c4a52),
    hemiIntensity: 0.85,
    fillColor: new THREE.Color(0x4fc3e8),
    fillIntensity: 0.65,
    causticsTint: new THREE.Color(0x8cebff),
    shaftIntensity: 1.0,
    nightFactor: 0.0,
    bloomStrength: 0.26,
    bloomThreshold: 0.78,
  },
  sunset: {
    bg: new THREE.Color(0x131326),
    fog: new THREE.Color(0x1a1a33),
    sunColor: new THREE.Color(0xffa963),
    sunIntensity: 1.9,
    sunPos: new THREE.Vector3(19, 12, 7),
    hemiTop: new THREE.Color(0xff9f68),
    hemiBottom: new THREE.Color(0x2a2540),
    hemiIntensity: 0.72,
    fillColor: new THREE.Color(0x7b63c9),
    fillIntensity: 0.55,
    causticsTint: new THREE.Color(0xffc380),
    shaftIntensity: 0.85,
    nightFactor: 0.25,
    bloomStrength: 0.38,
    bloomThreshold: 0.72,
  },
  night: {
    bg: new THREE.Color(0x020712),
    fog: new THREE.Color(0x030b1a),
    sunColor: new THREE.Color(0x5288d4),
    sunIntensity: 0.65,
    sunPos: new THREE.Vector3(-8, 19, -5),
    hemiTop: new THREE.Color(0x1b3c6e),
    hemiBottom: new THREE.Color(0x091324),
    hemiIntensity: 0.4,
    fillColor: new THREE.Color(0x1ca3d9),
    fillIntensity: 0.35,
    causticsTint: new THREE.Color(0x3ba8ff),
    shaftIntensity: 0.35,
    nightFactor: 1.0,
    bloomStrength: 0.85,
    bloomThreshold: 0.5,
  },
};

export class AquariumScene {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly sunLight: THREE.DirectionalLight;

  private readonly hemiLight: THREE.HemisphereLight;
  private readonly fillLight: THREE.PointLight;
  private readonly fog: THREE.FogExp2;
  private readonly bgColor: THREE.Color;

  // پایپلاین Post-Processing (RenderPass -> UnrealBloomPass -> OutputPass)
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  public bloomEnabled = true;

  private currentPreset: LightingPreset = 'day';
  public readonly currentCausticsTint = new THREE.Color(0x8cebff);
  public currentShaftIntensity = 1.0;
  public currentNightFactor = 0.0;

  constructor(container: HTMLElement) {
    this.scene = new THREE.Scene();
    this.bgColor = new THREE.Color(COLORS.background);
    this.scene.background = this.bgColor;
    this.fog = new THREE.FogExp2(COLORS.fog, 0.011);
    this.scene.fog = this.fog;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 200);
    this.camera.position.set(0, 6.5, 30);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // غیرفعال کردن autoReset تا کل Draw Callهای فریم (شامل Post-Processing) دقیق شمرده شوند
    this.renderer.info.autoReset = false;
    container.appendChild(this.renderer.domElement);

    this.hemiLight = new THREE.HemisphereLight(
      COLORS.ambientTop,
      COLORS.ambientBottom,
      0.85
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(COLORS.sunlight, 2.1);
    this.sunLight.position.set(6, 22, 5);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 48;

    const shadowBound = Math.max(TANK_SIZE.width, TANK_SIZE.depth) * 0.72;
    this.sunLight.shadow.camera.left = -shadowBound;
    this.sunLight.shadow.camera.right = shadowBound;
    this.sunLight.shadow.camera.top = shadowBound;
    this.sunLight.shadow.camera.bottom = -shadowBound;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    this.fillLight = new THREE.PointLight(0x4fc3e8, 0.65, 55);
    this.fillLight.position.set(-10, 4, 14);
    this.scene.add(this.fillLight);

    // راه‌اندازی EffectComposer برای درخشش سینمایی (Bloom)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.26,
      0.55,
      0.78
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    window.addEventListener('resize', this.handleResize);
  }

  public getLightingPreset(): LightingPreset {
    return this.currentPreset;
  }

  public setLightingPreset(preset: LightingPreset): void {
    this.currentPreset = preset;
  }

  public setBloomEnabled(enabled: boolean): void {
    this.bloomEnabled = enabled;
  }

  public update(delta: number): void {
    const target = LIGHTING_PRESETS[this.currentPreset];
    const t = 1 - Math.exp(-3.2 * delta);

    this.bgColor.lerp(target.bg, t);
    this.fog.color.lerp(target.fog, t);
    this.sunLight.color.lerp(target.sunColor, t);
    this.sunLight.intensity = THREE.MathUtils.lerp(
      this.sunLight.intensity,
      target.sunIntensity,
      t
    );
    this.sunLight.position.lerp(target.sunPos, t);

    this.hemiLight.color.lerp(target.hemiTop, t);
    this.hemiLight.groundColor.lerp(target.hemiBottom, t);
    this.hemiLight.intensity = THREE.MathUtils.lerp(
      this.hemiLight.intensity,
      target.hemiIntensity,
      t
    );

    this.fillLight.color.lerp(target.fillColor, t);
    this.fillLight.intensity = THREE.MathUtils.lerp(
      this.fillLight.intensity,
      target.fillIntensity,
      t
    );

    this.currentCausticsTint.lerp(target.causticsTint, t);
    this.currentShaftIntensity = THREE.MathUtils.lerp(
      this.currentShaftIntensity,
      target.shaftIntensity,
      t
    );
    this.currentNightFactor = THREE.MathUtils.lerp(
      this.currentNightFactor,
      target.nightFactor,
      t
    );

    // تنظیم پویا شدت و آستانه Bloom متناسب با روز یا شب زیست‌تاب
    this.bloomPass.strength = THREE.MathUtils.lerp(
      this.bloomPass.strength,
      target.bloomStrength,
      t
    );
    this.bloomPass.threshold = THREE.MathUtils.lerp(
      this.bloomPass.threshold,
      target.bloomThreshold,
      t
    );
  }

  private readonly handleResize = (): void => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);
  };

  public render(): void {
    this.renderer.info.reset();
    if (this.bloomEnabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public dispose(): void {
    window.removeEventListener('resize', this.handleResize);
    this.composer.dispose();
    this.renderer.dispose();
  }
}