/**
 * Directions artistiques de l'animation 3D (phase de test : l'utilisateur choisira celle à garder).
 * Chaque style décrit l'éclairage, les matières, le sol, l'ombre et la caméra ; la géométrie
 * de la planche est commune et vient de trickMotion.ts.
 */
import * as THREE from 'three';
import { BOARD_HALF, BOARD_WIDTH, DECK_THICK, KICK_START, RIDE_HEIGHT, TRUCK_X, WHEEL_R, kick } from '../trickMotion';

export type MotionStyleId = 'violet' | 'encre' | 'beton' | 'plan' | 'neon' | 'argile';

export const MOTION_STYLES: { id: MotionStyleId; label: string }[] = [
  { id: 'violet', label: 'Violet' },
  { id: 'encre', label: 'Encre' },
  { id: 'beton', label: 'Béton' },
  { id: 'plan', label: 'Plan' },
  { id: 'neon', label: 'Néon' },
  { id: 'argile', label: 'Argile' },
];

/** Style montré par défaut pour chaque trick pendant le test (les autres restent au choix). */
export const DEFAULT_STYLE: Record<string, MotionStyleId> = {
  'fs-shove-it': 'encre',
  'bs-180': 'beton',
  '360-shove-it': 'plan',
  'fs-180': 'neon',
  manual: 'argile',
};

const INK = 0x0b0a10;
const VIOLET = 0xa994ff;
const LINE = 0x8a72ec;
const CARD = 0xc8bbff;
const SOFT = 0xd6cbff;
const GOLD = 0xf2c230;

/* ── Géométrie commune ───────────────────────────────────────────────── */

function halfWidth(x: number): number {
  const r = BOARD_WIDTH / 2;
  const over = Math.abs(x) - (BOARD_HALF - r);
  return over <= 0 ? r : Math.sqrt(Math.max(0, r * r - over * over));
}

/** Plateau en grille (dessus, dessous, chants) pour plier les kicktails. Groupes : 0 grip, 1 dessous, 2 chants. */
function deckGeometry(): THREE.BufferGeometry {
  const NX = 64;
  const NZ = 6;
  const pos: number[] = [];
  const idx: number[] = [];
  const groups: [number, number][] = [];
  const xs = Array.from({ length: NX + 1 }, (_, i) => -BOARD_HALF + (2 * BOARD_HALF * i) / NX);
  const surface = (dy: number, up: boolean) => {
    const base = pos.length / 3;
    const start = idx.length;
    for (const x of xs) {
      const w = halfWidth(x);
      for (let j = 0; j <= NZ; j++) pos.push(x, kick(x) + dy, -w + (2 * w * j) / NZ);
    }
    for (let i = 0; i < NX; i++)
      for (let j = 0; j < NZ; j++) {
        const a = base + i * (NZ + 1) + j;
        const b = a + NZ + 1;
        if (up) idx.push(a, a + 1, b, b, a + 1, b + 1);
        else idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    groups.push([start, idx.length - start]);
  };
  surface(DECK_THICK / 2, true);
  surface(-DECK_THICK / 2, false);
  const sideStart = idx.length;
  for (const sign of [-1, 1]) {
    const base = pos.length / 3;
    for (const x of xs) {
      const z = sign * halfWidth(x);
      pos.push(x, kick(x) + DECK_THICK / 2, z, x, kick(x) - DECK_THICK / 2, z);
    }
    for (let i = 0; i < NX; i++) {
      const a = base + i * 2;
      if (sign > 0) idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      else idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
    }
  }
  groups.push([sideStart, idx.length - sideStart]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  groups.forEach(([s, c], m) => geo.addGroup(s, c, m));
  geo.computeVertexNormals();
  return geo;
}

interface BoardLook {
  grip: THREE.Material;
  bottom: THREE.Material;
  edge: THREE.Material;
  metal: THREE.Material;
  wheel: THREE.Material;
  /** Repère du nose, dessus et dessous. */
  markTop: THREE.Material;
  markBottom: THREE.Material;
  /** Contours dessinés (traits d'encre, fil de fer, néon). */
  lines?: THREE.LineBasicMaterial;
  castShadow?: boolean;
}

function buildBoard(look: BoardLook): THREE.Group {
  const board = new THREE.Group();
  const meshes: THREE.Mesh[] = [];
  meshes.push(new THREE.Mesh(deckGeometry(), [look.grip, look.bottom, look.edge]));

  const mark = (y: number, m: THREE.Material) => {
    const g = new THREE.CircleGeometry(0.085, 28);
    g.rotateX(-Math.PI / 2);
    g.translate(KICK_START - 0.14, y, 0);
    return new THREE.Mesh(g, m);
  };
  board.add(mark(DECK_THICK / 2 + 0.004, look.markTop), mark(-DECK_THICK / 2 - 0.004, look.markBottom));

  for (const x of [-TRUCK_X, TRUCK_X]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.14), look.metal);
    base.position.set(x, -DECK_THICK / 2 - 0.015, 0);
    const hanger = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, BOARD_WIDTH - 0.04), look.metal);
    hanger.position.set(x, -DECK_THICK / 2 - 0.07, 0);
    meshes.push(base, hanger);
    for (const z of [-1, 1]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.06, 20), look.wheel);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(x, -RIDE_HEIGHT + WHEEL_R, (z * BOARD_WIDTH) / 2);
      meshes.push(wheel);
    }
  }
  for (const m of meshes) {
    m.castShadow = !!look.castShadow;
    board.add(m);
    if (look.lines) {
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 28), look.lines);
      edges.position.copy(m.position);
      edges.rotation.copy(m.rotation);
      board.add(edges);
    }
  }
  board.rotation.order = 'YZX'; // flip (axe long) d'abord, puis bascule, puis shove
  return board;
}

/* ── Sol et ombres ───────────────────────────────────────────────────── */

const JOINT_GAP = 1.1;
const JOINTS = 9;

/** Lignes perpendiculaires au déplacement, qui défilent. */
function jointLines(color: number, width = 0.03, length = 3.2, opacity = 1): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity });
  for (let i = 0; i < JOINTS; i++) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(width, length), mat);
    line.rotation.x = -Math.PI / 2;
    line.position.y = 0.001;
    g.add(line);
  }
  return g;
}

/** Fait défiler les joints : un cycle déplace d'exactement deux joints, la boucle ne saute pas. */
function scrollJoints(g: THREE.Group, travel: number, roll: number) {
  const span = JOINTS * JOINT_GAP;
  g.children.forEach((line, i) => {
    line.position.x = ((((i * JOINT_GAP - (travel * 2 * JOINT_GAP) / roll) % span) + span) % span) - span / 2;
  });
}

function radialTexture(inner: string, outer: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function blob(inner: string, additive = false): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(BOARD_HALF * 2.5, BOARD_WIDTH * 1.9),
    new THREE.MeshBasicMaterial({
      map: radialTexture(inner, 'rgba(0,0,0,0)'),
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.003;
  return mesh;
}

/** Dégradé à 3 tons pour l'ombrage en aplats. */
function toonRamp(): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

/* ── Les styles ──────────────────────────────────────────────────────── */

export interface MotionScene {
  /** Fond de la scène (null : transparent, la carte de l'app se voit derrière). */
  background: number | null;
  /** Classes du cadre autour du canvas. */
  frame: string;
  camera: { r: number; pitch: number; yaw: number; fov: number; lookY: number };
  shadows: boolean;
  /** Planche principale. */
  board: THREE.Group;
  /** Silhouettes qui suivent la planche avec du retard (style Plan). */
  ghosts: THREE.Group[];
  /** Met à jour le décor (sol, ombre) pour la pose courante. */
  update(travel: number, lift: number, roll: number): void;
}

export function buildMotionScene(id: MotionStyleId, scene: THREE.Scene): MotionScene {
  const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, side: THREE.DoubleSide, ...o });
  const basic = (color: number, o: THREE.MeshBasicMaterialParameters = {}) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, ...o });
  const light = (sky: number, groundCol: number, hemi: number, sun: number, pos: [number, number, number] = [2, 5, 3], shadow = false) => {
    scene.add(new THREE.HemisphereLight(sky, groundCol, hemi));
    const d = new THREE.DirectionalLight(0xffffff, sun);
    d.position.set(...pos);
    if (shadow) {
      d.castShadow = true;
      d.shadow.mapSize.set(1024, 1024);
      const cam = d.shadow.camera as THREE.OrthographicCamera;
      cam.left = cam.bottom = -2.5;
      cam.right = cam.top = 2.5;
      d.shadow.radius = 4;
      d.shadow.bias = -0.0005;
    }
    scene.add(d);
  };
  const cardFrame = 'border border-line bg-card';
  const shadowBlob = (s: THREE.Mesh, lift: number, k = 0.4) => {
    s.scale.setScalar(1 - Math.min(0.45, lift * k));
    (s.material as THREE.MeshBasicMaterial).opacity = 1 - Math.min(0.6, lift * 0.6);
  };

  switch (id) {
    case 'encre': {
      // Bande dessinée : ombrage en 3 aplats et contours à l'encre, sur le papier violet de l'app.
      light(0xffffff, 0xffffff, 0.6, 2.2, [1.5, 4, 2]);
      const ramp = toonRamp();
      const toon = (color: number) => new THREE.MeshToonMaterial({ color, gradientMap: ramp, side: THREE.DoubleSide });
      const board = buildBoard({
        grip: toon(0x2a2340),
        bottom: toon(VIOLET),
        edge: toon(0xf6e7c8),
        metal: toon(SOFT),
        wheel: toon(0xffffff),
        markTop: basic(GOLD),
        markBottom: basic(INK),
        lines: new THREE.LineBasicMaterial({ color: INK }),
      });
      const ground = jointLines(INK, 0.02, 2.6, 0.55);
      const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.62, 40), basic(INK, { transparent: true, opacity: 0.22 }));
      shadow.rotation.x = -Math.PI / 2;
      shadow.scale.set(1.75, 0.55, 1);
      shadow.position.y = 0.002;
      scene.add(ground, shadow, board);
      return {
        background: null,
        frame: cardFrame,
        camera: { r: 4.1, pitch: 0.28, yaw: -0.5, fov: 32, lookY: 0.6 },
        shadows: false,
        board,
        ghosts: [],
        update(travel, lift, roll) {
          scrollJoints(ground, travel, roll);
          const k = 1 - Math.min(0.5, lift * 0.45);
          shadow.scale.set(1.75 * k, 0.55 * k, 1);
        },
      };
    }

    case 'beton': {
      // Skatepark en plein jour : dalles de béton, vraies ombres portées, érable et grip noir.
      light(0xfff6e8, 0x6f6a80, 1.1, 2.4, [3, 6, 2.5], true);
      const board = buildBoard({
        grip: std(0x1c1b22, { roughness: 1 }),
        bottom: std(VIOLET, { roughness: 0.55 }),
        edge: std(0xdcc49a, { roughness: 0.8 }),
        metal: std(0xb8bcc8, { metalness: 0.7, roughness: 0.3 }),
        wheel: std(0xf3efe4, { roughness: 0.45 }),
        markTop: basic(0xe9e4f7),
        markBottom: basic(INK),
        castShadow: true,
      });
      const slab = new THREE.Mesh(new THREE.PlaneGeometry(14, 6), new THREE.MeshStandardMaterial({ color: 0xbdb7c9, roughness: 0.95 }));
      slab.rotation.x = -Math.PI / 2;
      slab.receiveShadow = true;
      const ground = jointLines(0x8f88a3, 0.025, 6);
      scene.add(slab, ground, board);
      return {
        background: 0xcfc9dc,
        frame: 'border border-line',
        camera: { r: 4.3, pitch: 0.36, yaw: -0.65, fov: 32, lookY: 0.55 },
        shadows: true,
        board,
        ghosts: [],
        update(travel, _lift, roll) {
          scrollJoints(ground, travel, roll);
        },
      };
    }

    case 'plan': {
      // Épure technique : fil de fer à l'encre et traîne de silhouettes qui dessine la trajectoire.
      light(0xffffff, 0xffffff, 1.4, 0.6);
      const look = (opacity: number): BoardLook => {
        const fill = basic(SOFT, { transparent: true, opacity: 0.35 * opacity, depthWrite: false });
        return {
          grip: fill,
          bottom: basic(VIOLET, { transparent: true, opacity: 0.5 * opacity, depthWrite: false }),
          edge: fill,
          metal: fill,
          wheel: fill,
          markTop: basic(INK, { transparent: opacity < 1, opacity }),
          markBottom: basic(INK, { transparent: opacity < 1, opacity }),
          lines: new THREE.LineBasicMaterial({ color: INK, transparent: opacity < 1, opacity }),
        };
      };
      const board = buildBoard(look(1));
      const ghosts = [0.42, 0.3, 0.2, 0.12, 0.07].map((o) => buildBoard(look(o)));
      const grid = new THREE.GridHelper(8, 16, LINE, LINE);
      (grid.material as THREE.Material).transparent = true;
      (grid.material as THREE.Material).opacity = 0.55;
      const ground = jointLines(INK, 0.012, 3.2, 0.5);
      scene.add(grid, ground, ...ghosts, board);
      return {
        background: null,
        frame: cardFrame,
        camera: { r: 4.4, pitch: 0.18, yaw: -0.25, fov: 30, lookY: 0.6 },
        shadows: false,
        board,
        ghosts,
        update(travel, _lift, roll) {
          scrollJoints(ground, travel, roll);
        },
      };
    }

    case 'neon': {
      // Session de nuit : fond encre, contours violets lumineux, roues dorées, grille au sol.
      light(0x6b5bd6, INK, 0.7, 0.8, [-2, 4, 3]);
      const glow = new THREE.LineBasicMaterial({ color: VIOLET });
      const board = buildBoard({
        grip: std(0x14111f, { roughness: 1 }),
        bottom: std(0x2a1f5c, { emissive: VIOLET, emissiveIntensity: 0.35 }),
        edge: std(0x14111f),
        metal: std(0x3a3352, { metalness: 0.8, roughness: 0.3 }),
        wheel: std(GOLD, { emissive: GOLD, emissiveIntensity: 0.6 }),
        markTop: basic(GOLD),
        markBottom: basic(GOLD),
        lines: glow,
      });
      const grid = new THREE.GridHelper(10, 20, 0x3b2f7a, 0x3b2f7a);
      const ground = jointLines(VIOLET, 0.03, 4, 0.9);
      const halo = blob('rgba(169,148,255,0.55)', true);
      scene.add(grid, ground, halo, board);
      return {
        background: INK,
        frame: 'border border-ink',
        camera: { r: 4.2, pitch: 0.3, yaw: -0.6, fov: 32, lookY: 0.6 },
        shadows: false,
        board,
        ghosts: [],
        update(travel, lift, roll) {
          scrollJoints(ground, travel, roll);
          shadowBlob(halo, lift, 0.3);
        },
      };
    }

    case 'argile': {
      // Pâte à modeler : tout mat, tons pastel de l'app, lumière enveloppante, pas de sol dessiné.
      light(0xffffff, CARD, 2.2, 1.1, [1, 5, 4]);
      const clay = (color: number) => std(color, { roughness: 1, metalness: 0 });
      const board = buildBoard({
        grip: clay(0x6d58c9),
        bottom: clay(0xf0c3d8),
        edge: clay(0xf6e7c8),
        metal: clay(SOFT),
        wheel: clay(0xfff4d6),
        markTop: basic(0xfff4d6),
        markBottom: basic(0x6d58c9),
      });
      const shadow = blob('rgba(80,60,150,0.35)');
      scene.add(shadow, board);
      return {
        background: null,
        frame: 'bg-card-soft',
        camera: { r: 4.3, pitch: 0.34, yaw: -0.8, fov: 34, lookY: 0.7 },
        shadows: false,
        board,
        ghosts: [],
        update(_travel, lift) {
          shadowBlob(shadow, lift);
        },
      };
    }

    default: {
      // Violet : le premier prototype (grip noir, dessous violet, joints au sol).
      light(0xffffff, VIOLET, 1.6, 1.8);
      const board = buildBoard({
        grip: std(INK, { roughness: 0.95 }),
        bottom: std(VIOLET, { roughness: 0.6 }),
        edge: std(0xe8d6b0, { roughness: 0.8 }),
        metal: std(0xc9cbd6, { metalness: 0.6, roughness: 0.35 }),
        wheel: std(0xf6f1e7, { roughness: 0.5 }),
        markTop: basic(SOFT),
        markBottom: basic(INK),
      });
      const ground = jointLines(LINE);
      const shadow = blob('rgba(11,10,16,0.45)');
      scene.add(ground, shadow, board);
      return {
        background: null,
        frame: cardFrame,
        camera: { r: 4.1, pitch: 0.32, yaw: -0.55, fov: 32, lookY: 0.6 },
        shadows: false,
        board,
        ghosts: [],
        update(travel, lift, roll) {
          scrollJoints(ground, travel, roll);
          shadowBlob(shadow, lift);
        },
      };
    }
  }
}
