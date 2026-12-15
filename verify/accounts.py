"""Creates / inspects / deletes the two throwaway accounts used by verify-live.yml, without the project's admin keys.
create: sign up through the public auth API; if the project requires email confirmation, confirm the two test
        addresses with SQL through the Management API (needs the SUPABASE_ACCESS_TOKEN the setup workflow already uses).
counts: sign in as each test account and count its own rows (row-level security).
delete: delete the two test users with SQL (their rows go with them, ON DELETE CASCADE); if SQL is not allowed,
        sign in as each and delete their own rows instead, and say the empty accounts remain.
Prints no emails, passwords or tokens."""
import json, os, secrets, sys, urllib.request, urllib.error
URL = os.environ['SUPABASE_URL'].rstrip('/'); ANON = os.environ['SUPABASE_ANON_KEY']; TOKEN = os.environ.get('SUPABASE_ACCESS_TOKEN', '')
REF = URL.split('//')[1].split('.')[0]
def req(method, url, body=None, headers=None):
    h = {'Content-Type': 'application/json'}; h.update(headers or {})
    r = urllib.request.Request(url, data=json.dumps(body).encode() if body is not None else None, method=method, headers=h)
    try:
        with urllib.request.urlopen(r, timeout=30) as resp: t = resp.read().decode(); return resp.status, (json.loads(t) if t.strip() else None)
    except urllib.error.HTTPError as e:
        t = e.read().decode(); 
        try: return e.code, json.loads(t)
        except Exception: return e.code, t[:200]
def sql(q):
    return req('POST', f'https://api.supabase.com/v1/projects/{REF}/database/query', {'query': q}, {'Authorization': 'Bearer ' + TOKEN})
def password_login(email, pw):
    s, d = req('POST', f'{URL}/auth/v1/token?grant_type=password', {'email': email, 'password': pw}, {'apikey': ANON})
    return d.get('access_token') if s == 200 and isinstance(d, dict) else None, (s, d.get('error_code') or d.get('msg') if isinstance(d, dict) else d)
def out(k, v, mask=False):
    if mask: print(f'::add-mask::{v}')
    with open(os.environ['GITHUB_ENV'], 'a') as f: f.write(f'{k}={v}\n')
cmd = sys.argv[1]
run = os.environ.get('GITHUB_RUN_ID', 'local')
if cmd == 'create':
    for w in 'AB':
        email = f'liftly-verify-{run}-{w.lower()}@example.com'; pw = secrets.token_hex(24)
        print(f'::add-mask::{pw}')
        s, d = req('POST', f'{URL}/auth/v1/signup', {'email': email, 'password': pw}, {'apikey': ANON})
        if s not in (200, 201): print(f'FAIL sign-up for test account {w}: HTTP {s} {str(d)[:160]}'); sys.exit(1)
        uid = (d.get('user') or d).get('id'); out(f'{w}_EMAIL', email); out(f'{w}_PASS', pw, True); out(f'{w}_ID', uid)
        tok, why = password_login(email, pw)
        if not tok:
            s2, d2 = sql(f"update auth.users set email_confirmed_at = now() where id = '{uid}' and email like 'liftly-verify-%@example.com'")
            print(f'test account {w} needed confirmation; confirm via SQL: HTTP {s2}')
            tok, why = password_login(email, pw)
        print(('PASS' if tok else 'FAIL') + f' test account {w} can sign in' + ('' if tok else f' ({why})'))
        if not tok: sys.exit(1)
elif cmd == 'counts':
    for w in 'AB':
        tok, _ = password_login(os.environ[f'{w}_EMAIL'], os.environ[f'{w}_PASS'])
        s, d = req('GET', f"{URL}/rest/v1/liftly_docs?select=key", None, {'apikey': ANON, 'Authorization': 'Bearer ' + (tok or '')})
        keys = sorted(set(x['key'].split('-')[0] for x in d)) if isinstance(d, list) else []
        print(f'account {w}: {len(d) if isinstance(d, list) else "?"} cloud records ({", ".join(keys)})')
elif cmd == 'delete':
    ids = [os.environ.get('A_ID'), os.environ.get('B_ID')]; ids = [i for i in ids if i]
    if not ids: print('no test accounts to delete'); sys.exit(0)
    s, d = sql("delete from auth.users where id in (" + ",".join(f"'{i}'" for i in ids) + ") and email like 'liftly-verify-%@example.com'")
    if s in (200, 201):
        inl = ",".join(f"'{i}'" for i in ids); s2, d2 = sql(f"select (select count(*) from public.liftly_docs where user_id in ({inl})) + (select count(*) from public.liftly_ai_usage where user_id in ({inl})) as n")
        s3, d3 = sql("select count(*) as n from auth.users where id in (" + ",".join(f"'{i}'" for i in ids) + ")")
        print(f'PASS deleted test accounts; accounts left: {d3[0]["n"] if isinstance(d3, list) else "?"}, rows left: {d2[0]["n"] if isinstance(d2, list) else "?"}')
    else:
        print(f'SQL delete not allowed (HTTP {s}); deleting the test accounts\' own rows instead')
        for w in 'AB':
            if not os.environ.get(f'{w}_EMAIL'): continue
            tok, _ = password_login(os.environ[f'{w}_EMAIL'], os.environ[f'{w}_PASS'])
            s4, _ = req('DELETE', f"{URL}/rest/v1/liftly_docs?user_id=not.is.null", None, {'apikey': ANON, 'Authorization': 'Bearer ' + (tok or '')})
            s5, d5 = req('GET', f"{URL}/rest/v1/liftly_docs?select=key", None, {'apikey': ANON, 'Authorization': 'Bearer ' + (tok or '')})
            print(f'test account {w}: rows deleted (HTTP {s4}), rows left {len(d5) if isinstance(d5, list) else "?"}; the empty login remains and can be removed in the Supabase dashboard (Authentication > Users)')
