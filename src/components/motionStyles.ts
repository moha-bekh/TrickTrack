/**
 * Scène 3D de l'animation d'un trick (style « Violet » de l'app) : planche, sol qui défile, ombre, lumière.
 * La géométrie de la planche vient de trickMotion.ts.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { BOARD_HALF, BOARD_WIDTH, WHEEL_W, WHEEL_Z, CURB_H, CURB_W, CURB_Z, DECK_THICK, KICK_SLOPE, KICK_START, RIDE_HEIGHT, TRUCK_X, WHEEL_R, kick, type Foot, type Pose } from '../trickMotion';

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
  const half = WHEEL_W / 2;
  const round = 0.018;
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
    // Gomme : remplit l'espace entre la platine et le corps du truck.
    const plateBottom = -DECK_THICK / 2 - 0.024;
    const hangerTop = axleY + 0.006 + 0.02;
    const bushing = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, plateBottom - hangerTop, 24), look.bushing);
    bushing.position.set(x, (plateBottom + hangerTop) / 2, 0);
    // Corps du truck : il va jusque dans le moyeu des roues, l'axe reste caché dedans.
    const reach = WHEEL_Z - 0.01;
    const hanger = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 2 * reach - 0.052, 8, 24), look.metal);
    hanger.rotation.x = Math.PI / 2;
    hanger.position.set(x, axleY + 0.006, 0);
    meshes.push(base, bushing, hanger);
    for (const z of [-1, 1]) {
      const wheel = new THREE.Mesh(wheelGeo, look.wheel);
      wheel.position.set(x, axleY, z * WHEEL_Z);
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
const HALF_LEN = 0.3;

/** Modèles de chaussures (phase de test : l'utilisateur choisira celui à garder). */
export type ShoeId = 'classique' | 'montante' | 'cupsole' | 'slipon';
interface ShoeSpec {
  /** Hauteur de la semelle. */
  sole: number;
  /** Hauteur de la tige au talon, et ce qu'elle perd jusqu'au bout. */
  heel: number;
  drop: number;
  /** Largeur (rembourrage). */
  puff: number;
  canvas: number;
  /** Bout caoutchouc (null : pas de bout rapporté). */
  toe: number | null;
  soleColor: number;
  /** Filet autour de la semelle (null : aucun). */
  stripe: number | null;
  laces: number;
  laceColor: number;
  /** Tige montante autour de la cheville. */
  high?: boolean;
  /** Languette rembourrée qui dépasse. */
  tongue?: boolean;
  /** Ouverture allongée et élastiques sur les côtés (sans lacets). */
  slip?: boolean;
}
export const SHOES: { id: ShoeId; label: string; spec: ShoeSpec }[] = [
  { id: 'classique', label: 'Classique', spec: { sole: 0.062, heel: 0.17, drop: 0.115, puff: 1, canvas: 0x2a2340, toe: 0xf6f1e7, soleColor: 0xf6f1e7, stripe: INK, laces: 5, laceColor: 0xf6f1e7 } },
  { id: 'montante', label: 'Montante', spec: { sole: 0.062, heel: 0.17, drop: 0.115, puff: 1, canvas: 0x16131f, toe: 0xf6f1e7, soleColor: 0xf6f1e7, stripe: INK, laces: 5, laceColor: 0xf6f1e7, high: true } },
  { id: 'cupsole', label: 'Cupsole', spec: { sole: 0.085, heel: 0.19, drop: 0.1, puff: 1.13, canvas: 0xf3f0f8, toe: null, soleColor: 0xf6f1e7, stripe: 0x9c85f8, laces: 5, laceColor: INK, tongue: true } },
  { id: 'slipon', label: 'Slip-on', spec: { sole: 0.058, heel: 0.15, drop: 0.105, puff: 1, canvas: 0x9c85f8, toe: null, soleColor: 0xf6f1e7, stripe: INK, laces: 0, laceColor: INK, slip: true } },
];

/** Hauteur de la tige au point `along` (−1 talon, +1 bout), avant arrondi. */
const heightAt = (sp: ShoeSpec, along: number) => sp.heel - sp.drop * smoothstep((along + 0.1) / 1.1);
/** Le bout et le talon sont émoussés : la section gonfle près des extrémités au lieu de finir en pointe. */
const bluntAt = (along: number) => {
  const rad = Math.sqrt(Math.max(0, 1 - along * along));
  return rad > 0.02 ? Math.min(1.9, rad ** -0.38) : 1.9;
};
/** Dessus de la tige (milieu) au point `along`. */
const topAt = (sp: ShoeSpec, along: number) => sp.sole - 0.006 + Math.sqrt(1 - along * along) * heightAt(sp, along) * bluntAt(along) ** 0.6;

/** Contour du pied : talon étroit, avant-pied large, bout bien rond (pas pointu). */
function footprint(k = 1): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-0.31 * k, 0);
  s.bezierCurveTo(-0.315 * k, 0.08 * k, -0.24 * k, 0.1 * k, -0.1 * k, 0.104 * k);
  s.bezierCurveTo(0.12 * k, 0.126 * k, 0.335 * k, 0.12 * k, 0.335 * k, 0);
  s.bezierCurveTo(0.335 * k, -0.12 * k, 0.12 * k, -0.126 * k, -0.1 * k, -0.104 * k);
  s.bezierCurveTo(-0.24 * k, -0.1 * k, -0.315 * k, -0.08 * k, -0.31 * k, 0);
  return s;
}
function extrudeFlat(shape: THREE.Shape, depth: number, bevel: number): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 6, curveSegments: 56 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, bevel, 0);
  return g;
}

/** Tige : un ellipsoïde remodelé en chaussure, dessous aplati sur la semelle. Couleurs par sommet (bout caoutchouc). */
function upperGeometry(sp: ShoeSpec): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 64, 96);
  g.rotateZ(Math.PI / 2); // pôles sur l'axe long : les anneaux sont des tranches à « along » constant
  const p = g.attributes.position;
  const colors: number[] = [];
  const canvas = new THREE.Color(sp.canvas);
  const rubber = new THREE.Color(sp.toe ?? sp.canvas);
  for (let i = 0; i < p.count; i++) {
    const along = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const blunt = bluntAt(along);
    const bz = 0.104 * sp.puff * (1 + 0.12 * along) * blunt;
    const by = y > 0 ? y * heightAt(sp, along) * blunt ** 0.6 : y * 0.01;
    p.setXYZ(i, along * HALF_LEN, sp.sole - 0.006 + by, Math.min(Math.abs(z * bz), 0.125 * sp.puff * (1 + 0.1 * along)) * Math.sign(z));
    const toe = sp.toe === null ? 0 : smoothstep((along - 0.6) / 0.04) * (1 - smoothstep((y - 0.5) / 0.12));
    const c = canvas.clone().lerp(rubber, toe);
    colors.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

/** Chaussure de skate, semelle posée en y = 0, orteils vers +x. Échelle de la planche (1 = 40 cm). */
function buildShoe(id: ShoeId): THREE.Group {
  const sp = (SHOES.find((x) => x.id === id) ?? SHOES[0]).spec;
  const mat = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide, ...o });
  const canvas = mat(sp.canvas, { roughness: 0.95 });
  const lace = mat(sp.laceColor);
  const inside = new THREE.MeshBasicMaterial({ color: INK });
  const shoe = new THREE.Group();

  shoe.add(new THREE.Mesh(extrudeFlat(footprint(), sp.sole - 0.02, 0.01), mat(sp.soleColor, { roughness: 0.75 })));
  if (sp.stripe !== null) {
    // Même contour, biseau un peu plus large : le filet dépasse d'un millimètre partout, sans scintiller.
    const foxing = new THREE.Mesh(extrudeFlat(footprint(), 0.002, 0.013), new THREE.MeshBasicMaterial({ color: sp.stripe }));
    foxing.position.y = sp.sole * 0.5 - 0.014;
    shoe.add(foxing);
  }
  shoe.add(new THREE.Mesh(upperGeometry(sp), mat(0xffffff, { roughness: 0.95, vertexColors: true })));

  // Col : bourrelet autour de l'ouverture, plus haut sur une montante, allongé sur une slip-on.
  const cAlong = sp.slip ? -0.4 : -0.5;
  const cx = cAlong * HALF_LEN;
  const stretch = sp.slip ? 1.75 : 1.3;
  let collarY = topAt(sp, cAlong) - 0.01;
  if (sp.high) {
    const shaftH = 0.15;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.098, shaftH, 48, 1, true), canvas);
    shaft.scale.set(1.3, 1, 1);
    shaft.position.set(cx, collarY + shaftH / 2 - 0.02, 0);
    shoe.add(shaft);
    // Lacets qui montent sur l'avant de la tige.
    for (let i = 0; i < 3; i++) {
      const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.07, 6, 16), lace);
      bar.rotation.x = Math.PI / 2;
      bar.position.set(cx + 0.082 * 1.3 + 0.004 - i * 0.006, collarY + 0.02 + i * 0.04, 0);
      shoe.add(bar);
    }
    collarY += shaftH - 0.02;
  }
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.07, sp.high || sp.slip ? 0.017 : 0.024, 20, 64), canvas);
  collar.rotation.x = Math.PI / 2;
  collar.scale.set(stretch, 1, 1);
  collar.position.set(cx, collarY - 0.006, 0);
  const opening = new THREE.Mesh(new THREE.CircleGeometry(0.068, 48), inside);
  opening.rotation.x = -Math.PI / 2;
  opening.scale.set(stretch, 1, 1);
  opening.position.set(cx, collarY, 0);
  shoe.add(collar, opening);

  if (sp.tongue) {
    // Languette épaisse, couchée vers l'avant, qui dépasse à peine du col.
    const tongue = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.06, 8, 24), canvas);
    tongue.scale.set(0.42, 0.7, 1.15);
    tongue.rotation.z = -1.05;
    tongue.position.set(cx + 0.09, collarY + 0.008, 0);
    shoe.add(tongue);
  }
  if (sp.slip) {
    // Élastiques de chaque côté du cou-de-pied.
    for (const side of [-1, 1]) {
      const gore = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.03, 6, 16), mat(new THREE.Color(sp.canvas).multiplyScalar(0.6).getHex()));
      gore.scale.set(1, 1, 0.3);
      gore.position.set(cx + 0.12, collarY - 0.045, side * 0.098 * sp.puff);
      gore.rotation.z = 0.35;
      shoe.add(gore);
    }
  }
  // Lacets : des barrettes en travers du cou-de-pied, qui suivent sa pente.
  for (let i = 0; i < sp.laces; i++) {
    const along = -0.24 + i * 0.13;
    const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.075, 6, 16), lace);
    bar.rotation.x = Math.PI / 2;
    bar.rotation.z = -0.35;
    bar.position.set(along * HALF_LEN, topAt(sp, along) - 0.004, 0);
    shoe.add(bar);
  }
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

/** `curb` : ajoute le muret des grinds et slides. `shoe` : modèle de chaussures. */
export function buildMotionScene(scene: THREE.Scene, curb = false, shoe: ShoeId = 'classique'): MotionScene {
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
  const shoes: [THREE.Group, THREE.Group] = [buildShoe(shoe), buildShoe(shoe)];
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
