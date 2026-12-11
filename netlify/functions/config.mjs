// GET /api/config: the public settings the browser needs to sign people in.
// The Supabase "anon" key is designed to be public: row-level security in Supabase protects the data.
// The Anthropic key is NOT sent; the browser only learns whether the coach is switched on.
export default async () => {
  const url = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const anon = process.env.SUPABASE_ANON_KEY || '';
  const body = url && anon
    ? { supabaseUrl: url, supabaseAnonKey: anon, ai: !!process.env.ANTHROPIC_API_KEY, aiDailyLimit: Math.max(1, Number(process.env.AI_DAILY_LIMIT) || 40) }
    : { error: 'not_configured' };
  return new Response(JSON.stringify(body), {
    status: url && anon ? 200 : 503,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
};

export const config = { path: '/api/config' };
