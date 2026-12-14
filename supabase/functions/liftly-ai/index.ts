// Liftly AI endpoint as a Supabase Edge Function (name: liftly-ai).
// Only signed-in Liftly users can call it; each person gets AI_DAILY_LIMIT requests per day (UTC).
// Secrets (Edge Functions -> Secrets): ANTHROPIC_API_KEY and/or GEMINI_API_KEY, AI_DAILY_LIMIT, CLAUDE_MODEL, GEMINI_MODEL, ALLOWED_ORIGIN (optional).
// The provider is configuration, not code: AI_PROVIDER picks the default (anthropic or gemini), and AI_PROVIDER_MEAL / _COACH / _FOOD /
// _PHOTO can pick a different one per kind of request. AI_ALLOW_OVERRIDE=1 lets a signed-in request name a provider and model from
// AI_MODEL_ALLOWLIST (used only to compare providers); it is off by default. Every reply carries `meta` saying which model answered.
// SUPABASE_URL and SUPABASE_ANON_KEY are provided by Supabase automatically. LIFTLY_PUBLIC_KEY (the site's publishable key,
// set by the GitHub workflow) is preferred, for projects where the legacy anon key is turned off.
const MODEL_DEFAULT = 'claude-haiku-5-5';
const GEMINI_DEFAULT = 'gemini-3.5-flash-lite';
const MAX_PROMPT = 60000;
const MODEL_ALLOWLIST_DEFAULT = 'claude-haiku-5-5,gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-2.5-flash-lite';
const MAX_IMAGE_B64 = 2_800_000;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

function cors(req: Request) {
  const allowed = (Deno.env.get('ALLOWED_ORIGIN') || '').split(',').map((s) => s.trim()).filter(Boolean);
  const origin = req.headers.get('origin') || '';
  const allow = !allowed.length || allowed.includes(origin) ? (origin || '*') : allowed[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

Deno.serve(async (req) => {
  const base = cors(req);
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), {
    status, headers: { ...base, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: base });
  if (req.method !== 'POST') return reply(405, { code: 'method', message: 'Use POST.' });

  const SUPA = (Deno.env.get('SUPABASE_URL') || '').replace(/\/$/, '');
  const ANON = Deno.env.get('LIFTLY_PUBLIC_KEY') || Deno.env.get('SUPABASE_ANON_KEY') || '';
  // Provider: Anthropic (ANTHROPIC_API_KEY) or Google Gemini (GEMINI_API_KEY). AI_PROVIDER picks one when both are set.
  const AKEY = Deno.env.get('ANTHROPIC_API_KEY') || '';
  const GKEY = Deno.env.get('GEMINI_API_KEY') || '';
  const choose = (pick: string) => (pick === 'gemini' && GKEY ? 'gemini' : pick === 'anthropic' && AKEY ? 'anthropic' : AKEY ? 'anthropic' : GKEY ? 'gemini' : '');
  if (!SUPA || !ANON || !choose((Deno.env.get('AI_PROVIDER') || '').toLowerCase())) return reply(503, { code: 'not_granted', message: 'AI is not switched on for this site yet.' });

  // 1) Who is asking?
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return reply(401, { code: 'not_granted', message: 'Please sign in to use the coach.' });
  const asUser = { apikey: ANON, Authorization: `Bearer ${token}` };
  let user: { id?: string } | null = null;
  try {
    const u = await fetch(`${SUPA}/auth/v1/user`, { headers: asUser });
    if (!u.ok) return reply(401, { code: 'not_granted', message: 'Your sign-in expired. Please sign in again.' });
    user = await u.json();
  } catch {
    return reply(502, { code: 'error', message: 'Could not check your sign-in. Try again.' });
  }
  if (!user || !user.id) return reply(401, { code: 'not_granted', message: 'Please sign in again.' });

  // 2) Validate the request.
  let body: any;
  try { body = await req.json(); } catch { return reply(400, { code: 'bad_request', message: 'Bad request.' }); }
  const prompt = typeof body.prompt === 'string' ? body.prompt : '';
  if (!prompt.trim() || prompt.length > MAX_PROMPT) return reply(400, { code: 'bad_request', message: 'The question is empty or too long.' });
  const images = Array.isArray(body.images) ? body.images.slice(0, 2) : [];
  for (const im of images) {
    if (!im || !IMAGE_TYPES.has(im.type) || typeof im.data !== 'string' || im.data.length > MAX_IMAGE_B64 || !/^[A-Za-z0-9+/=]+$/.test(im.data)) {
      return reply(400, { code: 'bad_request', message: 'That photo could not be used. Try a JPEG or PNG under 2 MB.' });
    }
  }
  const kind = ['coach', 'food', 'photo', 'meal'].includes(body.kind) ? body.kind : 'coach';
  const maxTokens = kind === 'meal' ? 2000 : body.json ? 600 : 900;
  // Which provider and model: per-kind setting, else the default; an allowlisted per-request override only when switched on.
  let provider = choose((Deno.env.get('AI_PROVIDER_' + kind.toUpperCase()) || Deno.env.get('AI_PROVIDER') || '').toLowerCase());
  let model = provider === 'gemini' ? (Deno.env.get('GEMINI_MODEL') || GEMINI_DEFAULT) : (Deno.env.get('CLAUDE_MODEL') || MODEL_DEFAULT);
  if (Deno.env.get('AI_ALLOW_OVERRIDE') === '1' && body.model) {
    const allow = (Deno.env.get('AI_MODEL_ALLOWLIST') || MODEL_ALLOWLIST_DEFAULT).split(',').map((x) => x.trim()).filter(Boolean);
    const want = String(body.model);
    const wantProvider = want.startsWith('gemini') ? 'gemini' : want.startsWith('claude') ? 'anthropic' : '';
    if (!allow.includes(want) || !wantProvider || !choose(wantProvider) || choose(wantProvider) !== wantProvider) return reply(400, { code: 'bad_request', message: 'That model is not available here.' });
    provider = wantProvider; model = want;
  }
  if (!provider) return reply(503, { code: 'not_granted', message: 'AI is not switched on for this site yet.' });

  // 3) Daily cap per person (row-level security limits rows to their owner).
  const limit = Math.max(1, Number(Deno.env.get('AI_DAILY_LIMIT')) || 40);
  const since = new Date(); since.setUTCHours(0, 0, 0, 0);
  try {
    const c = await fetch(`${SUPA}/rest/v1/liftly_ai_usage?select=id&user_id=eq.${encodeURIComponent(user.id)}&created_at=gte.${encodeURIComponent(since.toISOString())}`,
      { headers: { ...asUser, Prefer: 'count=exact', Range: '0-0' } });
    if (!c.ok && c.status !== 416) throw new Error('usage ' + c.status);
    const used = Number(((c.headers.get('content-range') || '*/0').split('/')[1]) || 0);
    if (used >= limit) return reply(429, { code: 'rate_limited', message: `You've used today's ${limit} AI requests. They reset at 05:30 IST (midnight UTC).` });
    const insert = (row: Record<string, unknown>) => fetch(`${SUPA}/rest/v1/liftly_ai_usage`, {
      method: 'POST', headers: { ...asUser, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(row),
    });
    let ins = await insert({ user_id: user.id, kind, provider, model });
    if (!ins.ok) ins = await insert({ user_id: user.id, kind }); // provider/model columns not there yet: still count the request
    if (!ins.ok) throw new Error('usage insert ' + ins.status);
  } catch (e) {
    console.error('usage check failed', e);
    return reply(503, { code: 'error', message: 'The coach is unavailable right now. Try again later.' });
  }

  // 4) Ask the chosen model.
  const t0 = Date.now();
  try {
    const out = provider === 'gemini' ? await askGemini(GKEY, model, prompt, images, maxTokens, !!body.json) : await askAnthropic(AKEY, model, prompt, images, maxTokens);
    if (out.status === 429) return reply(429, { code: 'rate_limited', message: 'The AI is busy. Try again in a minute.' });
    if (out.status !== 200) return reply(502, { code: 'error', message: 'The AI request failed. Try again.' });
    return reply(200, { text: out.text, truncated: out.truncated, meta: { provider, model, ms: Date.now() - t0, tokensIn: out.tokensIn ?? null, tokensOut: out.tokensOut ?? null } });
  } catch (e) {
    console.error(provider + ' fetch failed', e);
    return reply(502, { code: 'error', message: 'Could not reach the AI. Try again.' });
  }
});

async function askAnthropic(key: string, model: string, prompt: string, images: any[], maxTokens: number) {
  const content = [
    ...images.map((im: any) => ({ type: 'image', source: { type: 'base64', media_type: im.type, data: im.data } })),
    { type: 'text', text: prompt },
  ];
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model, max_tokens: maxTokens, messages: [{ role: 'user', content }] }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { console.error('anthropic error', r.status, data?.error?.type); return { status: r.status === 429 || r.status === 529 ? 429 : 502, text: '', truncated: false }; }
  const text = (data.content || []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('').trim();
  return { status: 200, text, truncated: data.stop_reason === 'max_tokens', tokensIn: data.usage?.input_tokens, tokensOut: data.usage?.output_tokens };
}

async function askGemini(key: string, model: string, prompt: string, images: any[], maxTokens: number, json: boolean) {
  const parts = [
    ...images.map((im: any) => ({ inline_data: { mime_type: im.type, data: im.data } })),
    { text: prompt },
  ];
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { maxOutputTokens: maxTokens, ...(json ? { responseMimeType: 'application/json' } : {}) } }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { console.error('gemini error', r.status, data?.error?.status); return { status: r.status === 429 ? 429 : 502, text: '', truncated: false }; }
  const cand = (data.candidates || [])[0] || {};
  const text = ((cand.content || {}).parts || []).map((p: any) => p.text || '').join('').trim();
  const u = data.usageMetadata || {};
  return { status: text ? 200 : 502, text, truncated: cand.finishReason === 'MAX_TOKENS', tokensIn: u.promptTokenCount, tokensOut: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0) };
}
