import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Boid } from '../simulation/BoidsSystem';

export type CameraMode = 'orbit' | 'fixed' | 'fish' | 'top' | 'predator';

const FIXED_POS = new THREE.Vector3(0, 3.2, 29);
const FIXED_TARGET = new THREE.Vector3(0, -0.4, 0);

const TOP_POS = new THREE.Vector3(0, 27, 4.5);
const TOP_TARGET = new THREE.Vector3(0, -1.0, 0);

const ORBIT_DEFAULT_POS = new THREE.Vector3(0, 6.5, 30);
const ORBIT_DEFAULT_TARGET = new THREE.Vector3(0, -0.2, 0);

export class CameraManager {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly controls: OrbitControls;
  private mode: CameraMode = 'orbit';

  private readonly currentLookAt = new THREE.Vector3(0, -0.2, 0);
  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLookAt = new THREE.Vector3();
  private readonly forwardDir = new THREE.Vector3();
  private isTransitioningToOrbit = false;

  constructor(camera: THREE.PerspectiveCamera, domElement: HTMLElement) {
    this.camera = camera;
    this.controls = new OrbitControls(camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 12;
    this.controls.maxDistance = 58;
    this.controls.maxPolarAngle = Math.PI * 0.85;
    this.controls.target.copy(ORBIT_DEFAULT_TARGET);

    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 1.4;

    this.controls.addEventListener('start', () => {
      this.isTransitioningToOrbit = false;
    });
  }

  public getMode(): CameraMode {
    return this.mode;
  }

  public setMode(nextMode: CameraMode): void {
    if (this.mode === nextMode) return;
    const prevMode = this.mode;
    this.mode = nextMode;

    if (nextMode === 'orbit') {
      this.controls.enabled = true;
      if (prevMode === 'fish' || prevMode === 'predator' || prevMode === 'top') {
        this.isTransitioningToOrbit = true;
        this.controls.autoRotate = false;
      } else {
        this.controls.target.copy(this.currentLookAt);
        this.controls.autoRotate = true;
      }
    } else {
      this.controls.enabled = false;
      this.controls.autoRotate = false;
      this.isTransitioningToOrbit = false;
      if (prevMode === 'orbit') {
        this.currentLookAt.copy(this.controls.target);
      }
    }
  }

  public update(
    delta: number,
    boids: readonly Boid[],
    predatorPos: THREE.Vector3 | null = null,
    predatorVel: THREE.Vector3 | null = null
  ): void {
    const targetFov =
      this.mode === 'fish' ? 64 : this.mode === 'predator' ? 58 : 45;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(
        this.camera.fov,
        targetFov,
        1 - Math.exp(-5 * delta)
      );
      this.camera.updateProjectionMatrix();
    }

    const smooth = 1 - Math.exp(-5.5 * delta);

    if (this.mode === 'orbit') {
      if (this.isTransitioningToOrbit) {
        this.camera.position.lerp(ORBIT_DEFAULT_POS, smooth);
        this.controls.target.lerp(ORBIT_DEFAULT_TARGET, smooth);
        if (this.camera.position.distanceTo(ORBIT_DEFAULT_POS) < 0.4) {
          this.isTransitioningToOrbit = false;
          this.controls.autoRotate = true;
        }
      }
      this.controls.update();
      this.currentLookAt.copy(this.controls.target);
      return;
    }

    if (this.mode === 'fixed') {
      this.camera.position.lerp(FIXED_POS, smooth);
      this.currentLookAt.lerp(FIXED_TARGET, smooth);
      this.camera.lookAt(this.currentLookAt);
      return;
    }

    if (this.mode === 'top') {
      this.camera.position.lerp(TOP_POS, smooth);
      this.currentLookAt.lerp(TOP_TARGET, smooth);
      this.camera.lookAt(this.currentLookAt);
      return;
    }

    if (this.mode === 'predator' && predatorPos && predatorVel) {
      this.forwardDir.copy(predatorVel);
      if (this.forwardDir.lengthSq() < 0.0001) {
        this.forwardDir.set(0, 0, 1);
      } else {
        this.forwardDir.normalize();
      }

      // دوربین تعقیب سینمایی پشت و کمی بالاتر از شکارچی
      this.desiredPos
        .copy(predatorPos)
        .addScaledVector(this.forwardDir, -3.8)
        .add(new THREE.Vector3(0, 1.35, 0));

      this.desiredLookAt
        .copy(predatorPos)
        .addScaledVector(this.forwardDir, 5.5);

      const chaseSmooth = 1 - Math.exp(-6.5 * delta);
      this.camera.position.lerp(this.desiredPos, chaseSmooth);
      this.currentLookAt.lerp(this.desiredLookAt, chaseSmooth);
      this.camera.lookAt(this.currentLookAt);
      return;
    }

    // نمای اول‌شخص سوار بر ماهی اول (boids[0])
    const hero = boids[0];
    if (!hero) return;

    this.forwardDir.copy(hero.velocity);
    if (this.forwardDir.lengthSq() < 0.0001) {
      this.forwardDir.set(0, 0, 1);
    } else {
      this.forwardDir.normalize();
    }

    this.desiredPos
      .copy(hero.position)
      .addScaledVector(this.forwardDir, 0.55)
      .add(new THREE.Vector3(0, 0.14, 0));

    this.desiredLookAt
      .copy(hero.position)
      .addScaledVector(this.forwardDir, 6.5);

    const fishSmooth = 1 - Math.exp(-8.0 * delta);
    this.camera.position.lerp(this.desiredPos, fishSmooth);
    this.currentLookAt.lerp(this.desiredLookAt, fishSmooth);
    this.camera.lookAt(this.currentLookAt);
  }

  public dispose(): void {
    this.controls.dispose();
  }
}