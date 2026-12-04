import { BOIDS_CONFIG } from '../config/constants';
import type { CameraMode } from '../camera/CameraManager';
import type { LightingPreset } from '../scene/AquariumScene';

export interface SimulationState {
  fishCount: number;
  swimSpeed: number;
  perceptionRadius: number;
  separation: number;
  alignment: number;
  cohesion: number;
  predator: boolean;
  vortex: boolean;
  debugVectors: boolean;
  bloom: boolean;
  paused: boolean;
  cameraMode: CameraMode;
  lighting: LightingPreset;
}

export interface ControlCallbacks {
  onFishCountChange: (count: number) => void;
  onSpeedChange: (speed: number) => void;
  onPerceptionChange: (radius: number) => void;
  onWeightsChange: (weights: {
    separation: number;
    alignment: number;
    cohesion: number;
  }) => void;
  onPredatorToggle: (enabled: boolean) => void;
  onVortexToggle: (enabled: boolean) => void;
  onDebugToggle: (enabled: boolean) => void;
  onBloomToggle: (enabled: boolean) => void;
  onPauseToggle: (paused: boolean) => void;
  onDropFood: () => void;
  onCameraModeChange: (mode: CameraMode) => void;
  onLightingChange: (preset: LightingPreset) => void;
  onScreenshot: () => void;
}

interface SliderBinding {
  input: HTMLInputElement;
  valueEl: HTMLSpanElement;
  format: (v: number) => string;
}

export class ControlPanel {
  private readonly panel: HTMLDivElement;
  private readonly toggleBtn: HTMLButtonElement;
  private readonly callbacks: ControlCallbacks;

  private readonly sliders = new Map<string, SliderBinding>();
  private readonly cameraBtns = new Map<CameraMode, HTMLButtonElement>();
  private readonly lightingBtns = new Map<LightingPreset, HTMLButtonElement>();

  private predatorBtn!: HTMLButtonElement;
  private vortexBtn!: HTMLButtonElement;
  private debugBtn!: HTMLButtonElement;
  private bloomBtn!: HTMLButtonElement;
  private pauseBtn!: HTMLButtonElement;

  private collapsed = false;

  public readonly state: SimulationState = {
    fishCount: BOIDS_CONFIG.defaultCount,
    swimSpeed: 1.0,
    perceptionRadius: BOIDS_CONFIG.perceptionRadius,
    separation: BOIDS_CONFIG.weights.separation,
    alignment: BOIDS_CONFIG.weights.alignment,
    cohesion: BOIDS_CONFIG.weights.cohesion,
    predator: false,
    vortex: false,
    debugVectors: false,
    bloom: true,
    paused: false,
    cameraMode: 'orbit',
    lighting: 'day',
  };

  constructor(callbacks: ControlCallbacks) {
    this.callbacks = callbacks;

    this.toggleBtn = document.createElement('button');
    this.toggleBtn.className = 'panel-toggle-btn';
    this.toggleBtn.textContent = '✕ بستن پنل (H)';
    this.toggleBtn.addEventListener('click', () => this.toggleCollapse());
    document.body.appendChild(this.toggleBtn);

    this.panel = document.createElement('aside');
    this.panel.className = 'aq-panel';
    this.buildUI();
    document.body.appendChild(this.panel);
  }

  public toggleCollapse(): void {
    this.collapsed = !this.collapsed;
    this.panel.classList.toggle('collapsed', this.collapsed);
    this.toggleBtn.textContent = this.collapsed
      ? '☰ تنظیمات آکواریوم (H)'
      : '✕ بستن پنل (H)';
  }

  private buildUI(): void {
    // هدر پنل
    const header = document.createElement('div');
    header.className = 'aq-header';
    header.innerHTML = `
      <div>
        <div class="aq-title">آکواریوم سه‌بعدی Boids</div>
        <div class="aq-subtitle">WebGL2 • Instancing • Spatial Hash</div>
      </div>
    `;
    this.panel.appendChild(header);

    // بخش ۱: پریست‌های آماده دمو
    const presetSec = this.createSection('سناریوهای آماده (Presets)');
    const presetGrid = document.createElement('div');
    presetGrid.className = 'aq-btn-grid';
    const presets: Array<{ label: string; apply: () => void }> = [
      { label: '🐟 متعادل', apply: () => this.applyPreset('balanced') },
      { label: '🌊 گله متراکم', apply: () => this.applyPreset('tight') },
      { label: '⚡ آشوب آزاد', apply: () => this.applyPreset('chaos') },
      { label: '✨ گرداب شب‌تاب', apply: () => this.applyPreset('nightVortex') },
    ];
    for (const p of presets) {
      const btn = document.createElement('button');
      btn.className = 'aq-btn';
      btn.textContent = p.label;
      btn.addEventListener('click', p.apply);
      presetGrid.appendChild(btn);
    }
    presetSec.appendChild(presetGrid);

    // بخش ۲: پارامترهای گله Boids
    const boidsSec = this.createSection('پارامترهای هوش جمعی (Boids)');
    this.addSlider(boidsSec, 'fishCount', 'تعداد ماهی‌ها', 20, BOIDS_CONFIG.maxCount, 10, this.state.fishCount, (v) => `${Math.round(v)}`, (v) => {
      this.state.fishCount = v;
      this.callbacks.onFishCountChange(v);
    });
    this.addSlider(boidsSec, 'swimSpeed', 'سرعت شنا', 0.3, 2.5, 0.05, this.state.swimSpeed, (v) => `${v.toFixed(2)}x`, (v) => {
      this.state.swimSpeed = v;
      this.callbacks.onSpeedChange(v);
    });
    this.addSlider(boidsSec, 'perceptionRadius', 'شعاع دید (Grid)', 1.5, 5.5, 0.1, this.state.perceptionRadius, (v) => v.toFixed(1), (v) => {
      this.state.perceptionRadius = v;
      this.callbacks.onPerceptionChange(v);
    });
    this.addSlider(boidsSec, 'separation', 'جدایی (Separation)', 0, 4, 0.05, this.state.separation, (v) => v.toFixed(2), (v) => {
      this.state.separation = v;
      this.emitWeights();
    });
    this.addSlider(boidsSec, 'alignment', 'هم‌جهتی (Alignment)', 0, 4, 0.05, this.state.alignment, (v) => v.toFixed(2), (v) => {
      this.state.alignment = v;
      this.emitWeights();
    });
    this.addSlider(boidsSec, 'cohesion', 'همبستگی (Cohesion)', 0, 4, 0.05, this.state.cohesion, (v) => v.toFixed(2), (v) => {
      this.state.cohesion = v;
      this.emitWeights();
    });

    // بخش ۳: تعاملات و ابزار دفاع
    const interSec = this.createSection('تعاملات و ابزار جلسه دفاع');
    const interGrid = document.createElement('div');
    interGrid.className = 'aq-btn-grid';

    this.predatorBtn = this.createToggleBtn('🦈 شکارچی (P)', false, true, () => {
      const next = !this.state.predator;
      this.syncPredator(next);
      this.callbacks.onPredatorToggle(next);
    });
    this.vortexBtn = this.createToggleBtn('🌀 گرداب (V)', false, false, () => {
      const next = !this.state.vortex;
      this.syncVortex(next);
      this.callbacks.onVortexToggle(next);
    });
    this.debugBtn = this.createToggleBtn('📐 بردارها (D)', false, false, () => {
      const next = !this.state.debugVectors;
      this.syncDebug(next);
      this.callbacks.onDebugToggle(next);
    });

    const foodBtn = document.createElement('button');
    foodBtn.className = 'aq-btn accent';
    foodBtn.textContent = '🍤 ریختن غذا (F)';
    foodBtn.addEventListener('click', () => this.callbacks.onDropFood());

    interGrid.append(this.predatorBtn, this.vortexBtn, this.debugBtn, foodBtn);
    interSec.appendChild(interGrid);

    // بخش ۴: نورپردازی و پست‌پروسسینگ
    const lightSec = this.createSection('نورپردازی و پست‌پروسسینگ');
    const lightGrid = document.createElement('div');
    lightGrid.className = 'aq-btn-grid cols-3';
    const lightModes: Array<{ id: LightingPreset; label: string }> = [
      { id: 'day', label: '☀️ روز' },
      { id: 'sunset', label: '🌅 غروب' },
      { id: 'night', label: '🌙 شب' },
    ];
    for (const lm of lightModes) {
      const btn = document.createElement('button');
      btn.className = `aq-btn${lm.id === this.state.lighting ? ' active' : ''}`;
      btn.textContent = lm.label;
      btn.addEventListener('click', () => {
        this.syncLighting(lm.id);
        this.callbacks.onLightingChange(lm.id);
      });
      this.lightingBtns.set(lm.id, btn);
      lightGrid.appendChild(btn);
    }
    lightSec.appendChild(lightGrid);

    this.bloomBtn = this.createToggleBtn('✨ درخشش سینمایی (Bloom)', true, false, () => {
      const next = !this.state.bloom;
      this.syncBloom(next);
      this.callbacks.onBloomToggle(next);
    });
    this.bloomBtn.style.marginTop = '8px';
    this.bloomBtn.style.width = '100%';
    lightSec.appendChild(this.bloomBtn);

    // بخش ۵: زاویه دوربین
    const camSec = this.createSection('دوربین (Camera Matrices)');
    const camGrid = document.createElement('div');
    camGrid.className = 'aq-btn-grid';
    const camModes: Array<{ id: CameraMode; label: string }> = [
      { id: 'orbit', label: '🔄 چرخان [1]' },
      { id: 'fixed', label: '📷 ثابت [2]' },
      { id: 'fish', label: '🐠 اول‌شخص [3]' },
      { id: 'top', label: '⬇️ از بالا [4]' },
      { id: 'predator', label: '🦈 شکارچی [5]' },
    ];
    for (const cm of camModes) {
      const btn = document.createElement('button');
      btn.className = `aq-btn${cm.id === this.state.cameraMode ? ' active' : ''}`;
      btn.textContent = cm.label;
      btn.addEventListener('click', () => {
        this.syncCameraMode(cm.id);
        this.callbacks.onCameraModeChange(cm.id);
      });
      this.cameraBtns.set(cm.id, btn);
      camGrid.appendChild(btn);
    }
    camSec.appendChild(camGrid);

    // بخش ۶: کنترل‌های سریع اجرا (Pause / Screenshot / Reset)
    const footerSec = this.createSection('کنترل سریع');
    const footerGrid = document.createElement('div');
    footerGrid.className = 'aq-footer-actions';

    this.pauseBtn = this.createToggleBtn('⏸ توقف', false, false, () => {
      const next = !this.state.paused;
      this.syncPaused(next);
      this.callbacks.onPauseToggle(next);
    });

    const shotBtn = document.createElement('button');
    shotBtn.className = 'aq-btn';
    shotBtn.textContent = '📸 عکس';
    shotBtn.addEventListener('click', () => this.callbacks.onScreenshot());

    const resetBtn = document.createElement('button');
    resetBtn.className = 'aq-btn';
    resetBtn.textContent = '↺ بازنشانی';
    resetBtn.addEventListener('click', () => this.applyPreset('balanced'));

    footerGrid.append(this.pauseBtn, shotBtn, resetBtn);
    footerSec.appendChild(footerGrid);
  }

  private createSection(title: string): HTMLDivElement {
    const sec = document.createElement('div');
    sec.className = 'aq-section';
    const h = document.createElement('div');
    h.className = 'aq-section-title';
    h.textContent = title;
    sec.appendChild(h);
    this.panel.appendChild(sec);
    return sec;
  }

  private createToggleBtn(
    label: string,
    initial: boolean,
    danger: boolean,
    onClick: () => void
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.className = `aq-btn${danger ? ' danger' : ''}${initial ? ' active' : ''}`;
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    return btn;
  }

  private addSlider(
    parent: HTMLElement,
    key: string,
    label: string,
    min: number,
    max: number,
    step: number,
    initial: number,
    format: (v: number) => string,
    onChange: (v: number) => void
  ): void {
    const row = document.createElement('div');
    row.className = 'aq-slider-row';

    const head = document.createElement('div');
    head.className = 'aq-slider-head';
    const lbl = document.createElement('span');
    lbl.textContent = label;
    const valEl = document.createElement('span');
    valEl.className = 'aq-slider-val';
    valEl.textContent = format(initial);
    head.append(lbl, valEl);

    const input = document.createElement('input');
    input.type = 'range';
    input.className = 'aq-range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(initial);

    input.addEventListener('input', () => {
      const num = parseFloat(input.value);
      valEl.textContent = format(num);
      onChange(num);
    });

    row.append(head, input);
    parent.appendChild(row);
    this.sliders.set(key, { input, valueEl: valEl, format });
  }

  private setSliderValue(key: string, value: number): void {
    const binding = this.sliders.get(key);
    if (!binding) return;
    binding.input.value = String(value);
    binding.valueEl.textContent = binding.format(value);
  }

  private emitWeights(): void {
    this.callbacks.onWeightsChange({
      separation: this.state.separation,
      alignment: this.state.alignment,
      cohesion: this.state.cohesion,
    });
  }

  private applyPreset(kind: 'balanced' | 'tight' | 'chaos' | 'nightVortex'): void {
    if (kind === 'balanced') {
      this.updateAll({
        fishCount: BOIDS_CONFIG.defaultCount,
        swimSpeed: 1.0,
        perceptionRadius: BOIDS_CONFIG.perceptionRadius,
        separation: BOIDS_CONFIG.weights.separation,
        alignment: BOIDS_CONFIG.weights.alignment,
        cohesion: BOIDS_CONFIG.weights.cohesion,
        vortex: false,
        lighting: 'day',
        bloom: true,
      });
    } else if (kind === 'tight') {
      this.updateAll({
        fishCount: 550,
        swimSpeed: 1.35,
        perceptionRadius: 3.6,
        separation: 1.35,
        alignment: 2.6,
        cohesion: 2.4,
        vortex: false,
        lighting: 'sunset',
        bloom: true,
      });
    } else if (kind === 'chaos') {
      this.updateAll({
        fishCount: 400,
        swimSpeed: 1.85,
        perceptionRadius: 2.2,
        separation: 3.5,
        alignment: 0.15,
        cohesion: 0.0,
        vortex: false,
        lighting: 'day',
        bloom: true,
      });
    } else if (kind === 'nightVortex') {
      this.updateAll({
        fishCount: 700,
        swimSpeed: 1.4,
        perceptionRadius: 3.2,
        separation: 1.6,
        alignment: 1.9,
        cohesion: 1.4,
        vortex: true,
        lighting: 'night',
        bloom: true,
      });
    }
  }

  private updateAll(partial: Partial<SimulationState>): void {
    if (partial.fishCount !== undefined) {
      this.state.fishCount = partial.fishCount;
      this.setSliderValue('fishCount', partial.fishCount);
      this.callbacks.onFishCountChange(partial.fishCount);
    }
    if (partial.swimSpeed !== undefined) {
      this.state.swimSpeed = partial.swimSpeed;
      this.setSliderValue('swimSpeed', partial.swimSpeed);
      this.callbacks.onSpeedChange(partial.swimSpeed);
    }
    if (partial.perceptionRadius !== undefined) {
      this.state.perceptionRadius = partial.perceptionRadius;
      this.setSliderValue('perceptionRadius', partial.perceptionRadius);
      this.callbacks.onPerceptionChange(partial.perceptionRadius);
    }
    if (partial.separation !== undefined) {
      this.state.separation = partial.separation;
      this.setSliderValue('separation', partial.separation);
    }
    if (partial.alignment !== undefined) {
      this.state.alignment = partial.alignment;
      this.setSliderValue('alignment', partial.alignment);
    }
    if (partial.cohesion !== undefined) {
      this.state.cohesion = partial.cohesion;
      this.setSliderValue('cohesion', partial.cohesion);
    }
    this.emitWeights();

    if (partial.vortex !== undefined) {
      this.syncVortex(partial.vortex);
      this.callbacks.onVortexToggle(partial.vortex);
    }
    if (partial.lighting !== undefined) {
      this.syncLighting(partial.lighting);
      this.callbacks.onLightingChange(partial.lighting);
    }
    if (partial.bloom !== undefined) {
      this.syncBloom(partial.bloom);
      this.callbacks.onBloomToggle(partial.bloom);
    }
  }

  public syncCameraMode(mode: CameraMode): void {
    this.state.cameraMode = mode;
    for (const [id, btn] of this.cameraBtns) {
      btn.classList.toggle('active', id === mode);
    }
  }

  public syncLighting(preset: LightingPreset): void {
    this.state.lighting = preset;
    for (const [id, btn] of this.lightingBtns) {
      btn.classList.toggle('active', id === preset);
    }
  }

  public syncPredator(enabled: boolean): void {
    this.state.predator = enabled;
    this.predatorBtn.classList.toggle('active', enabled);
  }

  public syncVortex(enabled: boolean): void {
    this.state.vortex = enabled;
    this.vortexBtn.classList.toggle('active', enabled);
  }

  public syncDebug(enabled: boolean): void {
    this.state.debugVectors = enabled;
    this.debugBtn.classList.toggle('active', enabled);
  }

  public syncBloom(enabled: boolean): void {
    this.state.bloom = enabled;
    this.bloomBtn.classList.toggle('active', enabled);
  }

  public syncPaused(paused: boolean): void {
    this.state.paused = paused;
    this.pauseBtn.classList.toggle('active', paused);
    this.pauseBtn.textContent = paused ? '▶ ادامه' : '⏸ توقف';
  }

  public dispose(): void {
    this.panel.remove();
    this.toggleBtn.remove();
  }
}