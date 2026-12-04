export const TANK_SIZE = {
  width: 24,
  height: 14,
  depth: 16,
} as const;

export const TANK_HALF = {
  x: TANK_SIZE.width / 2,
  y: TANK_SIZE.height / 2,
  z: TANK_SIZE.depth / 2,
} as const;

export const WATER_LEVEL_Y = TANK_HALF.y - 0.4;
export const FLOOR_BASE_Y = -TANK_HALF.y + 0.15;

export const COLORS = {
  background: 0x051423,
  fog: 0x061b2e,
  sand: 0xc8b287,
  glass: 0x8fd8f0,
  frame: 0x102233,
  sunlight: 0xdff6ff,
  ambientTop: 0x7fd4f5,
  ambientBottom: 0x2c4a52,
} as const;

export const BOIDS_CONFIG = {
  maxCount: 1500,
  defaultCount: 250,
  speciesCount: 3,
  minSpeed: 2.2,
  maxSpeed: 5.6,
  maxForce: 6.8,
  perceptionRadius: 3.0,
  separationRadius: 1.3,
  boundaryMargin: 1.8,
  weights: {
    separation: 1.85,
    alignment: 1.15,
    cohesion: 0.95,
    boundary: 3.4,
    obstacle: 4.2,
    food: 2.6,
    predator: 4.8,
  },
} as const;