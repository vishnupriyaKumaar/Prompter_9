// Runs the sync code for two devices against an in-memory stand-in for Firebase.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, expect, it, vi } from 'vitest';

const cloud = { docs: new Map(), files: new Map() };
const fakeSdk = {
  store: {}, bucket: {},
  fs: {
    doc: (base, ...p) => [base.path, ...p].filter(Boolean).join('/'),
    collection: (_, ...p) => ({ path: p.join('/') }),
    getDocs: async (c) => ({ docs: [...cloud.docs].filter(([k]) => k.startsWith(`${c.path}/`)).map(([k, v]) => ({ id: k.split('/').pop(), data: () => structuredClone(v) })) }),
    getDoc: async (k) => ({ exists: () => cloud.docs.has(k), data: () => structuredClone(cloud.docs.get(k)) }),
    setDoc: async (k, v) => {
      const nested = (x, inArray) => (Array.isArray(x) ? inArray || x.some((y) => nested(y, true)) : x && typeof x === 'object' ? Object.values(x).some((y) => nested(y, false)) : false);
      if (nested(v, false)) throw new Error('Firestore does not allow nested arrays');
      cloud.docs.set(k, structuredClone(v));
    },
  },
  st: {
    ref: (_, path) => path,
    uploadBytes: async (path, blob) => cloud.files.set(path, blob),
    deleteObject: async (path) => {
      if (!cloud.files.delete(path)) throw Object.assign(new Error('none'), { code: 'storage/object-not-found' });
    },
  },
};
vi.mock('../src/modules/storage/firebase.js', () => ({ firebase: async () => fakeSdk }));

const disks = {};
async function device(name, uid = 'sam') {
  globalThis.indexedDB = disks[name] ||= new IDBFactory();
  vi.resetModules();
  const repo = await import('../src/modules/storage/repo.js');
  const sync = await import('../src/modules/storage/sync.js');
  await (await import('../src/modules/storage/db.js')).db();
  repo.setOwner(uid);
  return { repo, sync: async () => { await sync.startSync(uid, () => {}); sync.stopSync(); } };
}
const doc = (text) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
const tick = () => new Promise((r) => setTimeout(r, 5));
beforeEach(() => { cloud.docs.clear(); cloud.files.clear(); for (const k in disks) delete disks[k]; });

it('copies scripts and documents, lets the newest edit win, and carries deletions across', async () => {
  let a = await device('A');
  const s = await a.repo.saveScript({ title: 'One', doc: doc('hello there'), source: { name: 'one.txt' } });
  await a.repo.saveFile(s.id, new File(['hello there'], 'one.txt'));
  await a.sync();
  expect([...cloud.files.keys()]).toEqual([`users/sam/documents/${s.id}/one.txt`]);

  const b = await device('B');
  await b.sync();
  expect((await b.repo.listScripts()).map((x) => [x.title, x.words, x.doc])).toEqual([['One', 2, doc('hello there')]]);
  await tick();
  await b.repo.saveScript({ id: s.id, title: 'One, edited' });
  await b.sync();

  a = await device('A');
  await a.sync();
  expect((await a.repo.getScript(s.id)).title).toBe('One, edited');
  await tick();
  await a.repo.deleteScript(s.id);
  await a.sync();
  expect(cloud.files.size).toBe(0);

  const b2 = await device('B');
  await b2.sync();
  expect(await b2.repo.listScripts()).toEqual([]);
});

it('keeps one person’s scripts out of another’s account on a shared browser', async () => {
  const a = await device('A', 'sam');
  await a.repo.saveScript({ title: 'Private' });
  await a.sync();
  const other = await device('A', 'guest');
  expect(await other.repo.listScripts()).toEqual([]);
  await other.sync();
  expect([...cloud.docs.keys()].filter((k) => k.startsWith('users/guest/scripts'))).toEqual([]);
});
