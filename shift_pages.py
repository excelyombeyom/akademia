# -*- coding: utf-8 -*-
"""Shift every page reference of one subject by +N or -N (single clean pass)."""
import json, re, sys, shutil

SUB = sys.argv[1]
DELTA = int(sys.argv[2])
BACKUP = '/tmp/curriculum.before_shift.json'

path = 'data/curriculum.json'
if not __import__('os').path.exists(BACKUP):
    shutil.copy(path, BACKUP)

d = json.load(open(path, encoding='utf-8'))
sub = [s for s in d['subjects'] if s['id'] == SUB][0]
n = 0


def shift_text(s):
    global n
    def rep(m):
        global n
        x = int(m.group(1)) + DELTA
        if x < 1:
            return m.group(0)
        n += 1
        return 'ص ' + str(x)
    return re.sub(r'ص\s*(\d+)', rep, s)


for u in sub['units']:
    for l in u['lessons']:
        if l.get('pages'):
            l['pages'] = shift_text(l['pages'])
        for b in l['content']:
            if isinstance(b, dict) and b.get('page'):
                b['page'] = shift_text(b['page'])
        for kind in ('exercises', 'review'):
            for q in l[kind]:
                if q.get('why'):
                    q['why'] = shift_text(q['why'])
json.dump(d, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('shifted refs:', n, 'delta', DELTA, 'subject', SUB)
