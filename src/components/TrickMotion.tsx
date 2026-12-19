/**
 * Animation 3D d'un trick : la planche seule, en boucle, avec ralenti et vue orientable au doigt.
 * Chargé à la demande (three.js ne pèse que sur la fiche d'un trick animé).
 */
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { t } from '../i18n';
import { COMPARE_SPEEDS } from '../rules';
import { BOARD_HALF, MOTION_CYCLE, MOTION_ROLL, boardPose, type Motion } from '../trickMotion';
import type { Stance } from '../types';
import { Icon } from './icons';
import { Section, Segmented } from './ui';

const INK = 0x0b0a10;
const VIOLET = 0xa994ff;
const DEEP = 0x8a72ec;
const WOOD = 0xe8d6b0;
const METAL = 0xc9cbd6;
const URETHANE = 0xf6f1e7;

type Speed = (typeof COMPARE_SPEEDS)[number];
const speedLabel = (s: Speed) => (s === 1 ? '1×' : `${String(s).replace('.', ',')}×`);

/* ── Planche ─────────────────────────────────────────────────────────── */

const LENGTH = BOARD_HALF * 2;
const WIDTH = 0.52;
const KICK_START = 0.56; // début des kicktails (depuis le centre)
const KICK_SLOPE = 0.5;
const DECK_THICK = 0.045;
const RIDE_HEIGHT = 0.2; // centre du plateau au-dessus du sol, roues posées

/** Demi-largeur du plateau à l'abscisse x (bouts arrondis en « popsicle »). */
function halfWidth(x: number): number {
  const r = WIDTH / 2;
  const straight = BOARD_HALF - r;
  const over = Math.abs(x) - straight;
  return over <= 0 ? r : Math.sqrt(Math.max(0, r * r - over * over));
}

/** Hauteur de la fibre neutre : 0 au centre, relevée sur les kicktails. */
const kick = (x: number) => Math.max(0, Math.abs(x) - KICK_START) * KICK_SLOPE;

/**
 * Plateau en grille (dessus, dessous, chants) : des vertex sur toute la surface,
 * pour que les kicktails se plient proprement. Groupes : 0 grip, 1 dessous, 2 bois.
 */
function deckGeometry(): THREE.BufferGeometry {
  const NX = 64;
  const NZ = 6;
  const pos: number[] = [];
  const idx: number[] = [];
  const groups: [number, number][] = [];
  const xs = Array.from({ length: NX + 1 }, (_, i) => -BOARD_HALF + (2 * BOARD_HALF * i) / NX);

  const surface = (dy: number, flipFaces: boolean) => {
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
        if (flipFaces) idx.push(a, a + 1, b, b, a + 1, b + 1);
        else idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    groups.push([start, idx.length - start]);
  };
  surface(DECK_THICK / 2, false); // grip
  surface(-DECK_THICK / 2, true); // dessous

  // Chants : un ruban de chaque côté.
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

/** Forme dans le plan XY → couchée à plat (x = longueur, z = largeur). */
function flat(geo: THREE.BufferGeometry) {
  geo.rotateX(Math.PI / 2);
  return geo;
}

function buildBoard(): THREE.Group {
  const board = new THREE.Group();
  board.add(
    new THREE.Mesh(deckGeometry(), [
      new THREE.MeshStandardMaterial({ color: INK, roughness: 0.95, side: THREE.DoubleSide }),
      new THREE.MeshStandardMaterial({ color: VIOLET, roughness: 0.6, side: THREE.DoubleSide }),
      new THREE.MeshStandardMaterial({ color: WOOD, roughness: 0.8, side: THREE.DoubleSide }),
    ]),
  );

  // Repère du nose (dessus et dessous), pour lire les shove-its.
  const mark = (y: number) => {
    const m = flat(new THREE.CircleGeometry(0.085, 28));
    m.translate(KICK_START - 0.14, y, 0);
    return m;
  };
  const markMat = (color: number) =>
    new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
  board.add(new THREE.Mesh(mark(DECK_THICK / 2 + 0.004), markMat(0xd6cbff)));
  board.add(new THREE.Mesh(mark(-DECK_THICK / 2 - 0.004), markMat(INK)));

  // Trucks et roues.
  const metal = new THREE.MeshStandardMaterial({ color: METAL, metalness: 0.6, roughness: 0.35 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: URETHANE, roughness: 0.5 });
  for (const x of [-KICK_START + 0.08, KICK_START - 0.08]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.14), metal);
    base.position.set(x, -DECK_THICK / 2 - 0.015, 0);
    const hanger = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, WIDTH - 0.04), metal);
    hanger.position.set(x, -DECK_THICK / 2 - 0.07, 0);
    board.add(base, hanger);
    for (const z of [-1, 1]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.06, 20), wheelMat);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(x, -RIDE_HEIGHT + 0.065, z * (WIDTH / 2 + 0.0));
      board.add(wheel);
    }
  }
  return board;
}

/** Ombre douce sous la planche (texture radiale). */
function buildShadow(): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(11,10,16,0.45)');
  grad.addColorStop(1, 'rgba(11,10,16,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(LENGTH * 1.25, WIDTH * 1.9), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.002;
  return mesh;
}

/** Joints du sol qui défilent, pour sentir la vitesse. */
const JOINTS = 9;
const JOINT_GAP = 1.1;
function buildGround(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: DEEP });
  for (let i = 0; i < JOINTS; i++) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 3.2), mat);
    line.rotation.x = -Math.PI / 2;
    g.add(line);
  }
  return g;
}

/* ── Composant ───────────────────────────────────────────────────────── */

export default function TrickMotion({ motion, stance, name }: { motion: Motion; stance: Stance; name: string }) {
  const host = useRef<HTMLDivElement>(null);
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [playing, setPlaying] = useState(!reduced);
  const [speed, setSpeed] = useState<Speed>(0.5);
  const state = useRef({ playing, speed, u: reduced ? 0.45 : 0, yaw: -0.55, pitch: 0.32 });
  state.current.playing = playing;
  state.current.speed = speed;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    renderer.domElement.style.touchAction = 'pan-y';
    renderer.domElement.setAttribute('aria-hidden', 'true');

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    scene.add(new THREE.HemisphereLight(0xffffff, VIOLET, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.8);
    sun.position.set(2, 5, 3);
    scene.add(sun);

    const ground = buildGround();
    const shadow = buildShadow();
    const board = buildBoard();
    board.rotation.order = 'YZX'; // flip (axe long) d'abord, puis bascule, puis shove
    scene.add(ground, shadow, board);

    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = `${w}px`;
      renderer.domElement.style.height = `${h}px`;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    // Vue orientable : glisser horizontalement tourne autour de la planche.
    let drag: { x: number; y: number; yaw: number; pitch: number } | null = null;
    const down = (e: PointerEvent) => {
      drag = { x: e.clientX, y: e.clientY, yaw: state.current.yaw, pitch: state.current.pitch };
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      state.current.yaw = drag.yaw - (e.clientX - drag.x) * 0.01;
      state.current.pitch = Math.min(1.2, Math.max(0.05, drag.pitch + (e.clientY - drag.y) * 0.006));
    };
    const up = () => (drag = null);
    const c = renderer.domElement;
    c.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);

    let last = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const s = state.current;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (s.playing) s.u = (s.u + (dt * s.speed) / MOTION_CYCLE) % 1;

      const p = boardPose(motion, s.u, stance);
      board.position.set(0, RIDE_HEIGHT + p.y, 0);
      board.rotation.set(p.flip, p.shove, p.pitch);
      shadow.scale.setScalar(1 - Math.min(0.45, p.y * 0.4));
      (shadow.material as THREE.MeshBasicMaterial).opacity = 1 - Math.min(0.6, p.y * 0.6);
      ground.children.forEach((line, i) => {
        const span = JOINTS * JOINT_GAP;
        // Un cycle fait défiler exactement deux joints : la boucle ne saute pas.
        line.position.x = ((((i * JOINT_GAP - (p.travel * 2 * JOINT_GAP) / MOTION_ROLL) % span) + span) % span) - span / 2;
      });

      const r = 4.1;
      camera.position.set(Math.sin(s.yaw) * Math.cos(s.pitch) * r, 0.45 + Math.sin(s.pitch) * r, Math.cos(s.yaw) * Math.cos(s.pitch) * r);
      camera.lookAt(0, 0.6, 0);
      renderer.render(scene, camera);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      c.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          for (const m of [o.material].flat()) {
            (m as THREE.MeshBasicMaterial).map?.dispose();
            m.dispose();
          }
        }
      });
      renderer.dispose();
      c.remove();
    };
  }, [motion, stance]);

  return (
    <Section title={t('Le mouvement')}>
      <div className="overflow-hidden rounded-[18px] border border-line bg-card">
        <div ref={host} role="img" aria-label={t('Animation de la planche : {name}', { name })} className="aspect-[4/3] w-full cursor-grab active:cursor-grabbing" />
        <div className="flex items-center gap-2 border-t border-line p-2">
          <button
            type="button"
            onClick={() => setPlaying(!playing)}
            aria-label={playing ? t('Pause') : t('Lecture')}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink text-white active:opacity-80"
          >
            {playing ? (
              <svg width={16} height={16} viewBox="0 0 24 24" aria-hidden fill="currentColor">
                <rect x="6" y="5" width="4" height="14" rx="1" />
                <rect x="14" y="5" width="4" height="14" rx="1" />
              </svg>
            ) : (
              <Icon name="play" size={16} />
            )}
          </button>
          <Segmented
            className="flex-1"
            label={t('Vitesse')}
            value={String(speed)}
            options={COMPARE_SPEEDS.map((s) => ({ value: String(s), label: speedLabel(s) }))}
            onChange={(v) => setSpeed(Number(v) as Speed)}
          />
        </div>
      </div>
      <p className="mt-2 text-sm text-ink-soft">{t('Fais glisser pour tourner autour de la planche. Le rond marque le nose.')}</p>
    </Section>
  );
}
