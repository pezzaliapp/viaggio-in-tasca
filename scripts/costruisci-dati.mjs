// Rigenera data/luoghi.json dai file in sorgenti/.
// Uso: npm i && npm run costruisci   (serve solo se cambi i luoghi)
// Le distanze via terra seguono la costa vera (Natural Earth) su una griglia da circa 5 km.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as topojson from 'topojson-client';
const land = createRequire(import.meta.url)('world-atlas/land-10m.json');

const leggi = f => fs.readFileSync(new URL(`../sorgenti/${f}.txt`, import.meta.url), 'utf8')
  .split('\n').filter(r => r.trim() && !r.startsWith('#')).map(r => r.split('|'));
const nodi = [];
for (const [nome, paese, regione, lat, lon, terra, camera, pasti, temi, mesi, staz, frase] of leggi('luoghi'))
  nodi.push({ t: 'l', nome, paese, regione, lat: +lat, lon: +lon, terra, camera: +camera, pasti: +pasti, temi: temi.split(','), mesi: mesi.split(',').map(Number), staz: +staz, frase });
for (const [nome, paese, lat, lon, terra, staz] of leggi('porti'))
  nodi.push({ t: 'p', nome, paese, lat: +lat, lon: +lon, terra, staz: +staz });
for (const [iata, nome, paese, lat, lon, terra, taglia] of leggi('aeroporti'))
  nodi.push({ t: 'a', iata, nome, paese, lat: +lat, lon: +lon, terra, taglia: +taglia, staz: 0 });
const idx = new Map(nodi.filter(n => n.t !== 'a').map(n => [n.nome, nodi.indexOf(n)]));
const collegamenti = leggi('collegamenti').map(([a, b, ore, pp, auto, tipo, st]) => {
  if (!idx.has(a) || !idx.has(b)) throw new Error(`Collegamento sconosciuto: ${a} / ${b}`);
  return { a: idx.get(a), b: idx.get(b), ore: +ore, pp: +pp, auto: +auto, tipo, stag: st === 's' };
});

// ---- griglia di terraferma
const P = 0.05, W = -10, E = 31, S = 35, N = 61;
const C = Math.round((E - W) / P), R = Math.round((N - S) / P);
const terra = new Uint8Array(C * R);
const geo = topojson.feature(land, land.objects.land);
const poli = (geo.features ?? [geo]).flatMap(f => f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates);
for (let r = 0; r < R; r++) {
  const y = S + (r + .5) * P, xs = [];
  for (const p of poli) for (const an of p) for (let i = 1; i < an.length; i++) {
    const [x1, y1] = an[i - 1], [x2, y2] = an[i];
    if ((y1 > y) !== (y2 > y)) xs.push(x1 + (y - y1) / (y2 - y1) * (x2 - x1));
  }
  xs.sort((a, b) => a - b);
  for (let i = 0; i + 1 < xs.length; i += 2)
    for (let c = Math.max(0, Math.ceil((xs[i] - W) / P - .5)); c < C && W + (c + .5) * P < xs[i + 1]; c++) terra[r * C + c] = 1;
}
const cella = (lat, lon) => [Math.floor((lat - S) / P), Math.floor((lon - W) / P)];
// ponti: Piccolo Belt, Grande Belt, Øresund
for (const [a, b] of [[[55.50, 9.60], [55.50, 9.90]], [[55.34, 10.70], [55.34, 11.25]], [[55.60, 12.50], [55.57, 13.10]]])
  for (let k = 0; k <= 60; k++) { const [r, c] = cella(a[0] + (b[0] - a[0]) * k / 60, a[1] + (b[1] - a[1]) * k / 60); terra[r * C + c] = 1; }
const rad = Math.PI / 180;
const hav = (a, b) => { const x = Math.sin((b.lat - a.lat) * rad / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lon - a.lon) * rad / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
function aggancia(n) {
  const [r0, c0] = cella(n.lat, n.lon); let m = null;
  for (let r = r0 - 5; r <= r0 + 5; r++) for (let c = c0 - 5; c <= c0 + 5; c++)
    if (r >= 0 && c >= 0 && r < R && c < C && terra[r * C + c]) { const d = (r - r0) ** 2 + (c - c0) ** 2; if (!m || d < m.d) m = { d, i: r * C + c }; }
  return m?.i ?? -1;
}
// salti anche a "cavallo" (16 direzioni) per ridurre l'errore della griglia
const MOSSE = [[0,1],[1,0],[1,1],[1,-1],[0,-1],[-1,0],[-1,-1],[-1,1],[1,2],[2,1],[2,-1],[1,-2],[-1,-2],[-2,-1],[-2,1],[-1,2]];
const costi = Array.from({ length: R }, (_, r) => { const k = Math.cos((S + (r + .5) * P) * rad); return MOSSE.map(([a, b]) => 111.2 * P * Math.hypot(a, b * k)); });
function cammini(src) {
  const D = new Float32Array(C * R).fill(Infinity); D[src] = 0;
  const secchi = [[src]];                                   // coda a secchi da 1 km
  for (let q = 0; q < secchi.length; q++) for (const i of secchi[q] ?? []) {
    if (Math.floor(D[i]) !== q) continue;
    const r = (i / C) | 0, c = i % C;
    for (let m = 0; m < 16; m++) {
      const r2 = r + MOSSE[m][0], c2 = c + MOSSE[m][1];
      if (r2 < 0 || c2 < 0 || r2 >= R || c2 >= C) continue;
      const j = r2 * C + c2; if (!terra[j]) continue;
      const d = D[i] + costi[r][m]; if (d < D[j] - 1e-3) { D[j] = d; (secchi[Math.floor(d)] ??= []).push(j); }
    }
  }
  return D;
}
const STRADA = 1.2;                                         // le strade non vanno dritte
const GRIGLIA = new Set(['cont', 'GB', 'SIC', 'SAR', 'COR']);
const celle = nodi.map(aggancia);
const dist = [];
nodi.forEach((n, i) => {
  const D = GRIGLIA.has(n.terra) ? cammini(celle[i]) : null, riga = [];
  for (let j = 0; j < i; j++) {
    const m = nodi[j]; let d = 0;                           // 0 = nessuna strada
    if (m.terra === n.terra) {
      const a = hav(n, m), g = D ? D[celle[j]] : a;
      if (!Number.isFinite(g)) throw new Error(`Nessun percorso: ${n.nome} - ${m.nome}`);
      d = Math.max(1, Math.round(Math.max(a, g) * STRADA));
    }
    riga.push(d);
  }
  dist.push(riga);
});
fs.writeFileSync(new URL('../data/luoghi.json', import.meta.url), JSON.stringify({ nodi, collegamenti, dist }));
const km = (a, b) => { const i = nodi.findIndex(n => n.nome === a), j = nodi.findIndex(n => n.nome === b); return dist[Math.max(i, j)][Math.min(i, j)]; };
// controllo a campione: km stradali noti
for (const [a, b, v] of [['Milano','Roma',575],['Milano','Bologna',215],['Roma','Napoli',225],['Torino','Trieste',545],['Napoli','Bari',265],['Bologna','Lecce',815],['Palermo','Catania',210],['Cagliari','Olbia',285],['Milano','Parigi',850],['Roma','Reggio Calabria',705],['Milano','Monaco di Baviera',490],['Venezia','Spalato',640],['Milano','Barcellona',980],['Bologna','Vienna',780],['Firenze','Perugia',150],['Milano','Copenaghen',1470],['Londra','Edimburgo',650]])
  console.log(a, b, km(a, b), 'noto', v, `${Math.round((km(a, b) / v - 1) * 100)}%`);
