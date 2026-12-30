// Motore di calcolo: funzioni pure, nessun accesso alla pagina o alla rete.
export const NOMI_MEZZO = { auto: 'Auto', treno: 'Treno e bus', aereo: 'Aereo' };
export const TEMI = { m: 'Mare', g: 'Montagna', c: 'Città', a: 'Arte e storia', n: 'Natura', t: 'Terme', e: 'Cibo e vino', f: 'Con bambini', r: 'Romantico', l: 'Lavoro e fiere' };
const PEDAGGIO = { IT: .066, FR: .085, ES: .02, PT: .06, GR: .05, HR: .06, PL: .02, DE: 0, NL: 0, BE: 0, GB: 0 }; // €/km, altrove .015 (vignette)
const LIVELLI = { economico: { camera: .65, pasti: .7 }, comodo: { camera: 1, pasti: 1 }, premium: { camera: 1.75, pasti: 1.6 } };
const VELOCE = { CH: 85, AT: 130, DE: 140, GB: 140, BE: 100, NL: 100 };       // km/h dei treni veloci dove non corrono a 300
export const MARGINE = .2;                                   // incertezza dichiarata delle stime

// ---- date (sempre a mezzogiorno UTC: nessun salto con l'ora legale)
export const data = s => new Date(`${s}T12:00:00Z`);
export const iso = d => d.toISOString().slice(0, 10);
export const piu = (s, n) => { const d = data(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
export const giorniTra = (a, b) => Math.round((data(b) - data(a)) / 864e5);

export function pasqua(y) {
  const a = y % 19, b = y / 100 | 0, c = y % 100, d = b >> 2, e = b % 4, g = (8 * b + 13) / 25 | 0, h = (19 * a + b - d - g + 15) % 30,
    i = c >> 2, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = (a + 11 * h + 19 * l) / 433 | 0,
    n = (h + l - 7 * m + 90) / 25 | 0, p = (h + l - 7 * m + 33 * n + 19) % 32;
  return `${y}-${String(n).padStart(2, '0')}-${String(p).padStart(2, '0')}`;
}
export function festivi(y) {
  const p = pasqua(y), f = { [`${y}-01-01`]: 'Capodanno', [`${y}-01-06`]: 'Epifania', [p]: 'Pasqua', [piu(p, 1)]: 'Pasquetta', [`${y}-04-25`]: '25 aprile', [`${y}-05-01`]: '1º maggio', [`${y}-06-02`]: '2 giugno', [`${y}-08-15`]: 'Ferragosto', [`${y}-11-01`]: 'Ognissanti', [`${y}-12-08`]: 'Immacolata', [`${y}-12-25`]: 'Natale', [`${y}-12-26`]: 'Santo Stefano' };
  if (y >= 2026) f[`${y}-10-04`] = 'San Francesco';
  return f;
}
// Prossime occasioni: weekend, festività attaccate al weekend, ponti con un giorno di ferie.
export function occasioni(oggi, quante = 6) {
  const out = []; const g = data(oggi).getUTCDay();
  const ven = piu(oggi, ((5 - g + 7) % 7) || 7);
  out.push({ nome: 'Prossimo weekend', da: ven, a: piu(ven, 2), ferie: 0 });
  const y = +oggi.slice(0, 4), tutti = Object.entries({ ...festivi(y), ...festivi(y + 1) }).sort();
  for (const [d, nome] of tutti) {
    if (d <= oggi || ['Pasquetta', 'Santo Stefano'].includes(nome)) continue;
    const w = data(d).getUTCDay(); let da, a, ferie = 0;
    if (nome === 'Pasqua') { da = piu(d, -2); a = piu(d, 1); }
    else if (w === 1) { da = piu(d, -2); a = d; }
    else if (w === 5) { da = d; a = piu(d, 2); }
    else if (w === 2) { da = piu(d, -3); a = d; ferie = 1; }
    else if (w === 4) { da = d; a = piu(d, 3); ferie = 1; }
    else continue;                                           // mercoledì o weekend: nessun ponte
    if (da <= oggi) continue;
    const doppio = out.find(o => o.da === da && o.a === a);
    if (doppio) doppio.nome = nome; else out.push({ nome, da, a, ferie });
    if (out.length >= quante) break;
  }
  return out;
}

// ---- rete dei trasporti
export function creaRete(db) {
  const N = db.nodi.length;
  const km = (i, j) => i === j ? 0 : db.dist[Math.max(i, j)][Math.min(i, j)];
  const link = Array.from({ length: N }, () => []);
  for (const c of db.collegamenti) { link[c.a].push([c.b, c]); link[c.b].push([c.a, c]); }
  return { ...db, N, km, link, memo: new Map() };
}
const apertoStag = (c, mese) => !c.stag || (mese >= 5 && mese <= 9);
const altaStag = m => m === 8 ? 1.5 : m === 7 ? 1.25 : m === 6 || m === 9 ? 1.1 : 1;

// Una tratta di terra. Ritorna {ore, eur (a persona se treno, totale se auto), via}
function trattaTerra(rete, i, j, modo, ctx) {
  const d = rete.km(i, j); if (!d) return null;
  const a = rete.nodi[i], b = rete.nodi[j];
  if (modo === 'auto') {
    const v = d < 40 ? 45 : d < 150 ? 72 : 92, ore = d / v;
    const carb = d / 100 * ctx.consumo * ctx.prezzo;
    const p = ((PEDAGGIO[a.paese] ?? .015) + (PEDAGGIO[b.paese] ?? .015)) / 2 * d * (d > 50 ? .85 : 0);
    return { ore: ore + Math.floor(ore / 2.5) * .25, eur: carb + p, carb, pedaggi: p, km: d, via: 'auto' };
  }
  if (a.staz && b.staz) {                                    // treno
    const av = a.staz === 2 && b.staz === 2 && a.paese === b.paese;
    const due = a.staz === 2 && b.staz === 2, estero = a.paese !== b.paese;
    const v = d < 40 ? 48 : av ? VELOCE[a.paese] ?? 185 : estero ? (!due ? 58 : d < 600 ? 85 : 108) : a.staz === 2 || b.staz === 2 ? 95 : 72;
    return { ore: d / v, eur: Math.min(av ? 8 + .095 * d : 2 + .085 * d, 160), km: d, via: 'treno' };
  }
  if (d > 220) return null;                                  // bus e navette solo per tratte brevi
  return { ore: d / 48, eur: d < 12 ? 4 : 5 + .09 * d, km: d, via: 'bus' };
}
// Percorsi minimi da un nodo verso tutti, per auto o mezzi pubblici.
export function percorsi(rete, src, modo, ctx) {
  const k = [src, modo, ctx.mese, ctx.persone, ctx.consumo, ctx.prezzo].join('|');
  if (rete.memo.has(k)) return rete.memo.get(k);
  const N = rete.N, costo = new Float64Array(N).fill(Infinity), prev = new Array(N).fill(null), fatto = new Uint8Array(N);
  costo[src] = 0; const valOra = 12 * ctx.persone;
  for (;;) {
    let u = -1; for (let i = 0; i < N; i++) if (!fatto[i] && costo[i] < Infinity && (u < 0 || costo[i] < costo[u])) u = i;
    if (u < 0) break; fatto[u] = 1;
    const prova = (v, t, extra) => { const c = costo[u] + (t.ore + extra) * valOra + (modo === 'auto' ? t.eur : t.eur * ctx.persone); if (c < costo[v] - 1e-9) { costo[v] = c; prev[v] = { u, t: { ...t, ore: t.ore + extra } }; } };
    for (let v = 0; v < N; v++) if (!fatto[v]) {
      if (rete.nodi[v].t === 'a' && modo === 'auto' && !ctx.aeroporti) continue;
      const t = trattaTerra(rete, u, v, modo, ctx); if (t) prova(v, t, modo === 'auto' ? 0 : .3);
    }
    for (const [v, c] of rete.link[u]) {
      if (fatto[v] || !apertoStag(c, ctx.mese) || (modo === 'auto' && c.tipo === 'p')) continue;
      const s = altaStag(ctx.mese), notte = c.ore > 6 ? 1 : 0;
      const pp = c.pp * s, eur = modo !== 'auto' ? pp : c.tipo === 'k' ? c.auto * s : pp * ctx.persone + c.auto * s;
      prova(v, { ore: c.ore, eur, km: 0, via: c.tipo === 'k' ? 'tunnel' : 'nave', notte }, c.ore > 3 ? 1.2 : .4);
    }
  }
  const r = { costo, prev }; rete.memo.set(k, r); if (rete.memo.size > 1200) rete.memo.clear();
  return r;
}
export function tratte(rete, perc, src, dst, inverti = false) {
  if (perc.costo[dst] === Infinity) return null;
  const out = [];
  for (let v = dst; v !== src; v = perc.prev[v].u) out.push({ da: perc.prev[v].u, a: v, ...perc.prev[v].t });
  if (inverti) return out.map(t => ({ ...t, da: t.a, a: t.da }));
  return out.reverse();
}
const somma = (a, f) => a.reduce((s, x) => s + f(x), 0);
const hav = (a, b) => { const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };

function contesto(live, q) {
  const mese = data(q.da).getUTCMonth() + 1, c = live.carburanti ?? {};
  return { mese, persone: q.adulti + q.bambini, consumo: q.consumo, prezzo: q.carburante === 'elettrica' ? q.prezzoKwh ?? .55 : c[q.carburante] ?? 1.85, aeroporti: false };
}
const AEREO_CONSIGLIATI = 4;
function miglioriAeroporti(rete, perc) {
  return rete.nodi.map((n, i) => i).filter(i => rete.nodi[i].t === 'a' && perc.costo[i] < Infinity)
    .sort((a, b) => perc.costo[a] - perc.costo[b]).slice(0, AEREO_CONSIGLIATI);
}
export function opzioniViaggio(rete, live, src, dst, q, oggi) {
  if (src === dst) return [];
  const ctx = contesto(live, q), P = ctx.persone, out = [], notti = giorniTra(q.da, q.a);
  const A = tratte(rete, percorsi(rete, src, 'auto', ctx), src, dst);
  if (A) {
    const km = somma(A, t => t.km), righe = [], ar = notti === 0 && somma(A, t => t.ore) > 12 ? null : 2;
    const pedaggi = somma(A, t => t.pedaggi ?? 0) * 2, navi = somma(A.filter(t => t.km === 0), t => t.eur) * 2;
    if (q.tipo === 'lavoro' && q.rimborsoKm > 0) righe.push({ voce: `Rimborso chilometrico, ${km * 2} km`, qta: km * 2, prezzo: q.rimborsoKm, cat: 'viaggio' });
    else righe.push({ voce: `${q.carburante === 'elettrica' ? 'Ricariche' : 'Carburante'}, circa ${km * 2} km`, qta: 1, prezzo: somma(A, t => t.carb ?? 0) * 2, cat: 'viaggio' });
    if (pedaggi > 1) righe.push({ voce: 'Pedaggi e vignette', qta: 1, prezzo: pedaggi, cat: 'viaggio' });
    if (navi) righe.push({ voce: A.some(t => t.via === 'tunnel') ? 'Navetta nel tunnel o traghetto, andata e ritorno' : 'Traghetto con auto, andata e ritorno', qta: 1, prezzo: navi, cat: 'viaggio' });
    if (ar) out.push({ mezzo: 'auto', ore: somma(A, t => t.ore), km, tratte: A, righe });
  }
  const pub = percorsi(rete, src, 'pub', ctx), T = tratte(rete, pub, src, dst);
  if (T && somma(T, t => t.ore) < 30) {
    const righe = [], terra = somma(T.filter(t => t.via === 'treno' || t.via === 'bus'), t => t.eur) * 2, nave = somma(T.filter(t => t.km === 0), t => t.eur) * 2;
    if (terra) righe.push({ voce: T.some(t => t.via === 'treno') ? 'Treno e collegamenti, andata e ritorno' : 'Autobus, andata e ritorno', qta: P, prezzo: terra, cat: 'viaggio' });
    if (nave) righe.push({ voce: 'Nave o aliscafo, andata e ritorno', qta: P, prezzo: nave, cat: 'viaggio' });
    out.push({ mezzo: 'treno', ore: somma(T, t => t.ore), km: somma(T, t => t.km), tratte: T, righe });
  }
  // Aereo: prova le coppie fra gli aeroporti più comodi alle due estremità
  const ritorno = percorsi(rete, dst, 'pub', ctx), anticipo = Math.max(0, giorniTra(oggi, q.da));
  const festa = (ctx.mese === 12 && +q.da.slice(8) > 18) || (ctx.mese === 1 && +q.da.slice(8) < 7);
  const fatt = altaStag(ctx.mese) * (festa ? 1.35 : 1) * (anticipo < 7 ? 1.8 : anticipo < 21 ? 1.3 : anticipo < 45 ? 1.08 : 1);
  let best = null;
  for (const a of miglioriAeroporti(rete, pub)) for (const b of miglioriAeroporti(rete, ritorno)) {
    const x = rete.nodi[a], y = rete.nodi[b], d = hav(x, y);
    if (d < 280) continue;
    const t1 = tratte(rete, pub, src, a), t2 = tratte(rete, ritorno, dst, b, true);
    const scalo = x.taglia + y.taglia >= 5;                  // due scali minori: quasi mai un diretto
    const volo = (30 + .042 * d + (x.taglia + y.taglia - 2) * 8 + (scalo ? 25 : 0)) * fatt;
    const oreVolo = .5 + d / 760 + (scalo ? 2.2 : 0), attese = 1.9;
    const accesso = somma(t1, t => t.eur) + somma(t2, t => t.eur), ore = somma(t1, t => t.ore) + somma(t2, t => t.ore) + oreVolo + attese;
    const c = (volo + accesso) * P + ore * 12 * P;
    if (!best || c < best.c) best = { c, a, b, volo, accesso, ore, oreVolo, scalo, t1, t2, d };
  }
  if (best && best.ore < 24) {
    const x = rete.nodi[best.a], y = rete.nodi[best.b];
    const righe = [{ voce: `Volo ${x.iata}-${y.iata}, andata e ritorno`, qta: P, prezzo: best.volo * 2, cat: 'viaggio' }];
    if (q.bagaglio) righe.push({ voce: 'Bagaglio da cabina o in stiva', qta: P, prezzo: 56, cat: 'viaggio' });
    if (best.accesso) righe.push({ voce: 'Collegamenti con gli aeroporti', qta: P, prezzo: best.accesso * 2, cat: 'viaggio' });
    out.push({ mezzo: 'aereo', ore: best.ore, km: Math.round(best.d), scalo: best.scalo, aeroporti: [x.iata, y.iata],
      tratte: [...best.t1, { da: best.a, a: best.b, via: 'aereo', ore: best.oreVolo + 1.9, km: Math.round(best.d) }, ...best.t2], righe });
  }
  // un volo più lento e più caro di un'altra soluzione non serve a nessuno
  const costoAR = o => somma(o.righe, r => r.qta * r.prezzo), v = out.find(o => o.mezzo === 'aereo');
  if (v && out.some(o => o !== v && o.ore <= v.ore && costoAR(o) <= costoAR(v))) out.splice(out.indexOf(v), 1);
  // servirsi sul posto
  const giorni = notti + 1;
  for (const o of out) {
    if (o.mezzo !== 'auto') o.righe.push({ voce: 'Mezzi pubblici sul posto', qta: P * giorni, prezzo: 6, cat: 'posto' });
    else if (rete.nodi[dst].temi?.includes('c')) o.righe.push({ voce: 'Parcheggio', qta: Math.max(1, notti), prezzo: 14, cat: 'posto' });
    o.totale = somma(o.righe, r => r.qta * r.prezzo);
  }
  return out;
}

export function fattoreStagione(l, da) {
  const m = data(da).getUTCMonth() + 1, g = +da.slice(8); let f = 1;
  const isola = l.temi.includes('m') && !l.temi.includes('c');
  if (l.temi.includes('m')) f = m === 8 ? 1.55 : m === 7 ? 1.3 : m === 6 || m === 9 ? 1.1 : m >= 11 || m <= 3 ? (isola ? .75 : .88) : 1;
  else if (l.temi.includes('g')) f = [1, 2, 8, 12].includes(m) ? 1.3 : [4, 5, 11].includes(m) ? .8 : 1;
  else f = [4, 5, 6, 9, 10].includes(m) ? 1.12 : [1, 2, 11].includes(m) ? .88 : 1;
  if ((m === 12 && g >= 26) || (m === 1 && g <= 5)) f = Math.max(f, 1) * 1.25;
  return f;
}
export function soggiorno(l, q) {
  const notti = giorniTra(q.da, q.a), liv = LIVELLI[q.livello], righe = [];
  const lavoro = q.tipo === 'lavoro';
  if (notti > 0) {
    const camere = lavoro ? q.adulti : Math.ceil(q.adulti / 2);
    const prezzo = l.camera * liv.camera * fattoreStagione(l, q.da) * (lavoro ? .85 : 1) * (1 + (q.bambini ? .2 * q.bambini / camere : 0));
    righe.push({ voce: `Alloggio, ${camere} ${camere === 1 ? 'camera' : 'camere'} per ${notti} ${notti === 1 ? 'notte' : 'notti'}`, qta: camere * notti, prezzo, cat: 'alloggio' });
  }
  righe.push({ voce: 'Pasti', qta: notti + 1, prezzo: l.pasti * liv.pasti * (q.adulti + .6 * q.bambini), cat: 'pasti' });
  if (!lavoro) righe.push({ voce: 'Ingressi e attività', qta: notti + 1, prezzo: 12 * liv.pasti * (q.adulti + .5 * q.bambini), cat: 'extra' });
  return righe;
}
const zona = l => l.paese !== 'IT' ? 'europa' : l.terra === 'cont' ? 'italia' : 'isole';
export { zona };

export function valuta(rete, live, src, dst, q, oggi) {
  const l = rete.nodi[dst], S = soggiorno(l, q), sog = somma(S, r => r.qta * r.prezzo);
  const opz = opzioniViaggio(rete, live, src, dst, q, oggi).filter(o => q.mezzi.includes(o.mezzo));
  for (const o of opz) { o.costoViaggio = o.totale; o.tutte = [...o.righe, ...S]; o.totale += sog; o.punteggio = o.totale + o.ore * 2 * 14 * (q.adulti + q.bambini * .5); }
  opz.sort((a, b) => a.punteggio - b.punteggio);
  return { i: dst, luogo: l, zona: zona(l), opzioni: opz, scelta: opz[0] ?? null };
}
export function proponi(rete, live, q, oggi, quante = 10) {
  const src = q.origine, notti = giorniTra(q.da, q.a), mese = data(q.da).getUTCMonth() + 1, tutti = [];
  rete.nodi.forEach((l, i) => {
    if (l.t !== 'l' || i === src || !q.zone.includes(zona(l))) return;
    if (q.temi.length && !q.temi.some(t => l.temi.includes(t))) return;
    const v = valuta(rete, live, src, i, q, oggi); if (!v.scelta) return;
    const o = v.scelta, oreDisp = Math.max(8, (notti + 1) * 13);
    v.quota = o.ore * 2 / oreDisp;                           // parte del viaggio passata in viaggio
    if (v.quota > .55) return;
    v.motivi = [];
    let p = 0;
    if (l.mesi.includes(mese)) { p += 22; v.motivi.push('periodo giusto'); }
    const tm = q.temi.filter(t => l.temi.includes(t)); p += tm.length * 14;
    p -= Math.max(0, v.quota - .12) * 110;                   // fino al 12% del tempo in viaggio non pesa
    const vicino = rete.km(src, i); if (vicino && vicino < 45) p -= 30; else if (vicino && vicino < 110 && notti > 1) p -= 14;
    const r = o.totale / q.budget;
    v.dentro = r <= 1;
    if (v.dentro) { p += 12 + r * 12; if (r < .6) v.motivi.push('ben sotto il budget'); } else p -= 30 + (r - 1) * 120;
    if (o.ore <= 3) v.motivi.push('ci arrivi in fretta');
    if (q.bambini && l.temi.includes('f')) { p += 14; v.motivi.push('adatto ai bambini'); }
    v.voto = p; tutti.push(v);
  });
  tutti.sort((a, b) => b.voto - a.voto);
  const dentro = tutti.filter(v => v.dentro), base = dentro.length ? dentro : tutti.sort((a, b) => a.scelta.totale - b.scelta.totale).slice(0, 5);
  // al massimo due mete per regione; se il budget lo consente, almeno due per ogni zona scelta
  const conta = {}, ok = base.filter(v => (conta[v.luogo.regione] = (conta[v.luogo.regione] ?? 0) + 1) <= 2);
  const garantite = new Set(q.zone.flatMap(z => ok.filter(v => v.zona === z).slice(0, 2)));
  for (const v of ok) if (garantite.size < quante) garantite.add(v);
  const out = ok.filter(v => garantite.has(v));
  return { proposte: out, dentroBudget: dentro.length > 0, trovate: dentro.length };
}

// ---- preventivo
export function totali(p) {
  const netto = somma(p.righe, r => (+r.qta || 0) * (+r.prezzo || 0)), ricarico = netto * (+p.ricarico || 0) / 100;
  const imponibile = netto + ricarico, iva = imponibile * (+p.iva || 0) / 100;
  const a2 = x => Math.round((x + Number.EPSILON) * 100) / 100;
  return { netto: a2(netto), ricarico: a2(ricarico), imponibile: a2(imponibile), iva: a2(iva), totale: a2(a2(imponibile) + a2(iva)) };
}
export function diaria(parametri, estero, rimborsi) {        // rimborsi: 0 nessuno, 1 vitto o alloggio, 2 entrambi
  return (estero ? parametri.diaria.estero : parametri.diaria.italia)[rimborsi];
}
