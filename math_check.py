# -*- coding: utf-8 -*-
import json, re
d=json.load(open('data/curriculum.json',encoding='utf-8'))
s=[x for x in d['subjects'] if x['id']=='math'][0]
AR='٠١٢٣٤٥٦٧٨٩'
def w(x):
    for i,c in enumerate(AR): x=x.replace(c,str(i))
    return x
def ev(q):
    q=w(q).replace('×','*').replace('x','*').replace('X','*').replace('÷','/').replace('−','-').replace('–','-')
    q=q.strip()
    while True:
        q2=re.sub(r'[\s=\u2026\.؟?]+$','',q)
        if q2==q: break
        q=q2
    if not re.fullmatch(r'[0-9+\-*/(). ]+',q): return None
    if not re.search(r'\d\s*[+\-*/]\s*\d',q): return None
    try: return eval(q,{'__builtins__':{}})
    except Exception: return None
ok=bad=none=0; problems=[]
for u in s['units']:
    for l in u['lessons']:
        for k in ('exercises','review'):
            for i,e in enumerate(l.get(k,[])):
                if e['t']!='mcq': continue
                v=ev(e['q'])
                if v is None: none+=1; continue
                try: chosen=float(w(str(e['options'][e['answer']]).strip()))
                except Exception: continue
                if abs(v-chosen)<1e-6: ok+=1
                else:
                    bad+=1; problems.append((l['id'],k,i,e['q'],e['options'],e['answer'],v))
print('verified ok',ok,'mismatch',bad,'non-numeric',none)
for p in problems: print('  MISMATCH',p)
