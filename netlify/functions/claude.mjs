// Liftly AI endpoint: POST /api/claude
// Only signed-in Liftly users can call it, and each person gets AI_DAILY_LIMIT requests per day (UTC).
// The Anthropic API key stays here on the server and is never sent to the browser.
const MODEL_DEFAULT = 'claude-haiku-5-5';
const MAX_PROMPT = 60000;          // characters
const MAX_IMAGE_B64 = 2_800_000;   // ~2 MB per image
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

const reply = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
});

export default async (req) => {
  if (req.method !== 'POST') return reply(405, { code: 'method', message: 'Use POST.' });
  const env = (k) => process.env[k] || '';
  const SUPA = env('SUPABASE_URL').replace(/\/$/, ''), ANON = env('SUPABASE_ANON_KEY'), KEY = env('ANTHROPIC_API_KEY');
  if (!SUPA || !ANON || !KEY) return reply(503, { code: 'not_granted', message: 'The AI coach is not switched on for this site yet.' });

  // 1) Who is asking? Verify the Supabase session token.
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return reply(401, { code: 'not_granted', message: 'Please sign in to use the coach.' });
  const asUser = { apikey: ANON, Authorization: `Bearer ${token}` };
  let user;
  try {
    const u = await fetch(`${SUPA}/auth/v1/user`, { headers: asUser });
    if (!u.ok) return reply(401, { code: 'not_granted', message: 'Your sign-in expired. Please sign in again.' });
    user = await u.json();
  } catch {
    return reply(502, { code: 'error', message: 'Could not check your sign-in. Try again.' });
  }
  if (!user || !user.id) return reply(401, { code: 'not_granted', message: 'Please sign in again.' });

  // 2) Validate the request.
  let body;
  try { body = await req.json(); } catch { return reply(400, { code: 'bad_request', message: 'Bad request.' }); }
  const prompt = typeof body.prompt === 'string' ? body.prompt : '';
  if (!prompt.trim() || prompt.length > MAX_PROMPT) return reply(400, { code: 'bad_request', message: 'The question is empty or too long.' });
  const images = Array.isArray(body.images) ? body.images.slice(0, 2) : [];
  for (const im of images) {
    if (!im || !IMAGE_TYPES.has(im.type) || typeof im.data !== 'string' || im.data.length > MAX_IMAGE_B64 || !/^[A-Za-z0-9+/=]+$/.test(im.data)) {
      return reply(400, { code: 'bad_request', message: 'That photo could not be used. Try a JPEG or PNG under 2 MB.' });
    }
  }
  const kind = ['coach', 'food', 'photo'].includes(body.kind) ? body.kind : 'coach';

  // 3) Daily cap per person (rows are visible only to their owner via row-level security).
  const limit = Math.max(1, Number(env('AI_DAILY_LIMIT')) || 40);
  const since = new Date(); since.setUTCHours(0, 0, 0, 0);
  try {
    const c = await fetch(`${SUPA}/rest/v1/liftly_ai_usage?select=id&user_id=eq.${encodeURIComponent(user.id)}&created_at=gte.${encodeURIComponent(since.toISOString())}`,
      { headers: { ...asUser, Prefer: 'count=exact', Range: '0-0' } });
    const used = Number(((c.headers.get('content-range') || '*/0').split('/')[1]) || 0);
    if (!c.ok && c.status !== 416) throw new Error('usage ' + c.status);
    if (used >= limit) return reply(429, { code: 'rate_limited', message: `You've used today's ${limit} AI requests. They reset at 05:30 IST (midnight UTC).` });
    const ins = await fetch(`${SUPA}/rest/v1/liftly_ai_usage`, {
      method: 'POST', headers: { ...asUser, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ user_id: user.id, kind })
    });
    if (!ins.ok) throw new Error('usage insert ' + ins.status);
  } catch (e) {
    console.error('usage check failed', e);
    return reply(503, { code: 'error', message: 'The coach is unavailable right now. Try again later.' });
  }

  // 4) Ask Claude.
  const content = [
    ...images.map((im) => ({ type: 'image', source: { type: 'base64', media_type: im.type, data: im.data } })),
    { type: 'text', text: prompt }
  ];
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: env('CLAUDE_MODEL') || MODEL_DEFAULT, max_tokens: body.json ? 600 : 900, messages: [{ role: 'user', content }] })
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      console.error('anthropic error', r.status, data && data.error && data.error.type);
      if (r.status === 429 || r.status === 529) return reply(429, { code: 'rate_limited', message: 'The AI is busy. Try again in a minute.' });
      return reply(502, { code: 'error', message: 'The AI request failed. Try again.' });
    }
    const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
    return reply(200, { text, truncated: data.stop_reason === 'max_tokens' });
  } catch (e) {
    console.error('anthropic fetch failed', e);
    return reply(502, { code: 'error', message: 'Could not reach the AI. Try again.' });
  }
};

export const config = { path: '/api/claude' };
