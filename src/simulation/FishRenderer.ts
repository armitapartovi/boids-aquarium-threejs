import * as THREE from 'three';
import { BOIDS_CONFIG } from '../config/constants';
import type { Boid } from './BoidsSystem';

const SPECIES_PALETTE = [
  0xff6b2b, // گونه ۰: دلقک‌ماهی نارنجی مرجانی
  0x1ec8ff, // گونه ۱: تترا آبی نئونی
  0xffcf33, // گونه ۲: جراح‌ماهی طلایی
];

/**
 * هندسه سه‌بعدی پرجزئیات ماهی (بدنه دوکی چندبخشی + باله‌های سینه‌ای، پشتی و دم دوشاخه)
 */
function createFishGeometry(): THREE.BufferGeometry {
  const vertices: number[] = [];
  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number]
  ): void => {
    vertices.push(...a, ...b, ...c);
  };

  // حلقه سر و پوزه
  const nose: [number, number, number] = [0, 0, 0.56];
  // حلقه جلویی بدنه
  const fTop: [number, number, number] = [0, 0.21, 0.22];
  const fBot: [number, number, number] = [0, -0.17, 0.22];
  const fRight: [number, number, number] = [0.14, 0, 0.22];
  const fLeft: [number, number, number] = [-0.14, 0, 0.22];
  // حلقه میانی بدنه
  const mTop: [number, number, number] = [0, 0.24, -0.06];
  const mBot: [number, number, number] = [0, -0.19, -0.06];
  const mRight: [number, number, number] = [0.12, 0, -0.06];
  const mLeft: [number, number, number] = [-0.12, 0, -0.06];
  // ساقه دم
  const tailBase: [number, number, number] = [0, 0, -0.48];

  // بخش ۱: پوزه به حلقه جلو
  pushTri(nose, fRight, fTop);
  pushTri(nose, fTop, fLeft);
  pushTri(nose, fLeft, fBot);
  pushTri(nose, fBot, fRight);

  // بخش ۲: حلقه جلو به حلقه میانی
  pushTri(fTop, fRight, mRight);
  pushTri(fTop, mRight, mTop);
  pushTri(fLeft, fTop, mTop);
  pushTri(fLeft, mTop, mLeft);
  pushTri(fBot, fLeft, mLeft);
  pushTri(fBot, mLeft, mBot);
  pushTri(fRight, fBot, mBot);
  pushTri(fRight, mBot, mRight);

  // بخش ۳: حلقه میانی به ساقه دم
  pushTri(tailBase, mTop, mRight);
  pushTri(tailBase, mLeft, mTop);
  pushTri(tailBase, mBot, mLeft);
  pushTri(tailBase, mRight, mBot);

  // دم دوشاخه
  const tailTop: [number, number, number] = [0, 0.26, -0.82];
  const tailMid: [number, number, number] = [0, 0, -0.64];
  const tailBot: [number, number, number] = [0, -0.26, -0.82];
  pushTri(tailBase, tailTop, tailMid);
  pushTri(tailBase, tailMid, tailBot);

  // باله پشتی و باله زیرین
  pushTri([0, 0.22, 0.16], [0, 0.4, -0.18], [0, 0.12, -0.32]);
  pushTri([0, -0.17, -0.02], [0, -0.3, -0.22], [0, -0.08, -0.34]);

  // باله‌های سینه‌ای چپ و راست
  pushTri([0.12, -0.04, 0.18], [0.34, -0.13, -0.04], [0.1, -0.08, -0.06]);
  pushTri([-0.12, -0.04, 0.18], [-0.1, -0.08, -0.06], [-0.34, -0.13, -0.04]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.computeVertexNormals();
  return geo;
}

export class FishRenderer {
  public readonly mesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();
  private readonly lookTarget = new THREE.Vector3();
  private readonly timeUniform = { value: 0 };
  private readonly nightUniform = { value: 0 };

  constructor(boids: readonly Boid[]) {
    const geometry = createFishGeometry();

    const phases = new Float32Array(BOIDS_CONFIG.maxCount);
    for (let i = 0; i < BOIDS_CONFIG.maxCount; i++) {
      phases[i] = boids[i].phase;
    }
    geometry.setAttribute(
      'aPhase',
      new THREE.InstancedBufferAttribute(phases, 1)
    );

    const material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.3,
      metalness: 0.16,
      flatShading: true,
      side: THREE.DoubleSide,
    });

    // نوسان دم در Vertex Shader + نوارهای گرمسیری و زیست‌تابی شبانه در Fragment Shader
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.timeUniform;
      shader.uniforms.uNightFactor = this.nightUniform;

      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
         attribute float aPhase;
         uniform float uTime;
         varying vec3 vLocalPos;`
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vLocalPos = position;
         float tailFactor = smoothstep(0.18, -0.82, transformed.z);
         transformed.x += sin(uTime * 11.5 + aPhase - transformed.z * 4.6) * 0.14 * tailFactor;`
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
         uniform float uNightFactor;
         varying vec3 vLocalPos;`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         float stripe = smoothstep(0.32, 0.72, sin(vLocalPos.z * 19.0));
         diffuseColor.rgb *= mix(0.82, 1.16, stripe);
         float finGlow = smoothstep(0.12, -0.78, vLocalPos.z) + stripe * 0.45;
         totalEmissiveRadiance += diffuseColor.rgb * finGlow * uNightFactor * 1.15;`
      );
    };

    this.mesh = new THREE.InstancedMesh(
      geometry,
      material,
      BOIDS_CONFIG.maxCount
    );
    this.mesh.castShadow = true;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const color = new THREE.Color();
    for (let i = 0; i < BOIDS_CONFIG.maxCount; i++) {
      const hex = SPECIES_PALETTE[boids[i].species % SPECIES_PALETTE.length];
      color.setHex(hex).offsetHSL(
        THREE.MathUtils.randFloatSpread(0.03),
        THREE.MathUtils.randFloatSpread(0.06),
        THREE.MathUtils.randFloatSpread(0.05)
      );
      this.mesh.setColorAt(i, color);
    }
    if (this.mesh.instanceColor) {
      this.mesh.instanceColor.needsUpdate = true;
    }
  }

  public update(
    boids: readonly Boid[],
    activeCount: number,
    elapsedTime: number,
    nightFactor: number
  ): void {
    this.timeUniform.value = elapsedTime;
    this.nightUniform.value = nightFactor;
    this.mesh.count = activeCount;

    for (let i = 0; i < activeCount; i++) {
      const boid = boids[i];
      this.dummy.position.copy(boid.position);
      this.lookTarget.copy(boid.position).add(boid.velocity);
      this.dummy.lookAt(this.lookTarget);
      this.dummy.scale.setScalar(boid.scale);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
  }
}