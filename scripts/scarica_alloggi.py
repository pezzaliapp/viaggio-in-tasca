#!/usr/bin/env python3
"""Costruisce data/alloggi/ con gli alloggi di OpenStreetMap nei paesi dell'app: tutti gli hotel, gli altri tipi se hanno un contatto.

Fonte: OpenStreetMap contributors (ODbL), estratti per paese di Geofabrik, gratuiti e senza chiave.
Uso: scarica_alloggi.py [DE nome]   (con paese e nome mostra solo i dati grezzi di quella struttura; scarica e filtra un paese alla volta; servono osmium-tool e il modulo osmium)
Righe: [nome, tipo, stelle, superior o lusso, email, telefono, sito, lat*10000, lon*10000]
"""
import collections, datetime as dt, json, math, pathlib, re, shutil, subprocess, sys

BASE = pathlib.Path(__file__).resolve().parent.parent
OUT = BASE / "data" / "alloggi"
Q = 4                                            # file da un quarto di grado
PAESI = {"IT": "italy", "DE": "germany", "AT": "austria", "CH": "switzerland", "FR": "france", "SI": "slovenia", "HR": "croatia", "ES": "spain", "PT": "portugal",
         "GB": "great-britain", "IE": "ireland-and-northern-ireland", "BE": "belgium", "NL": "netherlands", "CZ": "czech-republic", "HU": "hungary", "PL": "poland",
         "DK": "denmark", "SE": "sweden", "NO": "norway", "GR": "greece", "MT": "malta", "RO": "romania", "BG": "bulgaria", "AL": "albania"}
TOURISM = "hotel|guest_house|apartment|chalet|hostel|motel|alpine_hut|camp_site"
EMAIL = re.compile(r"^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}$")


def localita():
    r = (BASE / "data/localita.txt").read_text("utf-8").splitlines()[2:]
    pts = [(int(x.split("|")[2]) / 1e3, int(x.split("|")[3]) / 1e3) for x in r]
    return pts + [(float(x.split("|")[3]), float(x.split("|")[4])) for x in (BASE / "sorgenti/luoghi.txt").read_text("utf-8").splitlines() if x.strip() and x[0] != "#"]


def paese(nome, cerca=""):
    """Scarica un estratto, tiene solo gli alloggi e restituisce le righe."""
    import osmium
    grande, piccolo = pathlib.Path("/tmp/p.osm.pbf"), pathlib.Path("/tmp/f.osm.pbf")
    subprocess.run(["curl", "-fsSL", "--retry", "5", "--retry-delay", "30", "--retry-all-errors", "-A", "viaggio-in-tasca (github.com/pezzaliapp/viaggio-in-tasca)",
                    "-o", str(grande), f"https://download.geofabrik.de/europe/{nome}-latest.osm.pbf"], check=True)
    subprocess.run(["osmium", "tags-filter", str(grande), "nwr/tourism=" + TOURISM.replace("|", ","), "nwr/building=hotel", "-o", str(piccolo), "--overwrite"], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    grande.unlink()
    out, vie = [], {}                            # vie: centro di ogni contorno, per gli edifici fatti di più pezzi
    for o in osmium.FileProcessor(str(piccolo)).with_locations():
        if o.is_node():
            p = [(o.location.lat, o.location.lon)]
        elif o.is_way():
            p = [(n.location.lat, n.location.lon) for n in o.nodes if n.location.valid()]
        else:
            p = [vie[m.ref] for m in o.members if m.type == "w" and m.ref in vie]
        if not p:
            continue
        lat, lon = sum(x[0] for x in p) / len(p), sum(x[1] for x in p) / len(p)
        if o.is_way():
            vie[o.id] = lat, lon
        t = dict(o.tags)
        if cerca and cerca in t.get("name", "").lower():
            print("TROVATO", o.type_str(), o.id, lat, lon, t, flush=True)
        if t.get("building") == "hotel" and "tourism" not in t:
            t["tourism"] = "hotel"
        if t.get("tourism") not in TOURISM.split("|"):
            continue
        r = riga({"tags": t, "lat": lat, "lon": lon})
        if r:
            out.append(r)
    return out


# nomi usati nei vari paesi
AGRI = re.compile(r"agrituris|agriturism|agritouris|bauernhof|biohof|ferienhof|masseria|turistična kmetija|agroturyst|agroturismo")
RESIDENCE = re.compile(r"\bresidence\b|\bresidenz\b|apart-?hotel|apparthotel|\brta\b")
GASTHOF = re.compile(r"gasth(of|aus|öf)|gasth\.|wirtshaus|brauereigas|landgasthof|\blocand|\bauberge\b|\blogis\b|\bposada\b|\bhoster[ií]a\b|\bgostiln|\bgostišč|\bgostion|\bzajazd\b|\bhostinec\b|\bfogad|\bherberg\b|\bkro\b|\bcoaching inn\b")
BB = re.compile(r"\bb ?(&|and|und|e|et|n) ?b\b|bed ?(and|&|und|e|et|n|'n') ?breakfast|chambres? d.h[oô]te|frühstückspension|zimmer mit frühstück|gîte et chambre")
CASA = re.compile(r"ferienwohn|ferienhaus|ferienhäus|\bfewo|ferienappart|\bappartam|\bapart?ment|\bappartement|\bgîtes?\b|casa vacanz|holiday home|\bapartman|\bapartmán|\bapartament")


def riconosci(base, nome):
    """base: tipo ricavato dai dati della mappa; il nome lo precisa solo quando è inequivocabile."""
    n = nome.lower()
    if base in ("ostello", "rifugio", "campeggio", "agriturismo"):
        return base
    if AGRI.search(n):
        return "agriturismo"
    if RESIDENCE.search(n):
        return "residence"
    if base != "hotel" and BB.search(n):
        return "bb"
    if base in ("hotel", "pensione") and GASTHOF.search(n):
        return "gasthof"
    if base == "pensione" and CASA.search(n):
        return "appartamento"
    return base


def tipo(t):
    x, g = t["tourism"], t.get("guest_house", "")
    if g == "agritourism":
        return "agriturismo"
    if x == "guest_house" and g == "bed_and_breakfast":
        return "bb"
    return riconosci({"hotel": "hotel", "motel": "hotel", "guest_house": "pensione", "apartment": "appartamento", "chalet": "appartamento", "hostel": "ostello", "alpine_hut": "rifugio", "camp_site": "campeggio"}[x], t["name"])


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
    lat, lon = e["lat"], e["lon"]                 # lo zero è valido: il meridiano di Greenwich passa per Spagna, Francia e Inghilterra
    if not t.get("name") or t.get("access") == "private" or t.get("disused") == "yes":
        return None
    mail = next((m.strip().lower() for k in ("email", "contact:email") for m in re.split(r"[;, ]+", t.get(k, "")) if EMAIL.match(m.strip())), "")
    tel = re.split(r"[;,]", t.get("phone") or t.get("contact:phone") or t.get("contact:mobile") or t.get("mobile") or "")[0].strip()
    tel = tel if re.match(r"^\+?[\d ()/.-]{5,24}$", tel) else ""
    web = (t.get("website") or t.get("contact:website") or t.get("url") or "").split(";")[0].strip()
    web = "https://" + web if web.startswith("www.") else web
    web = web if re.match(r"^https?://[^\s\"'<>]+$", web) and len(web) < 160 else ""
    if not (mail or tel or web) and t["tourism"] not in ("hotel", "motel", "guest_house"):
        return None
    n, x = stelle(t)
    return [re.sub(r"\s+", " ", t["name"])[:80], tipo(t), n, x, mail, tel, web, round(lat * 1e4), round(lon * 1e4)]


def main():
    if len(sys.argv) > 2:
        paese(PAESI[sys.argv[1]], sys.argv[2].lower())
        return
    pts = localita()
    vicino = {(math.floor(a * 5) + i, math.floor(b * 5) + j) for a, b in pts for i in (-1, 0, 1) for j in (-1, 0, 1)}
    file, visti, falliti = collections.defaultdict(list), set(), 0
    for cc, nome in PAESI.items():
        try:
            righe = paese(nome)
        except Exception as x:
            falliti += 1
            print("::warning::paese saltato", nome, repr(x)[:200], flush=True)
            continue
        for r in righe:
            k = (r[0], r[7], r[8])
            if k not in visti and (math.floor(r[7] / 1e4 * 5), math.floor(r[8] / 1e4 * 5)) in vicino:
                visti.add(k)
                file[f"{math.floor(r[7] / 1e4 * Q)}_{math.floor(r[8] / 1e4 * Q)}"].append(r)
        print(cc, len(righe), dict(collections.Counter(r[1] for r in righe)), "con stelle", sum(bool(r[2]) for r in righe), "con email", sum(bool(r[4]) for r in righe), flush=True)
    tot = sum(map(len, file.values()))
    try:
        prima = json.loads((OUT / "indice.json").read_text("utf-8"))["totale"]
    except Exception:
        prima = 0
    if falliti or tot < prima * .8 or tot < 20000:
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
