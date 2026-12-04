import * as THREE from 'three';
import { TANK_HALF, WATER_LEVEL_Y } from '../config/constants';
import { getSandHeight } from '../scene/TankMesh';
import type { Boid } from './BoidsSystem';

interface FoodPellet {
  mesh: THREE.Mesh;
  position: THREE.Vector3;
  velocityY: number;
  driftPhase: number;
  age: number;
}

export class FoodManager {
  public readonly group = new THREE.Group();
  private readonly pellets: FoodPellet[] = [];
  private readonly activePositions: THREE.Vector3[] = [];

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNDC = new THREE.Vector2();
  private readonly tankBox: THREE.Box3;

  private readonly pelletGeo: THREE.SphereGeometry;
  private readonly pelletMat: THREE.MeshStandardMaterial;

  private pointerDownPos = { x: 0, y: 0 };
  private readonly domElement: HTMLElement;
  private readonly getCamera: () => THREE.Camera;
  private readonly onSplash?: (x: number, z: number) => void;

  constructor(
    domElement: HTMLElement,
    getCamera: () => THREE.Camera,
    onSplash?: (x: number, z: number) => void
  ) {
    this.domElement = domElement;
    this.getCamera = getCamera;
    this.onSplash = onSplash;

    this.tankBox = new THREE.Box3(
      new THREE.Vector3(-TANK_HALF.x + 0.6, -TANK_HALF.y + 1.0, -TANK_HALF.z + 0.6),
      new THREE.Vector3(TANK_HALF.x - 0.6, WATER_LEVEL_Y - 0.1, TANK_HALF.z - 0.6)
    );

    this.pelletGeo = new THREE.SphereGeometry(0.14, 8, 8);
    this.pelletMat = new THREE.MeshStandardMaterial({
      color: 0xffc15a,
      emissive: 0xff8c1a,
      emissiveIntensity: 0.65,
      roughness: 0.45,
    });

    this.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.domElement.addEventListener('pointerup', this.onPointerUp);
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (dx * dx + dy * dy > 36) return;

    const rect = this.domElement.getBoundingClientRect();
    this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNDC, this.getCamera());

    const hitPoint = new THREE.Vector3();
    const hit = this.raycaster.ray.intersectBox(this.tankBox, hitPoint);
    if (!hit) return;

    hitPoint.addScaledVector(this.raycaster.ray.direction, 3.0);
    hitPoint.x = THREE.MathUtils.clamp(hitPoint.x, -TANK_HALF.x + 1.2, TANK_HALF.x - 1.2);
    hitPoint.y = THREE.MathUtils.clamp(hitPoint.y, -TANK_HALF.y + 2.5, WATER_LEVEL_Y - 0.4);
    hitPoint.z = THREE.MathUtils.clamp(hitPoint.z, -TANK_HALF.z + 1.2, TANK_HALF.z - 1.2);

    this.spawnBurst(hitPoint, 6);
  };

  public spawnBurst(center: THREE.Vector3, count = 6): void {
    while (this.pellets.length + count > 45) {
      this.removePelletAt(0);
    }

    if (this.onSplash) {
      this.onSplash(center.x, center.z);
    }

    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.pelletGeo, this.pelletMat);
      mesh.castShadow = true;

      const pos = new THREE.Vector3(
        THREE.MathUtils.clamp(
          center.x + THREE.MathUtils.randFloatSpread(1.4),
          -TANK_HALF.x + 1.0,
          TANK_HALF.x - 1.0
        ),
        THREE.MathUtils.clamp(
          center.y + THREE.MathUtils.randFloatSpread(0.6),
          -TANK_HALF.y + 2.0,
          WATER_LEVEL_Y - 0.3
        ),
        THREE.MathUtils.clamp(
          center.z + THREE.MathUtils.randFloatSpread(1.4),
          -TANK_HALF.z + 1.0,
          TANK_HALF.z - 1.0
        )
      );

      mesh.position.copy(pos);
      this.group.add(mesh);

      this.pellets.push({
        mesh,
        position: pos,
        velocityY: THREE.MathUtils.randFloat(-0.65, -0.35),
        driftPhase: Math.random() * Math.PI * 2,
        age: 0,
      });
    }
  }

  public getActivePositions(): readonly THREE.Vector3[] {
    this.activePositions.length = 0;
    for (const p of this.pellets) {
      this.activePositions.push(p.position);
    }
    return this.activePositions;
  }

  public update(
    delta: number,
    elapsedTime: number,
    boids: readonly Boid[],
    activeFishCount: number
  ): void {
    const eatDistSq = 0.85 * 0.85;

    for (let i = this.pellets.length - 1; i >= 0; i--) {
      const p = this.pellets[i];
      p.age += delta;

      const floorY = getSandHeight(p.position.x, p.position.z) + 0.16;
      if (p.position.y > floorY) {
        p.position.y = Math.max(floorY, p.position.y + p.velocityY * delta);
        p.position.x += Math.sin(elapsedTime * 1.8 + p.driftPhase) * 0.15 * delta;
        p.position.z += Math.cos(elapsedTime * 1.5 + p.driftPhase) * 0.15 * delta;
      }

      p.mesh.position.copy(p.position);

      let eaten = false;
      for (let b = 0; b < activeFishCount; b++) {
        if (boids[b].position.distanceToSquared(p.position) < eatDistSq) {
          eaten = true;
          break;
        }
      }

      if (eaten || p.age > 20) {
        this.removePelletAt(i);
      }
    }
  }

  private removePelletAt(index: number): void {
    const [removed] = this.pellets.splice(index, 1);
    if (removed) {
      this.group.remove(removed.mesh);
    }
  }

  public dispose(): void {
    this.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.domElement.removeEventListener('pointerup', this.onPointerUp);
    this.pelletGeo.dispose();
    this.pelletMat.dispose();
  }
}