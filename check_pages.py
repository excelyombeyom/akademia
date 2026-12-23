# -*- coding: utf-8 -*-
"""Verify that content blocks really sit on the pages they cite.

For a sample of blocks per subject, read the printed page's text layer and check
that the block's own words are on that page, at every candidate offset.
"""
import json, re, subprocess, unicodedata, random, sys

BOOKS = {'arabic': 'arabic_t1', 'science': 'science_ar_t1', 'social': 'social_t1', 'islamic': 'islamic_t1'}


def norm(s):
    s = unicodedata.normalize('NFKC', s or '')
    s = re.sub(r'[\u064B-\u0652\u0640]', '', s)
    s = s.replace('أ', 'ا').replace('إ', 'ا').replace('آ', 'ا').replace('ى', 'ي')
    s = s.replace('ة', 'ه').replace('ؤ', 'و').replace('ئ', 'ي')
    return re.sub(r'[^\u0621-\u064A0-9A-Za-z]', '', s)


def pagetext(book, pg):
    if pg < 1:
        return ''
    out = subprocess.run(['pdftotext', '-f', str(pg), '-l', str(pg), 'books/%s.pdf' % book, '-'],
                         capture_output=True, text=True, timeout=30).stdout
    return norm(out)


def hit(txt, pt):
    w = norm(txt)
    for i in range(0, max(1, len(w) - 24), 8):
        s = w[i:i + 24]
        if len(s) >= 16 and s in pt:
            return True
    return False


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
    sid = sys.argv[1]
    book = BOOKS[sid]
    for lid, page, txt in sample(sid):
        p = int(re.search(r'(\d+)', page).group(1))
        res = {off: hit(txt, pagetext(book, p + off)) for off in (0, 1, 2, 3)}
        print(sid, lid, page, '->', res, '|', txt[:40])
