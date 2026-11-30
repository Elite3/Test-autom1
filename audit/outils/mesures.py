#!/usr/bin/env python3
"""Mesures de dette technique sur un zip AutoPilot (sortie de _dev/mega/build.js).

Usage : python3 -I audit/outils/mesures.py <dossier du zip dézippé (contient bureau/ et terrain/)>
  1. découpe chaque Serveur_N.gs en ses fichiers d'origine (marqueurs /*@@FICHIER:x@@)
  2. compare Bureau / Terrain
  3. repère les fonctions au corps identique (>= 4 lignes) dans plusieurs fichiers (serveur puis HTML)
Approximation : l'analyse des accolades ignore commentaires et chaînes mais pas les regex littérales.
"""
import collections, hashlib, os, re, sys


def sans_commentaires(s):
    out, i, n = [], 0, len(s)
    while i < n:
        c = s[i]
        if s.startswith('//', i):
            j = s.find('\n', i); i = n if j < 0 else j; continue
        if s.startswith('/*', i):
            j = s.find('*/', i + 2); i = n if j < 0 else j + 2; continue
        if c in '"\'`':
            j = i + 1
            while j < n and s[j] != c:
                if s[j] == '\\': j += 1
                elif c != '`' and s[j] == '\n': break
                j += 1
            out.append(c + 'S' + c); i = j + 1; continue
        out.append(c); i += 1
    return ''.join(out)


def fonctions(src):
    s, res = sans_commentaires(src), []
    for m in re.finditer(r'\bfunction\s+([A-Za-z_$][\w$]*)\s*\(', s):
        st = s.find('{', m.end())
        if st < 0: continue
        d, j = 0, st
        while j < len(s):
            if s[j] == '{': d += 1
            elif s[j] == '}':
                d -= 1
                if d == 0: break
            j += 1
        corps = s[st:j + 1]
        res.append((m.group(1), re.sub(r'\s+', '', corps), corps.count('\n') + 1))
    return res


def decouper(racine):
    fichiers = {}
    for app in ('bureau', 'terrain'):
        d = os.path.join(racine, app, 'a-coller')
        for f in sorted(os.listdir(d)):
            txt = open(os.path.join(d, f), encoding='utf-8').read()
            p = re.split(r'^/\*@@FICHIER:([^@]+)@@[^\n]*\n', txt, flags=re.M)
            for i in range(1, len(p), 2):
                fichiers[(app, p[i])] = p[i + 1]
    return fichiers


def doublons(textes, titre):
    toutes, parhash = [], collections.defaultdict(list)
    for nom, txt in textes.items():
        for fn, norm, ln in fonctions(txt):
            toutes.append(ln)
            if ln >= 4: parhash[hashlib.md5(norm.encode()).hexdigest()].append((nom, fn, ln))
    grp = [v for v in parhash.values() if len({x[0] for x in v}) > 1]
    grp.sort(key=lambda v: -(len(v) - 1) * v[0][2])
    print(f'\n## {titre}\nfonctions : {len(toutes)} ; groupes identiques : {len(grp)} ; '
          f'lignes redondantes : {sum((len(v) - 1) * v[0][2] for v in grp)}')
    for v in grp[:25]:
        print(f'  {v[0][2]:4d} l x{len(v)}  ' + ', '.join(sorted({f"{x[0]}:{x[1]}" for x in v}))[:200])


def main(racine):
    f = decouper(racine)
    print('## Bureau vs Terrain (fichiers d\'origine communs)')
    for (app, nom), txt in sorted(f.items()):
        if app == 'terrain' and ('bureau', nom) in f:
            a = [l for l in txt.splitlines() if 'MEGA_REGROUPE_[' not in l and l.strip()]
            b = [l for l in f[('bureau', nom)].splitlines() if 'MEGA_REGROUPE_[' not in l and l.strip()]
            print(f'  {"IDENTIQUE" if a == b else "DIFFÉRENT"}  {nom}')
    serveur = {n: t for (a, n), t in f.items() if a == 'bureau'}
    serveur['M_AT.gs'] = f[('terrain', 'M_AT.gs')]
    doublons(serveur, 'Serveur (Bureau + M_AT)')
    html = {}
    for app, motif in (('bureau', ''), ('terrain', 'AT_')):
        d = os.path.join(racine, app, 'pages-drive')
        for n in os.listdir(d):
            if n.startswith(motif) and n.endswith('.html'):
                t = open(os.path.join(d, n), encoding='utf-8').read()
                html[n] = '\n'.join(re.findall(r'<script[^>]*>(.*?)</script>', t, flags=re.S))
    doublons(html, 'Pages HTML (Bureau + AT_*)')


if __name__ == '__main__':
    main(sys.argv[1])
