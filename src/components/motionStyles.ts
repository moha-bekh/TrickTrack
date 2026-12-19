/**
 * Scène 3D de l'animation d'un trick (style « Violet » de l'app) : planche, sol qui défile, ombre, lumière.
 * La géométrie de la planche vient de trickMotion.ts.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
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

/** Creux du plateau (concave) : les bords du dessus remontent un peu. */
const CONCAVE = 0.014;

/**
 * Plateau lisse : une section fermée (dessus, chant arrondi, dessous, chant arrondi) répétée le long de la planche,
 * plus serrée vers le nose et le tail pour bien arrondir les bouts. Les kicktails plient la grille (voir kick).
 * Groupes : 0 grip, 1 dessous, 2 chants.
 */
function deckGeometry(): THREE.BufferGeometry {
  const NX = 120; // sections le long
  const NZ = 14; // pas sur la largeur
  const E = 8; // pas sur chaque chant arrondi
  const pos: number[] = [];
  const xs = Array.from({ length: NX + 1 }, (_, i) => BOARD_HALF * Math.sin((Math.PI / 2) * (-1 + (2 * i) / NX)));
  for (const x of xs) {
    const w = halfWidth(x);
    const r = Math.min(DECK_THICK / 2, w);
    const c = w - r;
    const ring: [number, number][] = [];
    for (let j = 0; j <= NZ; j++) ring.push([-c + (2 * c * j) / NZ, r]);
    for (let k = 1; k < E; k++) ring.push([c + r * Math.sin((Math.PI * k) / E), r * Math.cos((Math.PI * k) / E)]);
    for (let j = 0; j <= NZ; j++) ring.push([c - (2 * c * j) / NZ, -r]);
    for (let k = 1; k < E; k++) ring.push([-c - r * Math.sin((Math.PI * k) / E), -r * Math.cos((Math.PI * k) / E)]);
    for (const [z, y] of ring) {
      const zn = w > 0 ? z / w : 0;
      pos.push(x, kick(x) + y + CONCAVE * zn * zn, z);
    }
  }
  const L = 2 * (NZ + 1) + 2 * (E - 1);
  // Bandes de la section : [premier segment, nombre, matériau]
  const bands: [number, number, number][] = [
    [0, NZ, 0],
    [NZ, E, 2],
    [NZ + E, NZ, 1],
    [2 * NZ + E, E, 2],
  ];
  const idx: number[] = [];
  const geo = new THREE.BufferGeometry();
  for (const [first, count, mat] of bands) {
    const start = idx.length;
    for (let i = 0; i < NX; i++)
      for (let j = first; j < first + count; j++) {
        const a = i * L + j;
        const a2 = i * L + ((j + 1) % L);
        const b = a + L;
        const b2 = a2 + L;
        idx.push(a, a2, b, b, a2, b2);
      }
    geo.addGroup(start, idx.length - start, mat);
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Roue au profil arrondi, axe selon z. */
function wheelGeometry(): THREE.BufferGeometry {
  const half = 0.032;
  const round = 0.016;
  const pts: THREE.Vector2[] = [new THREE.Vector2(0.022, -half)];
  for (let k = 0; k <= 8; k++) {
    const a = -Math.PI / 2 + (Math.PI / 2) * (k / 8);
    pts.push(new THREE.Vector2(WHEEL_R - round + round * Math.cos(a), -half + round + round * Math.sin(a)));
  }
  for (let k = 0; k <= 8; k++) {
    const a = (Math.PI / 2) * (k / 8);
    pts.push(new THREE.Vector2(WHEEL_R - round + round * Math.cos(a), half - round + round * Math.sin(a)));
  }
  pts.push(new THREE.Vector2(0.022, half));
  const g = new THREE.LatheGeometry(pts, 48);
  g.rotateX(Math.PI / 2);
  return g;
}

interface BoardLook {
  grip: THREE.Material;
  bottom: THREE.Material;
  edge: THREE.Material;
  metal: THREE.Material;
  bushing: THREE.Material;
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

  const wheelGeo = wheelGeometry();
  const axleY = -RIDE_HEIGHT + WHEEL_R;
  for (const x of [-TRUCK_X, TRUCK_X]) {
    const base = new THREE.Mesh(new RoundedBoxGeometry(0.17, 0.024, 0.13, 3, 0.008), look.metal);
    base.position.set(x, -DECK_THICK / 2 - 0.012, 0);
    const bushing = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.05, 24), look.bushing);
    bushing.position.set(x, -DECK_THICK / 2 - 0.045, 0);
    const hanger = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, BOARD_WIDTH * 0.5, 8, 24), look.metal);
    hanger.rotation.x = Math.PI / 2;
    hanger.position.set(x, axleY + 0.018, 0);
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, BOARD_WIDTH + 0.05, 16), look.metal);
    axle.rotation.x = Math.PI / 2;
    axle.position.set(x, axleY, 0);
    meshes.push(base, bushing, hanger, axle);
    for (const z of [-1, 1]) {
      const wheel = new THREE.Mesh(wheelGeo, look.wheel);
      wheel.position.set(x, axleY, (z * BOARD_WIDTH) / 2);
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

const smoothstep = (v: number) => {
  const x = Math.min(1, Math.max(0, v));
  return x * x * (3 - 2 * x);
};
/** Épaisseur de la semelle (dessus). */
const SOLE_TOP = 0.044;
/** Hauteur de la tige au point `along` (−1 talon, +1 bout), avant arrondi. */
const upperHeight = (along: number) => 0.2 - 0.125 * smoothstep((along + 0.2) / 1.2);

/** Semelle : contour de pied (talon étroit, avant-pied large, bout arrondi), bords biseautés. */
function soleGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.31, 0);
  s.bezierCurveTo(-0.315, 0.075, -0.24, 0.096, -0.1, 0.1);
  s.bezierCurveTo(0.08, 0.124, 0.33, 0.13, 0.335, 0);
  s.bezierCurveTo(0.33, -0.13, 0.08, -0.124, -0.1, -0.1);
  s.bezierCurveTo(-0.24, -0.096, -0.315, -0.075, -0.31, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 6, curveSegments: 48 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0.012, 0);
  return g;
}

/** Tige : un ellipsoïde remodelé (haut au talon, bas et large au bout), dessous aplati sur la semelle. */
function upperGeometry(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 72, 40);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const along = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    p.setXYZ(i, along * 0.3, SOLE_TOP - 0.004 + (y > 0 ? y * upperHeight(along) : y * 0.01), z * 0.102 * (1 + 0.14 * along));
  }
  g.computeVertexNormals();
  return g;
}

/** Une chaussure, semelle posée en y = 0, orteils vers +x. Dimensions à l'échelle de la planche (1 = 40 cm). */
function buildShoe(upper: THREE.Material, sole: THREE.Material, lace: THREE.Material): THREE.Group {
  const shoe = new THREE.Group();
  const body = new THREE.Mesh(upperGeometry(), upper);
  // Col : bourrelet autour de l'ouverture de la cheville, au-dessus du talon.
  const collarAlong = -0.42;
  const collarY = SOLE_TOP + Math.sqrt(1 - collarAlong ** 2) * upperHeight(collarAlong);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.02, 20, 64), upper);
  collar.rotation.x = Math.PI / 2;
  collar.scale.set(1.25, 1, 1);
  collar.position.set(collarAlong * 0.3, collarY - 0.012, 0);
  const opening = new THREE.Mesh(new THREE.CircleGeometry(0.066, 48), new THREE.MeshBasicMaterial({ color: INK }));
  opening.rotation.x = -Math.PI / 2;
  opening.scale.set(1.25, 1, 1);
  opening.position.set(collarAlong * 0.3, collarY - 0.006, 0);
  // Laçage : une bande arrondie qui suit la pente du cou-de-pied.
  const laces = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.13, 8, 24), lace);
  laces.rotation.z = Math.PI / 2 - 0.42;
  laces.scale.set(0.35, 1, 1);
  const laceAlong = 0.12;
  laces.position.set(laceAlong * 0.3, SOLE_TOP + Math.sqrt(1 - laceAlong ** 2) * upperHeight(laceAlong) - 0.012, 0);
  shoe.add(new THREE.Mesh(soleGeometry(), sole), body, collar, opening, laces);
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
  // Lumière de contour, par derrière : détache les volumes du fond.
  const rim = new THREE.DirectionalLight(0xffffff, 0.7);
  rim.position.set(-3, 2.5, -3);
  scene.add(sun, rim);

  const board = buildBoard({
    grip: std(INK, { roughness: 0.95 }),
    bottom: std(VIOLET, { roughness: 0.6 }),
    edge: std(0xe8d6b0, { roughness: 0.8 }),
    metal: std(0xc9cbd6, { metalness: 0.6, roughness: 0.35 }),
    bushing: std(0x2a2340, { roughness: 0.6 }),
    wheel: std(0xf6f1e7, { roughness: 0.45 }),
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
