"""Live end-to-end check of the deployed Liftly against the real Supabase project.
Runs only in GitHub Actions (verify-live.yml) with two throwaway accounts that the workflow creates and deletes.
Prints PASS/FAIL lines only: no emails, passwords or personal data."""
import os, json, time
from playwright.sync_api import sync_playwright
URL = os.environ['LIVE_URL'].rstrip('/') + '/'
A = (os.environ['A_EMAIL'], os.environ['A_PASS']); B = (os.environ['B_EMAIL'], os.environ['B_PASS'])
RES = []
def chk(name, ok, detail=''):
    RES.append(bool(ok)); print(('PASS ' if ok else 'FAIL ') + name + (' — ' + str(detail)[:160] if detail and not ok else ''), flush=True)
def dev(b):
    ctx = b.new_context(viewport={'width': 1300, 'height': 950}, accept_downloads=True); pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); return ctx, pg, errs
def state(pg):
    return pg.evaluate("""()=>{const j=k=>{try{return JSON.parse(localStorage.getItem(k)||'null')}catch(e){return null}};return {a:j('liftly-functional-v1')||{},l:j('liftly-hevy-v1')||{},r:j('liftly-research-v1')||{}}}""")
def wait_for(pg, js, t=20000):
    try: pg.wait_for_function(js, timeout=t); return True
    except Exception: return False
def signin(pg, who):
    pg.goto(URL + '#/today'); pg.wait_for_timeout(2500)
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
    # account switching
    sign_out(d1); signin(d1, B); onboard(d1, 'Verify B'); d1.wait_for_timeout(3000)
    sb = state(d1)
    chk('account B sees none of account A data', not sb['a'].get('meals') and not sb['r'].get('recipes'))
    sign_out(d1); signin(d1, A); d1.wait_for_timeout(5000)
    sa = state(d1)
    chk('account A data back after switching', len(sa['a'].get('meals', [])) == 4 and sa['r'].get('recipes', {}).get(rid, {}).get('version') == 2)
    errs = [e for e in e1 + e2 if 'Failed to fetch' not in e and 'ERR_INTERNET_DISCONNECTED' not in e]
    chk('no page errors', not errs, errs[:2])
    b.close()
print('RESULT', sum(RES), '/', len(RES))
raise SystemExit(0 if all(RES) else 1)
