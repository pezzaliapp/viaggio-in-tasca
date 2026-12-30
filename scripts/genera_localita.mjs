// Rigenera data/localita.txt (elenco per la ricerca libera) e completa sorgenti/luoghi.txt.
// Uso: npm i && node scripts/genera_localita.mjs <stations.csv di trainline-eu/stations> [nuove.txt]
// Fonti: GeoNames (CC BY 4.0) tramite all-the-cities; coste Natural Earth per capire quali località sono su un'isola.
import fs from 'node:fs'; import { createRequire } from 'node:module'; import C from 'all-the-cities'; import * as topo from 'topojson-client';
const qui = f => new URL(`../${f}`, import.meta.url), land = createRequire(import.meta.url)('world-atlas/land-10m.json');
const N = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
const hav = (a, b, c, d) => { const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
export const PAESI = { IT: 'Italia', FR: 'Francia', ES: 'Spagna', PT: 'Portogallo', IE: 'Irlanda', BE: 'Belgio', NL: 'Paesi Bassi', DE: 'Germania', AT: 'Austria', CZ: 'Cechia', HU: 'Ungheria', PL: 'Polonia', DK: 'Danimarca', SE: 'Svezia', SI: 'Slovenia', HR: 'Croazia', GR: 'Grecia', MT: 'Malta', RO: 'Romania', BG: 'Bulgaria', GB: 'Regno Unito', CH: 'Svizzera', NO: 'Norvegia', AL: 'Albania' };
const REG = { '01': 'Abruzzo', '02': 'Basilicata', '03': 'Calabria', '04': 'Campania', '05': 'Emilia-Romagna', '06': 'Friuli-Venezia Giulia', '07': 'Lazio', '08': 'Liguria', '09': 'Lombardia', 10: 'Marche', 11: 'Molise', 12: 'Piemonte', 13: 'Puglia', 14: 'Sardegna', 15: 'Sicilia', 16: 'Toscana', 17: 'Trentino-Alto Adige', 18: 'Umbria', 19: "Valle d'Aosta", 20: 'Veneto' };
const tutte = C.filter(c => PAESI[c.country] && /^PPL/.test(c.featureCode) && c.featureCode !== 'PPLX' && c.loc.coordinates[0] > -11 && c.loc.coordinates[1] > 34.5)
  .map(c => ({ nome: c.name, cc: c.country, reg: c.country === 'IT' ? REG[c.adminCode] : PAESI[c.country], pop: c.population, lat: c.loc.coordinates[1], lon: c.loc.coordinates[0] }));

// ---- a quale terra appartiene un punto
const geo = topo.feature(land, land.objects.land), poli = (geo.features ?? [geo]).flatMap(f => f.geometry.type === 'Polygon' ? [f.geometry.coordinates[0]] : f.geometry.coordinates.map(p => p[0]))
  .map(p => ({ p, x0: Math.min(...p.map(q => q[0])), x1: p.reduce((m, q) => Math.max(m, q[0]), -999), y0: p.reduce((m, q) => Math.min(m, q[1]), 999), y1: p.reduce((m, q) => Math.max(m, q[1]), -999) })).filter(o => o.x1 > -12 && o.x0 < 45 && o.y1 > 33 && o.y0 < 72);
function poligono(lat, lon) {
  let best = null, bd = 4;
  for (let k = 0; k < poli.length; k++) { const o = poli[k]; if (lon < o.x0 - .06 || lon > o.x1 + .06 || lat < o.y0 - .05 || lat > o.y1 + .05) continue;
    let dentro = false; const p = o.p;
    for (let i = 1; i < p.length; i++) { const [x1, y1] = p[i - 1], [x2, y2] = p[i]; if ((y1 > lat) !== (y2 > lat) && lon < x1 + (lat - y1) / (y2 - y1) * (x2 - x1)) dentro = !dentro; if (Math.abs(x1 - lon) < .06 && Math.abs(y1 - lat) < .04) { const d = hav(lat, lon, y1, x1); if (d < bd) { bd = d; best = k; } } }
    if (dentro) return k; }
  return best;
}
const righe = fs.readFileSync(qui('sorgenti/luoghi.txt'), 'utf8').trimEnd().split('\n'), curati = righe.filter(r => r[0] !== '#').map(r => r.split('|'));
const etichetta = new Map();
for (const c of curati) { const k = poligono(+c[3], +c[4]); if (k !== null && !etichetta.has(k)) etichetta.set(k, c[5]); }
// isole collegate da ponti: contano come la terra vicina
for (const [cc, nome, t] of [['HR','Krk','cont'],['HR','Pag','cont'],['HR','Vir','cont'],['DE','Bergen auf Rügen','cont'],['DE','Heringsdorf','cont'],['PL','Międzyzdroje','cont'],['SE','Borgholm','cont'],['NL','Middelburg','cont'],['NL','Zierikzee','cont'],['NL','Goes','cont'],['DK','Odense','cont'],['DK','Nykøbing Falster','cont'],['DK','Maribo','cont'],['DK','Rudkøbing','cont'],['DK','Stege','cont'],['IT',"Sant'Antioco",'SAR'],['GR','Chalkída','cont'],['GR','Lefkáda','cont'],['GB','Holyhead','GB'],['GB','Portsmouth','GB'],['GB','Portree','GB'],['FR','Saint-Pierre-d\'Oléron','cont'],['FR','Saint-Martin-de-Ré','cont'],['FR','Noirmoutier-en-l\'Île','cont'],['NO','Tromsø','cont'],['NO','Ålesund','cont'],['NO','Svolvær','cont'],['NO','Harstad','cont'],['NO','Sortland','cont'],['NO','Leirvik','cont'],['NO','Kristiansund','cont'],['IE','Cobh','IRL']]) {
  const c = tutte.find(x => x.cc === cc && N(x.nome) === N(nome)); if (!c) { console.log('ponte non trovato', nome); continue; } const k = poligono(c.lat, c.lon); if (k !== null && !etichetta.has(k)) etichetta.set(k, t); }
const terraDi = (lat, lon) => { const k = poligono(lat, lon); if (k !== null) return etichetta.get(k) ?? `i${k}`; const v = curati.find(c => hav(lat, lon, +c[3], +c[4]) < 8); return v ? v[5] : 'cont'; };
const CON_TRENI = new Set(['cont', 'GB', 'IRL', 'SIC', 'SAR', 'COR', 'MAL']);   // altrove l'archivio segna i porti

// ---- stazioni ferroviarie (codice UIC presente), a meno di 3 km
const st = fs.readFileSync(process.argv[2], 'utf8').split('\n').map(l => l.split(';')), H = st[0], ix = n => H.indexOf(n), grata = new Map();
for (const s of st.slice(1)) if (s[ix('uic')] && s[ix('is_suggestable')] === 't' && s[ix('latitude')]) { const la = +s[ix('latitude')], lo = +s[ix('longitude')], k = `${Math.floor(la * 20)},${Math.floor(lo * 20)}`; (grata.get(k) ?? grata.set(k, []).get(k)).push([la, lo]); }
const treno = (la, lo, t) => { if (!CON_TRENI.has(t)) return 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const s of grata.get(`${Math.floor(la * 20) + a},${Math.floor(lo * 20) + b}`) ?? []) if (hav(la, lo, ...s) < 3) return 1; return 0; };

// ---- nuove mete proposte: nome|paese|nome GeoNames|temi|frase[|lat|lon|regione]
if (process.argv[3]) for (const r of fs.readFileSync(process.argv[3], 'utf8').trim().split('\n')) {
  let [nome, cc, gn, temi, frase, lat, lon, reg] = r.split('|');
  if (!lat) { const c = tutte.filter(x => x.cc === cc && N(x.nome) === N(gn)).filter(x => !(nome === 'San Teodoro' && x.reg !== 'Sardegna')).sort((a, b) => b.pop - a.pop)[0]; if (!c) throw new Error(`Manca ${nome}`); lat = c.lat.toFixed(3); lon = c.lon.toFixed(3); reg = c.reg; }
  if (curati.some(c => c[0] === nome)) continue;
  const c = [nome, cc, reg || PAESI[cc], (+lat).toFixed(3), (+lon).toFixed(3), terraDi(+lat, +lon), temi, String(treno(+lat, +lon, terraDi(+lat, +lon))), frase, gn === nome ? '' : gn]; curati.push(c); righe.push(c.join('|')); }
fs.writeFileSync(qui('sorgenti/luoghi.txt'), righe.join('\n') + '\n');

// ---- elenco per la ricerca
const minimo = { IT: 0, AT: 0, CH: 0, SI: 0, HR: 0, MT: 0, DE: 1500, FR: 1500, ES: 1500 };
const viste = new Set(), terre = [], regioni = [], id = (a, v) => { let i = a.indexOf(v); if (i < 0) i = a.push(v) - 1; return i; };
const out = tutte.filter(c => c.pop >= (minimo[c.cc] ?? 3000) && !curati.some(k => k[1] === c.cc && Math.abs(k[3] - c.lat) < .05 && Math.abs(k[4] - c.lon) < .07 && (N(k[0]) === N(c.nome) || N(k[9] ?? '') === N(c.nome) || hav(+k[3], +k[4], c.lat, c.lon) < 1)))
  .sort((a, b) => b.pop - a.pop).filter(c => { const k = `${N(c.nome)}${c.reg}${c.lat.toFixed(1)}${c.lon.toFixed(1)}`; return viste.has(k) ? false : viste.add(k); })
  .map(c => [c.nome.replace(/\|/g, ''), id(regioni, `${c.cc}:${c.reg}`), Math.round(c.lat * 1e3), Math.round(c.lon * 1e3), id(terre, terraDi(c.lat, c.lon)), treno(c.lat, c.lon, terraDi(c.lat, c.lon))].join('|'));
fs.writeFileSync(qui('data/localita.txt'), [regioni.join('|'), terre.join('|'), ...out].join('\n') + '\n');
console.log(curati.length, 'mete,', out.length, 'località,', terre.length, 'terre');
