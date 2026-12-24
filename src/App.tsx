import { useEffect, useReducer, useRef } from 'react';
import { onLangChange } from './i18n';
import { BottomNav } from './components/ui';
import { live, useActiveSession, useLiveSession } from './session';
import { useLiveActivity } from './liveActivity';
import { go, useRoute } from './router';
import { useSwipeBack } from './swipeBack';
import { TABS } from './tabbar';
import { Belts } from './screens/Belts';
import { ClipCompareScreen } from './screens/ClipCompareScreen';
import { History, SessionDetail } from './screens/History';
import { Home } from './screens/Home';
import { More } from './screens/More';
import { Path } from './screens/Path';
import { Recap } from './screens/Recap';
import { Repertoire, TrickForm } from './screens/Repertoire';
import { SessionScreen } from './screens/SessionScreen';
import { SkateGame, useSkateInProgress } from './screens/SkateGame';
import { SpotDetail, Spots } from './screens/Spots';
import { Stats } from './screens/Stats';
import { Revision } from './screens/Revision';
import { TrickDetail } from './screens/TrickDetail';
import { isNative } from './native';
import { useEngagementSync } from './engage';
import { useNativeTabBar, useScrollCollapse, useTabBarOverlay } from './tabbar';
import { STANCES, type Stance } from './types';

/** Changer de langue remonte toute l'app : chaque texte est relu avec la nouvelle langue. */
export function App() {
  const [langKey, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => onLangChange(bump), []);
  return (
    <>
      <Shell key={langKey} />
      {isNative && <LiveActivityBridge />}
    </>
  );
}

/** Activité en direct (écran verrouillé, montre) : suit la session et verse les taps en attente. Ne rend rien. */
function LiveActivityBridge() {
  useLiveActivity(useLiveSession(), live.recordTaps);
  return null;
}

function Shell() {
  const route = useRoute();
  const active = useActiveSession();
  const resumed = useRef(false);

  // Une session en cours reprend à l'ouverture de l'app.
  useEffect(() => {
    if (active === undefined || resumed.current) return;
    resumed.current = true;
    if (active && route === '/') go('/session');
  }, [active, route]);

  const [path, query] = route.split('?');
  const parts = path.split('/').filter(Boolean);
  let screen;
  if (parts[0] === 'trick' && parts[1] && STANCES.includes(parts[2] as Stance))
    screen = <TrickDetail trickId={parts[1]} stance={parts[2] as Stance} />;
  else if (parts[0] === 'compare' && parts[1] && STANCES.includes(parts[2] as Stance))
    screen = <ClipCompareScreen trickId={parts[1]} stance={parts[2] as Stance} />;
  else if (parts[0] === 'skate') screen = <SkateGame />;
  else if (parts[0] === 'session') screen = <SessionScreen />;
  else if (parts[0] === 's' && parts[1]) screen = <SessionDetail id={parts[1]} justEnded={query === 'fin'} />;
  else if (parts[0] === 'history') screen = <History />;
  else if (parts[0] === 'tricks' && parts[1] === 'new') screen = <TrickForm />;
  else if (parts[0] === 'tricks' && parts[1]) screen = <TrickForm id={parts[1]} />;
  else if (parts[0] === 'tricks') screen = <Repertoire />;
  else if (parts[0] === 'more') screen = <More />;
  else if (parts[0] === 'spots') screen = <Spots />;
  else if (parts[0] === 'spot' && parts[1]) screen = <SpotDetail key={parts[1]} id={parts[1]} />;
  else if (parts[0] === 'path') screen = <Path />;
  else if (parts[0] === 'stats') screen = <Stats />;
  else if (parts[0] === 'revision') screen = <Revision />;
  else if (parts[0] === 'belts') screen = <Belts />;
  else if (parts[0] === 'recap') screen = <Recap key={parts[1] ?? 'now'} month={parts[1]} />;
  else screen = <Home />;

  const skating = useSkateInProgress();
  // Session en cours et manche de S.K.A.T.E. : plein écran, sans barre d'onglets.
  const liveSessionScreen = (parts[0] === 'session' && !!active) || (parts[0] === 'skate' && skating);
  // Toute page qui n'est pas un onglet se quitte en glissant depuis le bord gauche ; la session en cours aussi
  // (retour à l'accueil, la session continue).
  useSwipeBack(!TABS.some((t) => t.path === path) || (parts[0] === 'session' && !!active));
  useEngagementSync();
  const collapsed = useScrollCollapse(path);
  const overlay = useTabBarOverlay();
  useNativeTabBar(path, !!active, !liveSessionScreen && !overlay, collapsed);
  return (
    <div className="mx-auto min-h-dvh max-w-xl">
      <main className={liveSessionScreen ? '' : 'pb-[calc(env(safe-area-inset-bottom)+100px)]'}>{screen}</main>
      {!liveSessionScreen && !isNative && <BottomNav route={path} live={!!active} collapsed={collapsed} />}
    </div>
  );
}
