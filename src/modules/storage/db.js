// Everything the app keeps on the device. Cloud sync copies from here.
import { openDB } from 'idb';

let opening;
export function db() {
  opening ||= openDB('prompter9', 1, {
    upgrade(d) {
      d.createObjectStore('scripts', { keyPath: 'id' });
      d.createObjectStore('drafts', { keyPath: 'id' }); // unsaved editor changes
      d.createObjectStore('files', { keyPath: 'scriptId' }); // the original uploaded documents
      d.createObjectStore('recordings', { keyPath: 'id' });
      d.createObjectStore('videos', { keyPath: 'id' });
      d.createObjectStore('chunks', { keyPath: ['takeId', 'n'] }); // a recording in progress
      d.createObjectStore('tombstones', { keyPath: 'id' }); // deletions waiting to reach the cloud
      d.createObjectStore('kv');
    },
    terminated() {
      opening = null;
    },
  });
  return opening;
}

export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

const listeners = new Set();
export const onChange = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const changed = (what) => listeners.forEach((fn) => fn(what));

export const kvGet = async (key, fallback) => (await (await db()).get('kv', key)) ?? fallback;
export const kvSet = async (key, value) => (await db()).put('kv', value, key);

/** Storage the app gives each user: 50 GB on the device, and 50 GB of videos in the cloud. */
export const STORAGE_LIMIT = 50 * 1024 ** 3;

/** `device` is how much this browser will really let the app hold, which can be less than the limit. */
export async function storageEstimate() {
  const e = (await navigator.storage?.estimate?.().catch(() => null)) || {};
  const used = e.usage || 0;
  const device = e.quota || Infinity;
  return { used, device, limit: STORAGE_LIMIT, free: Math.max(0, Math.min(STORAGE_LIMIT, device) - used) };
}

export const askToPersist = () => navigator.storage?.persist?.().catch(() => false);

export function storageMessage(error) {
  if (error?.name === 'QuotaExceededError') return 'This device is out of storage for the app. Delete or download old recordings, then try again.';
  if (error?.name === 'InvalidStateError') return 'The browser closed the app’s storage. Reload the page.';
  return error?.message || 'The browser could not save this.';
}

export function formatBytes(n) {
  if (!n) return '0 MB';
  const mb = n / 1048576;
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : mb >= 10 ? `${Math.round(mb)} MB` : `${mb.toFixed(1)} MB`;
}
