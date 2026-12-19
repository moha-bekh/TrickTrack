/**
 * Animation 3D d'un trick : la planche seule, en boucle, avec ralenti et vue orientable au doigt.
 * Chargé à la demande (three.js ne pèse que sur la fiche d'un trick animé).
 * Les directions artistiques sont dans motionStyles.ts (phase de test : un sélecteur permet de comparer).
 */
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { t } from '../i18n';
import { COMPARE_SPEEDS } from '../rules';
import { MOTION_CYCLE, MOTION_ROLL, boardPose, type Motion } from '../trickMotion';
import type { Stance } from '../types';
import { Icon } from './icons';
import { DEFAULT_STYLE, MOTION_STYLES, buildMotionScene, type MotionStyleId } from './motionStyles';
import { Section, Segmented, cx } from './ui';

type Speed = (typeof COMPARE_SPEEDS)[number];
const speedLabel = (s: Speed) => (s === 1 ? '1×' : `${String(s).replace('.', ',')}×`);

/** Retard entre deux silhouettes du style Plan, en fraction de cycle. */
const GHOST_LAG = 0.022;
/** Avance de la planche par rapport au sol, par cycle (2 joints de 1,1). */
const GROUND_PER_CYCLE = 2.2;

export default function TrickMotion({ trickId, motion, stance, name }: { trickId: string; motion: Motion; stance: Stance; name: string }) {
  const host = useRef<HTMLDivElement>(null);
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [playing, setPlaying] = useState(!reduced);
  const [speed, setSpeed] = useState<Speed>(0.5);
  const [style, setStyle] = useState<MotionStyleId>(DEFAULT_STYLE[trickId] ?? 'violet');
  const [frame, setFrame] = useState('');
  const state = useRef({ playing, speed, u: reduced ? 0.45 : 0, yaw: 0, pitch: 0, styleKey: '' });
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
    const look = buildMotionScene(style, scene);
    if (look.background !== null) scene.background = new THREE.Color(look.background);
    renderer.shadowMap.enabled = look.shadows;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    setFrame(look.frame);
    const camera = new THREE.PerspectiveCamera(look.camera.fov, 1, 0.1, 50);
    // Chaque style a son angle de vue : on le reprend quand le style change.
    if (state.current.styleKey !== style) {
      state.current.yaw = look.camera.yaw;
      state.current.pitch = look.camera.pitch;
      state.current.styleKey = style;
    }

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

    const place = (obj: THREE.Object3D, u: number) => {
      const p = boardPose(motion, u, stance);
      obj.position.set(0, p.y, 0);
      obj.rotation.set(p.flip, p.shove, p.pitch);
      return p;
    };

    let last = performance.now();
    let raf = 0;
    const loop = (now: number) => {
      const s = state.current;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (s.playing) s.u = (s.u + (dt * s.speed) / MOTION_CYCLE) % 1;

      const p = place(look.board, s.u);
      const dir = Math.sign(p.travel) || 1;
      look.ghosts.forEach((g, i) => {
        const gu = s.u - (i + 1) * GHOST_LAG;
        place(g, gu);
        // La planche avance sur le sol : chaque silhouette plus ancienne est restée en arrière.
        g.position.x = -dir * (i + 1) * GHOST_LAG * GROUND_PER_CYCLE;
        g.visible = gu > 0.27 && gu < 0.72; // seulement pendant le saut
      });
      look.update(p.travel, p.lift, MOTION_ROLL);

      const { r, lookY } = look.camera;
      camera.position.set(Math.sin(s.yaw) * Math.cos(s.pitch) * r, lookY + Math.sin(s.pitch) * r, Math.cos(s.yaw) * Math.cos(s.pitch) * r);
      camera.lookAt(0, lookY, 0);
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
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
  }, [motion, stance, style]);

  return (
    <Section title={t('Le mouvement')}>
      <div className={cx('overflow-hidden rounded-[18px]', frame)}>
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
      {/* Phase de test : choix de la direction artistique. À retirer une fois le style choisi. */}
      <div className="mt-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('Style 3D')}>
        {MOTION_STYLES.map((s) => (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={style === s.id}
            onClick={() => setStyle(s.id)}
            className={cx('min-h-9 rounded-full px-3 text-sm font-bold', style === s.id ? 'bg-ink text-white' : 'border border-line bg-card text-ink')}
          >
            {s.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-sm text-ink-soft">{t('Fais glisser pour tourner autour de la planche. Le rond marque le nose.')}</p>
    </Section>
  );
}
