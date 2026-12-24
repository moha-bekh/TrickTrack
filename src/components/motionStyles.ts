/**
 * Scène 3D de l'animation d'un trick (style « Violet » de l'app) : planche, sol qui défile, ombre, lumière.
 * La géométrie de la planche vient de trickMotion.ts.
 */
import * as THREE from 'three';
import { paletteHex } from '../theme';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  BOARD_HALF,
  BOARD_WIDTH,
  COPING_R,
  COPING_X,
  COPING_Y,
  CURB_H,
  CURB_W,
  CURB_Z,
  DECK_THICK,
  GROUND_PER_CYCLE,
  KICK_SLOPE,
  KICK_START,
  RAMP_DECK,
  RAMP_FLAT,
  RAMP_R,
  RAMP_W,
  RIDE_HEIGHT,
  TRUCK_X,
  WHEEL_R,
  WHEEL_W,
  WHEEL_Z,
  kick,
  type Foot,
  type Pose,
} from '../trickMotion';

const INK = 0x0b0a10;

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

/** Un cycle déplace le sol de deux joints (voir GROUND_PER_CYCLE). */
const JOINT_GAP = GROUND_PER_CYCLE / 2;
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

/** Cupsole (chaussure de skate rembourrée, semelle haute), violette : tige violette, semelle crème, filet et lacets contrastés. */
interface ShoeSpec {
  /** Hauteur de la semelle. */
  sole: number;
  /** Hauteur de la tige au talon, et ce qu'elle perd jusqu'au bout. */
  heel: number;
  drop: number;
  /** Largeur (rembourrage). */
  puff: number;
  canvas: number;
  soleColor: number;
  /** Filet autour de la semelle. */
  stripe: number;
  laceColor: number;
}
const SHOE: ShoeSpec = { sole: 0.085, heel: 0.19, drop: 0.1, puff: 1.13, canvas: 0x9c85f8, soleColor: 0xf6f1e7, stripe: INK, laceColor: 0xf6f1e7 };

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

/** Tige : un ellipsoïde remodelé en chaussure, dessous aplati sur la semelle. */
function upperGeometry(sp: ShoeSpec): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 64, 96);
  g.rotateZ(Math.PI / 2); // pôles sur l'axe long : les anneaux sont des tranches à « along » constant
  const p = g.attributes.position;
  const colors: number[] = [];
  const canvas = new THREE.Color(sp.canvas);
  for (let i = 0; i < p.count; i++) {
    const along = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const blunt = bluntAt(along);
    const bz = 0.104 * sp.puff * (1 + 0.12 * along) * blunt;
    const by = y > 0 ? y * heightAt(sp, along) * blunt ** 0.6 : y * 0.01;
    p.setXYZ(i, along * HALF_LEN, sp.sole - 0.006 + by, Math.min(Math.abs(z * bz), 0.125 * sp.puff * (1 + 0.1 * along)) * Math.sign(z));
    colors.push(canvas.r, canvas.g, canvas.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

/** Cupsole, semelle posée en y = 0, orteils vers +x. Échelle de la planche (1 = 40 cm). */
function buildShoe(): THREE.Group {
  // La toile suit le thème (violet par défaut).
  const sp = { ...SHOE, canvas: paletteHex('deep') };
  const mat = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide, ...o });
  const canvas = mat(sp.canvas, { roughness: 0.95 });
  const lace = mat(sp.laceColor);
  const inside = new THREE.MeshBasicMaterial({ color: INK });
  const shoe = new THREE.Group();

  shoe.add(new THREE.Mesh(extrudeFlat(footprint(), sp.sole - 0.02, 0.01), mat(sp.soleColor, { roughness: 0.75 })));
  // Même contour, biseau un peu plus large : le filet dépasse d'un millimètre partout, sans scintiller.
  const foxing = new THREE.Mesh(extrudeFlat(footprint(), 0.002, 0.013), new THREE.MeshBasicMaterial({ color: sp.stripe }));
  foxing.position.y = sp.sole * 0.5 - 0.014;
  shoe.add(foxing);
  shoe.add(new THREE.Mesh(upperGeometry(sp), mat(0xffffff, { roughness: 0.95, vertexColors: true })));

  // Col rembourré autour de la cheville, languette épaisse couchée vers l'avant.
  const cAlong = -0.5;
  const cx = cAlong * HALF_LEN;
  const collarY = topAt(sp, cAlong) - 0.01;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.024, 20, 64), canvas);
  collar.rotation.x = Math.PI / 2;
  collar.scale.set(1.3, 1, 1);
  collar.position.set(cx, collarY - 0.006, 0);
  const opening = new THREE.Mesh(new THREE.CircleGeometry(0.068, 48), inside);
  opening.rotation.x = -Math.PI / 2;
  opening.scale.set(1.3, 1, 1);
  opening.position.set(cx, collarY, 0);
  const tongue = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.06, 8, 24), canvas);
  tongue.scale.set(0.42, 0.7, 1.15);
  tongue.rotation.z = -1.05;
  tongue.position.set(cx + 0.09, collarY + 0.008, 0);
  shoe.add(collar, opening, tongue);

  // Lacets : des barrettes en travers du cou-de-pied, qui suivent sa pente.
  for (let i = 0; i < 5; i++) {
    const along = -0.24 + i * 0.13;
    const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.075, 6, 16), lace);
    bar.rotation.x = Math.PI / 2;
    bar.rotation.z = -0.35;
    bar.position.set(along * HALF_LEN, topAt(sp, along) - 0.004, 0);
    shoe.add(bar);
  }
  return shoe;
}

/* ── Mini-rampe ─────────────────────────────────────────────────────── */

type Mat = (color: number, o?: THREE.MeshStandardMaterialParameters) => THREE.Material;

/** Deux murs courbes face à face, fond plat, decks et copings. Courbe éclairée (le volume se lit), flancs en aplat. */
function buildRamp(std: Mat, basic: (color: number) => THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const surface = std(paletteHex('cardSoft'), { roughness: 0.85 });
  const flank = basic(paletteHex('flank'));
  const lines = new THREE.LineBasicMaterial({ color: paletteHex('line') });
  const N = 40;
  const half = RAMP_W / 2;
  const curve = Array.from({ length: N + 1 }, (_, i) => {
    const a = ((Math.PI / 2) * i) / N;
    return [RAMP_FLAT + RAMP_R * Math.sin(a), RAMP_R * (1 - Math.cos(a))] as const;
  });
  const end = RAMP_FLAT + RAMP_R + RAMP_DECK;

  // Fond plat et decks.
  const plane = (x0: number, x1: number, y: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, RAMP_W), surface);
    m.rotation.x = -Math.PI / 2;
    m.position.set((x0 + x1) / 2, y, 0);
    return m;
  };
  g.add(plane(-RAMP_FLAT, RAMP_FLAT, 0));

  for (const sg of [-1, 1]) {
    const wall = new THREE.Group();
    wall.scale.x = sg;
    // Courbe : bande de quads le long de l'arc.
    const pos: number[] = [];
    const idx: number[] = [];
    curve.forEach(([x, y]) => pos.push(x, y, -half, x, y, half));
    for (let i = 0; i < N; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    wall.add(new THREE.Mesh(geo, surface));
    wall.add(plane(RAMP_FLAT + RAMP_R, end, RAMP_R));

    // Flancs : sous la courbe jusqu'au bout du deck.
    const shape = new THREE.Shape();
    shape.moveTo(RAMP_FLAT, 0);
    curve.forEach(([x, y]) => shape.lineTo(x, y));
    shape.lineTo(end, RAMP_R);
    shape.lineTo(end, 0);
    shape.closePath();
    for (const z of [-half, half]) {
      const side = new THREE.Mesh(new THREE.ShapeGeometry(shape), flank);
      side.position.z = z;
      wall.add(side);
      const outline = [...curve.map(([x, y]) => new THREE.Vector3(x, y, z)), new THREE.Vector3(end, RAMP_R, z), new THREE.Vector3(end, 0, z)];
      wall.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(outline), lines));
    }

    const coping = new THREE.Mesh(new THREE.CylinderGeometry(COPING_R, COPING_R, RAMP_W, 24), std(0xc9cbd6, { metalness: 0.6, roughness: 0.35 }));
    coping.rotation.x = Math.PI / 2;
    coping.position.set(COPING_X, COPING_Y, 0);
    wall.add(coping);
    g.add(wall);
  }
  // Bords du fond plat.
  for (const z of [-half, half]) g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-RAMP_FLAT, 0, z), new THREE.Vector3(RAMP_FLAT, 0, z)]), lines));
  return g;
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
  /** follow : la caméra suit la planche le long de x (rampe). */
  camera: { r: number; pitch: number; yaw: number; fov: number; lookY: number; lookZ: number; follow: boolean };
  board: THREE.Group;
  /** Pied qui pop, puis pied avant. */
  shoes: [THREE.Group, THREE.Group];
  /** Tout ce qui se reflète en goofy (planche, pieds, décor). */
  root: THREE.Group;
  /** Met à jour le décor (sol, muret, ombre) pour la pose courante. */
  update(pose: Pose, roll: number): void;
}

/** Décor : sol seul, muret (grinds et slides) ou mini-rampe. */
export type Decor = 'flat' | 'curb' | 'ramp';

export function buildMotionScene(scene: THREE.Scene, set: Decor = 'flat'): MotionScene {
  const curb = set === 'curb';
  const ramp = set === 'ramp';
  const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, side: THREE.DoubleSide, ...o });
  const basic = (color: number) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
  scene.add(new THREE.HemisphereLight(0xffffff, paletteHex('page'), 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(2, 5, 3);
  // Lumière de contour, par derrière : détache les volumes du fond.
  const rim = new THREE.DirectionalLight(0xffffff, 0.7);
  rim.position.set(-3, 2.5, -3);
  scene.add(sun, rim);

  const board = buildBoard({
    grip: std(INK, { roughness: 0.95 }),
    bottom: std(paletteHex('page'), { roughness: 0.6 }),
    edge: std(0xe8d6b0, { roughness: 0.8 }),
    metal: std(0xc9cbd6, { metalness: 0.6, roughness: 0.35 }),
    bushing: std(0x2a2340, { roughness: 0.6 }),
    wheel: std(0xf6f1e7, { roughness: 0.45 }),
    markTop: basic(paletteHex('cardSoft')),
    markBottom: basic(INK),
  });
  const ground = jointLines(paletteHex('line'));
  const shadow = blob('rgba(11,10,16,0.45)');
  const shoes: [THREE.Group, THREE.Group] = [buildShoe(), buildShoe()];
  for (const sh of shoes) sh.matrixAutoUpdate = false;
  const root = new THREE.Group();
  root.add(board, ...shoes);
  if (ramp) root.add(buildRamp(std, basic));
  else root.add(ground, shadow);
  scene.add(root);

  // Muret : un bloc de béton parallèle à la trajectoire, cornières en métal sur les arêtes du dessus,
  // joints de coulage sur les flancs (ils défilent avec le sol). Rien du motif du sol : on lit un objet posé dessus.
  let curbJoints: THREE.Group | null = null;
  if (curb) {
    // Aplats (dessus clair, flancs plus soutenus) : le volume se lit sans dépendre de la lumière.
    const side = basic(paletteHex('flank'));
    const top = basic(paletteHex('pale'));
    const block = new THREE.Mesh(new THREE.BoxGeometry(9, CURB_H, CURB_W), [side, side, top, side, side, side]);
    block.position.set(0, CURB_H / 2, CURB_Z);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(block.geometry), new THREE.LineBasicMaterial({ color: paletteHex('line') }));
    edges.position.copy(block.position);
    // Cornière : une baguette de métal sur chaque arête du dessus (c'est elle qui prend les grinds).
    const metal = std(0xc9cbd6, { metalness: 0.6, roughness: 0.35 });
    const angles = [-1, 1].map((sg) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(9, 0.035, 0.035), metal);
      m.position.set(0, CURB_H - 0.0165, CURB_Z + sg * (CURB_W / 2 - 0.0165));
      m.scale.set(1, 1.02, 1.02); // dépasse à peine du béton : pas de scintillement
      return m;
    });
    curbJoints = new THREE.Group();
    const seam = basic(paletteHex('line'));
    for (let i = 0; i < JOINTS; i++) {
      const g = new THREE.Group();
      for (const sg of [-1, 1]) {
        const line = new THREE.Mesh(new THREE.PlaneGeometry(0.025, CURB_H - 0.04), seam);
        line.position.set(0, (CURB_H - 0.04) / 2, sg * (CURB_W / 2 + 0.002));
        g.add(line);
      }
      curbJoints.add(g);
    }
    curbJoints.position.z = CURB_Z;
    root.add(block, edges, ...angles, curbJoints);
  }

  return {
    // Avec le muret, la caméra passe de l'autre côté : le muret est derrière la planche, pas devant.
    camera: ramp
      ? { r: 7.5, pitch: 0.2, yaw: 0, fov: 32, lookY: 0.7, lookZ: 0, follow: true }
      : { r: curb ? 4.8 : 4.5, pitch: curb ? 0.36 : 0.32, yaw: curb ? Math.PI + 0.6 : -0.55, fov: 32, lookY: 0.72, lookZ: curb ? CURB_Z / 2 : 0, follow: false },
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
