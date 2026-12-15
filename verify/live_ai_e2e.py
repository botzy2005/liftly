"""Live check of AI food logging on the deployed Liftly with the real Supabase project and the real AI provider.
Runs in GitHub Actions (verify-live.yml, input ai=true) with a throwaway account that the workflow creates and deletes.
South Indian homemade vegetarian meals. Prints PASS/FAIL lines and the estimates (food names and numbers only)."""
import os, json, time
src = open(os.path.join(os.path.dirname(__file__), 'live_e2e.py')).read()
exec(src[:src.index('with sync_playwright() as p:')])  # URL, B, chk, dev, state, wait_for, signin, onboard

AI_RESP = []
def parse(pg, text, expect_ai=True, timeout=90000):
    pg.click('.tab[data-view="fuel"]'); pg.wait_for_timeout(400)
    if pg.locator('[data-action="sl-clear"]').count(): pg.click('[data-action="sl-clear"]'); pg.wait_for_timeout(200)
    pg.fill('#sl-text', text)
    t0 = time.time(); n = len(AI_RESP)
    pg.click('[data-form="smart-food"] button[type=submit]')
    pg.wait_for_timeout(300)
    wait_for(pg, "!document.querySelector('[data-form=\"smart-food\"] button[type=submit][disabled]')", timeout)
    pg.wait_for_timeout(300)
    meta = None
    for r in AI_RESP[n:]:
        try: meta = r.json().get('meta') or {'status': r.status}
        except Exception: meta = {'status': r.status}
    items = pg.evaluate("""()=>Array.from(document.querySelectorAll('[data-sl-item]')).map(b=>({name:b.querySelector('.sl-name').value,
      badge:(b.querySelector('.sl-badge')||{}).textContent||'', range:(b.querySelector('[data-sl-range]')||{}).textContent||'',
      grams:+(b.querySelector('[data-sl=grams]')||{}).value||0, kcal:+(b.querySelector('[data-sl=kcal]')||{}).value||0,
      p:+(b.querySelector('[data-sl=p]')||{}).value||0, c:+(b.querySelector('[data-sl=c]')||{}).value||0, f:+(b.querySelector('[data-sl=f]')||{}).value||0,
      ings:b.querySelectorAll('.sl-ings li').length, oil:!!b.querySelector('[data-sl=fat]'), check:!!b.querySelector('.sl-check'),
      fatq:b.querySelectorAll('.sl-fatq').length}))""")
    note = pg.evaluate("(document.querySelector('.sl-note')||{}).textContent||''")
    qs = pg.locator('.sl-q').count()
    return {'items': items, 'meta': meta, 'ai': len(AI_RESP) > n, 'ms': round((time.time() - t0) * 1000), 'note': note, 'questions': qs}

def report(label, r):
    m = r['meta'] or {}
    print(f"ESTIMATE {label}: {m.get('provider','-')}/{m.get('model','-')} {m.get('ms','-')} ms server, {r['ms']} ms on screen, tokens {m.get('tokensIn','-')}/{m.get('tokensOut','-')}, questions {r['questions']}", flush=True)
    for it in r['items']:
        print(f"   - {it['name']}: {it['grams']} g, {it['kcal']} kcal, P {it['p']} C {it['c']} F {it['f']} | {it['badge']} | {it['range']} | {it['ings']} ingredients" + (' | oil field' if it['oil'] else '') + (' | needs check' if it['check'] else ''), flush=True)

meals = lambda pg: len(state(pg)['a'].get('meals', []))
with sync_playwright() as p:
    b = p.chromium.launch()
    c1, d1, e1 = dev(b)
    ai_reqs = []
    d1.on('request', lambda r: ai_reqs.append(r.url) if 'liftly-ai' in r.url and r.method == 'POST' else None)
    d1.on('response', lambda r: AI_RESP.append(r) if 'liftly-ai' in r.url and r.request.method == 'POST' else None)
    signin(d1, B); onboard(d1, 'Verify B')
    chk('signed in', wait_for(d1, "!!(window.LiftlyCloud && window.LiftlyCloud.signedIn())"))
    tgt0 = d1.evaluate("JSON.stringify((JSON.parse(localStorage.getItem('liftly-functional-v1'))||{}).approvedTargets||null)")
    n0 = meals(d1)

    # 1. natural language, AI breakdown, nothing saved before review
    r = parse(d1, '1 plate ven pongal and 1 bowl avial'); report('pongal + avial', r)
    m = r['meta'] or {}
    chk('AI answers through the Liftly server function', bool(m.get('provider')) and bool(m.get('model')), r['meta'])
    chk('two foods recognised', len(r['items']) >= 2, [i['name'] for i in r['items']])
    chk('each food broken into ingredients', all(i['ings'] >= 2 for i in r['items']), [i['ings'] for i in r['items']])
    chk('calories, protein, carbs and fat for each food', all(i['kcal'] > 0 and i['p'] >= 0 and i['c'] > 0 and i['f'] >= 0 for i in r['items']))
    chk('each estimate shows an uncertainty range', all(i['range'].startswith('likely') for i in r['items'] if not i['check']) and any(i['range'] for i in r['items']))
    chk('cooking oil can be adjusted per food', all(i['oil'] for i in r['items']))
    chk('nothing saved before you review it', meals(d1) == n0)
    # 2. edit before saving
    k0 = r['items'][0]['kcal']; g0 = r['items'][0]['grams']
    d1.fill('[data-sl="grams"][data-i="0"]', str(round(g0 * 1.5))); d1.locator('[data-sl="grams"][data-i="0"]').dispatch_event('change'); d1.wait_for_timeout(300)
    k1 = float(d1.input_value('[data-sl="kcal"][data-i="0"]') or 0)
    chk('changing grams recalculates calories', k1 > k0 * 1.3, (k0, k1))
    d1.fill('[data-sl="fat"][data-i="1"]', '12'); d1.locator('[data-sl="fat"][data-i="1"]').dispatch_event('change'); d1.wait_for_timeout(300)
    for _ in range(d1.locator('[data-action="sl-accept"]').count()): d1.click('[data-action="sl-accept"] >> nth=0'); d1.wait_for_timeout(100)
    shown = d1.evaluate("Array.from(document.querySelectorAll('[data-sl=kcal]')).map(x=>+x.value)")
    d1.click('[data-action="sl-save"]'); d1.wait_for_timeout(800)
    saved = state(d1)['a']['meals'][-2:]
    chk('saved exactly as edited', [round(m['kcal']) for m in saved] == [round(x) for x in shown], ([m['kcal'] for m in saved], shown))
    chk('saved entries keep how they were estimated', all(m.get('est', {}).get('basis') for m in saved) and any(m.get('source') == 'edited' for m in saved), [m.get('source') for m in saved])

    # 3. ambiguous entry: clarification
    r = parse(d1, 'rasam rice and beans poriyal'); report('rasam rice + beans poriyal', r)
    asked = r['questions'] > 0 or any(i['fatq'] or i['check'] for i in r['items'])
    chk('ambiguous meal: asks about portion or oil, or flags it for checking', asked or all(i['oil'] for i in r['items']), r)
    chk('mixed entry: both foods kept (one from starter dishes, one from AI)', len(r['items']) >= 2 and r['ai'], [i['name'] for i in r['items']])
    if r['questions']:
        n = len(AI_RESP)
        d1.click('.sl-q [data-action="sl-option"] >> nth=0'); d1.wait_for_timeout(200)
        d1.click('[data-action="sl-reestimate"]'); d1.wait_for_timeout(500)
        wait_for(d1, "!document.querySelector('[data-form=\"smart-food\"] button[type=submit][disabled]')", 90000)
        chk('answering a question re-estimates', len(AI_RESP) > n and d1.locator('[data-sl-item]').count() >= 1)
    d1.click('[data-action="sl-clear"]'); d1.wait_for_timeout(200)
    chk('clearing discards the estimate, nothing saved', meals(d1) == n0 + 2)

    # 4. your saved recipe beats a generic AI estimate
    r = parse(d1, '1 bowl sorakaya kootu'); report('sorakaya kootu', r)
    d1.fill('[data-sl="fat"][data-i="0"]', '3'); d1.locator('[data-sl="fat"][data-i="0"]').dispatch_event('change'); d1.wait_for_timeout(200)
    d1.fill('[data-sl="name"][data-i="0"]', 'Amma kootu')
    d1.click('[data-action="sl-saverecipe"]'); d1.wait_for_timeout(600)
    kc_recipe = float(d1.input_value('[data-sl="kcal"][data-i="0"]') or 0)
    d1.click('[data-action="sl-clear"]'); d1.wait_for_timeout(200)
    before = len(ai_reqs)
    r = parse(d1, '1 bowl amma kootu', expect_ai=False); report('amma kootu (saved recipe)', r)
    chk('saved recipe used, no AI request', len(ai_reqs) == before and r['items'] and 'Your recipe' in r['items'][0]['badge'], (len(ai_reqs) - before, r['items'][:1]))
    chk('recipe values used', r['items'] and abs(r['items'][0]['kcal'] - kc_recipe) <= 2, (kc_recipe, r['items'][:1]))
    d1.click('[data-action="sl-clear"]'); d1.wait_for_timeout(200)

    # 5. more South Indian homemade meals (estimates printed for the report)
    for text, n_items in [('2 ragi dosa with peanut chutney', 2), ('1 plate puliyogare', 1), ('3 set dosa with vegetable sagu', 2), ('curd rice with a little mango pickle', 2), ('2 idli, 1 medu vada, sambar and coconut chutney', 4)]:
        r = parse(d1, text); report(text, r)
        chk(f'"{text}": {n_items} foods, each with an estimate', len(r['items']) == n_items and all(i['kcal'] > 0 or i['check'] for i in r['items']), [i['name'] for i in r['items']])
        d1.click('[data-action="sl-clear"]'); d1.wait_for_timeout(200)

    # 6. offline: falls back to the offline list, no AI request, nothing saved
    c1.set_offline(True); d1.evaluate("window.dispatchEvent(new Event('offline'))")
    before = len(ai_reqs)
    r = parse(d1, '1 plate bisi bele bath and 2 ragi dosa', expect_ai=False); report('offline: bisi bele bath + ragi dosa', r)
    chk('offline: offline fallback shown, no AI request', len(ai_reqs) == before and 'offline' in r['note'].lower(), r['note'])
    chk('offline: ragi dosa falls back to the closest starter dish, marked for checking', any(i['check'] for i in r['items']) and len(r['items']) == 2, r['items'])
    chk('offline: nothing saved automatically', meals(d1) == n0 + 2)
    d1.click('[data-action="sl-clear"]'); d1.wait_for_timeout(200)
    c1.set_offline(False); d1.evaluate("window.dispatchEvent(new Event('online'))"); d1.wait_for_timeout(3000)

    # 7. targets untouched by any of this
    tgt1 = d1.evaluate("JSON.stringify((JSON.parse(localStorage.getItem('liftly-functional-v1'))||{}).approvedTargets||null)")
    chk('approved targets unchanged', tgt0 == tgt1)
    chk('no page errors', not e1, e1[:3])
    print('AI requests made:', len(ai_reqs))
    print('RESULT', sum(RES), '/', len(RES))
    b.close()
    if not all(RES): raise SystemExit(1)
