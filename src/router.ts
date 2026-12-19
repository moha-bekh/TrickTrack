import { useEffect, useState } from 'react';

const read = () => location.hash.replace(/^#/, '') || '/';

export function useRoute(): string {
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => {
      setRoute(read());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export const go = (path: string) => {
  location.hash = path;
};

export const back = (fallback = '/') => {
  if (history.length > 1) history.back();
  else go(fallback);
};

/** Change de page sans ajouter d'entrée à l'historique : le retour sort de la page, pas de la variante. */
export const replace = (path: string) => location.replace(`#${path}`);
