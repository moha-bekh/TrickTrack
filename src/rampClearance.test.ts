import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BOARD_HALF, BOARD_WIDTH, COPING_R, COPING_X, COPING_Y, DECK_THICK, MOTIONS, RAMP_FLAT, RAMP_R, RIDE_HEIGHT, TRUCK_X, WHEEL_R, WHEEL_Z, boardPose, kick, usesRamp } from './trickMotion';

/** Points de la planche qui peuvent toucher : dessous du plateau, tour des roues. */
const POINTS: THREE.Vector3[] = [];
for (let i = 0; i <= 20; i++) {
  const x = -BOARD_HALF * 0.98 + (1.96 * BOARD_HALF * i) / 20;
  for (const z of [-0.8, 0, 0.8]) POINTS.push(new THREE.Vector3(x, kick(x) - DECK_THICK / 2, (z * BOARD_WIDTH) / 2));
}
for (const x of [-TRUCK_X, TRUCK_X])
  for (const z of [-WHEEL_Z, WHEEL_Z])
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * 2 * Math.PI;
      POINTS.push(new THREE.Vector3(x + WHEEL_R * Math.cos(a), -RIDE_HEIGHT + WHEEL_R + WHEEL_R * Math.sin(a), z));
    }

/** Profondeur à laquelle un point est dans la rampe (0 : dehors). */
function depth(p: THREE.Vector3): number {
  const x = Math.abs(p.x);
  const y = p.y;
  const cop = COPING_R - Math.hypot(x - COPING_X, y - COPING_Y);
  let d = 0;
  if (x <= RAMP_FLAT) d = -y;
  else if (x < RAMP_FLAT + RAMP_R) d = y < RAMP_R ? Math.max(-y, Math.hypot(x - RAMP_FLAT, y - RAMP_R) - RAMP_R) : 0;
  else d = RAMP_R - y;
  return Math.max(0, d, cop);
}

const Z = new THREE.Vector3(0, 0, 1);
function worstDepth(id: string): { depth: number; t: number } {
  let worst = { depth: 0, t: 0 };
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  for (let i = 0; i < 2000; i++) {
    const u = i / 1000;
    const p = boardPose(MOTIONS[id], u);
    q.setFromEuler(e.set(p.flip, p.shove, p.pitch, 'YZX')).premultiply(new THREE.Quaternion().setFromAxisAngle(Z, p.slope));
    m.compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3(1, 1, 1));
    for (const pt of POINTS) {
      const d = depth(v.copy(pt).applyMatrix4(m));
      if (d > worst.depth) worst = { depth: d, t: u };
    }
  }
  return worst;
}

describe('rampe', () => {
  it('la planche ne traverse jamais la rampe ni le coping', () => {
    const bad = Object.entries(MOTIONS)
      .filter(([, m]) => usesRamp(m))
      .map(([id]) => ({ id, ...worstDepth(id) }))
      .filter((w) => w.depth > 0.012)
      .map((w) => `${w.id} : ${w.depth.toFixed(3)} à u=${w.t}`);
    expect(bad).toEqual([]);
  });
});

