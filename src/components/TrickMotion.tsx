/**
 * Animation 3D d'un trick : la planche seule, en boucle, avec ralenti et vue orientable au doigt.
 * Chargé à la demande (three.js ne pèse que sur la fiche d'un trick animé).
 * La scène (planche, sol, lumière) est dans motionStyles.ts.
 */
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { locale, t } from '../i18n';
import { COMPARE_SPEEDS } from '../rules';
import { DEVICE_KEYS, useDevice } from '../device';
import { MOTION_CYCLE, MOTION_ROLL, boardPose, feetPose, mirrored, usesCurb, type Motion } from '../trickMotion';
import type { Stance } from '../types';
import { Icon } from './icons';
import { SHOES, buildMotionScene, footMatrix, type ShoeId } from './motionStyles';
import { Section, Segmented } from './ui';

type Speed = (typeof COMPARE_SPEEDS)[number];
type Foot = 'regular' | 'goofy';
const speedLabel = (s: Speed) => `${s.toLocaleString(locale())}×`;

export default function TrickMotion({ motion, stance, name }: { motion: Motion; stance: Stance; name: string }) {
  const host = useRef<HTMLDivElement>(null);
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [playing, setPlaying] = useState(!reduced);
  const [speed, setSpeed] = useState<Speed>(0.5);
  const [foot, setFoot] = useDevice<Foot>(DEVICE_KEYS.foot, 'regular');
  const [shoe, setShoe] = useDevice<ShoeId>(DEVICE_KEYS.shoe, 'classique');
  const mirror = mirrored(foot === 'goofy', stance);
  const state = useRef({ playing, speed, u: reduced ? 0.45 : 0, yaw: 0, pitch: 0, ready: false, mirror });
  state.current.playing = playing;
  state.current.speed = speed;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    // Le doigt sur la scène la fait tourner : pas de défilement de la page depuis le canvas.
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.setAttribute('aria-hidden', 'true');

    const scene = new THREE.Scene();
    const look = buildMotionScene(scene, usesCurb(motion), shoe);
    const camera = new THREE.PerspectiveCamera(look.camera.fov, 1, 0.1, 50);
    // Angle de vue de départ ; ensuite on garde celui choisi au doigt (changement de position).
    // En goofy, tout est vu dans un miroir : la scène et l'angle de vue.
    look.root.scale.z = mirror ? -1 : 1;
    if (!state.current.ready) {
      state.current.yaw = mirror ? Math.PI - look.camera.yaw : look.camera.yaw;
      state.current.pitch = look.camera.pitch;
      state.current.ready = true;
    } else if (state.current.mirror !== mirror) {
      state.current.yaw = Math.PI - state.current.yaw;
    }
    state.current.mirror = mirror;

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

    // Vue orientable : glisser tourne autour de la planche, verticalement change la hauteur.
    const c = renderer.domElement;
    let drag: { x: number; y: number; yaw: number; pitch: number } | null = null;
    const down = (e: PointerEvent) => {
      drag = { x: e.clientX, y: e.clientY, yaw: state.current.yaw, pitch: state.current.pitch };
      c.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      state.current.yaw = drag.yaw - (e.clientX - drag.x) * 0.01;
      state.current.pitch = Math.min(1.2, Math.max(0.05, drag.pitch + (e.clientY - drag.y) * 0.006));
    };
    const up = () => (drag = null);
    // Filet de sécurité pour WebKit : bloque le défilement natif quand le geste part du canvas.
    const block = (e: TouchEvent) => e.preventDefault();
    c.addEventListener('touchmove', block, { passive: false });
    c.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);

    const place = (obj: THREE.Object3D, u: number) => {
      const p = boardPose(motion, u, stance);
      obj.position.set(p.x, p.y, p.z);
      obj.rotation.set(p.flip, p.shove, p.pitch);
      return p;
    };

    // Pieds : posés, ils suivent la planche ; décollés, une planche fictive restée à plat (le rider saute, elle tourne seule).
    const onBoard = new THREE.Matrix4();
    const flat = new THREE.Matrix4();
    const parts = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()] as const;
    const one = new THREE.Vector3(1, 1, 1);
    const still = new THREE.Quaternion();
    const placeFeet = (p: ReturnType<typeof boardPose>, u: number) => {
      const feet = feetPose(motion, u, stance);
      look.shoes.forEach((sh, i) => {
        sh.visible = !!feet;
        if (!feet) return;
        const f = i === 0 ? feet.back : feet.front;
        const local = footMatrix(f);
        look.board.updateMatrix();
        onBoard.multiplyMatrices(look.board.matrix, local);
        if (f.off > 0) {
          flat.compose(parts[0].set(p.x, p.y, p.z), still, one).multiply(local);
          const [pa, qa, sa, pb, qb] = parts;
          onBoard.decompose(pa, qa, sa);
          flat.decompose(pb, qb, sa);
          onBoard.compose(pa.lerp(pb, f.off), qa.slerp(qb, f.off), one);
        }
        sh.matrix.copy(onBoard);
      });
    };

    let last = performance.now();
    let raf = 0;
    const loop = (now: number) => {
      const s = state.current;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      // u n'est pas ramené à [0, 1[ : les pivots enchaînent leurs tours d'un cycle à l'autre.
      if (s.playing) s.u += (dt * s.speed) / MOTION_CYCLE;

      const p = place(look.board, s.u);
      look.update(p, MOTION_ROLL);
      placeFeet(p, s.u);

      const { r, lookY, lookZ } = look.camera;
      camera.position.set(Math.sin(s.yaw) * Math.cos(s.pitch) * r, lookY + Math.sin(s.pitch) * r, lookZ + Math.cos(s.yaw) * Math.cos(s.pitch) * r);
      camera.lookAt(0, lookY, lookZ);
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      c.removeEventListener('touchmove', block);
      c.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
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
  }, [motion, stance, mirror, shoe]);

  return (
    <Section title={t('Le mouvement')}>
      <div className="overflow-hidden rounded-[18px] border border-line bg-card">
        <div ref={host} role="img" aria-label={t('Animation de la planche : {name}', { name })} className="aspect-[4/3] w-full cursor-grab active:cursor-grabbing" />
      </div>
      <div className="mt-2 flex items-center gap-2">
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
      <Segmented
        className="mt-2"
        label={t('Ton pied avant')}
        value={foot}
        options={[
          { value: 'regular', label: 'Regular' },
          { value: 'goofy', label: 'Goofy' },
        ]}
        onChange={setFoot}
      />
      {/* Phase de test : choix du modèle de chaussures, à retirer une fois choisi. */}
      <Segmented
        className="mt-2"
        label={t('Chaussures')}
        value={shoe}
        options={SHOES.map((s) => ({ value: s.id, label: s.label }))}
        onChange={setShoe}
      />
      <p className="mt-2 text-sm text-ink-soft">{t('Regular : pied gauche devant, goofy : pied droit devant. Fais glisser pour tourner autour de la planche ; le rond marque le nose.')}</p>
    </Section>
  );
}
