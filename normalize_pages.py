# -*- coding: utf-8 -*-
"""Normalize page references so RTL bidi can't flip them.
1) Arabic-Indic digits -> Western (٠..٩)
2) page ranges  ص 95–108 / صفحة 12-14  ->  ص 95 إلى 108  (hyphen between two numbers is
   neutral in bidi and takes RTL direction, which reverses the two numbers visually)
"""
import json, re, sys
P = sys.argv[1] if len(sys.argv) > 1 else 'data/curriculum.json'
AR = '٠١٢٣٤٥٦٧٨٩'
TR = str.maketrans({c: str(i) for i, c in enumerate(AR)})
RANGE = re.compile(r'(ص|صفحة|صفحات)\s*(\d+)\s*[–—−-]\s*(\d+)')

RANGE2 = re.compile(r'(\d+)\s*[–—−-]\s*(\d+)')

def fix(s, aggressive=False):
    s = s.translate(TR)
    s = RANGE.sub(lambda m: f'{m.group(1)} {m.group(2)} إلى {m.group(3)}', s)
    if aggressive:
        s = RANGE2.sub(lambda m: f'{m.group(1)} إلى {m.group(2)}', s)
    return s

def walk(v, key=None):
    if isinstance(v, str): return fix(v, aggressive=(key in ('pages', 'page')))
    if isinstance(v, dict): return {k: walk(x, k) for k, x in v.items()}
    if isinstance(v, list): return [walk(x) for x in v]
    return v

d = json.load(open(P, encoding='utf-8'))
d = walk(d)
json.dump(d, open(P, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

# report
left = []
for s in d['subjects']:
    for u in s['units']:
        for l in u['lessons']:
            if re.search(r'\d\s*[–—−-]\s*\d', l.get('pages', '')) or any(c in AR for c in l.get('pages', '')):
                left.append((l['id'], l['pages']))
print('remaining bad page strings:', len(left), left[:5])
print('sample:', [l['pages'] for s in d['subjects'] for u in s['units'] for l in u['lessons'] if 'إلى' in l['pages']][:6])
