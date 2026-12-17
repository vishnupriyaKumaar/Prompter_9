// Runs on Vercel as part of the same deployment. It swaps your secret Deepgram key for a pass
// that works for 30 seconds, so the key itself never reaches a phone or browser.
export default async function handler(req, res) {
  const key = process.env.DEEPGRAM_API_KEY;
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') return res.status(200).json({ ready: Boolean(key) });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use GET or POST.' });
  if (!key) return res.status(503).json({ error: 'DEEPGRAM_API_KEY is not set in Vercel.' });

  // Only this app's own pages may ask.
  let from = '';
  try {
    from = new URL(req.headers.origin).host;
  } catch {
    /* no origin */
  }
  if (from !== req.headers.host) return res.status(403).json({ error: 'Not allowed.' });

  try {
    const answer = await fetch('https://api.deepgram.com/v1/auth/grant', {
      method: 'POST',
      headers: { Authorization: `Token ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl_seconds: 30 }),
    });
    if (!answer.ok) {
      console.error('Deepgram refused the key:', answer.status, await answer.text());
      return res.status(502).json({ error: 'Deepgram refused the key. It needs Member access or higher.' });
    }
    return res.status(200).json({ token: (await answer.json()).access_token });
  } catch (error) {
    console.error(error);
    return res.status(502).json({ error: 'Deepgram could not be reached.' });
  }
}
