import * as THREE from 'three';
import { BOIDS_CONFIG } from '../config/constants';
import type { Boid } from './BoidsSystem';

export class BoidsDebugVisualizer {
  public readonly group = new THREE.Group();
  private enabled = false;

  private readonly perceptionSphere: THREE.LineSegments;
  private readonly separationSphere: THREE.LineSegments;
  private readonly cellBox: THREE.LineSegments;
  private readonly velocityArrow: THREE.ArrowHelper;
  private readonly accelArrow: THREE.ArrowHelper;

  private readonly tempDir = new THREE.Vector3();

  constructor() {
    this.group.visible = false;

    // کره واحد (شعاع ۱) تا با تغییر زنده Perception Radius بدون ساخت مجدد هندسه مقیاس بگیرد
    const percGeo = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1, 1));
    const percMat = new THREE.LineBasicMaterial({
      color: 0x38e4ff,
      transparent: true,
      opacity: 0.45,
    });
    this.perceptionSphere = new THREE.LineSegments(percGeo, percMat);
    this.perceptionSphere.scale.setScalar(BOIDS_CONFIG.perceptionRadius);
    this.group.add(this.perceptionSphere);

    const sepGeo = new THREE.EdgesGeometry(
      new THREE.IcosahedronGeometry(BOIDS_CONFIG.separationRadius, 1)
    );
    const sepMat = new THREE.LineBasicMaterial({
      color: 0xff5e5e,
      transparent: true,
      opacity: 0.65,
    });
    this.separationSphere = new THREE.LineSegments(sepGeo, sepMat);
    this.group.add(this.separationSphere);

    // مکعب واحد (ابعاد ۱×۱×۱) برای نمایش زنده سلول Spatial Hash Grid
    const cellGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    const cellMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.4,
    });
    this.cellBox = new THREE.LineSegments(cellGeo, cellMat);
    this.cellBox.scale.setScalar(BOIDS_CONFIG.perceptionRadius);
    this.group.add(this.cellBox);

    this.velocityArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(),
      1.8,
      0x3dff8b,
      0.35,
      0.2
    );
    this.accelArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(),
      1.2,
      0xffe047,
      0.3,
      0.18
    );
    this.group.add(this.velocityArrow);
    this.group.add(this.accelArrow);
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.group.visible = enabled;
  }

  public update(boids: readonly Boid[], perceptionRadius: number): void {
    if (!this.enabled || boids.length === 0) return;

    const hero = boids[0];
    this.perceptionSphere.position.copy(hero.position);
    this.perceptionSphere.scale.setScalar(perceptionRadius);
    this.separationSphere.position.copy(hero.position);

    const cx = (Math.floor(hero.position.x / perceptionRadius) + 0.5) * perceptionRadius;
    const cy = (Math.floor(hero.position.y / perceptionRadius) + 0.5) * perceptionRadius;
    const cz = (Math.floor(hero.position.z / perceptionRadius) + 0.5) * perceptionRadius;
    this.cellBox.position.set(cx, cy, cz);
    this.cellBox.scale.setScalar(perceptionRadius);

    this.velocityArrow.position.copy(hero.position);
    const speed = hero.velocity.length();
    if (speed > 0.001) {
      this.tempDir.copy(hero.velocity).divideScalar(speed);
      this.velocityArrow.setDirection(this.tempDir);
      this.velocityArrow.setLength(
        THREE.MathUtils.clamp(speed * 0.45, 0.8, 3.2),
        0.35,
        0.2
      );
    }

    this.accelArrow.position.copy(hero.position);
    const accMag = hero.acceleration.length();
    if (accMag > 0.05) {
      this.accelArrow.visible = true;
      this.tempDir.copy(hero.acceleration).divideScalar(accMag);
      this.accelArrow.setDirection(this.tempDir);
      this.accelArrow.setLength(
        THREE.MathUtils.clamp(accMag * 0.16, 0.5, 2.6),
        0.28,
        0.16
      );
    } else {
      this.accelArrow.visible = false;
    }
  }
}