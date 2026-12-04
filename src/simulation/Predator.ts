import * as THREE from 'three';
import { FLOOR_BASE_Y, TANK_HALF, WATER_LEVEL_Y } from '../config/constants';
import type { RockObstacle } from '../scene/Environment';
import type { Boid } from './BoidsSystem';

function createPredatorGeometry(): THREE.BufferGeometry {
  const vertices: number[] = [];
  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number]
  ): void => {
    vertices.push(...a, ...b, ...c);
  };

  const nose: [number, number, number] = [0, -0.02, 1.35];
  const top: [number, number, number] = [0, 0.36, 0.2];
  const bottom: [number, number, number] = [0, -0.28, 0.25];
  const right: [number, number, number] = [0.34, 0, 0.22];
  const left: [number, number, number] = [-0.34, 0, 0.22];
  const tailBase: [number, number, number] = [0, 0.02, -1.25];

  pushTri(nose, right, top);
  pushTri(nose, top, left);
  pushTri(nose, left, bottom);
  pushTri(nose, bottom, right);

  pushTri(tailBase, top, right);
  pushTri(tailBase, left, top);
  pushTri(tailBase, bottom, left);
  pushTri(tailBase, right, bottom);

  pushTri([0, 0.34, 0.32], [0, 0.92, -0.24], [0, 0.2, -0.45]);
  pushTri([0.28, -0.08, 0.35], [0.95, -0.22, -0.15], [0.18, -0.12, -0.22]);
  pushTri([-0.28, -0.08, 0.35], [-0.18, -0.12, -0.22], [-0.95, -0.22, -0.15]);
  pushTri(tailBase, [0, 0.65, -1.92], [0, 0.02, -1.55]);
  pushTri(tailBase, [0, 0.02, -1.55], [0, -0.42, -1.78]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.computeVertexNormals();
  return geo;
}

export class Predator {
  public readonly mesh: THREE.Mesh;
  public active = false;

  private readonly position = new THREE.Vector3(0, 1.5, 0);
  private readonly velocity = new THREE.Vector3(3.2, 0, 1.5);
  private readonly steer = new THREE.Vector3();
  private readonly tempVec = new THREE.Vector3();
  private readonly lookTarget = new THREE.Vector3();
  private readonly timeUniform = { value: 0 };

  constructor() {
    const geo = createPredatorGeometry();
    const mat = new THREE.MeshStandardMaterial({
      color: 0x3a4e63,
      emissive: 0x1a0808,
      emissiveIntensity: 0.25,
      roughness: 0.38,
      metalness: 0.25,
      flatShading: true,
      side: THREE.DoubleSide,
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.timeUniform;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;`
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float tail = smoothstep(0.25, -1.9, transformed.z);
         transformed.x += sin(uTime * 7.5 - transformed.z * 2.4) * 0.28 * tail;`
      );
    };

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.castShadow = true;
    this.mesh.visible = false;
  }

  public setActive(enabled: boolean): void {
    this.active = enabled;
    this.mesh.visible = enabled;
    if (enabled) {
      this.position.set(0, 1.4, 0);
      this.velocity.set(3.4, 0.2, 1.8);
    }
  }

  public getPosition(): THREE.Vector3 | null {
    return this.active ? this.position : null;
  }

  public getVelocity(): THREE.Vector3 | null {
    return this.active ? this.velocity : null;
  }

  public update(
    delta: number,
    elapsedTime: number,
    boids: readonly Boid[],
    activeFishCount: number,
    obstacles: readonly RockObstacle[] = []
  ): void {
    if (!this.active) return;
    this.timeUniform.value = elapsedTime;

    const maxSpeed = 4.6;
    const maxForce = 4.2;

    let nearestDistSq = Infinity;
    let targetBoid: Boid | null = null;
    for (let i = 0; i < activeFishCount; i++) {
      const dSq = this.position.distanceToSquared(boids[i].position);
      if (dSq < nearestDistSq) {
        nearestDistSq = dSq;
        targetBoid = boids[i];
      }
    }

    this.steer.set(0, 0, 0);
    if (targetBoid) {
      this.steer
        .subVectors(targetBoid.position, this.position)
        .setLength(maxSpeed)
        .sub(this.velocity)
        .clampLength(0, maxForce);
    }

    // اجتناب شکارچی از صخره‌ها
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      const safeR = obs.radius + 2.0;
      this.tempVec.subVectors(this.position, obs.center);
      const dSq = this.tempVec.lengthSq();
      if (dSq > 0.001 && dSq < safeR * safeR) {
        const d = Math.sqrt(dSq);
        this.steer.addScaledVector(
          this.tempVec.divideScalar(d),
          ((safeR - d) / safeR) * 14
        );
      }
    }

    const m = 2.8;
    const minY = FLOOR_BASE_Y + 2.0;
    const maxY = WATER_LEVEL_Y - 1.3;

    if (this.position.x < -TANK_HALF.x + m) this.steer.x += 10;
    else if (this.position.x > TANK_HALF.x - m) this.steer.x -= 10;

    if (this.position.y < minY + 1.2) this.steer.y += 8;
    else if (this.position.y > maxY - 1.0) this.steer.y -= 8;

    if (this.position.z < -TANK_HALF.z + m) this.steer.z += 10;
    else if (this.position.z > TANK_HALF.z - m) this.steer.z -= 10;

    this.velocity.addScaledVector(this.steer, delta);
    const speed = this.velocity.length();
    if (speed > maxSpeed) {
      this.velocity.multiplyScalar(maxSpeed / speed);
    } else if (speed < 2.2 && speed > 0.001) {
      this.velocity.multiplyScalar(2.2 / speed);
    }

    this.position.addScaledVector(this.velocity, delta);
    this.position.x = THREE.MathUtils.clamp(this.position.x, -TANK_HALF.x + 1.4, TANK_HALF.x - 1.4);
    this.position.y = THREE.MathUtils.clamp(this.position.y, FLOOR_BASE_Y + 1.6, WATER_LEVEL_Y - 1.0);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -TANK_HALF.z + 1.4, TANK_HALF.z - 1.4);

    this.mesh.position.copy(this.position);
    this.lookTarget.copy(this.position).add(this.velocity);
    this.mesh.lookAt(this.lookTarget);
  }
}