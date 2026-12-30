#!/usr/bin/env python3
"""Raccoglie in data/strutture.json gli alloggi con email pubblicata su OpenStreetMap, vicino alle mete.

Fonte: OpenStreetMap contributors (ODbL), tramite Overpass, gratuito e senza chiave.
Circa 60 richieste a settimana, una alla volta e distanziate. Se un gruppo non risponde restano i dati precedenti.
Solo libreria standard.
"""
import datetime as dt, json, math, pathlib, re, sys, time, urllib.error, urllib.parse, urllib.request

BASE = pathlib.Path(__file__).resolve().parent.parent
FILE = BASE / "data" / "strutture.json"
URL = "https://overpass-api.de/api/interpreter"
GRUPPO, MASSIMO, RAGGIO = 6, 40, 6.0
TIPI = {"hotel": "Hotel", "guest_house": "B&B o affittacamere", "apartment": "Appartamento", "chalet": "Chalet",
        "hostel": "Ostello", "motel": "Motel", "alpine_hut": "Rifugio", "camp_site": "Campeggio"}
EMAIL = re.compile(r"^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}$")


def km(a, b, c, d):
    r = math.pi / 180
    x = math.sin((c - a) * r / 2) ** 2 + math.cos(a * r) * math.cos(c * r) * math.sin((d - b) * r / 2) ** 2
    return 12742 * math.asin(math.sqrt(x))


def interroga(q):
    for t in range(5):
        time.sleep([6, 30, 60, 120, 180][t])
        try:
            req = urllib.request.Request(URL, urllib.parse.urlencode({"data": q}).encode(),
                                         {"User-Agent": "viaggio-in-tasca (github.com/pezzaliapp/viaggio-in-tasca)"})
            with urllib.request.urlopen(req, timeout=200) as r:
                d = json.load(r)
            if "remark" in d and "error" in d["remark"]:
                raise RuntimeError(d["remark"][:200])
            return d["elements"]
        except Exception as e:
            err = e
            print("riprovo:", repr(e)[:200], flush=True)
    raise err


def pulisci(e):
    t = e.get("tags", {})
    lat, lon = e.get("lat") or e.get("center", {}).get("lat"), e.get("lon") or e.get("center", {}).get("lon")
    mail = next((m.strip() for k in ("email", "contact:email") for m in re.split(r"[;, ]+", t.get(k, "")) if EMAIL.match(m.strip())), None)
    if not mail or not t.get("name") or lat is None or t.get("tourism") not in TIPI:
        return None
    web = t.get("website") or t.get("contact:website") or ""
    tel = re.split(r"[;,]", t.get("phone") or t.get("contact:phone") or "")[0].strip()
    stelle = re.match(r"[1-5]", t.get("stars", ""))
    return {"n": t["name"][:80], "t": t["tourism"], "e": mail.lower(), "p": tel if re.match(r"^\+?[\d ()/.-]{5,24}$", tel) else "",
            "w": web if re.match(r"^https?://[^\s\"'<>]+$", web) and len(web) < 160 else "", "s": int(stelle.group()) if stelle else 0, "lat": lat, "lon": lon}


def vicine(elenco, lat, lon):
    out, viste = [], set()
    for x in sorted(elenco, key=lambda x: km(lat, lon, x["lat"], x["lon"])):
        d = km(lat, lon, x["lat"], x["lon"])
        if d > RAGGIO or x["e"] in viste:
            continue
        viste.add(x["e"])
        out.append([x["n"], x["t"], x["e"], x["p"], x["w"], x["s"], round(d, 1)])
        if len(out) == MASSIMO:
            break
    return out


def main():
    mete = [(r.split("|")[0], float(r.split("|")[3]), float(r.split("|")[4])) for r in (BASE / "sorgenti/luoghi.txt").read_text("utf-8").splitlines() if r.strip() and r[0] != "#"]
    vecchi = json.loads(FILE.read_text("utf-8"))["mete"] if FILE.exists() else {}
    nuovi, falliti = {}, 0
    filtro = "[tourism~\"^(%s)$\"][name][~\"^(contact:)?email$\"~\"@\"]" % "|".join(TIPI)
    for i in range(0, len(mete), GRUPPO):
        g = mete[i:i + GRUPPO]
        q = "[out:json][timeout:170];(" + "".join(f"nwr(around:{int(RAGGIO * 1000)},{la},{lo}){filtro};" for _, la, lo in g) + ");out center tags;"
        try:
            el = [x for x in map(pulisci, interroga(q)) if x]
            for n, la, lo in g:
                nuovi[n] = vicine(el, la, lo)
        except Exception as e:
            falliti += 1
            print("::warning::gruppo saltato:", g[0][0], repr(e)[:150])
            nuovi.update({n: vecchi[n] for n, *_ in g if n in vecchi})
            if falliti >= 4 and len(nuovi) < i / 2:
                print("::warning::servizio non disponibile, mi fermo")
                nuovi = {**vecchi, **nuovi}
                break
        print(i + len(g), "/", len(mete), flush=True)
    if sum(map(bool, nuovi.values())) < sum(map(bool, vecchi.values())) * .7:
        print("::warning::raccolta troppo incompleta: tengo l'elenco precedente")
        return 0
    FILE.write_text(json.dumps({"scaricato": dt.date.today().isoformat(), "mete": nuovi}, ensure_ascii=False, separators=(",", ":")) + "\n", "utf-8")
    print("mete con strutture:", sum(map(bool, nuovi.values())), "strutture:", sum(map(len, nuovi.values())))
    return 0


if __name__ == "__main__":
    sys.exit(main())
