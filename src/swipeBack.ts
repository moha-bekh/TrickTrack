/**
 * Retour par glissement depuis le bord gauche, comme dans les apps iOS : la page suit le doigt,
 * et si on la lâche assez loin, on revient à la page précédente.
 *
 * - useSwipeBack(enabled) : monté une fois par l'app, actif sur toute page qui n'est pas un onglet.
 * - useBackTarget(fn) : une page impose sa destination de retour (TopBar `backTo`) ; sinon history.back().
 */
import { useEffect } from 'react';
import { back } from './router';

/** Largeur de la zone de départ du geste, depuis le bord gauche (px). */
export const EDGE_SWIPE = 28;

let target: (() => void) | null = null;
const goBack = () => (target ? target() : back());

/** Destination du retour pour la page affichée (null : retour dans l'historique). */
export function useBackTarget(fn: (() => void) | null) {
  useEffect(() => {
    target = fn;
    return () => {
      if (target === fn) target = null;
    };
  });
}

export function useSwipeBack(enabled: boolean) {

  useEffect(() => {
    if (!enabled) return;
    const page = document.querySelector('main');
    if (!page) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let start: { x: number; y: number } | null = null;
    let dragging = false;

    const set = (x: number, ms = 0) => {
      page.style.transition = ms ? `transform ${ms}ms cubic-bezier(0.2, 0.8, 0.2, 1)` : 'none';
      page.style.transform = x ? `translateX(${x}px)` : '';
    };
    const down = (e: TouchEvent) => {
      const p = e.touches[0];
      start = e.touches.length === 1 && p.clientX <= EDGE_SWIPE ? { x: p.clientX, y: p.clientY } : null;
      dragging = false;
    };
    const move = (e: TouchEvent) => {
      if (!start) return;
      const p = e.touches[0];
      const dx = p.clientX - start.x;
      const dy = p.clientY - start.y;
      if (!dragging) {
        // Geste vertical : c'est un défilement, on laisse faire.
        if (Math.abs(dy) > 10 && Math.abs(dy) > dx) {
          start = null;
          return;
        }
        if (dx < 8) return;
        dragging = true;
      }
      e.preventDefault();
      if (!reduced) set(Math.max(0, dx));
    };
    const up = (e: TouchEvent) => {
      if (!start || !dragging) {
        start = null;
        return;
      }
      const dx = e.changedTouches[0].clientX - start.x;
      start = null;
      dragging = false;
      if (dx < innerWidth * 0.3) {
        set(0, reduced ? 0 : 220);
        return;
      }
      if (reduced) {
        goBack();
        return;
      }
      set(innerWidth, 180);
      setTimeout(() => {
        // La page d'arrivée s'affiche à sa place, sans animation de retour.
        const reset = () => set(0);
        addEventListener('hashchange', reset, { once: true });
        setTimeout(reset, 400);
        goBack();
      }, 180);
    };
    const cancel = () => {
      if (dragging) set(0, 220);
      start = null;
      dragging = false;
    };
    document.addEventListener('touchstart', down, { passive: true, capture: true });
    document.addEventListener('touchmove', move, { passive: false, capture: true });
    document.addEventListener('touchend', up, { capture: true });
    document.addEventListener('touchcancel', cancel, { capture: true });
    return () => {
      document.removeEventListener('touchstart', down, { capture: true });
      document.removeEventListener('touchmove', move, { capture: true });
      document.removeEventListener('touchend', up, { capture: true });
      document.removeEventListener('touchcancel', cancel, { capture: true });
      set(0);
    };
  }, [enabled]);
}
