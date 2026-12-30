#!/usr/bin/env python3
"""Scarica distanze e tempi in auto fra mete e aeroporti in data/strade.json.

Fonte: OSRM su dati OpenStreetMap (ODbL), server pubblico gratuito e senza chiave.
Regole d'uso: al massimo una richiesta al secondo, uso non commerciale, attribuzione.
Si avvia solo quando cambiano le mete o a mano: circa 30 richieste in tutto.
"""
import datetime as dt, json, pathlib, sys, time, urllib.error, urllib.request

BASE = pathlib.Path(__file__).resolve().parent.parent
URL = "https://router.project-osrm.org/table/v1/driving/"
BLOCCO = 50


def leggi(nome):
    return [r.split("|") for r in (BASE / "sorgenti" / nome).read_text("utf-8").splitlines() if r.strip() and r[0] != "#"]


def chiedi(punti, sorgenti, mete, extra=""):
    coord = ";".join(f"{lon},{lat}" for lat, lon in punti)
    u = f"{URL}{coord}?annotations=duration,distance&sources={';'.join(map(str, sorgenti))}&destinations={';'.join(map(str, mete))}{extra}"
    for t in range(4):
        time.sleep(1.5 + 8 * t)
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "viaggio-in-tasca (github.com/pezzaliapp/viaggio-in-tasca)"}), timeout=90) as r:
                d = json.load(r)
            if d.get("code") == "Ok":
                return d
            err = d.get("code")
        except urllib.error.HTTPError as e:
            err = f"{e.code} {e.read()[:200]!r}"
            if e.code == 400:
                break
        except Exception as e:
            err = repr(e)
    raise RuntimeError(err)


def matrice(punti, extra=""):
    n = len(punti)
    km = [[None] * n for _ in range(n)]
    mn = [[None] * n for _ in range(n)]
    for a in range(0, n, BLOCCO):
        for b in range(0, a + 1, BLOCCO):
            A, B = list(range(a, min(n, a + BLOCCO))), list(range(b, min(n, b + BLOCCO)))
            nodi = A + ([] if a == b else B)
            d = chiedi([punti[i] for i in nodi], range(len(A)), range(len(A)) if a == b else range(len(A), len(nodi)), extra)
            for x, i in enumerate(A):
                for y, j in enumerate(B):
                    if d["distances"][x][y] is not None:
                        km[i][j] = km[j][i] = round(d["distances"][x][y] / 1000)
                        mn[i][j] = mn[j][i] = round(d["durations"][x][y] / 60)
    return km, mn


def main():
    mete = [(r[0], float(r[3]), float(r[4])) for r in leggi("luoghi.txt")]
    aer = [(r[0], float(r[3]), float(r[4])) for r in leggi("aeroporti.txt")]
    punti = [(a, b) for _, a, b in mete + aer]
    km, mn = matrice(punti)
    out = {"scaricato": dt.date.today().isoformat(), "fonte": "OSRM, dati OpenStreetMap contributors (ODbL)",
           "nomi": [n for n, *_ in mete + aer], "km": [r[:i] for i, r in enumerate(km)], "min": [r[:i] for i, r in enumerate(mn)]}
    try:  # stesso calcolo senza traghetti: dove cambia, il percorso ne usa uno
        km2, _ = matrice(punti, "&exclude=ferry")
        out["nave"] = [[int(km[i][j] is not None and (km2[i][j] is None or km2[i][j] > km[i][j] + 2)) for j in range(i)] for i in range(len(punti))]
    except RuntimeError as e:
        print("::warning::esclusione dei traghetti non disponibile:", e)
    (BASE / "data" / "strade.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n", "utf-8")
    print("percorsi", sum(x is not None for r in out["km"] for x in r), "mancanti", sum(x is None for r in out["km"] for x in r))


if __name__ == "__main__":
    sys.exit(main())
