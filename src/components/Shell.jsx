import { NavLink, Outlet, ScrollRestoration } from 'react-router-dom';
import { Clapperboard, FileUp, Gauge, House, ScrollText, Settings, Video } from 'lucide-react';
import { useApp } from '../state/app.jsx';
import { firebaseReady } from '../modules/storage/firebase.js';
import Backdrop from './Backdrop.jsx';

const LINKS = [
  ['/', 'Dashboard', 'Home', House], ['/upload', 'Add a script', 'Add', FileUp], ['/library', 'Script library', 'Scripts', ScrollText],
  ['/motion', 'Motion settings', 'Motion', Gauge], ['/videos', 'My videos', 'Videos', Clapperboard], ['/settings', 'Settings', 'Settings', Settings],
];
const TABS = [['/', 'Home', House], ['/library', 'Scripts', ScrollText], ['/studio', 'Record', Video], ['/videos', 'Videos', Clapperboard], ['/settings', 'Settings', Settings]];

const SYNC = { off: 'Signed in', syncing: 'Syncing', synced: 'All changes synced', error: 'Sync problem. Open Settings.' };

/** Phones get a bottom bar, tablets a slim rail, computers the full menu. */
export default function Shell() {
  const { user, sync, settings } = useApp();
  return (
    <div className="min-h-dvh pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:grid md:grid-cols-[92px_1fr] lg:grid-cols-[256px_1fr]">
      <Backdrop moving={settings.background} />
      <aside className="sticky top-0 hidden h-dvh flex-col overflow-y-auto border-r border-line/70 bg-[#0a0617]/80 px-2.5 pb-5 pt-[max(1.25rem,env(safe-area-inset-top))] md:flex lg:px-4">
        <div className="flex items-center gap-3 max-lg:justify-center lg:px-1">
          <img src="./logo-mark.svg" alt="" className="logo size-14" />
          <span className="text-[1.35rem] font-bold [font-stretch:118%] max-lg:sr-only">Prompter 9</span>
        </div>
        <NavLink to="/studio" className="mt-6 flex shrink-0 items-center justify-center gap-2 rounded-xl bg-cue font-semibold text-black transition-colors hover:bg-[#ffe067] max-lg:flex-col max-lg:gap-1 max-lg:py-2.5 max-lg:text-xs lg:h-12">
          <Video size={20} aria-hidden /> <span className="lg:hidden">Record</span><span className="max-lg:hidden">Start recording</span>
        </NavLink>
        <nav aria-label="Main" className="mt-4 flex flex-col gap-1">
          {LINKS.map(([to, label, short, Icon]) => (
            <NavLink
              key={to} to={to} end={to === '/'} aria-label={label}
              className={({ isActive }) => `flex items-center rounded-xl font-medium transition-colors max-lg:flex-col max-lg:gap-1 max-lg:py-2 max-lg:text-xs lg:h-11 lg:gap-3 lg:px-3 ${isActive ? 'bg-violet text-white' : 'text-mute hover:bg-raised hover:text-ink'}`}
            >
              <Icon size={20} aria-hidden /> <span className="lg:hidden">{short}</span><span className="max-lg:hidden">{label}</span>
            </NavLink>
          ))}
        </nav>
        <p className="mt-auto truncate px-3 pt-4 text-sm text-mute max-lg:hidden">{user ? SYNC[sync.state] : firebaseReady ? 'Not signed in' : 'Saved on this device'}</p>
      </aside>
      <div className="min-w-0">
        <div className="flex items-center gap-2.5 px-4 pt-[max(0.9rem,env(safe-area-inset-top))] md:hidden">
          <img src="./logo-mark.svg" alt="" className="logo size-12" />
          <span className="text-xl font-bold [font-stretch:118%]">Prompter 9</span>
        </div>
        <Outlet />
      </div>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-[#0d0820]/95 pb-[max(0.25rem,calc(env(safe-area-inset-bottom)-0.5rem))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] backdrop-blur-xl md:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {TABS.map(([to, label, Icon]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex min-w-0 flex-col items-center gap-0.5 pb-1 pt-2 text-[11px] font-medium min-[360px]:text-xs ${to === '/studio' ? 'text-cue' : isActive ? 'text-white' : 'text-mute'}`}>
              {({ isActive }) => (
                <>
                  <span className={`grid h-8 w-[min(3.5rem,90%)] place-items-center rounded-full transition-colors short:h-7 ${to === '/studio' ? 'bg-cue text-black' : isActive ? 'bg-violet' : ''}`}><Icon size={20} aria-hidden /></span>
                  {label}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
      <ScrollRestoration />
    </div>
  );
}
