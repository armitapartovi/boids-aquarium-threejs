import * as THREE from 'three';

/**
 * شبکه هش فضایی سه‌بعدی (3D Uniform Spatial Hash Grid)
 * کاهش پیچیدگی جستجوی همسایه‌ها از O(N^2) به O(N) بدون تخصیص حافظه اضافه در هر فریم
 */
export class SpatialHashGrid {
  private readonly invCellSize: number;
  private readonly buckets = new Map<number, number[]>();
  private readonly activeKeys: number[] = [];

  constructor(cellSize: number) {
    this.invCellSize = 1 / cellSize;
  }

  private hashCoords(cx: number, cy: number, cz: number): number {
    // نگاشت مختصات سلول به عدد صحیح ۳۰ بیتی یکتا (بدون ساخت String)
    return (
      ((cx + 512) & 0x3ff) |
      (((cy + 512) & 0x3ff) << 10) |
      (((cz + 512) & 0x3ff) << 20)
    );
  }

  public clear(): void {
    for (let i = 0; i < this.activeKeys.length; i++) {
      const bucket = this.buckets.get(this.activeKeys[i]);
      if (bucket) bucket.length = 0;
    }
    this.activeKeys.length = 0;
  }

  public insert(index: number, pos: THREE.Vector3): void {
    const cx = Math.floor(pos.x * this.invCellSize);
    const cy = Math.floor(pos.y * this.invCellSize);
    const cz = Math.floor(pos.z * this.invCellSize);
    const key = this.hashCoords(cx, cy, cz);

    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = [];
      this.buckets.set(key, bucket);
    }
    if (bucket.length === 0) {
      this.activeKeys.push(key);
    }
    bucket.push(index);
  }

  /**
   * جمع‌آوری اندیس تمام ماهی‌های موجود در ۲۷ سلول همسایه (مکعب 3x3x3)
   */
  public queryNeighbors(pos: THREE.Vector3, outIndices: number[]): void {
    outIndices.length = 0;
    const cx = Math.floor(pos.x * this.invCellSize);
    const cy = Math.floor(pos.y * this.invCellSize);
    const cz = Math.floor(pos.z * this.invCellSize);

    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const bucket = this.buckets.get(
            this.hashCoords(cx + dx, cy + dy, cz + dz)
          );
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            outIndices.push(bucket[i]);
          }
        }
      }
    }
  }
}