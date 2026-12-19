/**
 * Scène 3D de l'animation d'un trick (style « Violet » de l'app) : planche, sol qui défile, ombre, lumière.
 * La géométrie de la planche vient de trickMotion.ts.
 */
import * as THREE from 'three';
import { BOARD_HALF, BOARD_WIDTH, CURB_H, CURB_W, CURB_Z, DECK_THICK, KICK_SLOPE, KICK_START, RIDE_HEIGHT, TRUCK_X, WHEEL_R, kick, type Foot, type Pose } from '../trickMotion';

const INK = 0x0b0a10;
const VIOLET = 0xa994ff;
const LINE = 0x8a72ec;
const SOFT = 0xd6cbff;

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
  for (const m of meshes) board.add(m);
  board.rotation.order = 'YZX'; // flip (axe long) d'abord, puis bascule, puis shove
  return board;
}

/* ── Sol et ombres ───────────────────────────────────────────────────── */

const JOINT_GAP = 1.1;
const JOINTS = 9;

/** Lignes perpendiculaires au déplacement, qui défilent. */
function jointLines(color: number, width = 0.03, length = 3.2): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color });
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

function blob(inner: string): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(BOARD_HALF * 2.5, BOARD_WIDTH * 1.9),
    new THREE.MeshBasicMaterial({
      map: radialTexture(inner, 'rgba(0,0,0,0)'),
      transparent: true,
      depthWrite: false,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.003;
  return mesh;
}

/* ── Les styles ──────────────────────────────────────────────────────── */

/* ── Chaussures ──────────────────────────────────────────────────────── */

/** Une chaussure, semelle posée en y = 0, orteils vers +x. Dimensions à l'échelle de la planche (1 = 40 cm). */
function buildShoe(upper: THREE.Material, sole: THREE.Material, lace: THREE.Material): THREE.Group {
  const shoe = new THREE.Group();
  const s = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.05, 0.24), sole);
  s.position.y = 0.025;
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.42, 6, 14), upper);
  body.rotation.z = Math.PI / 2;
  body.scale.set(0.8, 1, 1.12);
  body.position.set(-0.02, 0.12, 0);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.105, 0.14, 16), upper);
  collar.position.set(-0.19, 0.2, 0);
  const laces = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.012, 0.07), lace);
  laces.position.set(0.04, 0.205, 0);
  laces.rotation.z = -0.25;
  shoe.add(s, body, collar, laces);
  return shoe;
}

/** Repère d'un pied sur le plateau : posé sur le grip (relevé et penché sur les kicktails), orienté, décollé de `rise`. */
export function footMatrix(f: Foot): THREE.Matrix4 {
  const over = Math.abs(f.x) > KICK_START ? Math.sign(f.x) * Math.atan(KICK_SLOPE) : 0;
  const m = new THREE.Matrix4().makeTranslation(f.x, kick(f.x) + DECK_THICK / 2 + f.rise, f.z);
  m.multiply(new THREE.Matrix4().makeRotationZ(over));
  m.multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2 + f.turn));
  return m;
}

export interface MotionScene {
  camera: { r: number; pitch: number; yaw: number; fov: number; lookY: number; lookZ: number };
  board: THREE.Group;
  /** Pied qui pop, puis pied avant. */
  shoes: [THREE.Group, THREE.Group];
  /** Tout ce qui se reflète en goofy (planche, pieds, décor). */
  root: THREE.Group;
  /** Met à jour le décor (sol, muret, ombre) pour la pose courante. */
  update(pose: Pose, roll: number): void;
}

/** `curb` : ajoute le muret des grinds et slides. */
export function buildMotionScene(scene: THREE.Scene, curb = false): MotionScene {
  const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, side: THREE.DoubleSide, ...o });
  const basic = (color: number) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
  scene.add(new THREE.HemisphereLight(0xffffff, VIOLET, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(2, 5, 3);
  scene.add(sun);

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
  const upper = std(0x2a2340, { roughness: 0.9 });
  const sole = std(0xf6f1e7, { roughness: 0.8 });
  const lace = basic(SOFT);
  const shoes: [THREE.Group, THREE.Group] = [buildShoe(upper, sole, lace), buildShoe(upper, sole, lace)];
  for (const sh of shoes) sh.matrixAutoUpdate = false;
  const root = new THREE.Group();
  root.add(ground, shadow, board, ...shoes);
  scene.add(root);

  // Muret : un long bloc parallèle à la trajectoire, avec ses propres joints qui défilent.
  let curbJoints: THREE.Group | null = null;
  if (curb) {
    // Aplats (dessus clair, faces plus soutenues) : le volume se lit sans dépendre de la lumière.
    const side = basic(0xb3a0ff);
    const top = basic(SOFT);
    const block = new THREE.Mesh(new THREE.BoxGeometry(9, CURB_H, CURB_W), [side, side, top, side, side, side]);
    block.position.set(0, CURB_H / 2, CURB_Z);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(block.geometry), new THREE.LineBasicMaterial({ color: LINE }));
    edges.position.copy(block.position);
    curbJoints = jointLines(LINE, 0.03, CURB_W);
    curbJoints.position.set(0, CURB_H + 0.001, CURB_Z);
    root.add(block, edges, curbJoints);
  }

  return {
    // Avec le muret, la caméra passe de l'autre côté : le muret est derrière la planche, pas devant.
    camera: { r: curb ? 4.8 : 4.5, pitch: curb ? 0.36 : 0.32, yaw: curb ? Math.PI + 0.6 : -0.55, fov: 32, lookY: 0.72, lookZ: curb ? CURB_Z / 2 : 0 },
    board,
    shoes,
    root,
    update(pose, roll) {
      scrollJoints(ground, pose.travel, roll);
      if (curbJoints) scrollJoints(curbJoints, pose.travel, roll);
      shadow.position.set(pose.x, pose.floor + 0.003, pose.z);
      shadow.rotation.z = pose.shove;
      shadow.scale.setScalar(1 - Math.min(0.45, pose.lift * 0.4));
      (shadow.material as THREE.MeshBasicMaterial).opacity = 1 - Math.min(0.6, pose.lift * 0.6);
    },
  };
}
