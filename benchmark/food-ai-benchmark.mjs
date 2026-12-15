#!/usr/bin/env node
// Liftly food-AI benchmark. Compares models on representative Indian meal entries, using the same prompt the app sends
// (LiftlyResearch.mealPrompt) and the same post-processing (LiftlyResearch.normalizeMealParse recomputes calories from
// ingredient-level reference data). It makes real API calls, so it needs ANTHROPIC_API_KEY and/or GEMINI_API_KEY in the
// environment (GitHub: Settings -> Secrets). Nothing is written anywhere except ./benchmark-out.
//
//   node benchmark/food-ai-benchmark.mjs                     all models whose key is present
//   node benchmark/food-ai-benchmark.mjs --models claude-haiku-5-5,gemini-3.5-flash-lite --repeat 3
//   node benchmark/food-ai-benchmark.mjs --mock               scoring pipeline check with fake providers (no network, NOT a result)
//
// The reference answers are computed from Liftly's ingredient table for a typical home recipe. They are a shared yardstick,
// not laboratory values, so read the scores as "which model agrees best with a sensible reference", not as absolute truth.
import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..');
const args = process.argv.slice(2), flag = (n) => args.includes('--' + n), opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };

// Prices in USD per 1M tokens. Checked against the providers' pricing pages on 2026-12-14; check again before relying on them.
// Gemini output prices include thinking tokens. Claude Haiku 5.5 is the price for prompts up to 100k tokens (ours are far below).
const PRICES = {
  'claude-haiku-5-5':      { provider: 'anthropic', in: 0.10, out: 0.50, src: 'https://platform.claude.com/docs/en/about-claude/pricing' },
  // Larger Claude model, run only when named with --models (about 20x the price): shows whether a bigger model is worth it.
  'claude-sonnet-5-5':     { provider: 'anthropic', in: 2.00, out: 10.00, src: 'https://platform.claude.com/docs/en/about-claude/pricing', optIn: true },
  'gemini-3.5-flash-lite': { provider: 'gemini',    in: 0.30, out: 2.50, src: 'https://ai.google.dev/gemini-api/docs/pricing' },
  'gemini-3.1-flash-lite': { provider: 'gemini',    in: 0.25, out: 1.50, src: 'https://ai.google.dev/gemini-api/docs/pricing' },
  'gemini-2.5-flash-lite': { provider: 'gemini',    in: 0.10, out: 0.40, src: 'https://ai.google.dev/gemini-api/docs/pricing' },
};
if (opt('prices')) Object.assign(PRICES, JSON.parse(fs.readFileSync(opt('prices'), 'utf8')));

// --- load the app's own pure code ---
const sandbox = { window: {} }; vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root, 'liftly-research.js'), 'utf8'), sandbox);
const R = sandbox.window.LiftlyResearch;
// The 30 core entries plus the South Indian homemade vegetarian set (tag south-veg), unless --cases names other files.
const caseFiles = (opt('cases', '') || 'cases.json,cases-south-veg.json').split(',').filter(Boolean);
const cases = caseFiles.flatMap((f) => JSON.parse(fs.readFileSync(path.isAbsolute(f) ? f : path.join(here, f), 'utf8')).cases);

// --- reference values from the ingredient table ---
function refTotals(ings) {
  const a = { kcal: 0, p: 0, c: 0, f: 0 };
  for (const [n, g] of ings) { const r = R.findIngredient(n); if (!r) throw new Error('reference ingredient missing: ' + n); a.kcal += r.kcal * g / 100; a.p += r.p * g / 100; a.c += r.c * g / 100; a.f += r.f * g / 100; }
  return a;
}
for (const c of cases) for (const t of c.items) { t.ref = refTotals(t.ings); t.keyIngs = t.ings.map(([n]) => R.findIngredient(n).name).filter((n) => n !== 'vegetable oil'); }

// --- providers (same request shape as the Edge Function) ---
// Provider error text, shortened, with anything that looks like a key removed (keys are sent in headers, never in URLs).
function safeMsg(m) { return String(m || '').replace(/AIza[0-9A-Za-z_-]{10,}|sk-ant-[0-9A-Za-z_-]{10,}/g, '[key]').replace(/\s+/g, ' ').slice(0, 220); }
async function callModel(model, prompt) {
  const pr = PRICES[model]; if (!pr) throw new Error('no price entry for ' + model);
  const t0 = Date.now();
  if (pr.provider === 'anthropic') {
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 2000, messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }] }) });
    const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error('anthropic ' + r.status + ' ' + (d?.error?.type || '') + ' ' + safeMsg(d?.error?.message));
    return { text: (d.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim(), ms: Date.now() - t0, tin: d.usage?.input_tokens || 0, tout: d.usage?.output_tokens || 0, truncated: d.stop_reason === 'max_tokens' };
  }
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 2000, responseMimeType: 'application/json' } }) });
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error('gemini ' + r.status + ' ' + (d?.error?.status || '') + ' ' + safeMsg(d?.error?.message));
  const cand = (d.candidates || [])[0] || {}, u = d.usageMetadata || {};
  return { text: ((cand.content || {}).parts || []).map((p) => p.text || '').join('').trim(), ms: Date.now() - t0, tin: u.promptTokenCount || 0, tout: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0), truncated: cand.finishReason === 'MAX_TOKENS' };
}
// Fake provider for checking the scoring pipeline only. It answers from the reference with seeded noise; its numbers mean nothing.
function mockModel(model, c, seed) {
  let s = [...(model + c.id + seed)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7); const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const bad = model.includes('2.5') ? 0.25 : model.includes('gemini') ? 0.12 : 0.08;
  const items = c.items.map((t) => ({ input: c.text, name: t.names[0], portion: '', grams: Math.round(t.grams * (1 + (rnd() - 0.5) * 0.6 * (1 + bad * 4))), unknown: rnd() < bad / 3,
    ingredients: t.ings.filter(() => rnd() > bad).map(([n, g]) => ({ name: n, grams: Math.round(g * (1 + (rnd() - 0.5) * 0.4)) })), kcal: Math.round(t.ref.kcal * (1 + (rnd() - 0.5) * 0.5)), protein: Math.round(t.ref.p), carbs: Math.round(t.ref.c), fat: Math.round(t.ref.f),
    confidence: c.ambiguous && rnd() > 0.4 ? 'low' : 'medium', assumptions: [] }));
  const text = rnd() < bad / 4 ? 'Sure! Here is the estimate: not json' : JSON.stringify({ items, questions: c.ambiguous && rnd() > 0.4 ? [{ item: items[0].name, question: 'How much oil?', options: ['little', 'usual', 'a lot'] }] : [] });
  return { text, ms: Math.round(400 + rnd() * 1200), tin: 1500, tout: 450 + Math.round(rnd() * 200), truncated: false };
}

// --- scoring ---
const words = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
const nameHit = (got, accepted) => accepted.some((a) => { const w = words(a); const g = ' ' + words(got).join(' ') + ' '; return g.includes(' ' + w.join(' ') + ' '); });
const within = (v, ref, tol) => ref > 0 && Math.abs(v - ref) / ref <= tol;
function parseJson(text) { try { const m = String(text).match(/\{[\s\S]*\}/); return m ? JSON.parse(m[0]) : null; } catch { return null; } }
function score(c, raw) {
  const out = { jsonOk: false, schemaOk: false, identified: 0, ingRecall: 0, portion: 0, kcal: 0, protein: 0, rawKcal: 0, asked: false, items: c.items.length, kcalErr: [], mealKcalErr: null };
  const j = parseJson(raw.text); if (!j) return out; out.jsonOk = true;
  out.schemaOk = Array.isArray(j.items) && j.items.length > 0 && j.items.every((x) => x && typeof x.name === 'string' && Array.isArray(x.ingredients) && Number.isFinite(Number(x.grams)));
  const parsed = R.normalizeMealParse(j); // the app's own pipeline: ingredient-level recompute
  out.asked = (parsed.questions.length > 0) || parsed.items.some((x) => x.confidence === 'low' || x.unknown);
  const rawItems = Array.isArray(j.items) ? j.items : [];
  for (const t of c.items) {
    const idx = parsed.items.findIndex((x) => nameHit(x.name, t.names) || nameHit(x.input, t.names)); const it = idx >= 0 ? parsed.items[idx] : null; if (!it || it.unknown) continue;
    out.identified++;
    const got = new Set((it.ingredients || []).map((g) => (R.findIngredient(g.name) || {}).name).filter(Boolean));
    out.ingRecall += t.keyIngs.length ? t.keyIngs.filter((n) => got.has(n)).length / t.keyIngs.length : 1;
    if (within(it.grams, t.grams, 0.25)) out.portion++;
    if (within(it.kcal, t.ref.kcal, 0.20)) out.kcal++;
    if (within(it.p, t.ref.p, 0.20) || Math.abs(it.p - t.ref.p) <= 3) out.protein++;
    const rk = Number(rawItems[idx] && rawItems[idx].kcal); if (within(rk, t.ref.kcal, 0.20)) out.rawKcal++;
    if (t.ref.kcal > 0) out.kcalErr.push(Math.abs(it.kcal - t.ref.kcal) / t.ref.kcal);
  }
  // whole-meal calories (what ends up in the day's total), whatever the split into items
  const refMeal = c.items.reduce((a, t) => a + t.ref.kcal, 0), gotMeal = parsed.items.filter((x) => !x.unknown).reduce((a, x) => a + (Number(x.kcal) || 0), 0);
  if (refMeal > 0) out.mealKcalErr = Math.abs(gotMeal - refMeal) / refMeal;
  return out;
}
const pct = (a, b) => (b ? Math.round(1000 * a / b) / 10 : null);
const q = (arr, p) => { if (!arr.length) return null; const s = [...arr].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))]; };

// --rpm N: at most N requests a minute per model, one at a time (for free tiers). A 429 is retried after a pause, up to 4 times.
const RPM = Number(opt('rpm', 0)) || 0;
const ERRS = {}; // model -> provider error text -> count (key-free)
async function callWithRetry(model, prompt) {
  for (let a = 0; ; a++) {
    try { return await callModel(model, prompt); }
    catch (e) { if (!/ 429 /.test(String(e.message) + ' ') || a >= 4) throw e; await new Promise((r) => setTimeout(r, 15000 * (a + 1))); }
  }
}
async function runModel(model, repeat, mock) {
  const rows = [], conc = RPM ? 1 : 3; const jobs = []; for (const c of cases) for (let k = 0; k < repeat; k++) jobs.push({ c, k });
  let next = 0;
  async function worker() {
    for (;;) { const i = next++; if (i >= jobs.length) return; const { c, k } = jobs[i];
      // a model that fails its first three requests (no access, no free tier) is not worth waiting on
      if (!mock && rows.length >= 3 && rows.slice(0, 3).every((r) => r.err)) { rows.push({ c, k, err: 'skipped: first 3 requests failed', raw: { text: '', ms: 0, tin: 0, tout: 0 }, s: null }); continue; }
      let raw, err = '';
      const started = Date.now();
      try { raw = mock ? mockModel(model, c, k) : await callWithRetry(model, R.mealPrompt(c.text, {})); } catch (e) { err = String(e.message || e); raw = { text: '', ms: 0, tin: 0, tout: 0 }; const m = (ERRS[model] = ERRS[model] || {}); m[err] = (m[err] || 0) + 1; }
      rows.push({ c, k, err, raw, s: err ? null : score(c, raw) }); if (!mock) await new Promise((r) => setTimeout(r, RPM ? Math.max(0, 60000 / RPM - (Date.now() - started)) : 120)); }
  }
  await Promise.all(Array.from({ length: conc }, worker));
  return rows;
}
function summarize(model, rows) {
  const ok = rows.filter((r) => r.s), pr = PRICES[model], n = rows.length;
  const sum = (f, sel = ok) => sel.reduce((a, r) => a + f(r.s), 0);
  const items = sum((s) => s.items), reg = ok.filter((r) => r.c.tags.includes('regional')), regItems = sum((s) => s.items, reg);
  const amb = ok.filter((r) => r.c.ambiguous), clear = ok.filter((r) => !r.c.ambiguous);
  const cost = rows.reduce((a, r) => a + (r.raw.tin * pr.in + r.raw.tout * pr.out) / 1e6, 0);
  return { model, provider: pr.provider, requests: n, failed: n - ok.length, errors: [...new Set(rows.filter((r) => r.err).map((r) => r.err))].slice(0, 3),
    jsonValidPct: pct(ok.filter((r) => r.s.jsonOk).length, n), schemaValidPct: pct(ok.filter((r) => r.s.schemaOk).length, n),
    identificationPct: pct(sum((s) => s.identified), items), ingredientRecallPct: pct(sum((s) => s.ingRecall), items),
    portionWithin25Pct: pct(sum((s) => s.portion), items), kcalWithin20AfterRecomputePct: pct(sum((s) => s.kcal), items), kcalWithin20ModelStatedPct: pct(sum((s) => s.rawKcal), items), proteinOkPct: pct(sum((s) => s.protein), items),
    regionalIdentificationPct: pct(sum((s) => s.identified, reg), regItems), regionalCases: reg.length,
    kcalMedianErrPct: (() => { const e = ok.flatMap((r) => r.s.kcalErr); return e.length ? Math.round(q(e, 0.5) * 1000) / 10 : null; })(),
    mealKcalMedianErrPct: (() => { const e = ok.map((r) => r.s.mealKcalErr).filter((x) => x != null); return e.length ? Math.round(q(e, 0.5) * 1000) / 10 : null; })(),
    mealKcalWithin20Pct: pct(ok.filter((r) => r.s.mealKcalErr != null && r.s.mealKcalErr <= 0.2).length, ok.length),
    southVeg: (() => { const sv = ok.filter((r) => r.c.tags.includes('south-veg')), si = sum((s) => s.items, sv); return { cases: sv.length, identificationPct: pct(sum((s) => s.identified, sv), si), ingredientRecallPct: pct(sum((s) => s.ingRecall, sv), si), kcalWithin20Pct: pct(sum((s) => s.kcal, sv), si), proteinOkPct: pct(sum((s) => s.protein, sv), si), mealKcalWithin20Pct: pct(sv.filter((r) => r.s.mealKcalErr != null && r.s.mealKcalErr <= 0.2).length, sv.length) }; })(),
    flagsAmbiguousPct: pct(amb.filter((r) => r.s.asked).length, amb.length), falseAlarmPct: pct(clear.filter((r) => r.s.asked).length, clear.length),
    latencyP50ms: q(rows.map((r) => r.raw.ms).filter(Boolean), 0.5), latencyP95ms: q(rows.map((r) => r.raw.ms).filter(Boolean), 0.95),
    tokensInAvg: Math.round(rows.reduce((a, r) => a + r.raw.tin, 0) / n), tokensOutAvg: Math.round(rows.reduce((a, r) => a + r.raw.tout, 0) / n),
    costTotalUsd: Math.round(cost * 1e5) / 1e5, costPer1000EntriesUsd: Math.round(cost / n * 1000 * 100) / 100, priceInOut: `${pr.in}/${pr.out} per 1M tokens`, priceSource: pr.src };
}

const mock = flag('mock'), repeat = Number(opt('repeat', 1)) || 1;
const wanted = (opt('models', '') || '').split(',').filter(Boolean);
let models = (wanted.length ? wanted : Object.keys(PRICES).filter((m) => !PRICES[m].optIn)).filter((m) => PRICES[m]);
if (!mock) models = models.filter((m) => process.env[PRICES[m].provider === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'GEMINI_API_KEY']);
if (!models.length) { console.error('No models to run: set ANTHROPIC_API_KEY and/or GEMINI_API_KEY (or use --mock to check the scoring only).'); process.exit(2); }
const results = []; const outDir = path.join(process.cwd(), 'benchmark-out'); fs.mkdirSync(outDir, { recursive: true });
for (const m of models) { console.error('running', m, mock ? '(MOCK)' : ''); const rows = await runModel(m, repeat, mock); results.push({ summary: summarize(m, rows), rows }); }
const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
const summaries = results.map((r) => r.summary);
fs.writeFileSync(path.join(outDir, `summary-${stamp}${mock ? '-MOCK' : ''}.json`), JSON.stringify({ generatedAt: new Date().toISOString(), mock, repeat, cases: cases.length, summaries }, null, 1));
fs.writeFileSync(path.join(outDir, `details-${stamp}${mock ? '-MOCK' : ''}.json`), JSON.stringify(results.map((r) => ({ model: r.summary.model, rows: r.rows.map((x) => ({ id: x.c.id, k: x.k, err: x.err, ms: x.raw.ms, tin: x.raw.tin, tout: x.raw.tout, score: x.s, text: x.raw.text.slice(0, 3000) })) })), null, 1));
const cols = [['model', 'Model'], ['identificationPct', 'Dish ID %'], ['ingredientRecallPct', 'Ingredient recall %'], ['portionWithin25Pct', 'Portion ±25% %'], ['kcalWithin20AfterRecomputePct', 'kcal ±20% (after recompute) %'], ['kcalWithin20ModelStatedPct', 'kcal ±20% (model’s own) %'], ['proteinOkPct', 'Protein ±20% or ±3 g %'], ['kcalMedianErrPct', 'Median kcal error %'], ['mealKcalWithin20Pct', 'Whole meal kcal ±20% %'], ['regionalIdentificationPct', 'Regional names %'], ['schemaValidPct', 'Valid structure %'], ['flagsAmbiguousPct', 'Flags ambiguity %'], ['falseAlarmPct', 'False alarms %'], ['latencyP50ms', 'p50 ms'], ['latencyP95ms', 'p95 ms'], ['costPer1000EntriesUsd', 'USD per 1000 entries']];
let md = `# Liftly food AI benchmark${mock ? ' (MOCK: scoring pipeline check, not a result)' : ''}\n\n${cases.length} entries × ${repeat} run(s) per model. Reference values come from Liftly's ingredient table (typical home recipe), not a laboratory.\n\n| ${cols.map((c) => c[1]).join(' | ')} |\n|${cols.map(() => '---').join('|')}|\n`;
for (const s of summaries) md += `| ${cols.map((c) => s[c[0]] ?? '–').join(' | ')} |\n`;
md += `\n## South Indian homemade vegetarian set\n\n| Model | Entries | Dish ID % | Ingredient recall % | kcal ±20% % | Protein ok % | Whole meal kcal ±20% % |\n|---|---|---|---|---|---|---|\n`;
for (const s of summaries) { const v = s.southVeg; md += `| ${s.model} | ${v.cases} | ${v.identificationPct ?? '–'} | ${v.ingredientRecallPct ?? '–'} | ${v.kcalWithin20Pct ?? '–'} | ${v.proteinOkPct ?? '–'} | ${v.mealKcalWithin20Pct ?? '–'} |\n`; }
md += `\nPrices used (per 1M tokens in/out): ${summaries.map((s) => `${s.model} ${s.priceInOut}`).join('; ')}. Sources: ${[...new Set(summaries.map((s) => s.priceSource))].join(', ')}.\nFailed requests: ${summaries.map((s) => `${s.model} ${s.failed}`).join(', ')}.\n`;
for (const [m, e] of Object.entries(ERRS)) md += `\nErrors from ${m}: ${Object.entries(e).map(([t, n]) => `${n} × ${t}`).join('; ')}\n`;
fs.writeFileSync(path.join(outDir, `report-${stamp}${mock ? '-MOCK' : ''}.md`), md);
console.log(md);
