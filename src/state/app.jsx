import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { changed, kvGet, kvSet, onChange } from '../modules/storage/db.js';
import { setOwner } from '../modules/storage/repo.js';
import { cloudMessage, firebaseReady, watchUser } from '../modules/storage/firebase.js';
import { startSync, stopSync } from '../modules/storage/sync.js';
import { DEFAULT_LOOK } from '../modules/prompter/look.js';

const SMALL_SCREEN = Math.min(screen.width, screen.height) < 600 ? { fontSize: 32, textWidth: 88 } : {};

const DEFAULTS = {
  look: {},
  camera: { facing: 'user', deviceId: '', micId: '', res: '720', fps: 30, cleanAudio: true, fill: true },
  voice: { lang: 'en-IN', commands: false },
  autoUpload: false,
  background: true,
};
const merge = (s) => ({ ...DEFAULTS, ...s, look: { ...s?.look }, camera: { ...DEFAULTS.camera, ...s?.camera }, voice: { ...DEFAULTS.voice, ...s?.voice } });

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }) {
  const [settings, setSettings] = useState(null);
  const [user, setUser] = useState(firebaseReady ? undefined : null); // undefined while checking
  const [sync, setSync] = useState({ state: 'off' });
  const [toasts, setToasts] = useState([]);
  const [question, setQuestion] = useState(null);

  useEffect(() => {
    const load = () => kvGet('settings', null).then((s) => setSettings(merge(s)), () => setSettings(merge(null)));
    load();
    return onChange((what) => what === 'settings-pulled' && load());
  }, []);

  useEffect(() => {
    if (!firebaseReady) return undefined;
    let stop;
    let gone = false;
    watchUser((u) => {
      setOwner(u?.uid);
      setUser(u ? { uid: u.uid, email: u.email, name: u.displayName } : null);
      if (u) startSync(u.uid, setSync).catch(() => {});
      else {
        stopSync();
        setSync({ state: 'off' });
      }
    }).then((fn) => (gone ? fn() : (stop = fn)), () => setUser(null));
    return () => {
      gone = true;
      stop?.();
      stopSync();
    };
  }, []);

  const pending = useRef();
  const updateSettings = useCallback((section, patch) => {
    setSettings((s) => {
      const next = { ...s, [section]: typeof patch === 'object' ? { ...s[section], ...patch } : patch, updatedAt: Date.now() };
      clearTimeout(pending.current);
      pending.current = setTimeout(() => kvSet('settings', next).then(() => changed('settings')), 250);
      return next;
    });
  }, []);

  const toast = useCallback((text, options = {}) => {
    const id = Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, ...options }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), options.tone === 'error' ? 8000 : 4000);
  }, []);
  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  /** Asks a question in a dialog. Resolves to true, false, or the typed text. */
  const ask = useCallback((q) => new Promise((resolve) => setQuestion({ ...q, resolve })), []);

  const value = useMemo(
    () => ({
      settings, updateSettings, user, sync, toasts, toast, dismiss, ask, question, setQuestion,
      syncError: sync.state === 'error' ? cloudMessage(sync.error) : null,
      defaultLook: { ...DEFAULT_LOOK, ...SMALL_SCREEN, ...settings?.look },
    }),
    [settings, updateSettings, user, sync, toasts, toast, dismiss, ask, question],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Loads data and reloads it whenever local data changes. `undefined` means still loading. */
export function useData(load, deps = []) {
  const [data, setData] = useState(undefined);
  useEffect(() => {
    let live = true;
    const run = () => Promise.resolve(load()).then((d) => live && setData(d), (e) => { console.error(e); if (live) setData(null); });
    run();
    const off = onChange((what) => what !== 'settings' && run());
    return () => {
      live = false;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return data;
}

/** The latest value, readable from timers and frame loops. */
export function useLatest(value) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}
