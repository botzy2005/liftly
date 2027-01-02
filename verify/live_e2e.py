"""Live end-to-end check of the deployed Liftly against the real Supabase project.
Runs only in GitHub Actions (verify-live.yml) with two throwaway accounts that the workflow creates and deletes.
Prints PASS/FAIL lines only: no emails, passwords or personal data."""
import os, json, time, re, datetime
from playwright.sync_api import sync_playwright
URL = os.environ['LIVE_URL'].rstrip('/') + '/'
A = (os.environ['A_EMAIL'], os.environ['A_PASS']); B = (os.environ['B_EMAIL'], os.environ['B_PASS'])
RES = []
def past_story(pg):
    # the screen after Finish: Escape skips it, then closes it
    for _ in range(2):
        if pg.locator('.fz').count(): pg.keyboard.press('Escape'); pg.wait_for_timeout(100)

def chk(name, ok, detail=''):
    RES.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + name + (' — ' + str(detail)[:600] if detail and not ok else ''), flush=True)
def dev(b):
    ctx = b.new_context(viewport={'width': 1300, 'height': 950}, accept_downloads=True); pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); return ctx, pg, errs
def state(pg):
    return pg.evaluate("""()=>{const j=k=>{try{return JSON.parse(localStorage.getItem(k)||'null')}catch(e){return null}};return {a:j('liftly-functional-v1')||{},l:j('liftly-hevy-v1')||{},r:j('liftly-research-v1')||{}}}""")
def wait_for(pg, js, t=20000):
    try: pg.wait_for_function(js, timeout=t); return True
    except Exception: return False
def signin(pg, who, view='table'):   # most of these checks look at Training as the Table; a new device opens it as the live screen
    pg.goto(URL + '#/today'); pg.wait_for_timeout(2500)
    if view: pg.evaluate("v => localStorage.getItem('liftly-view-v1') || localStorage.setItem('liftly-view-v1', JSON.stringify({pick: v}))", view)
    if not pg.locator('#liftly-gate input[name=email]').is_visible():
        b = pg.locator('[data-action="sign-in"], [data-action="open-signin"]').first
        if b.count(): b.click(); pg.wait_for_timeout(800)
    pg.fill('#liftly-gate input[name=email]', who[0]); pg.fill('#liftly-gate input[name=password]', who[1]); pg.click('#liftly-gate button[type=submit]')
    pg.wait_for_timeout(5000)
def onboard(pg, name):
    if not pg.locator('.ob-dialog').count(): return
    c = lambda: (pg.click('.ob-next'), pg.wait_for_timeout(200))
    pg.fill('#ob-name', name); pg.fill('#ob-age', '27'); pg.check('input[name=sex][value=male]', force=True); c()
    pg.fill('#ob-height', '176'); pg.fill('#ob-weight', '74.5'); c()
    pg.click('label.ob-option:has(input[value=gain])'); c()
    pg.click('label.ob-option:has(input[value=regular])'); pg.click('label.ob-option:has(input[name=days][value="4"])'); pg.click('label.ob-option:has(input[value="Home gym"])'); c()
    pg.click('.ob-next'); pg.wait_for_timeout(4000)
def log_food(pg, text, fat=None, save_recipe=False, name=None):
    pg.click('.tab[data-view="fuel"]'); pg.wait_for_timeout(500)
    pg.fill('#sl-text', text); pg.click('[data-form="smart-food"] button[type=submit]'); pg.wait_for_timeout(2500)
    if fat is not None: pg.fill('[data-sl="fat"]', str(fat)); pg.wait_for_timeout(200)
    if name: pg.fill('[data-sl="name"]', name)
    if save_recipe: pg.click('[data-action="sl-saverecipe"]'); pg.wait_for_timeout(600)
    for _ in range(pg.locator('[data-action="sl-accept"]').count()): pg.click('[data-action="sl-accept"] >> nth=0'); pg.wait_for_timeout(100)
    pg.click('[data-action="sl-save"]'); pg.wait_for_timeout(800)
def sign_out(pg):
    pg.click('.tab[data-view="progress"]'); pg.wait_for_timeout(600)
    pg.click('[data-action="sign-out"]'); pg.wait_for_timeout(400)
    if pg.locator('[data-lc="yes"]').count(): pg.click('[data-lc="yes"]')
    pg.wait_for_timeout(3000)

with sync_playwright() as p:
    b = p.chromium.launch()
    c1, d1, e1 = dev(b)
    signin(d1, A); onboard(d1, 'Verify A')
    chk('account A signs in on the live site', wait_for(d1, "!!(window.LiftlyCloud && window.LiftlyCloud.signedIn())"))
    chk('live page reports a version', wait_for(d1, "(()=>{const e=document.querySelector('[data-version]');return true})()"))
    log_food(d1, '1 bowl pappu, 2 chapati', fat=12, save_recipe=True, name='Verify pappu')
    s = state(d1)
    chk('food logging: 2 entries saved', len([m for m in s['a'].get('meals', []) if m.get('date')]) == 2, len(s['a'].get('meals', [])))
    rid = next(iter(s['r'].get('recipes', {})), None)
    chk('recipe v1 saved with 12 g oil', rid and s['r']['recipes'][rid]['fat']['grams'] == 12)
    log_food(d1, '1 bowl pappu', fat=4, save_recipe=True)
    s = state(d1); rec = s['r']['recipes'].get(rid, {})
    chk('recipe v2 saved, v1 kept', rec.get('version') == 2 and len(rec.get('versions', [])) == 1 and rec['versions'][0]['fat']['grams'] == 12, rec.get('version'))
    d1.wait_for_timeout(4000)
    # second device
    c2, d2, e2 = dev(b); signin(d2, A); d2.wait_for_timeout(4000)
    s2 = state(d2)
    chk('second device receives the food log', len(s2['a'].get('meals', [])) == 3, len(s2['a'].get('meals', [])))
    chk('second device receives recipe v2 with its history', s2['r'].get('recipes', {}).get(rid, {}).get('version') == 2)
    # offline recovery on device 1
    c1.set_offline(True); d1.evaluate("window.dispatchEvent(new Event('offline'))")
    log_food(d1, '1 idli')
    chk('offline: entry saved on the device', len(state(d1)['a']['meals']) == 4)
    c1.set_offline(False); d1.evaluate("window.dispatchEvent(new Event('online'))"); d1.wait_for_timeout(8000)
    d2.reload(); ok = wait_for(d2, "JSON.parse(localStorage.getItem('liftly-functional-v1')).meals.length===4", 30000)
    chk('back online: offline entry reaches the other device', ok)
    # backup export and restore
    d1.click('.tab[data-view="progress"]'); d1.wait_for_timeout(800)
    with d1.expect_download() as dl: d1.click('[data-action="export-data"]')
    path = dl.value.path(); bk = json.load(open(path))
    chk('backup exports with counts and checksum', bk.get('liftlyBackup') == 2 and bk.get('counts', {}).get('meals') == 4 and bk.get('checksum'))
    log_food(d1, '1 bowl rasam')
    chk('one more entry after the backup', len(state(d1)['a']['meals']) == 5)
    d1.click('.tab[data-view="progress"]'); d1.wait_for_timeout(600)
    d1.set_input_files('input[data-import]', path); d1.wait_for_timeout(800); d1.click('[data-lc="yes"]'); d1.wait_for_timeout(6000)
    chk('backup restore brings back the saved state', len(state(d1)['a']['meals']) == 4)
    d2.reload(); ok = wait_for(d2, "JSON.parse(localStorage.getItem('liftly-functional-v1')).meals.length===4", 30000)
    chk('the restore reaches the other device', ok)
    # next-set recommendations: offline logging, accept on one device, resume and finish on the other
    d1.click('.tab[data-view="training"]'); d1.wait_for_timeout(800)
    fx = d1.evaluate("(()=>{const L=JSON.parse(localStorage.getItem('liftly-hevy-v1'));const w=L.workouts.find(x=>x.id===L.activeId)||L.workouts[0];return {wid:w.id,eid:w.exercises[0].id,name:w.exercises[0].name}})()")
    e = fx['eid']; q = lambda a, i, x='': f'[data-action="{a}"][data-eid="{e}"][data-si="{i}"]{x}'
    rows = lambda pg: pg.evaluate(f"(JSON.parse(localStorage.getItem('liftly-hevy-v1')).sessions['{fx['wid']}']||{{sets:{{}}}}).sets['{e}']||[]")
    c1.set_offline(True); d1.evaluate("window.dispatchEvent(new Event('offline'))")
    d1.fill(f'[data-set-field="weight"][data-eid="{e}"][data-si="0"]', '40'); d1.fill(f'[data-set-field="reps"][data-eid="{e}"][data-si="0"]', '8')
    d1.click(q('toggle-set', 0)); d1.wait_for_timeout(300)
    chk('training: "Reps left?" appears after a working set (offline)', d1.locator(q('set-rir', 0, '[data-rir="4"]')).count() == 1)
    d1.click(q('set-rir', 0, '[data-rir="4"]')); d1.wait_for_timeout(300)
    vk = d1.locator(f'[data-verdict="{e}-0"]')
    chk('verdicts: first-ever session of an exercise shows FIRST RECORD (offline)', vk.count() == 1 and vk.get_attribute('data-verdict-kind') == 'baseline')
    r = rows(d1)
    chk('training: suggestion shown, not applied', d1.locator(f'[data-suggestion="{e}-1"]').count() == 1 and r[1].get('suggestion', {}).get('status') == 'pending', r[:2])
    d1.click(q('sug-accept', 1)); d1.wait_for_timeout(300)
    r = rows(d1)
    chk('training: accepted only after tapping, actual set kept apart', r[1]['suggestion']['status'] == 'accepted' and r[0]['reps'] == '8' and r[0]['rir'] == 4 and r[0]['target'], r[:2])
    c1.set_offline(False); d1.evaluate("window.dispatchEvent(new Event('online'))"); d1.wait_for_timeout(8000)
    d2.evaluate(f"(()=>{{const L=JSON.parse(localStorage.getItem('liftly-hevy-v1'));L.activeId='{fx['wid']}';localStorage.setItem('liftly-hevy-v1',JSON.stringify(L))}})()")
    d2.reload(); d2.wait_for_timeout(5000)
    ok = wait_for(d2, f"(()=>{{const s=(JSON.parse(localStorage.getItem('liftly-hevy-v1')).sessions['{fx['wid']}']||{{}}).sets;return !!(s&&s['{e}']&&s['{e}'][1].suggestion&&s['{e}'][1].suggestion.status==='accepted')}})()", 30000)
    chk('training: interrupted session resumes on the other device', ok)
    d2.click('.tab[data-view="training"]'); d2.wait_for_timeout(800)
    d2.click(q('toggle-set', 1)); d2.wait_for_timeout(300); d2.click(q('set-rir', 1, '[data-rir="1"]')); d2.wait_for_timeout(300)
    if d2.locator(q('sug-dismiss', 2)).count(): d2.click(q('sug-dismiss', 2)); d2.wait_for_timeout(300)
    d2.click('[data-action="finish"]'); d2.wait_for_timeout(1500); past_story(d2)
    h = state(d2)['l'].get('history', [])
    hs = [x for x in (h[0]['exercises'] if h else []) if x['name'] == fx['name']]
    hs = hs[0]['sets'] if hs else []
    chk('training: finished workout keeps actual, target, RIR and decisions', len(hs) >= 2 and hs[0]['weight'] == '40' and hs[0]['rir'] == 4 and hs[1]['suggestion']['status'] == 'accepted' and hs[1]['rir'] == 1, hs[:2])
    d1.wait_for_timeout(6000); d1.reload()
    ok = wait_for(d1, "JSON.parse(localStorage.getItem('liftly-hevy-v1')).history.length>=1", 30000)
    chk('training: the finished workout reaches the first device', ok)
    # personal records: a heavier session on device 1 is a PR (purple, TOP SET), shows on Today on device 2
    d1.click('.tab[data-view="training"]'); d1.wait_for_timeout(800)
    d1.fill(f'[data-set-field="weight"][data-eid="{e}"][data-si="0"]', '60'); d1.fill(f'[data-set-field="reps"][data-eid="{e}"][data-si="0"]', '8')
    d1.click(q('toggle-set', 0)); d1.wait_for_timeout(400)
    if d1.locator(q('skip-rir', 0)).count(): d1.click(q('skip-rir', 0)); d1.wait_for_timeout(300)
    pr_txt = d1.text_content(f'[data-pr="{e}-0"]') if d1.locator(f'[data-pr="{e}-0"]').count() else ''
    chk('records: a new best is highlighted as a PR with the previous best', 'New e1RM PR' in pr_txt and 'previous best' in pr_txt, pr_txt)
    chk('records: the PR set is the TOP SET', d1.evaluate(f"document.querySelector('[data-action=\"toggle-set\"][data-eid=\"{e}\"][data-si=\"0\"]').closest('tr').className").count('hl-row-top') == 1)
    vk = d1.locator(f'[data-pr="{e}-0"] [data-verdict="{e}-0"]')
    chk('verdicts: 60 × 8 (reps left skipped) is STRONGER, shown inside the PR note', vk.count() == 1 and vk.get_attribute('data-verdict-kind') == 'stronger' and 'reps left skipped' not in vk.text_content(), vk.text_content() if vk.count() else '')
    d1.click('[data-action="finish"]'); d1.wait_for_timeout(1500); past_story(d1)
    chk('verdicts: none in finished history, none saved', d1.locator('[data-verdict], .hl-verdict').count() == 0 and 'verdict' not in json.dumps(state(d1)['l'].get('history', [])).lower())
    d2.wait_for_timeout(6000); d2.reload(); wait_for(d2, "JSON.parse(localStorage.getItem('liftly-hevy-v1')).history.length>=2", 30000); d2.wait_for_timeout(1500)
    d2.click('.tab[data-view="today"]'); d2.wait_for_timeout(500)
    chk('records: the other device shows the PR on Today', d2.locator('.today-prs').count() == 1 and '60 kg × 8' in d2.text_content('.today-prs'))
    d2.click('.tab[data-view="progress"]'); d2.wait_for_timeout(500)
    chk('records: Progress shows the all-time best e1RM', d2.locator('[data-lift]').count() >= 1 and '76 kg' in d2.text_content('#view-progress'))
    # bodyweight: offline weigh-ins on device 1 reach device 2; overview and goal curve agree
    import datetime as _dt
    _dk = lambda n: (_dt.date.today() - _dt.timedelta(days=n)).isoformat()
    BWA = "(()=>{const a=JSON.parse(localStorage.getItem('liftly-functional-v1'));const r=LiftlyResearch.bodyweightAnalysis(a.weights,{today:LiftlyResearch.today()});return JSON.stringify({n:r.days.length,rate:r.rate,avg7:r.avg7,c7:r.change7})})()"
    d1.click('.tab[data-view="progress"]'); d1.wait_for_timeout(800)
    c1.set_offline(True); d1.evaluate("window.dispatchEvent(new Event('offline'))")
    for n, kg in [(9, 80.6), (7, 80.2), (5, 80.4), (3, 79.9), (1, 79.7)]:
        d1.fill('#view-progress [data-form="weight"] input[name=weight]', str(kg)); d1.fill('#view-progress [data-form="weight"] input[name=date]', _dk(n))
        d1.click('#view-progress [data-form="weight"] button'); d1.wait_for_timeout(300)
    nw = d1.evaluate("JSON.parse(localStorage.getItem('liftly-functional-v1')).weights.length")
    chk('bodyweight: overview shows offline weigh-ins', d1.locator('.bw-panel').count() == 1 and '7-day average' in d1.text_content('.bw-panel') and nw >= 5, nw)
    chk('bodyweight: projection paused with this little data', d1.locator('.bw-conf[data-conf="paused"]').count() == 1)
    c1.set_offline(False); d1.evaluate("window.dispatchEvent(new Event('online'))"); d1.wait_for_timeout(8000)
    d2.reload(); ok = wait_for(d2, "JSON.parse(localStorage.getItem('liftly-functional-v1')).weights.length===%d" % nw, 30000)
    chk('bodyweight: offline weigh-ins reach the other device', ok)
    d2.click('.tab[data-view="progress"]'); d2.wait_for_timeout(600)
    chk('bodyweight: both devices show the same analysis', d1.evaluate(BWA) == d2.evaluate(BWA) and d2.locator('.bw-panel').count() == 1, (d1.evaluate(BWA), d2.evaluate(BWA)))
    # phone layout: a 390 px phone logs a set; weight and reps stay fully visible, before and after reload
    PM_MEASURE = """() => {
      const c = document.createElement('canvas').getContext('2d'), out = [];
      document.querySelectorAll('#view-training .hl-table input.hl-input').forEach(i => {
        const r = i.getBoundingClientRect(); if (!r.width) return;
        const cs = getComputedStyle(i); c.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
        const txt = i.value || i.placeholder || '', need = c.measureText(txt).width + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
        out.push({f: i.dataset.setField, e: i.dataset.eid, s: +i.dataset.si, v: i.value, txt, w: Math.round(r.width * 10) / 10, need: Math.round(need * 10) / 10, fits: need <= r.width + 0.5, right: Math.round(r.right)});
      });
      const wraps = [...document.querySelectorAll('#view-training .hl-table-wrap')].map(w => ({sw: w.scrollWidth, cw: w.clientWidth}));
      const ctrls = [...document.querySelectorAll('#view-training [data-action="toggle-set"], #view-training .hl-row-remove')].map(b => { const r = b.getBoundingClientRect(); return {w: r.width, right: r.right}; }).filter(x => x.w);
      return {inputs: out, wraps, ctrls, vw: document.documentElement.clientWidth, docSW: document.documentElement.scrollWidth};
    }"""
    cp = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True); ph = cp.new_page(); signin(ph, A); ph.wait_for_timeout(3000)
    ph.click('.tab[data-view="training"]'); ph.wait_for_timeout(1500)
    pe = ph.evaluate("(()=>{const i=document.querySelector('#view-training [data-set-field=weight]');return i?i.dataset.eid:null})()")
    fitok = lambda m: all(x['fits'] and x['w'] >= 40 for x in m['inputs'] if x['f'] in ('weight', 'reps')) and m['docSW'] <= m['vw'] + 1
    if pe:
        ph.fill(f'[data-set-field="weight"][data-eid="{pe}"][data-si="1"]', '102.5'); ph.fill(f'[data-set-field="reps"][data-eid="{pe}"][data-si="1"]', '12')
        ph.click(f'[data-action="toggle-set"][data-eid="{pe}"][data-si="1"]'); ph.wait_for_timeout(800)
        m1 = ph.evaluate(PM_MEASURE)
        chk('phone 390 px: a ticked set keeps 102.5 kg × 12 fully visible, no sideways scrolling', fitok(m1), [x for x in m1['inputs'] if not x['fits']][:2])
        ph.reload(); ph.wait_for_timeout(4000)
        if 'active' not in (ph.get_attribute('.tab[data-view="training"]', 'class') or ''): ph.click('.tab[data-view="training"]'); ph.wait_for_timeout(1500)
        m2 = ph.evaluate(PM_MEASURE)
        chk('phone 390 px: after reload the set still shows 102.5 × 12 and fits', fitok(m2) and ph.input_value(f'[data-set-field="weight"][data-eid="{pe}"][data-si="1"]') == '102.5', ph.input_value(f'[data-set-field="weight"][data-eid="{pe}"][data-si="1"]'))
        ph.click(f'[data-action="toggle-set"][data-eid="{pe}"][data-si="1"]'); ph.wait_for_timeout(5000)   # let the untick sync before this browser closes
    else:
        chk('phone 390 px: training screen has sets to log', False)
    cp.close()
    # set verdicts (Phase 2): the "1 rep · heavy" aim and all three verdicts on a 390 px phone, the same in-progress
    # verdicts on desktop after sync, none in finished history, and no verdict data on the device or on the server
    SERVER_DOCS = """async () => {
      const cfg = JSON.parse(localStorage.getItem('liftly-cloud-config') || 'null') || window.LIFTLY_CONFIG || {};
      const k = Object.keys(localStorage).find(x => /^sb-.*-auth-token$/.test(x)); const tok = k ? JSON.parse(localStorage.getItem(k)).access_token : '';
      const r = await fetch(cfg.supabaseUrl + '/rest/v1/liftly_docs?select=key,json', { headers: { apikey: cfg.supabaseAnonKey, Authorization: 'Bearer ' + tok } });
      const rows = r.ok ? await r.json() : []; const all = rows.map(x => x.json || '').join(' ');
      return { ok: r.ok, n: rows.length, verdictData: /verdict|hint/i.test(all), has625: all.indexOf('"62.5"') >= 0 };
    }"""
    VFIT = """() => ({ wraps: [...document.querySelectorAll('#view-training .hl-table-wrap')].every(w => w.scrollWidth <= w.clientWidth + 1),
      boxes: [...document.querySelectorAll('#view-training .hl-verdict, #view-training .hl-verdict-in')].every(v => v.scrollWidth <= v.clientWidth + 1),
      aim: [...document.querySelectorAll('#view-training .hl-target.hl-aim-heavy')].every(a => { const c = a.closest('td').getBoundingClientRect(), r = a.getBoundingClientRect(); return r.left >= c.left - 1 && r.right <= c.right + 1; }),
      doc: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1 })"""
    cv = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True); pv = cv.new_page(); verrs = []; pv.on('pageerror', lambda x: verrs.append(str(x)))
    blocked = []
    def tap(pg, sel):
        # a normal tap; if something covers the button, record what (reported below) and press it directly so the run continues
        try: pg.click(sel, timeout=8000); return
        except Exception:
            info = pg.evaluate("""(s)=>{const el=document.querySelector(s);if(!el)return 'missing';el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();const top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
              return top===el||el.contains(top)?'ok after scroll':(top?(top.tagName+'.'+String(top.className).slice(0,60)+' '+(top.textContent||'').trim().slice(0,40)):'nothing')}""", sel)
            blocked.append((sel.split('"')[1] + ' ' + sel.split('data-si="')[-1][:1], info))
            if info != 'missing': pg.evaluate("(s)=>document.querySelector(s).click()", sel)
    signin(pv, A); pv.wait_for_timeout(3000); pv.click('.tab[data-view="training"]'); pv.wait_for_timeout(1500)
    ve = pv.evaluate("(()=>{const i=document.querySelector('#view-training [data-set-field=weight]');return i?i.dataset.eid:null})()")
    vf = lambda k, i: f'[data-set-field="{k}"][data-eid="{ve}"][data-si="{i}"]'
    vk = lambda pg, i: pg.locator(f'[data-verdict="{ve}-{i}"]').get_attribute('data-verdict-kind') if pg.locator(f'[data-verdict="{ve}-{i}"]').count() else None
    vrow = lambda pg, i: pg.evaluate(f"document.querySelector('[data-action=\"toggle-set\"][data-eid=\"{ve}\"][data-si=\"{i}\"]').closest('tr').className")
    if ve:
        for _ in range(3):
            if pv.locator(vf('weight', 2)).count(): break
            tap(pv, f'[data-action="add-set"][data-eid="{ve}"]'); pv.wait_for_timeout(400)
        for i in range(3):   # start from unticked sets, whatever earlier checks left behind
            if pv.evaluate(f"(()=>{{const L=JSON.parse(localStorage.getItem('liftly-hevy-v1'));const w=L.workouts.find(x=>x.exercises.some(e=>e.id==='{ve}'));return !!L.sessions[w.id].sets['{ve}'][{i}].done}})()"):
                tap(pv, f'[data-action="toggle-set"][data-eid="{ve}"][data-si="{i}"]'); pv.wait_for_timeout(500)
        pv.fill(vf('weight', 0), '80'); pv.wait_for_timeout(400)
        aim = pv.text_content(f'[data-target="{ve}-0"]') or ''; tline = pv.text_content(f'[data-target-line="{ve}"]') or ''
        chk('verdicts phone: a heavy typed weight shows the aim as "N rep(s) · heavy", not a bare number', re.match(r'^\d+ reps?heavy', aim) is not None and '80 kg × ' in tline and '(heavy)' in tline, (aim[:30], tline[:80]))
        pv.fill(vf('weight', 0), '62.5'); pv.fill(vf('reps', 0), '10'); tap(pv, f'[data-action="toggle-set"][data-eid="{ve}"][data-si="0"]'); pv.wait_for_timeout(500)
        chk('verdicts phone: no verdict until "Reps left?" is answered', vk(pv, 0) is None)
        tap(pv, f'[data-action="set-rir"][data-rir="2"][data-eid="{ve}"][data-si="0"]'); pv.wait_for_timeout(600)
        t0 = pv.text_content(f'[data-verdict="{ve}-0"]') if vk(pv, 0) else ''
        chk('verdicts phone: 62.5 × 10 with 2 left → STRONGER (e1RM 83.3 kg), inside the PR note', vk(pv, 0) == 'stronger' and 'e1RM 83.3 kg' in t0 and pv.locator(f'[data-pr="{ve}-0"] [data-verdict]').count() == 1, t0[:120])
        tq = pv.evaluate(f"(()=>{{const L=JSON.parse(localStorage.getItem('liftly-hevy-v1'));const w=L.workouts.find(x=>x.exercises.some(e=>e.id==='{ve}'));return L.sessions[w.id].sets['{ve}'][0].target.rir}})()")
        pv.fill(vf('weight', 1), '50'); pv.wait_for_timeout(400)
        t1 = int(''.join(ch for ch in (pv.text_content(f'[data-target="{ve}-1"]') or '0').split(' ')[0] if ch.isdigit()) or 1)
        pv.fill(vf('reps', 1), str(t1)); tap(pv, f'[data-action="toggle-set"][data-eid="{ve}"][data-si="1"]'); pv.wait_for_timeout(400)
        snapA = pv.evaluate(f"(()=>{{const L=JSON.parse(localStorage.getItem('liftly-hevy-v1'));const w=L.workouts.find(x=>x.exercises.some(e=>e.id==='{ve}'));const x=L.sessions[w.id].sets['{ve}'][1];return {{done:x.done,w:x.weight,r:x.reps,prompt:document.querySelectorAll('[data-action=set-rir][data-si=\\'1\\']').length}}}})()")
        tap(pv, f'[data-action="set-rir"][data-rir="{tq}"][data-eid="{ve}"][data-si="1"]'); pv.wait_for_timeout(600)
        st1 = pv.evaluate(f"(()=>{{const L=JSON.parse(localStorage.getItem('liftly-hevy-v1'));const w=L.workouts.find(x=>x.exercises.some(e=>e.id==='{ve}'));const x=L.sessions[w.id].sets['{ve}'][1];return {{done:x.done,type:x.type,w:x.weight,r:x.reps,rpe:x.rpe,rir:x.rir,sk:x.rirSkipped,t:x.target,sug:x.suggestion&&x.suggestion.status,n:L.sessions[w.id].sets['{ve}'].length}}}})()")
        chk(f'verdicts phone: 50 kg × {t1} (the aim) with {tq} left (this week\'s aim) → ON PLAN; earlier set keeps a purple edge', vk(pv, 1) == 'onplan' and vk(pv, 0) is None and 'hl-v-stronger' in vrow(pv, 0), (vk(pv, 1), vrow(pv, 0)[-30:], 'after tick:', snapA, 'now:', st1, blocked))
        pv.fill(vf('weight', 2), '50'); pv.fill(vf('reps', 2), '1'); tap(pv, f'[data-action="toggle-set"][data-eid="{ve}"][data-si="2"]'); pv.wait_for_timeout(400)
        tap(pv, f'[data-action="set-rir"][data-rir="0"][data-eid="{ve}"][data-si="2"]'); pv.wait_for_timeout(600)
        t2 = pv.text_content(f'[data-verdict="{ve}-2"]') if vk(pv, 2) else ''
        chk('verdicts phone: 50 × 1 with 0 left → UNDER TODAY · NO PENALTY with encouragement', vk(pv, 2) == 'under' and 'no penalty' in t2.lower() and 'On plan needed' in t2, t2[:120])
        chk('verdicts phone: once the next set is logged, the On plan set keeps a green edge', 'hl-v-onplan' in vrow(pv, 1), vrow(pv, 1)[-40:])
        m = pv.evaluate(VFIT)
        chk('verdicts phone: verdict lines and the heavy aim fit, no sideways scrolling', all(m.values()), m)
        lk = pv.evaluate("JSON.stringify(JSON.parse(localStorage.getItem('liftly-hevy-v1')))")
        chk('verdicts phone: nothing verdict-related saved on the device', re.search(r'verdict|hint', lk, re.I) is None)
        pv.wait_for_timeout(6000)
        sd = pv.evaluate(SERVER_DOCS)
        chk('verdicts: the in-progress workout synced to the server with no verdict data', sd['ok'] and sd['has625'] and not sd['verdictData'], sd)
        # desktop: same in-progress workout, same verdicts (worked out again from synced sets, not synced themselves)
        d1.reload(); d1.wait_for_timeout(5000)
        wait_for(d1, "JSON.stringify(JSON.parse(localStorage.getItem('liftly-hevy-v1')).sessions).indexOf('62.5')>=0", 30000)
        d1.reload(); d1.wait_for_timeout(3000); d1.click('.tab[data-view="training"]'); d1.wait_for_timeout(1500)
        chk('verdicts desktop: the synced workout shows STRONGER, ON PLAN and UNDER the same way', 'hl-v-stronger' in vrow(d1, 0) and 'hl-v-onplan' in vrow(d1, 1) and vk(d1, 2) == 'under', (vrow(d1, 0), vrow(d1, 1), vk(d1, 2)))
        m = d1.evaluate(VFIT)
        chk('verdicts desktop: layout fits', all(m.values()), m)
        if d1.locator('[data-action="sug-dismiss"]').count(): d1.click('[data-action="sug-dismiss"] >> nth=0'); d1.wait_for_timeout(300)
        d1.click('[data-action="finish"]'); d1.wait_for_timeout(2000); past_story(d1)
        chk('verdicts: after finishing, none in Training history', d1.locator('#view-training [data-verdict], #view-training .hl-verdict').count() == 0)
        d1.click('.tab[data-view="progress"]'); d1.wait_for_timeout(600)
        chk('verdicts: none in Progress', d1.locator('[data-verdict], .hl-verdict, .hl-verdict-in').count() == 0)
        d1.wait_for_timeout(6000)
        sd = d1.evaluate(SERVER_DOCS)
        chk('verdicts: finished history on the server has no verdict data', sd['ok'] and sd['has625'] and not sd['verdictData'], sd)
        hs = [x for w in state(d1)['l'].get('history', []) for x in w['exercises'] for st in x['sets'] if st.get('weight') == '62.5']
        chk('verdicts: the finished sets are kept exactly (62.5 × 10 with 2 left)', any(st.get('weight') == '62.5' and st.get('reps') == '10' and st.get('rir') == 2 for x in hs for st in x['sets']))
        d1.click('.tab[data-view="today"]'); d1.wait_for_timeout(500)
        chk('records after verdicts: Today shows the new PR 62.5 kg × 10 (e1RM 83.3)', '62.5 kg × 10' in (d1.text_content('.today-prs') or '') and '83.3' in (d1.text_content('.today-prs') or ''), d1.text_content('.today-prs') if d1.locator('.today-prs').count() else '')
    else:
        chk('verdicts: training screen has sets to log', False)
    chk('verdicts phone: no button was covered by anything when tapped', not blocked, blocked)
    chk('verdicts: no page errors on the phone', not verrs, verrs[:2])
    cv.close()
    # exercise guidance (Phase 3): effort + rest line on every exercise, a load line, the one-time chooser, synced to the other device
    d1.click('.tab[data-view="training"]'); d1.wait_for_timeout(1200)
    gx = d1.evaluate("[...document.querySelectorAll('#view-training [data-load-line]')].map(x=>({id:x.dataset.loadLine,t:x.textContent}))")
    effs = d1.evaluate("[...document.querySelectorAll('#view-training [data-effort]')].map(x=>x.textContent)")
    chk('guidance: every exercise shows week, block, reps in reserve (RPE 10−n) and rest', bool(effs) and all(re.match(r'^Week [1-4] of 4 · (Hypertrophy|Strength)( · Deload)? · Leave (\d) in reserve \(RPE (\d+)\) · Rest (3:00|1:30)$', t) and int(re.search(r'Leave (\d)', t).group(1)) + int(re.search(r'RPE (\d+)', t).group(1)) == 10 for t in effs), effs[:3])
    chk('guidance: every exercise has a load line', bool(gx) and len(gx) == len(effs), len(gx))
    if gx:
        gid = next((x['id'] for x in gx if 'not set' in x['t']), gx[0]['id'])
        d1.click(f'[data-action="load-open"][data-eid="{gid}"]'); d1.wait_for_timeout(400)
        gf = d1.locator(f'[data-load-form="{gid}"]')
        chk('guidance: the chooser opens with 10 options', gf.count() == 1 and gf.locator('input[type=radio]').count() == 10)
        gf.locator('input[value="plate"]').check(); d1.click(f'[data-action="load-save"][data-eid="{gid}"]'); d1.wait_for_timeout(600)
        chk('guidance: saved label "plates you add, not counting the sled or arm"', 'plates you add, not counting the sled or arm' in (d1.text_content(f'[data-load-line="{gid}"]') or ''))
        gname = d1.evaluate(f"(()=>{{const L=JSON.parse(localStorage.getItem('liftly-hevy-v1'));for(const w of L.workouts)for(const e of w.exercises)if(e.id==='{gid}')return e.name.toLowerCase()}})()")
        chk('guidance: stored per exercise name with the training log', state(d1)['l'].get('loads', {}).get(gname, {}).get('type') == 'plate')
        d1.wait_for_timeout(5000); d2.reload(); d2.wait_for_timeout(4000)
        wait_for(d2, f"((JSON.parse(localStorage.getItem('liftly-hevy-v1')).loads||{{}})['{gname}']||{{}}).type==='plate'", 30000)
        d2.click('.tab[data-view="training"]'); d2.wait_for_timeout(1200)
        chk('guidance: the other device shows the same equipment label', 'plates you add, not counting the sled or arm' in (d2.text_content(f'[data-load-line="{gid}"]') or ''))
    # exercise guidance on phones (320 and 390 px): layout, effort vs targets and the timer, plates, labels, refresh,
    # and proof that history, logged weights and weight steps are unchanged by any equipment setting
    for GW in (320, 390):
        cg = b.new_context(viewport={'width': GW, 'height': 844}, is_mobile=True, has_touch=True); pg_ = cg.new_page(); gerrs = []; pg_.on('pageerror', lambda x: gerrs.append(str(x)))
        signin(pg_, A); pg_.wait_for_timeout(3000); pg_.click('.tab[data-view="training"]'); pg_.wait_for_timeout(1500)
        ids = pg_.evaluate("[...document.querySelectorAll('#view-training [data-load-line]')].map(x=>x.dataset.loadLine)")
        if len(ids) < 4:
            chk(f'guidance {GW} px: the workout has at least 4 exercises to check', False, len(ids)); cg.close(); continue
        LS = lambda: json.loads(pg_.evaluate("localStorage.getItem('liftly-hevy-v1')"))
        lod_ = lambda e: (pg_.text_content(f'[data-load-line="{e}"]') or '').replace('✎', '').strip()
        snap0 = LS(); hist0 = json.dumps(snap0.get('history', []), sort_keys=True); steps0 = json.dumps(snap0.get('steps', {}), sort_keys=True)
        wk = re.search(r'wk (\d)/4', pg_.text_content('#app-sub') or '')
        effs = pg_.evaluate("[...document.querySelectorAll('#view-training [data-effort]')].map(x=>x.textContent)")
        chk(f'guidance {GW} px: effort lines show the same week as the app header', wk and all(t.startswith(f'Week {wk.group(1)} of 4') for t in effs), (wk.group(0) if wk else None, effs[:2]))
        def setload(e, typ, bar=None):
            tap(pg_, f'[data-action="load-open"][data-eid="{e}"]'); pg_.wait_for_timeout(300)
            pg_.locator(f'[data-load-form="{e}"] input[value="{typ}"]').check(); pg_.wait_for_timeout(100)
            if bar is not None: pg_.fill(f'[data-load-form="{e}"] [data-load-bar="{typ}"]', str(bar))
            tap(pg_, f'[data-action="load-save"][data-eid="{e}"]'); pg_.wait_for_timeout(500)
        g0, g1, g2, g3 = ids[:4]
        nxt = pg_.evaluate(f"(()=>{{const L=JSON.parse(localStorage.getItem('liftly-hevy-v1'));const w=L.workouts.find(x=>x.exercises.some(e=>e.id==='{g0}'));const r=(L.sessions[w.id]||{{sets:{{}}}}).sets['{g0}']||[];return r.findIndex(x=>!x.done)}})()")
        nxt = nxt if isinstance(nxt, int) and nxt >= 0 else 0
        setload(g0, 'barbell', 20)
        pg_.fill(f'[data-set-field="weight"][data-eid="{g0}"][data-si="{nxt}"]', '62.5'); pg_.wait_for_timeout(300)
        chk(f'guidance {GW} px: barbell 62.5 kg on a 20 kg bar → per side 20 + 1.25', 'including the 20 kg bar · next set 62.5 kg: per side 20 + 1.25' in lod_(g0), lod_(g0))
        setload(g0, 'barbell', 15)
        chk(f'guidance {GW} px: different bar (15 kg) → per side 20 + 2.5 + 1.25', 'including the 15 kg bar · next set 62.5 kg: per side 20 + 2.5 + 1.25' in lod_(g0), lod_(g0))
        pg_.fill(f'[data-set-field="weight"][data-eid="{g0}"][data-si="{nxt}"]', '101'); pg_.wait_for_timeout(300)
        chk(f'guidance {GW} px: 101 kg on a 15 kg bar → 43 kg per side (no exact plate match)', 'per side 43 kg (no exact plate match)' in lod_(g0), lod_(g0))
        setload(g1, 'dumbbell'); chk(f'guidance {GW} px: dumbbells → kg per dumbbell', lod_(g1) == 'Loadkg per dumbbell', lod_(g1))
        setload(g1, 'dumbbell-pair'); chk(f'guidance {GW} px: dumbbells both together', lod_(g1) == 'Loadkg = both dumbbells together', lod_(g1))
        setload(g2, 'stack'); chk(f'guidance {GW} px: machine/cable → the number on the weight stack', 'kg = the number on the weight stack' in lod_(g2), lod_(g2))
        setload(g3, 'bodyweight')
        lw = pg_.evaluate("(()=>{const a=JSON.parse(localStorage.getItem('liftly-functional-v1')||'{}');const w=(a.weights||[]).filter(x=>x&&x.kg>0).sort((x,y)=>String(x.date).localeCompare(String(y.date)));return w.length?w[w.length-1]:null})()")
        bwt = lod_(g3)
        if lw and (datetime.date.today() - datetime.date.fromisoformat(str(lw['date'])[:10])).days <= 30:
            chk(f'guidance {GW} px: bodyweight shows added weight and the recent weigh-in ({lw["kg"]} kg)', f'kg = added weight only (0 = just you; latest weigh-in {round(float(lw["kg"]) * 100) / 100:g} kg' in bwt, bwt)
        else:
            chk(f'guidance {GW} px: bodyweight with no recent weigh-in shows no weight', bwt == 'Loadbodyweight · kg = added weight only (0 = just you)', bwt)
        m = pg_.evaluate("""()=>({doc:document.documentElement.scrollWidth<=innerWidth+1,
          guides:[...document.querySelectorAll('#view-training .hl-guide')].every(g=>g.scrollWidth<=g.clientWidth+1&&g.getBoundingClientRect().right<=innerWidth+1),
          wraps:[...document.querySelectorAll('#view-training .hl-table-wrap')].every(w=>w.scrollWidth<=w.clientWidth+1)})""")
        chk(f'guidance {GW} px: layout fits, no sideways scrolling', all(m.values()), m)
        # effort line vs the stored target and the real rest timer, on a ticked set
        pg_.fill(f'[data-set-field="weight"][data-eid="{g0}"][data-si="{nxt}"]', '40'); pg_.fill(f'[data-set-field="reps"][data-eid="{g0}"][data-si="{nxt}"]', '8')
        tap(pg_, f'[data-action="toggle-set"][data-eid="{g0}"][data-si="{nxt}"]'); pg_.wait_for_timeout(600)
        ef0 = pg_.text_content(f'[data-effort="{g0}"]') or ''
        st = LS(); w_ = next(w for w in st['workouts'] if any(e['id'] == g0 for e in w['exercises'])); x_ = st['sessions'][w_['id']]['sets'][g0][nxt]
        rir_s, rest_s = re.search(r'Leave (\d)', ef0), re.search(r'Rest (\d):(\d\d)', ef0)
        chk(f'guidance {GW} px: effort line "Leave n" = the target stored on the ticked set', rir_s and x_.get('target') and int(rir_s.group(1)) == x_['target']['rir'], (ef0, x_.get('target')))
        chk(f'guidance {GW} px: effort line "Rest" = the timer the tick started', rest_s and int(rest_s.group(1)) * 60 + int(rest_s.group(2)) == st.get('restSeconds'), (ef0, st.get('restSeconds')))
        chk(f'guidance {GW} px: the ticked set keeps exactly 40 × 8', x_.get('weight') == '40' and x_.get('reps') == '8')
        tap(pg_, f'[data-action="toggle-set"][data-eid="{g0}"][data-si="{nxt}"]'); pg_.wait_for_timeout(400)   # untick: leave the session as it was
        # refresh: everything persists; history and weight steps unchanged
        pg_.wait_for_timeout(5000); pg_.reload(); pg_.wait_for_timeout(3000); pg_.click('.tab[data-view="training"]'); pg_.wait_for_timeout(1200)
        chk(f'guidance {GW} px: after refresh all four labels persist', 'including the 15 kg bar' in lod_(g0) and lod_(g1) == 'Loadkg = both dumbbells together' and 'number on the weight stack' in lod_(g2) and 'added weight only' in lod_(g3), [lod_(e)[:40] for e in (g0, g1, g2, g3)])
        st2 = LS()
        chk(f'guidance {GW} px: workout history unchanged by equipment settings', json.dumps(st2.get('history', []), sort_keys=True) == hist0)
        chk(f'guidance {GW} px: weight-step settings unchanged', json.dumps(st2.get('steps', {}), sort_keys=True) == steps0)
        chk(f'guidance {GW} px: no page errors', not gerrs, gerrs[:2])
        cg.close()
    # Focus view (Phase 4), phone first: the live screen is the default; Focus logs into the same set records; the view choice
    # stays on the device; the main action sits above the bottom navigation; nothing scrolls sideways
    FIT = """()=>{const bar=document.querySelector('.fx-bar'),nav=document.querySelector('.app-sidebar'),m=bar&&bar.querySelector('.fx-main > :not(.fx-nav)');if(!m)return {ok:false};
      const r=m.getBoundingClientRect(),n=nav.getBoundingClientRect();return {ok:r.top>=0&&r.bottom<=n.top+0.5&&r.height>=48,h:document.documentElement.scrollWidth>innerWidth}}"""
    for FW, FH in ((390, 664), (320, 568), (360, 640), (430, 740)):
        cf = b.new_context(viewport={'width': FW, 'height': FH}, is_mobile=True, has_touch=True); fp = cf.new_page(); ferrs = []; fp.on('pageerror', lambda x: ferrs.append(str(x)))
        signin(fp, A, None); fp.wait_for_timeout(3000); fp.click('.tab[data-view="training"]'); fp.wait_for_timeout(1500)
        FL = lambda: json.loads(fp.evaluate("localStorage.getItem('liftly-hevy-v1')"))
        chk(f'focus {FW}×{FH}: the live screen is the default on a new device', fp.locator('#view-training .fx').count() == 0 and fp.locator('#view-training .sg .sg-act button').count() > 0)
        tap(fp, '#view-training .sg-all'); fp.wait_for_timeout(300)   # the views stand in its list of exercises
        f0 = FL(); tap(fp, '#view-training [data-action="view-mode"][data-mode="focus"]'); fp.wait_for_timeout(600)
        chk(f'focus {FW}×{FH}: switching to Focus changes no workout data', FL() == f0)
        fs = fp.evaluate(FIT); chk(f'focus {FW}×{FH}: main action visible above the bottom navigation, no sideways scrolling', fs.get('ok') and not fs.get('h'), fs)
        fe, fi = fp.get_attribute('.fx-card [data-set-field="weight"]', 'data-eid'), int(fp.get_attribute('.fx-card [data-set-field="weight"]', 'data-si'))
        fp.fill('#fx-weight', '40'); fp.fill('#fx-reps', '8'); fp.wait_for_timeout(500)
        fw = next(w for w in FL()['workouts'] if any(e['id'] == fe for e in w['exercises'])); pre = ((FL()['sessions'].get(fw['id']) or {}).get('sets', {}).get(fe) or [{}] * (fi + 1))[fi]
        answered = pre.get('rir') not in (None, '') or pre.get('rpe') not in (None, '') or bool(pre.get('rirSkipped'))   # a set already answered is never asked twice
        tap(fp, '.fx-bar [data-action="focus-start"]'); fp.wait_for_timeout(300); tap(fp, '.fx-bar [data-action="toggle-set"]'); fp.wait_for_timeout(500)
        asked = fp.get_attribute('#view-training .fx', 'data-state') == 'rir'
        fs = fp.evaluate(FIT); chk(f'focus {FW}×{FH}: reps-left question shown only if the set has no answer yet, main action still visible', asked == (not answered) and fs.get('ok') and not fs.get('h'), (asked, answered, fs))
        if asked: tap(fp, '.fx-rir [data-rir="2"]'); fp.wait_for_timeout(150); tap(fp, '.fx-bar [data-action="set-rir"]'); fp.wait_for_timeout(600)
        fx_ = FL()['sessions'][fw['id']]['sets'][fe][fi]
        chk(f'focus {FW}×{FH}: the set is saved in the same record (40 × 8, done, reps left kept)', fx_.get('weight') == '40' and fx_.get('reps') == '8' and fx_.get('done') and (fx_.get('rir') == 2 or answered), fx_)
        fp.wait_for_timeout(1500); fs = fp.evaluate(FIT)
        chk(f'focus {FW}×{FH}: result stays on screen until NEXT SET', fp.get_attribute('#view-training .fx', 'data-state') == 'result' and fs.get('ok') and not fs.get('h'), fs)
        if FW == 390:
            d1.reload(); d1.wait_for_timeout(4000)
            wait_for(d1, f"(()=>{{const L=JSON.parse(localStorage.getItem('liftly-hevy-v1'));const s=(L.sessions['{fw['id']}']||{{sets:{{}}}}).sets['{fe}']||[];return !!(s[{fi}]&&s[{fi}].done&&s[{fi}].weight==='40'&&JSON.stringify(s[{fi}].rir??null)===JSON.stringify({json.dumps(fx_.get('rir'))}))}})()", 30000)
            d1.click('.tab[data-view="training"]'); d1.wait_for_timeout(1200)
            chk('focus: the desktop receives the set logged in Focus and stays in Table', d1.locator('#view-training .fx').count() == 0 and d1.evaluate("JSON.parse(localStorage.getItem('liftly-view-v1')).pick") == 'table')
        tap(fp, '#view-training [data-action="view-mode"][data-mode="table"]'); fp.wait_for_timeout(500)
        chk(f'focus {FW}×{FH}: Table shows the same set as done with the same values', fp.input_value(f'[data-set-field="weight"][data-eid="{fe}"][data-si="{fi}"]') == '40' and fp.locator(f'#view-training [data-action="toggle-set"][data-eid="{fe}"][data-si="{fi}"]').count() == 1)
        tap(fp, f'[data-action="toggle-set"][data-eid="{fe}"][data-si="{fi}"]'); fp.wait_for_timeout(400)   # untick: leave the session as it was
        fp.wait_for_timeout(4000); fp.reload(); fp.wait_for_timeout(3000); fp.click('.tab[data-view="training"]'); fp.wait_for_timeout(1000)
        chk(f'focus {FW}×{FH}: the view choice is kept on this device after a refresh (Table again)', fp.locator('#view-training .fx').count() == 0)
        chk(f'focus {FW}×{FH}: no page errors', not ferrs, ferrs[:2])
        cf.close()
    # Focus during a real in-progress session (Phase 4): unfinished values survive view switches, refresh, switching
    # workouts and going offline; no set is duplicated or lost; finishing with unticked sets asks once, then works
    cs = b.new_context(viewport={'width': 390, 'height': 664}, is_mobile=True, has_touch=True); sp = cs.new_page(); serrs = []; sp.on('pageerror', lambda x: serrs.append(str(x)))
    signin(sp, A); sp.wait_for_timeout(3000); sp.click('.tab[data-view="training"]'); sp.wait_for_timeout(1500)
    SL = lambda: json.loads(sp.evaluate("localStorage.getItem('liftly-hevy-v1')"))
    tap(sp, '#view-training [data-action="view-mode"][data-mode="focus"]'); sp.wait_for_timeout(600)
    swid = SL()['activeId']; shape = lambda L: {k: len(v) for k, v in ((L['sessions'].get(swid) or {}).get('sets') or {}).items()}
    shape0 = shape(SL()); hist_n0 = len(SL().get('history', []))
    se, si_ = sp.get_attribute('.fx-card [data-set-field="weight"]', 'data-eid'), int(sp.get_attribute('.fx-card [data-set-field="weight"]', 'data-si'))
    sp.fill('#fx-weight', '41'); sp.fill('#fx-reps', '7'); sp.wait_for_timeout(700)
    tap(sp, '#view-training [data-action="view-mode"][data-mode="table"]'); sp.wait_for_timeout(400)
    sf = lambda k, i=None: f'#view-training [data-set-field="{k}"][data-eid="{se}"][data-si="{si_ if i is None else i}"]'
    chk('session: unticked values typed in Focus appear in the Table', sp.input_value(sf('weight')) == '41' and sp.input_value(sf('reps')) == '7')
    tap(sp, '#view-training [data-action="view-mode"][data-mode="focus"]'); sp.wait_for_timeout(400)
    chk('session: …and back in Focus on the same set', sp.input_value('#fx-weight') == '41' and sp.get_attribute('.fx-card [data-set-field="weight"]', 'data-si') == str(si_))
    sp.wait_for_timeout(2500); sp.reload(); sp.wait_for_timeout(3000); sp.click('.tab[data-view="training"]'); sp.wait_for_timeout(1000)
    chk('session: after a refresh Focus reopens on the same unfinished set with the typed values', sp.locator('#view-training .fx').count() == 1 and sp.input_value('#fx-weight') == '41' and sp.input_value('#fx-reps') == '7')
    other = sp.evaluate("[...document.querySelectorAll('.fx-jump-sel option')].map(o=>o.value).filter(v=>v.indexOf('w:')===0)")
    if other:
        sp.select_option('.fx-jump-sel', other[0]); sp.wait_for_timeout(600)
        back = sp.evaluate(f"[...document.querySelectorAll('.fx-jump-sel option')].map(o=>o.value).filter(v=>v==='w:{swid}')")
        sp.select_option('.fx-jump-sel', back[0] if back else f'w:{swid}'); sp.wait_for_timeout(600)
        chk('session: switching to another workout and back keeps the unfinished values', SL()['activeId'] == swid and sp.input_value('#fx-weight') == '41' and sp.input_value('#fx-reps') == '7')
    else:
        chk('session: the account has a second workout to switch to', False, other)
    cs.set_offline(True); sp.evaluate("window.dispatchEvent(new Event('offline'))")
    tap(sp, '.fx-bar [data-action="toggle-set"]'); sp.wait_for_timeout(500)
    if sp.get_attribute('#view-training .fx', 'data-state') == 'rir': tap(sp, '.fx-rir [data-rir="2"]'); sp.wait_for_timeout(150); tap(sp, '.fx-bar [data-action="set-rir"]'); sp.wait_for_timeout(500)
    tap(sp, '.fx-bar [data-action="focus-next"]'); sp.wait_for_timeout(400)
    ne, ni = sp.get_attribute('.fx-card [data-set-field="weight"]', 'data-eid'), int(sp.get_attribute('.fx-card [data-set-field="weight"]', 'data-si'))
    sp.fill('#fx-weight', '42'); sp.fill('#fx-reps', '6'); sp.wait_for_timeout(700)
    off = SL()['sessions'][swid]['sets']
    chk('session offline: the set is ticked and the next one typed on the phone', off[se][si_].get('done') and off[se][si_].get('weight') == '41' and off[ne][ni].get('weight') == '42' and not off[ne][ni].get('done'))
    cs.set_offline(False); sp.evaluate("window.dispatchEvent(new Event('online'))"); sp.wait_for_timeout(4000)
    got = False
    for _ in range(5):
        d1.reload(); d1.wait_for_timeout(4000)
        got = wait_for(d1, f"(()=>{{const L=JSON.parse(localStorage.getItem('liftly-hevy-v1'));const s=((L.sessions['{swid}']||{{}}).sets)||{{}};const a=(s['{se}']||[])[{si_}],n=(s['{ne}']||[])[{ni}];return !!(a&&a.done&&a.weight==='41'&&n&&!n.done&&n.weight==='42'&&n.reps==='6')}})()", 10000)
        if got: break
    chk('session: after reconnecting, the desktop has the ticked set and the unfinished typed set', got)
    chk('session: no set added, duplicated or lost on the phone', shape(SL()) == shape0, (shape(SL()), shape0))
    dl = json.loads(d1.evaluate("localStorage.getItem('liftly-hevy-v1')")); chk('session: …nor on the desktop', {k: len(v) for k, v in ((dl['sessions'].get(swid) or {}).get('sets') or {}).items()} == shape0)
    tap(sp, '.hl-sess [data-action="finish"]'); sp.wait_for_timeout(400)
    left = sum(1 for v in SL()['sessions'][swid]['sets'].values() for y in v if not y.get('done'))
    chk('finish: Focus asks once, naming the unticked sets', sp.locator('.lc-dialog').count() == 1 and f' {left} set' in (sp.text_content('#lc-title') or ''), sp.text_content('#lc-title') if sp.locator('#lc-title').count() else None)
    tap(sp, '[data-lc="no"]'); sp.wait_for_timeout(400)
    chk('finish: “Cancel” returns to the workout with nothing saved to history', sp.locator('.lc-dialog').count() == 0 and len(SL().get('history', [])) == hist_n0 and SL()['sessions'][swid]['sets'][se][si_].get('done'))
    tap(sp, '.hl-sess [data-action="finish"]'); sp.wait_for_timeout(400); tap(sp, '[data-lc="yes"]'); sp.wait_for_timeout(1500); past_story(sp)
    h0 = SL().get('history', [])
    chk('finish anyway: one history entry with the ticked and unticked sets; session closed', len(h0) == hist_n0 + 1 and h0[0].get('workoutId') == swid and any(y.get('done') for e in h0[0]['exercises'] for y in e['sets']) and not any(y.get('done') for v in ((SL()['sessions'].get(swid) or {}).get('sets') or {}).values() for y in v))
    hok = False
    for _ in range(5):
        sp.wait_for_timeout(3000); d1.reload(); d1.wait_for_timeout(4000)
        hok = wait_for(d1, f"JSON.parse(localStorage.getItem('liftly-hevy-v1')).history.length==={hist_n0 + 1}", 10000)
        if hok: break
    chk('finish: the desktop receives exactly one new history entry', hok and d1.evaluate(f"JSON.parse(localStorage.getItem('liftly-hevy-v1')).history.length") == hist_n0 + 1)
    chk('session: no page errors', not serrs, serrs[:2])
    cs.close()
    d1.reload(); d1.wait_for_timeout(4000)
    wait_for(d1, "Object.values(JSON.parse(localStorage.getItem('liftly-hevy-v1')).loads||{}).some(x=>x.type==='dumbbell-pair')", 30000)
    d1.click('.tab[data-view="training"]'); d1.wait_for_timeout(1200)
    chk('guidance: the desktop receives the phone\'s settings (both dumbbells together, 15 kg bar)', d1.locator('[data-load-line]').filter(has_text='both dumbbells together').count() >= 1 and d1.locator('[data-load-line]').filter(has_text='15 kg bar').count() >= 1)
    # account switching
    sign_out(d1); signin(d1, B); onboard(d1, 'Verify B'); d1.wait_for_timeout(3000)
    sb = state(d1)
    chk('account B sees none of account A data', not sb['a'].get('meals') and not sb['r'].get('recipes'))
    sign_out(d1); signin(d1, A); d1.wait_for_timeout(5000)
    sa = state(d1)
    chk('account A data back after switching', len(sa['a'].get('meals', [])) == 4 and sa['r'].get('recipes', {}).get(rid, {}).get('version') == 2)
    # expired session (no sign-out), then a DIFFERENT account signs in on the same browser: nothing may cross over
    def expire(pg):
        pg.evaluate("Object.keys(localStorage).filter(k=>/^sb-.*-auth-token/.test(k)).forEach(k=>localStorage.removeItem(k))")
    def cloud_view(who):
        cx, px, ex = dev(b); signin(px, who); px.wait_for_timeout(6000); st = state(px); cx.close(); return st, ex
    a_meals = len(state(d1)['a'].get('meals', [])); a_hist = len(state(d1)['l'].get('history', []))
    for rnd in (1, 2):
        expire(d1); d1.reload(); d1.wait_for_timeout(3000)
        signin(d1, B); d1.wait_for_timeout(8000)
        sb = state(d1)
        chk(f'expired session → account B (round {rnd}): no A food, recipes, workouts or name on the device', not sb['a'].get('meals') and not sb['r'].get('recipes') and not sb['l'].get('history') and sb['a'].get('name') == 'Verify B', (len(sb['a'].get('meals', [])), len(sb['l'].get('history', [])), sb['a'].get('name')))
        chk(f'expired session → account B (round {rnd}): A data set aside on this browser, not deleted', d1.evaluate("Object.keys(localStorage).some(k=>k.indexOf('liftly-stash:')===0)"))
        cb, ecb = cloud_view(B)
        chk(f'account B cloud (round {rnd}): none of A data arrived', not cb['a'].get('meals') and not cb['r'].get('recipes') and not cb['l'].get('history') and cb['a'].get('name') == 'Verify B', (len(cb['a'].get('meals', [])), cb['a'].get('name')))
        # back the other way, also by an expired session
        expire(d1); d1.reload(); d1.wait_for_timeout(3000)
        signin(d1, A); d1.wait_for_timeout(8000)
        sa = state(d1)
        chk(f'expired session → account A (round {rnd}): A data back, name not B', len(sa['a'].get('meals', [])) == a_meals and len(sa['l'].get('history', [])) == a_hist and sa['a'].get('name') == 'Verify A', (len(sa['a'].get('meals', [])), len(sa['l'].get('history', [])), sa['a'].get('name')))
        ca, eca = cloud_view(A)
        chk(f'account A cloud (round {rnd}): intact, no B data', len(ca['a'].get('meals', [])) == a_meals and len(ca['l'].get('history', [])) == a_hist and ca['a'].get('name') == 'Verify A' and ca['r'].get('recipes', {}).get(rid, {}).get('version') == 2, (len(ca['a'].get('meals', [])), ca['a'].get('name')))
        e1 += [x for x in ecb + eca]
    # normal sign-out / sign-in still clean after all of that
    sign_out(d1); signin(d1, B); d1.wait_for_timeout(5000)
    chk('normal sign-out then B: still no A data', not state(d1)['a'].get('meals') and state(d1)['a'].get('name') == 'Verify B')
    sign_out(d1); signin(d1, A); d1.wait_for_timeout(5000)
    chk('normal sign-out then A: A data complete', len(state(d1)['a'].get('meals', [])) == a_meals and state(d1)['a'].get('name') == 'Verify A')
    errs = [e for e in e1 + e2 if 'Failed to fetch' not in e and 'ERR_INTERNET_DISCONNECTED' not in e]
    chk('no page errors', not errs, errs[:2])
    b.close()
print('RESULT', sum(RES), '/', len(RES))
raise SystemExit(0 if all(RES) else 1)
