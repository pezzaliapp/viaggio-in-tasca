#!/usr/bin/env python3
"""Raccoglie in data/alloggi/ tutti gli alloggi di OpenStreetMap con almeno un contatto, nei paesi dell'app.

Fonte: OpenStreetMap contributors (ODbL), tramite Overpass, gratuito e senza chiave.
Una richiesta alla volta per riquadri di mappa, una volta al mese. Solo libreria standard.
Righe: [nome, tipo, stelle, superior o lusso, email, telefono, sito, lat*10000, lon*10000]
"""
import collections, datetime as dt, json, math, pathlib, re, shutil, sys, time, urllib.parse, urllib.request

BASE = pathlib.Path(__file__).resolve().parent.parent
OUT = BASE / "data" / "alloggi"
URL = "https://overpass-api.de/api/interpreter"
LATO, Q = 3, 4                                   # riquadri da 3 gradi; file da un quarto di grado
TOURISM = "hotel|guest_house|apartment|chalet|hostel|motel|alpine_hut|camp_site"
EMAIL = re.compile(r"^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}$")


def localita():
    r = (BASE / "data/localita.txt").read_text("utf-8").splitlines()[2:]
    pts = [(int(x.split("|")[2]) / 1e3, int(x.split("|")[3]) / 1e3) for x in r]
    return pts + [(float(x.split("|")[3]), float(x.split("|")[4])) for x in (BASE / "sorgenti/luoghi.txt").read_text("utf-8").splitlines() if x.strip() and x[0] != "#"]


def interroga(s, w, n, e, liv=0):
    q = f'[out:json][timeout:240][maxsize:1000000000];nwr[tourism~"^({TOURISM})$"][name]({s},{w},{n},{e});out center tags;'
    for t in range(4):
        time.sleep([5, 30, 75, 150][t])
        try:
            req = urllib.request.Request(URL, urllib.parse.urlencode({"data": q}).encode(), {"User-Agent": "viaggio-in-tasca (github.com/pezzaliapp/viaggio-in-tasca)"})
            with urllib.request.urlopen(req, timeout=280) as r:
                d = json.load(r)
            if "error" in d.get("remark", ""):
                raise RuntimeError(d["remark"][:150])
            return d["elements"]
        except Exception as x:
            err = x
            print("  riprovo", (s, w), repr(x)[:120], flush=True)
            if liv < 2 and t >= 1 and "429" not in repr(x):
                break
    if liv < 2:                                  # riquadro troppo denso: si divide in quattro
        a, b = (s + n) / 2, (w + e) / 2
        return [x for z in ((s, w, a, b), (s, b, a, e), (a, w, n, b), (a, b, n, e)) for x in interroga(*z, liv + 1)]
    raise err


def tipo(t):
    x, g, n = t["tourism"], t.get("guest_house", ""), t["name"].lower()
    if g == "agritourism" or re.search(r"agrituris|agriturism|agritouris|bauernhof|masseria", n):
        return "agriturismo"
    if x != "camp_site" and re.search(r"\bresidence\b|\bresidenz\b|aparthotel|apparthotel|\brta\b", n):
        return "residence"
    if x == "guest_house":
        return "bb" if g == "bed_and_breakfast" or re.search(r"\bb ?& ?b\b|\bb ?e ?b\b|bed (and|&|e) breakfast", n) else "pensione"
    return {"hotel": "hotel", "motel": "hotel", "apartment": "appartamento", "chalet": "appartamento", "hostel": "ostello", "alpine_hut": "rifugio", "camp_site": "campeggio"}[x]


def stelle(t):
    """(numero, extra): extra 1 = Superior, 2 = lusso. '4S', '4 superior', '5L', '4*' e simili."""
    s = (t.get("stars") or t.get("stars:official") or "").strip().lower()
    m = re.match(r"^([1-5])(?:[.,]\d)?\s*\*?\s*(s\b|s$|sup|\+|l\b|l$|lux|lusso|deluxe)?", s)
    if not m:
        return 0, 0
    x = m.group(2) or ""
    if not x and re.search(r"\bsuperior\b", t.get("stars:superior", "") + s):
        x = "s"
    return int(m.group(1)), 2 if x.startswith(("l", "deluxe")) else 1 if x else 0


def riga(e):
    t = e.get("tags", {})
    lat, lon = e.get("lat") or e.get("center", {}).get("lat"), e.get("lon") or e.get("center", {}).get("lon")
    if lat is None or not t.get("name") or t.get("access") == "private" or t.get("disused") == "yes":
        return None
    mail = next((m.strip().lower() for k in ("email", "contact:email") for m in re.split(r"[;, ]+", t.get(k, "")) if EMAIL.match(m.strip())), "")
    tel = re.split(r"[;,]", t.get("phone") or t.get("contact:phone") or t.get("contact:mobile") or t.get("mobile") or "")[0].strip()
    tel = tel if re.match(r"^\+?[\d ()/.-]{5,24}$", tel) else ""
    web = (t.get("website") or t.get("contact:website") or t.get("url") or "").split(";")[0].strip()
    web = "https://" + web if web.startswith("www.") else web
    web = web if re.match(r"^https?://[^\s\"'<>]+$", web) and len(web) < 160 else ""
    if not (mail or tel or web):
        return None
    n, x = stelle(t)
    return [re.sub(r"\s+", " ", t["name"])[:80], tipo(t), n, x, mail, tel, web, round(lat * 1e4), round(lon * 1e4)]


def main():
    pts = localita()
    vicino = {(math.floor(a * 5) + i, math.floor(b * 5) + j) for a, b in pts for i in (-1, 0, 1) for j in (-1, 0, 1)}
    celle = sorted({(math.floor(a / LATO) * LATO, math.floor(b / LATO) * LATO) for a, b in pts})
    file, visti, falliti = collections.defaultdict(list), set(), 0
    for i, (s, w) in enumerate(celle):
        try:
            el = interroga(s, w, s + LATO, w + LATO)
        except Exception as x:
            falliti += 1
            print("::warning::riquadro saltato", (s, w), repr(x)[:120], flush=True)
            if falliti > 6:
                sys.exit("Servizio non disponibile: restano i dati precedenti")
            continue
        for e in el:
            k = (e["type"], e["id"])
            r = None if k in visti else riga(e)
            visti.add(k)
            if r and (math.floor(r[7] / 1e4 * 5), math.floor(r[8] / 1e4 * 5)) in vicino:
                file[f"{math.floor(r[7] / 1e4 * Q)}_{math.floor(r[8] / 1e4 * Q)}"].append(r)
        print(i + 1, "/", len(celle), (s, w), len(el), flush=True)
    tot = sum(map(len, file.values()))
    try:
        prima = json.loads((OUT / "indice.json").read_text("utf-8"))["totale"]
    except Exception:
        prima = 0
    if falliti and tot < prima * .97 or tot < prima * .8 or tot < 20000:
        sys.exit(f"Raccolta incompleta ({tot} contro {prima}): restano i dati precedenti")
    shutil.rmtree(OUT, ignore_errors=True)
    OUT.mkdir(parents=True)
    for k, v in file.items():
        # doppioni: stesso nome entro circa 200 metri; si tiene il più completo
        v.sort(key=lambda r: (r[0].lower(), r[7], r[8]))
        puliti = []
        for r in v:
            p = next((x for x in puliti[-4:] if x[0].lower() == r[0].lower() and abs(x[7] - r[7]) < 20 and abs(x[8] - r[8]) < 28), None)
            if p:
                p[2:7] = [p[2] or r[2], p[3] or r[3], p[4] or r[4], p[5] or r[5], p[6] or r[6]]
            else:
                puliti.append(r)
        file[k] = puliti
        (OUT / f"{k}.json").write_text("[" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in puliti) + "]\n", "utf-8")
    righe = [r for v in file.values() for r in v]
    conta = collections.Counter(r[1] for r in righe)
    (OUT / "indice.json").write_text(json.dumps({"scaricato": dt.date.today().isoformat(), "totale": len(righe), "conEmail": sum(bool(r[4]) for r in righe), "conStelle": sum(bool(r[2]) for r in righe), "tipi": conta, "file": sorted(file)}, ensure_ascii=False, separators=(",", ":")) + "\n", "utf-8")
    print("totale", len(righe), "email", sum(bool(r[4]) for r in righe), dict(conta), "stelle", collections.Counter((r[2], r[3]) for r in righe))


if __name__ == "__main__":
    main()
