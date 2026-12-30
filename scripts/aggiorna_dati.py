#!/usr/bin/env python3
"""Aggiorna data/live.json da fonti pubbliche gratuite, senza chiavi.

- Carburanti: open data MIMIT (licenza IODL 2.0), media nazionale dei prezzi alla pompa
- Cambi: tassi di riferimento della Banca centrale europea
Se una fonte non risponde o dà valori assurdi, resta l'ultimo dato valido con la sua data.
Solo libreria standard.
"""
import csv, datetime as dt, io, json, pathlib, re, sys, time, urllib.request
import xml.etree.ElementTree as ET

FILE = pathlib.Path(__file__).resolve().parent.parent / "data" / "live.json"
MIMIT = "https://www.mimit.gov.it/images/exportCSV/prezzo_alle_8.csv"
BCE = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml"
VALUTE = {"CHF", "GBP", "CZK", "HUF", "PLN", "DKK", "SEK", "NOK", "RON"}
# nome MIMIT -> (chiave, self, minimo, massimo plausibile)
TIPI = {"benzina": ("benzina", "1", 1.0, 3.5), "gasolio": ("diesel", "1", 1.0, 3.5),
        "gpl": ("gpl", "0", 0.3, 2.0), "metano": ("metano", "0", 0.6, 4.0)}


def scarica(url):
    errore = None
    for tentativo in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (viaggio-in-tasca; aggiornamento giornaliero)"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as e:  # rete: riprova
            errore = e
            time.sleep(5 * (tentativo + 1))
    raise errore


def carburanti(testo, oggi=None):
    """Ritorna (medie, data). Accetta il separatore attuale '|' e il vecchio ';'."""
    oggi = oggi or dt.date.today()
    righe = testo.lstrip("\ufeff").splitlines()
    m = re.search(r"(\d{4})-(\d\d)-(\d\d)", righe[0]) if righe else None
    data = m.group(0) if m else oggi.isoformat()
    sep = "|" if any("|" in r for r in righe[:5]) else ";"
    valori = {k: [] for k, *_ in TIPI.values()}
    for r in csv.reader(io.StringIO("\n".join(righe)), delimiter=sep):
        if len(r) < 5:
            continue
        tipo = TIPI.get(r[1].strip().lower())
        if not tipo or r[3].strip() != tipo[1]:
            continue
        try:
            p = float(r[2].replace(",", "."))
            g = dt.datetime.strptime(r[4].strip()[:10], "%d/%m/%Y").date()
        except ValueError:
            continue
        if tipo[2] <= p <= tipo[3] and (oggi - g).days <= 15:  # scarta listini dimenticati
            valori[tipo[0]].append(p)
    medie = {k: round(sum(v) / len(v), 3) for k, v in valori.items() if len(v) >= 50}
    if "benzina" not in medie or "diesel" not in medie:
        raise ValueError("file MIMIT senza abbastanza prezzi di benzina e gasolio")
    return medie, data


def cambi(testo):
    data, out = None, {}
    for e in ET.fromstring(testo).iter():
        data = e.get("time") or data
        if e.get("currency") in VALUTE and float(e.get("rate")) > 0:
            out[e.get("currency")] = float(e.get("rate"))
    if not data or len(out) < 5:
        raise ValueError("file BCE incompleto")
    return out, data


def main():
    live = json.loads(FILE.read_text("utf-8"))
    riusciti = 0
    for nome, url, leggi in (("carburanti", MIMIT, carburanti), ("cambi", BCE, cambi)):
        try:
            valori, data = leggi(scarica(url))
            live[nome] = {**live.get(nome, {}), **valori}
            live[nome + "Data"] = data
            riusciti += 1
            print(f"{nome}: {data} {valori}")
        except Exception as e:
            print(f"::warning::{nome}: resta il dato del {live.get(nome + 'Data')} ({e!r})")
    if riusciti:
        live["aggiornato"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        FILE.write_text(json.dumps(live, ensure_ascii=False, indent=2) + "\n", "utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
