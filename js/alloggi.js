// Alloggi: categorie, filtri, distanze. Funzioni pure.
export const TIPI = { hotel: 'Hotel', bb: 'B&B', gasthof: 'Gasthof e locande', pensione: 'Pensioni e guest house', agriturismo: 'Agriturismi', residence: 'Residence', appartamento: 'Appartamenti', ostello: 'Ostelli', rifugio: 'Rifugi', campeggio: 'Campeggi' };
const UNO = { hotel: 'Hotel', bb: 'B&B', gasthof: 'Gasthof o locanda', pensione: 'Pensione o guest house', agriturismo: 'Agriturismo', residence: 'Residence', appartamento: 'Appartamento', ostello: 'Ostello', rifugio: 'Rifugio', campeggio: 'Campeggio' };
export const STELLE = [['2', '1-2 stelle'], ['3', '3 stelle'], ['3s', '3 stelle Superior'], ['4', '4 stelle'], ['4s', '4 stelle Superior'], ['5', '5 stelle'], ['5s', '5 stelle Superior o Lusso']];
const Q = 4, CON_STELLE = ['hotel', 'gasthof', 'residence'];
export const PICCOLI = ['bb', 'gasthof', 'pensione'];        // l'ospitalità familiare ha nomi diversi in ogni paese
export const classe = a => !a.stelle ? '' : a.stelle <= 2 ? '2' : `${a.stelle}${a.extra ? 's' : ''}`;
export const descrivi = a => `${UNO[a.tipo] ?? 'Alloggio'}${a.stelle ? `, ${a.stelle} ${a.stelle === 1 ? 'stella' : 'stelle'}${a.extra === 1 ? ' Superior' : a.extra === 2 ? ' Lusso' : ''}` : ''}`;
export function fileVicini(lat, lon, raggio) {
  const dLat = raggio / 111, dLon = raggio / (111 * Math.cos(lat * Math.PI / 180)), out = [];
  for (let a = Math.floor((lat - dLat) * Q); a <= Math.floor((lat + dLat) * Q); a++) for (let b = Math.floor((lon - dLon) * Q); b <= Math.floor((lon + dLon) * Q); b++) out.push(`${a}_${b}`);
  return out;
}
export function leggi(righe, lat, lon) {                     // aggiunge la distanza in linea d'aria e ordina
  const k = Math.cos(lat * Math.PI / 180);
  return righe.map(([nome, tipo, stelle, extra, email, tel, web, la, lo]) => ({ nome, tipo, stelle, extra, email, tel, web, km: Math.hypot(la / 1e4 - lat, (lo / 1e4 - lon) * k) * 111.2 })).sort((a, b) => a.km - b.km);
}
// f: tipi [], stelle [], testo, raggio. Le stelle riguardano hotel, Gasthof e residence: gli altri tipi non le usano allo stesso modo.
export function filtra(tutti, f) {
  const t = (f.testo ?? '').trim().toLowerCase(), tipi = f.tipi.length ? f.tipi : f.stelle.length ? [...CON_STELLE] : null;
  const base = tutti.filter(a => a.km <= f.raggio && (!tipi || tipi.includes(a.tipo)) && (!t || a.nome.toLowerCase().includes(t)));
  if (!f.stelle.length) return { scelti: base, senza: [] };
  const conStelle = a => CON_STELLE.includes(a.tipo);
  return { scelti: base.filter(a => !conStelle(a) || f.stelle.includes(classe(a))), senza: base.filter(a => conStelle(a) && !a.stelle) };
}
export function raggioUtile(tutti, f, minimo = 8) {          // il più piccolo che dà abbastanza scelta
  for (const r of RAGGI) if (filtra(tutti, { ...f, raggio: r }).scelti.length >= minimo) return r;
  return RAGGI.at(-1);
}
export const RAGGI = [2, 5, 10, 20];
export const distanza = km => km < .95 ? `${Math.max(1, Math.round(km * 10)) * 100} m` : `${String(+km.toFixed(1)).replace('.', ',')} km`;

// ---- ricerca online su OpenStreetMap: stesse regole di scripts/scarica_alloggi.py
const BASI = { hotel: 'hotel', motel: 'hotel', guest_house: 'pensione', apartment: 'appartamento', chalet: 'appartamento', hostel: 'ostello', alpine_hut: 'rifugio', camp_site: 'campeggio' };
const NOMI = [['agriturismo', /agrituris|agriturism|bauernhof|biohof|ferienhof|masseria|turistična kmetija|agroturyst|agroturismo/], ['residence', /\bresidence\b|\bresidenz\b|apart-?hotel|apparthotel/],
  ['bb', /(^|[^a-z])b ?(&|and|und|e|et|n) ?b([^a-z]|$)|bed ?(and|&|und|n|'n') ?breakfast|chambres? d.h[oô]te|frühstückspension/], ['gasthof', /gasth(of|aus|öf)|wirtshaus|\blocand|\bauberge\b|\blogis\b|\bposada\b|\bgostiln|\bgostišč|\bzajazd\b|\bhostinec\b|\bfogad/],
  ['appartamento', /ferienwohn|ferienhaus|ferienhäus|\bfewo|\bappartam|\bapart?ment|\bappartement|casa vacanz|holiday home/]];
function tipoDa(t) {
  if (t.guest_house === 'agritourism') return 'agriturismo'; if (t.guest_house === 'bed_and_breakfast') return 'bb';
  const b = BASI[t.tourism] ?? 'hotel', n = t.name.toLowerCase(); if (['ostello', 'rifugio', 'campeggio'].includes(b)) return b;
  for (const [k, r] of NOMI) if (r.test(n) && (k === 'agriturismo' || k === 'residence' || (k === 'gasthof' && b !== 'appartamento') || (k === 'bb' && b !== 'hotel') || (k === 'appartamento' && b === 'pensione'))) return k;
  return b;
}
export function daOSM(t, lat, lon) {                         // etichette della mappa -> riga come nei file; null se non è un alloggio
  if (!t?.name || !Number.isFinite(lat) || !Number.isFinite(lon) || !(t.tourism in BASI || (!t.tourism && t.building === 'hotel')) || t.disused === 'yes' || t.access === 'private') return null;
  const m = /^([1-5])(?:[.,]\d)?\s*\*?\s*(s\b|sup|\+|l\b|lux|lusso|deluxe)?/.exec((t.stars ?? '').trim().toLowerCase()), x = m?.[2] ?? '';
  const email = (t.email ?? t['contact:email'] ?? '').split(/[;, ]+/).map(e => e.trim().toLowerCase()).find(e => /^[^\s@?&<>"']+@[^\s@?&<>"']+\.[a-z]{2,}$/.test(e)) ?? '';
  const tel = (t.phone ?? t['contact:phone'] ?? t['contact:mobile'] ?? '').split(/[;,]/)[0].trim(); let web = (t.website ?? t['contact:website'] ?? t.url ?? '').split(';')[0].trim(); if (web.startsWith('www.')) web = `https://${web}`;
  return [t.name.replace(/\s+/g, ' ').slice(0, 80), tipoDa(t), m ? +m[1] : 0, !x ? 0 : /^(l|deluxe)/.test(x) ? 2 : 1, email, /^\+?[\d ()/.-]{5,24}$/.test(tel) ? tel : '', /^https?:\/\/[^\s"'<>]+$/.test(web) ? web : '', Math.round(lat * 1e4), Math.round(lon * 1e4)];
}
export const domanda = (lat, lon, raggio) => `[out:json][timeout:20];(nwr[tourism~"^(${Object.keys(BASI).join('|')})$"][name](around:${raggio * 1000},${lat},${lon});nwr[building=hotel][name](around:${raggio * 1000},${lat},${lon}););out tags center qt;`;
const chiaro = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
export function unisci(righe, nuove) {                       // stesso nome entro 400 m: si completano i campi vuoti; il resto si aggiunge
  const out = righe.map(r => [...r]), per = new Map(); out.forEach(r => { const k = chiaro(r[0]); per.set(k, [...(per.get(k) ?? []), r]); });
  for (const n of nuove) {
    const k = chiaro(n[0]), g = (per.get(k) ?? []).find(r => Math.abs(r[7] - n[7]) < 36 && Math.abs(r[8] - n[8]) < 55);
    if (!g) { const c = [...n]; out.push(c); per.set(k, [...(per.get(k) ?? []), c]); continue; }
    if (!g[2]) { g[2] = n[2]; g[3] = n[3]; } for (const c of [4, 5, 6]) g[c] ||= n[c];
  }
  return out;
}
// strutture che hanno chiesto di non comparire: [nome, lat*1e4, lon*1e4]
export const togli = (righe, escluse) => !escluse?.length ? righe : righe.filter(r => !escluse.some(e => chiaro(e[0]) === chiaro(r[0]) && Math.abs(e[1] - r[7]) < 36 && Math.abs(e[2] - r[8]) < 55));
