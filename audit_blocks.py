# -*- coding: utf-8 -*-
"""Classify every content block's page reference against the book's own text layer.

For each block: probe = first ~70 normalised chars of the block's own words.
Find the PDF pages containing that probe. Then compare with the cited page.
  correct  -> probe on pdf (cited + offset)
  off-by-N -> probe only on pdf (cited + offset + N)
  unknown  -> probe not found anywhere (block text is condensed, needs a visual check)
"""
import json, re, subprocess, unicodedata, sys

BOOKS = {'arabic': ('arabic_t1', 154, 1), 'science': ('science_ar_t1', 106, 1),
         'social': ('social_t1', 114, 1)}


def norm(s):
    s = unicodedata.normalize('NFKC', s or '')
    s = re.sub(r'[\u064B-\u0652\u0640]', '', s)
    s = s.replace('أ', 'ا').replace('إ', 'ا').replace('آ', 'ا').replace('ى', 'ي')
    s = s.replace('ة', 'ه').replace('ؤ', 'و').replace('ئ', 'ي')
    return re.sub(r'[^\u0621-\u064A0-9A-Za-z]', '', s)


def all_texts(book, pages):
    out = {}
    for p in range(1, pages + 1):
        out[p] = norm(subprocess.run(['pdftotext', '-f', str(p), '-l', str(p), 'books/%s.pdf' % book, '-'],
                                     capture_output=True, text=True, timeout=60).stdout)
    return out


def main(sid):
    book, pages, off = BOOKS[sid]
    texts = all_texts(book, pages)
    d = json.load(open('data/curriculum.json'))
    sub = [s for s in d['subjects'] if s['id'] == sid][0]
    stats = {'correct': 0, 'off': [], 'unknown': []}
    for u in sub['units']:
        for l in u['lessons']:
            for bi, b in enumerate(l['content']):
                if not isinstance(b, dict) or not b.get('page'):
                    continue
                txt = ' '.join(b.get('items') or []) if b.get('items') else (b.get('x') or '')
                w = norm(txt)
                if len(w) < 50:
                    continue
                cited = int(re.search(r'(\d+)', b['page']).group(1))
                found = []
                for probe_len in (70, 45, 30):
                    probe = w[:probe_len]
                    found = [p for p, t in texts.items() if probe and probe in t]
                    if found:
                        break
                if not found:
                    stats['unknown'].append((l['id'], bi, cited, txt[:40]))
                    continue
                want = cited + off
                if want in found:
                    stats['correct'] += 1
                else:
                    nearest = min(found, key=lambda p: abs(p - want))
                    stats['off'].append((l['id'], bi, cited, nearest - off, txt[:38]))
    print('==', sid, 'correct', stats['correct'], 'off', len(stats['off']), 'unknown', len(stats['unknown']))
    for x in stats['off'][:15]:
        print('   OFF', x)
    for x in stats['unknown'][:5]:
        print('   UNK', x)
    return stats


if __name__ == '__main__':
    main(sys.argv[1])
