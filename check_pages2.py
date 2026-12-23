# -*- coding: utf-8 -*-
"""Find which PDF pages actually contain each sampled block's words, then compare
with the page the block cites (converted to a PDF page through the book's footer offset).
"""
import json, re, subprocess, unicodedata, random, sys

BOOKS = {'arabic': ('arabic_t1', 154, 1), 'science': ('science_ar_t1', 106, 1),
         'social': ('social_t1', 114, 1), 'islamic': ('islamic_t1', 98, 1)}


def norm(s):
    s = unicodedata.normalize('NFKC', s or '')
    s = re.sub(r'[\u064B-\u0652\u0640]', '', s)
    s = s.replace('أ', 'ا').replace('إ', 'ا').replace('آ', 'ا').replace('ى', 'ي')
    s = s.replace('ة', 'ه').replace('ؤ', 'و').replace('ئ', 'ي')
    return re.sub(r'[^\u0621-\u064A0-9A-Za-z]', '', s)


def page_texts(book, pages):
    texts = {}
    for p in range(1, pages + 1):
        out = subprocess.run(['pdftotext', '-f', str(p), '-l', str(p), 'books/%s.pdf' % book, '-'],
                             capture_output=True, text=True, timeout=40).stdout
        texts[p] = norm(out)
    return texts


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
    book, pages, off = BOOKS[sid]
    texts = page_texts(book, pages)
    print('== %s (printed = pdf - %d)' % (sid, off))
    for lid, page, txt in sample(sid):
        cited = int(re.search(r'(\d+)', page).group(1))
        w = norm(txt)
        probe = w[:70] if len(w) >= 70 else w
        found = [p for p, t in texts.items() if probe and probe in t]
        if not found:
            probe = w[:40]
            found = [p for p, t in texts.items() if probe and probe in t]
        printed = sorted(p - off for p in found)
        status = 'OK' if cited in printed else ('MISS' if printed else 'NOTEXT')
        print('%-8s cited %-8s found printed %-18s %s | %s' % (lid, page, printed[:6], status, txt[:38]))
