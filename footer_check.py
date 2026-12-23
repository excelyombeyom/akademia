# -*- coding: utf-8 -*-
"""Render the footer of the page each sampled block cites, so the printed number
can be compared with the number written in the block's page reference."""
import json, re, subprocess, unicodedata, random, os, sys

BOOKS = {'arabic': ('arabic_t1', 1), 'science': ('science_ar_t1', 1),
         'social': ('social_t1', 1), 'islamic': ('islamic_t1', 1)}
OUT = '/tmp/aud2'


def norm(s):
    s = unicodedata.normalize('NFKC', s or '')
    s = re.sub(r'[\u064B-\u0652\u0640]', '', s)
    return re.sub(r'[^\u0621-\u064A0-9A-Za-z]', '', s)


def sample(sid, n=5, seed=11):
    d = json.load(open('data/curriculum.json'))
    sub = [s for s in d['subjects'] if s['id'] == sid][0]
    blocks = []
    for u in sub['units']:
        for l in u['lessons']:
            for b in l['content']:
                if isinstance(b, dict) and b.get('page'):
                    txt = ' '.join(b.get('items') or []) if b.get('items') else (b.get('x') or '')
                    if len(norm(txt)) > 60:
                        blocks.append((l['id'], b['page'], txt))
    random.Random(seed).shuffle(blocks)
    return blocks[:n]


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    sid = sys.argv[1]
    book, off = BOOKS[sid]
    rows = []
    for lid, page, txt in sample(sid):
        cited = int(re.search(r'(\d+)', page).group(1))
        pdfp = cited + off
        stem = '%s/%s_c%d' % (OUT, sid, cited)
        subprocess.run(['pdftoppm', '-f', str(pdfp), '-l', str(pdfp), '-r', '120', '-png',
                        'books/%s.pdf' % book, stem], check=False)
        cand = [f for f in os.listdir(OUT) if f.startswith('%s_c%d' % (sid, cited)) and f.endswith('.png')]
        if not cand:
            continue
        src = os.path.join(OUT, cand[0])
        crop = '%s/crop_%s_c%d.png' % (OUT, sid, cited)
        subprocess.run(['convert', src, '-gravity', 'South', '-crop', '100%x7%+0+0', '+repage',
                        '-bordercolor', '#cccccc', '-border', '3', crop], check=False)
        rows.append((crop, '%s cited %d (pdf %d)' % (sid, cited, pdfp), txt[:40]))
    for crop, label, txt in rows:
        print(label, '|', txt)
