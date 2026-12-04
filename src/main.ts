import './style.css';
import * as THREE from 'three';
import { AquariumScene, type LightingPreset } from './scene/AquariumScene';
import { TankMesh } from './scene/TankMesh';
import { Environment } from './scene/Environment';
import { BoidsSystem } from './simulation/BoidsSystem';
import { FishRenderer } from './simulation/FishRenderer';
import { BubbleParticles } from './simulation/BubbleParticles';
import { FoodManager } from './simulation/FoodManager';
import { Predator } from './simulation/Predator';
import { BoidsDebugVisualizer } from './simulation/BoidsDebugVisualizer';
import { CameraManager, type CameraMode } from './camera/CameraManager';
import { ControlPanel } from './ui/ControlPanel';
import { WATER_LEVEL_Y } from './config/constants';

const container = document.getElementById('app');
if (!container) {
  throw new Error('عنصر #app در صفحه پیدا نشد.');
}

const statFps = document.getElementById('stat-fps');
const statCalls = document.getElementById('stat-calls');
const statFish = document.getElementById('stat-fish');
const underwaterVignette = document.getElementById('underwater-vignette');

const aquarium = new AquariumScene(container);
const tank = new TankMesh();
aquarium.scene.add(tank.group);

const environment = new Environment();
aquarium.scene.add(environment.group);

const boidsSystem = new BoidsSystem();
const fishRenderer = new FishRenderer(boidsSystem.boids);
aquarium.scene.add(fishRenderer.mesh);

const debugVisualizer = new BoidsDebugVisualizer();
aquarium.scene.add(debugVisualizer.group);

const bubbles = new BubbleParticles(environment.bubbleEmitters, 220);
aquarium.scene.add(bubbles.points);

const cameraManager = new CameraManager(
  aquarium.camera,
  aquarium.renderer.domElement
);

const foodManager = new FoodManager(
  aquarium.renderer.domElement,
  () => aquarium.camera,
  (x, z) => tank.spawnRipple(x, z)
);
aquarium.scene.add(foodManager.group);

const predator = new Predator();
aquarium.scene.add(predator.mesh);

const dropCenterFood = (): void => {
  foodManager.spawnBurst(new THREE.Vector3(0, WATER_LEVEL_Y - 1.2, 0), 8);
};

let isPaused = false;
let controlPanel!: ControlPanel;

const applyCameraMode = (mode: CameraMode): void => {
  if (mode === 'predator' && !predator.active) {
    predator.setActive(true);
    controlPanel.syncPredator(true);
  }
  cameraManager.setMode(mode);
  if (underwaterVignette) {
    underwaterVignette.classList.toggle(
      'active',
      mode === 'fish' || mode === 'predator'
    );
  }
};

const captureScreenshot = (): void => {
  aquarium.render();
  const dataUrl = aquarium.renderer.domElement.toDataURL('image/png');
  const link = document.createElement('a');
  link.download = `boids-aquarium-${Date.now()}.png`;
  link.href = dataUrl;
  link.click();
};

controlPanel = new ControlPanel({
  onFishCountChange: (count) => boidsSystem.setCount(count),
  onSpeedChange: (speed) => {
    boidsSystem.speedMultiplier = speed;
  },
  onPerceptionChange: (radius) => boidsSystem.setPerceptionRadius(radius),
  onWeightsChange: (w) => {
    boidsSystem.weights.separation = w.separation;
    boidsSystem.weights.alignment = w.alignment;
    boidsSystem.weights.cohesion = w.cohesion;
  },
  onPredatorToggle: (enabled) => {
    predator.setActive(enabled);
    if (!enabled && cameraManager.getMode() === 'predator') {
      applyCameraMode('orbit');
      controlPanel.syncCameraMode('orbit');
    }
  },
  onVortexToggle: (enabled) => {
    boidsSystem.vortexEnabled = enabled;
  },
  onDebugToggle: (enabled) => debugVisualizer.setEnabled(enabled),
  onBloomToggle: (enabled) => aquarium.setBloomEnabled(enabled),
  onPauseToggle: (paused) => {
    isPaused = paused;
  },
  onDropFood: dropCenterFood,
  onCameraModeChange: applyCameraMode,
  onLightingChange: (preset) => aquarium.setLightingPreset(preset),
  onScreenshot: captureScreenshot,
});

const switchCamera = (mode: CameraMode): void => {
  applyCameraMode(mode);
  controlPanel.syncCameraMode(mode);
};

const LIGHTING_ORDER: LightingPreset[] = ['day', 'sunset', 'night'];

window.addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.code === 'Space') {
    e.preventDefault();
    isPaused = !isPaused;
    controlPanel.syncPaused(isPaused);
    return;
  }

  const key = e.key.toLowerCase();
  if (key === '1') switchCamera('orbit');
  else if (key === '2') switchCamera('fixed');
  else if (key === '3') switchCamera('fish');
  else if (key === '4') switchCamera('top');
  else if (key === '5') switchCamera('predator');
  else if (key === 'h') controlPanel.toggleCollapse();
  else if (key === 'p') {
    const next = !predator.active;
    predator.setActive(next);
    controlPanel.syncPredator(next);
    if (!next && cameraManager.getMode() === 'predator') {
      switchCamera('orbit');
    }
  } else if (key === 'v') {
    boidsSystem.vortexEnabled = !boidsSystem.vortexEnabled;
    controlPanel.syncVortex(boidsSystem.vortexEnabled);
  } else if (key === 'd') {
    const next = !debugVisualizer.isEnabled();
    debugVisualizer.setEnabled(next);
    controlPanel.syncDebug(next);
  } else if (key === 'f') {
    dropCenterFood();
  } else if (key === 'l') {
    const idx = LIGHTING_ORDER.indexOf(aquarium.getLightingPreset());
    const next = LIGHTING_ORDER[(idx + 1) % LIGHTING_ORDER.length];
    aquarium.setLightingPreset(next);
    controlPanel.syncLighting(next);
  }
});

const clock = new THREE.Clock();
let elapsedTime = 0;
let fpsFrames = 0;
let fpsAccum = 0;

function animate(): void {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);

  aquarium.update(delta);

  if (!isPaused) {
    elapsedTime += delta;
    tank.update(
      delta,
      elapsedTime,
      aquarium.currentCausticsTint,
      aquarium.currentShaftIntensity
    );
    environment.update(elapsedTime, delta, aquarium.currentNightFactor);

    const foodPositions = foodManager.getActivePositions();
    const predatorPos = predator.getPosition();

    boidsSystem.update(delta, foodPositions, predatorPos, environment.rockObstacles);
    fishRenderer.update(
      boidsSystem.boids,
      boidsSystem.activeCount,
      elapsedTime,
      aquarium.currentNightFactor
    );
    foodManager.update(delta, elapsedTime, boidsSystem.boids, boidsSystem.activeCount);
    predator.update(
      delta,
      elapsedTime,
      boidsSystem.boids,
      boidsSystem.activeCount,
      environment.rockObstacles
    );
    bubbles.update(delta, elapsedTime);
  } else {
    // در حالت توقف هم تغییر تعداد ماهی یا شعاع دید زنده نمایش داده شود
    fishRenderer.update(
      boidsSystem.boids,
      boidsSystem.activeCount,
      elapsedTime,
      aquarium.currentNightFactor
    );
  }

  debugVisualizer.update(boidsSystem.boids, boidsSystem.getPerceptionRadius());

  cameraManager.update(
    delta,
    boidsSystem.boids,
    predator.getPosition(),
    predator.getVelocity()
  );
  aquarium.render();

  fpsFrames++;
  fpsAccum += delta;
  if (fpsAccum >= 0.4) {
    const fps = Math.round(fpsFrames / fpsAccum);
    const drawCalls = aquarium.renderer.info.render.calls;
    if (statFps) statFps.textContent = String(fps);
    if (statCalls) statCalls.textContent = String(drawCalls);
    if (statFish) statFish.textContent = String(boidsSystem.activeCount);
    fpsFrames = 0;
    fpsAccum = 0;
  }
}

animate();