import * as THREE from 'three';
import {
  BOIDS_CONFIG,
  FLOOR_BASE_Y,
  TANK_HALF,
  WATER_LEVEL_Y,
} from '../config/constants';
import type { RockObstacle } from '../scene/Environment';
import { SpatialHashGrid } from './SpatialHashGrid';

export interface Boid {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  acceleration: THREE.Vector3;
  scale: number;
  phase: number;
  species: number;
}

export class BoidsSystem {
  public readonly boids: Boid[] = [];
  public activeCount: number = BOIDS_CONFIG.defaultCount;
  public speedMultiplier: number = 1.0;
  public vortexEnabled = false;

  private perceptionRadius: number = BOIDS_CONFIG.perceptionRadius;
  private grid: SpatialHashGrid;

  public readonly weights = {
    separation: BOIDS_CONFIG.weights.separation as number,
    alignment: BOIDS_CONFIG.weights.alignment as number,
    cohesion: BOIDS_CONFIG.weights.cohesion as number,
  };

  private readonly neighborIndices: number[] = [];

  private readonly sepSteer = new THREE.Vector3();
  private readonly aliSteer = new THREE.Vector3();
  private readonly cohSteer = new THREE.Vector3();
  private readonly boundSteer = new THREE.Vector3();
  private readonly obsSteer = new THREE.Vector3();
  private readonly diff = new THREE.Vector3();
  private readonly tempVec = new THREE.Vector3();

  constructor() {
    this.grid = new SpatialHashGrid(this.perceptionRadius);

    const margin = BOIDS_CONFIG.boundaryMargin;
    const minY = FLOOR_BASE_Y + 1.5;
    const maxY = WATER_LEVEL_Y - 1.0;

    for (let i = 0; i < BOIDS_CONFIG.maxCount; i++) {
      const species = i % BOIDS_CONFIG.speciesCount;
      const position = new THREE.Vector3(
        THREE.MathUtils.randFloat(-TANK_HALF.x + margin, TANK_HALF.x - margin),
        THREE.MathUtils.randFloat(minY, maxY),
        THREE.MathUtils.randFloat(-TANK_HALF.z + margin, TANK_HALF.z - margin)
      );

      const velocity = new THREE.Vector3(
        THREE.MathUtils.randFloatSpread(2),
        THREE.MathUtils.randFloatSpread(0.6),
        THREE.MathUtils.randFloatSpread(2)
      )
        .normalize()
        .multiplyScalar(
          THREE.MathUtils.randFloat(BOIDS_CONFIG.minSpeed, BOIDS_CONFIG.maxSpeed)
        );

      this.boids.push({
        position,
        velocity,
        acceleration: new THREE.Vector3(),
        scale:
          species === 1
            ? THREE.MathUtils.randFloat(0.68, 0.92)
            : THREE.MathUtils.randFloat(0.82, 1.22),
        phase: Math.random() * Math.PI * 2,
        species,
      });
    }
  }

  public setCount(count: number): void {
    this.activeCount = THREE.MathUtils.clamp(
      Math.round(count),
      1,
      BOIDS_CONFIG.maxCount
    );
  }

  public getPerceptionRadius(): number {
    return this.perceptionRadius;
  }

  public setPerceptionRadius(radius: number): void {
    const clamped = THREE.MathUtils.clamp(radius, 1.5, 5.5);
    if (Math.abs(clamped - this.perceptionRadius) < 0.01) return;
    this.perceptionRadius = clamped;
    this.grid = new SpatialHashGrid(this.perceptionRadius);
  }

  public update(
    delta: number,
    foodPositions: readonly THREE.Vector3[] = [],
    predatorPos: THREE.Vector3 | null = null,
    obstacles: readonly RockObstacle[] = []
  ): void {
    const count = this.activeCount;
    const percSq = this.perceptionRadius * this.perceptionRadius;
    const sepSq = BOIDS_CONFIG.separationRadius * BOIDS_CONFIG.separationRadius;
    const maxSpeed = BOIDS_CONFIG.maxSpeed * this.speedMultiplier;
    const minSpeed = BOIDS_CONFIG.minSpeed * this.speedMultiplier;
    const maxForce = BOIDS_CONFIG.maxForce * Math.max(0.7, this.speedMultiplier);

    this.grid.clear();
    for (let i = 0; i < count; i++) {
      this.grid.insert(i, this.boids[i].position);
    }

    for (let i = 0; i < count; i++) {
      const boid = this.boids[i];
      boid.acceleration.set(0, 0, 0);

      this.sepSteer.set(0, 0, 0);
      this.aliSteer.set(0, 0, 0);
      this.cohSteer.set(0, 0, 0);

      let sepCount = 0;
      let flockWeightSum = 0;

      this.grid.queryNeighbors(boid.position, this.neighborIndices);
      for (let k = 0; k < this.neighborIndices.length; k++) {
        const j = this.neighborIndices[k];
        if (i === j) continue;

        const other = this.boids[j];
        this.diff.subVectors(boid.position, other.position);
        const distSq = this.diff.lengthSq();

        if (distSq > 0 && distSq < percSq) {
          const w = other.species === boid.species ? 1.0 : 0.22;
          this.aliSteer.addScaledVector(other.velocity, w);
          this.cohSteer.addScaledVector(other.position, w);
          flockWeightSum += w;

          if (distSq < sepSq) {
            this.sepSteer.addScaledVector(this.diff, 1 / distSq);
            sepCount++;
          }
        }
      }

      if (sepCount > 0) {
        this.sepSteer
          .divideScalar(sepCount)
          .setLength(maxSpeed)
          .sub(boid.velocity)
          .clampLength(0, maxForce);
        boid.acceleration.addScaledVector(this.sepSteer, this.weights.separation);
      }

      if (flockWeightSum > 0) {
        this.aliSteer
          .divideScalar(flockWeightSum)
          .setLength(maxSpeed)
          .sub(boid.velocity)
          .clampLength(0, maxForce);
        boid.acceleration.addScaledVector(this.aliSteer, this.weights.alignment);

        this.cohSteer
          .divideScalar(flockWeightSum)
          .sub(boid.position)
          .setLength(maxSpeed)
          .sub(boid.velocity)
          .clampLength(0, maxForce);
        boid.acceleration.addScaledVector(this.cohSteer, this.weights.cohesion);
      }

      if (this.vortexEnabled) {
        this.computeVortexForce(boid.position, this.tempVec);
        boid.acceleration.add(this.tempVec);
      }

      this.computeBoundaryForce(boid.position, this.boundSteer);
      boid.acceleration.addScaledVector(
        this.boundSteer,
        BOIDS_CONFIG.weights.boundary
      );

      if (obstacles.length > 0) {
        this.computeObstacleForce(boid.position, obstacles, this.obsSteer);
        boid.acceleration.addScaledVector(
          this.obsSteer,
          BOIDS_CONFIG.weights.obstacle
        );
      }

      if (foodPositions.length > 0) {
        let nearestDistSq = 9.5 * 9.5;
        let nearestFood: THREE.Vector3 | null = null;
        for (const f of foodPositions) {
          const dSq = boid.position.distanceToSquared(f);
          if (dSq < nearestDistSq) {
            nearestDistSq = dSq;
            nearestFood = f;
          }
        }
        if (nearestFood) {
          this.tempVec
            .subVectors(nearestFood, boid.position)
            .setLength(maxSpeed * 1.25)
            .sub(boid.velocity)
            .clampLength(0, maxForce * 1.5);
          boid.acceleration.addScaledVector(
            this.tempVec,
            BOIDS_CONFIG.weights.food
          );
        }
      }

      if (predatorPos) {
        this.diff.subVectors(boid.position, predatorPos);
        const distSq = this.diff.lengthSq();
        if (distSq > 0.001 && distSq < 6.8 * 6.8) {
          this.diff
            .normalize()
            .multiplyScalar(maxSpeed * 1.7)
            .sub(boid.velocity)
            .clampLength(0, maxForce * 2.5);
          boid.acceleration.addScaledVector(
            this.diff,
            BOIDS_CONFIG.weights.predator
          );
        }
      }

      boid.velocity.addScaledVector(boid.acceleration, delta);
      const speed = boid.velocity.length();
      if (speed > maxSpeed) {
        boid.velocity.multiplyScalar(maxSpeed / speed);
      } else if (speed < minSpeed && speed > 0.0001) {
        boid.velocity.multiplyScalar(minSpeed / speed);
      }

      boid.position.addScaledVector(boid.velocity, delta);

      boid.position.x = THREE.MathUtils.clamp(
        boid.position.x,
        -TANK_HALF.x + 0.5,
        TANK_HALF.x - 0.5
      );
      boid.position.y = THREE.MathUtils.clamp(
        boid.position.y,
        FLOOR_BASE_Y + 0.9,
        WATER_LEVEL_Y - 0.55
      );
      boid.position.z = THREE.MathUtils.clamp(
        boid.position.z,
        -TANK_HALF.z + 0.5,
        TANK_HALF.z - 0.5
      );
    }
  }

  private computeVortexForce(pos: THREE.Vector3, out: THREE.Vector3): void {
    const r = Math.hypot(pos.x, pos.z);
    if (r < 0.01) {
      out.set(4, 0, 0);
      return;
    }
    const targetRadius = 5.2;
    const tangentX = -pos.z / r;
    const tangentZ = pos.x / r;
    const radialPull = (targetRadius - r) * 0.9;

    out.set(
      tangentX * 8.5 + (pos.x / r) * radialPull,
      (0.4 - pos.y) * 0.85,
      tangentZ * 8.5 + (pos.z / r) * radialPull
    );
  }

  private computeBoundaryForce(pos: THREE.Vector3, out: THREE.Vector3): void {
    out.set(0, 0, 0);
    const m = BOIDS_CONFIG.boundaryMargin;
    const minY = FLOOR_BASE_Y + 1.35;
    const maxY = WATER_LEVEL_Y - 0.8;

    if (pos.x < -TANK_HALF.x + m) out.x += (-TANK_HALF.x + m - pos.x) / m;
    else if (pos.x > TANK_HALF.x - m) out.x -= (pos.x - (TANK_HALF.x - m)) / m;

    if (pos.y < minY + m * 0.7) out.y += (minY + m * 0.7 - pos.y) / (m * 0.7);
    else if (pos.y > maxY - m * 0.6) out.y -= (pos.y - (maxY - m * 0.6)) / (m * 0.6);

    if (pos.z < -TANK_HALF.z + m) out.z += (-TANK_HALF.z + m - pos.z) / m;
    else if (pos.z > TANK_HALF.z - m) out.z -= (pos.z - (TANK_HALF.z - m)) / m;

    out.multiplyScalar(4.0);
  }

  private computeObstacleForce(
    pos: THREE.Vector3,
    obstacles: readonly RockObstacle[],
    out: THREE.Vector3
  ): void {
    out.set(0, 0, 0);
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      const safeRadius = obs.radius + 1.25;
      this.tempVec.subVectors(pos, obs.center);
      const distSq = this.tempVec.lengthSq();
      if (distSq > 0.0001 && distSq < safeRadius * safeRadius) {
        const dist = Math.sqrt(distSq);
        const strength = (safeRadius - dist) / safeRadius;
        out.addScaledVector(this.tempVec.divideScalar(dist), strength * 5.0);
      }
    }
  }
}