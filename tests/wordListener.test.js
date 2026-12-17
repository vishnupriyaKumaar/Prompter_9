import { afterEach, expect, it, vi } from 'vitest';
import handler from '../api/listen.js';

const call = async (method, headers = {}) => {
  const out = {};
  const res = { setHeader() {}, status(c) { out.code = c; return this; }, json(b) { out.body = b; return out; } };
  await handler({ method, headers }, res);
  return out;
};
const home = { host: 'prompter9.vercel.app', origin: 'https://prompter9.vercel.app' };
afterEach(() => { vi.unstubAllGlobals(); delete process.env.DEEPGRAM_API_KEY; });

it('says whether a key is set, and never reveals it', async () => {
  expect(await call('GET')).toEqual({ code: 200, body: { ready: false } });
  process.env.DEEPGRAM_API_KEY = 'secret';
  expect(await call('GET')).toEqual({ code: 200, body: { ready: true } });
});
it('gives a short pass to its own pages only', async () => {
  process.env.DEEPGRAM_API_KEY = 'secret';
  const ask = vi.fn(async () => new Response(JSON.stringify({ access_token: 'pass', expires_in: 30 })));
  vi.stubGlobal('fetch', ask);
  expect((await call('POST', { host: home.host, origin: 'https://elsewhere.com' })).code).toBe(403);
  expect((await call('POST', { host: home.host })).code).toBe(403);
  expect(ask).not.toHaveBeenCalled();
  expect(await call('POST', home)).toEqual({ code: 200, body: { token: 'pass' } });
  expect(ask.mock.calls[0][1].headers.Authorization).toBe('Token secret');
});
