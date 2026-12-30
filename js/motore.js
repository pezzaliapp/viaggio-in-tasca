// Motore di calcolo: funzioni pure, nessun accesso alla pagina o alla rete.
export const NOMI_MEZZO = { auto: 'Auto', treno: 'Treno', aereo: 'Aereo', nave: 'Mezzi pubblici e nave' };
export const TEMI = { m: 'Mare', g: 'Montagna', s: 'Neve e sci', c: 'Città', a: 'Arte e storia', n: 'Natura', t: 'Terme', e: 'Cibo e vino', f: 'Con bambini', r: 'Romantico', l: 'Lavoro e fiere' };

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
    if (nome === 'Capodanno') { da = piu(d, -1); a = w === 5 ? piu(d, 2) : w === 4 ? piu(d, 3) : piu(d, 1); ferie = w === 4 ? 1 : 0; }   // la notte del 31 conta
    else if (nome === 'Pasqua') { da = piu(d, -2); a = piu(d, 1); }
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
  return out.sort((x, y) => x.da.localeCompare(y.da));
}

// ---- rete: distanze e tempi in auto da OpenStreetMap
export function creaRete(db, strade) {
  const nomi = [...db.mete.map(m => m.nome), ...db.aeroporti.map(a => a.iata)];
  if (nomi.join() !== strade.nomi.join()) throw new Error('Distanze da riscaricare: le mete sono cambiate');
  // Le località scritte a mano stanno in fondo a rete.mete (posizione >= base) e portano con sé i propri percorsi.
  // Posizioni: mete proposte 0..n-1, aeroporti n..base-1, località libere da base in poi.
  const n = db.mete.length, base = nomi.length, rete = { ...db, mete: [...db.mete], n, base, stradeData: strade.scaricato };
  const leggi = (t, k) => (i, j) => {
    if (i === j) return 0;
    if (i < base && j < base) return t[Math.max(i, j)][Math.min(i, j)];
    return rete.mete[i]?.percorsi?.[j]?.[k] ?? rete.mete[j]?.percorsi?.[i]?.[k] ?? null;
  };
  rete.km = leggi(strade.km, 0); rete.min = leggi(strade.min, 1);
  return rete;
}
export function aggiungiLocalita(rete, l) {
  const gia = Object.keys(rete.mete).map(Number).find(i => i >= rete.base && rete.mete[i].lat === l.lat && rete.mete[i].lon === l.lon);
  if (gia !== undefined) return gia;
  const i = Math.max(rete.base, rete.mete.length); rete.mete[i] = { temi: [], frase: '', ...l, percorsi: l.percorsi ?? {} }; return i;
}
export const punto = (rete, i) => rete.mete[i] ?? rete.aeroporti[i - rete.n];
// Quali percorsi mancano per rispondere alla ricerca
export function mancanti(rete, i, altri) { return altri.filter(j => j !== i && rete.mete[i].percorsi[j] === undefined && rete.mete[j]?.percorsi?.[i] === undefined); }

// ---- ricerca dei nomi: ignora accenti, maiuscole e doppie ("insbruck" trova Innsbruck)
export const semplice = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').replace(/([a-z])\1+/g, '$1').trim();
export function leggiLocalita(testo) {
  const [reg, terre, ...righe] = testo.trimEnd().split('\n'), R = reg.split('|').map(x => { const k = x.indexOf(':'); return [x.slice(0, k), x.slice(k + 1)]; }), T = terre.split('|');
  return righe.map(x => { const [nome, g, la, lo, t, tr] = x.split('|'); return { nome, paese: R[g][0], regione: R[g][1], lat: la / 1e3, lon: lo / 1e3, terra: T[t], treno: tr === '1', chiave: ` ${semplice(nome)}` }; });
}
function unaLettera(a, b) {                                  // vero se a e b differiscono al massimo per una lettera
  if (Math.abs(a.length - b.length) > 1) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + (a.length >= b.length)) === b.slice(i + (b.length >= a.length));
}
export function cercaNome(rete, elenco, testo, max = 8) {
  const t = semplice(testo); if (t.length < 2) return [];
  const voto = (chiave, resto = '') => chiave === ` ${t}` ? 0 : chiave.startsWith(` ${t}`) ? 1 : chiave.includes(` ${t}`) ? 2 : resto.includes(` ${t}`) ? 3 : 9, out = [];
  for (let i = 0; i < rete.n; i++) { const m = rete.mete[i], v = Math.min(voto(` ${semplice(m.nome)}`, ` ${semplice(m.frase)}`), m.alias ? voto(` ${semplice(m.alias)}`) : 9); if (v < 9) out.push([v === 1 ? 0 : v, 0, i, { ...m, i }]); }   // le mete principali passano davanti agli omonimi
  elenco.forEach((l, k) => { const v = voto(l.chiave); if (v < 9) out.push([v, 1, k, l]); });
  if (!out.length && t.length >= 5) {                        // nessun risultato: ammette una lettera sbagliata, mancante o in più
    const vicino = n => [t.length - 1, t.length, t.length + 1].some(k => k <= n.length && unaLettera(t, n.slice(0, k)));
    for (let i = 0; i < rete.n; i++) { const m = rete.mete[i]; if (vicino(semplice(m.nome)) || (m.alias && vicino(semplice(m.alias)))) out.push([5, 0, i, { ...m, i }]); }
    elenco.forEach((l, k) => { if (vicino(l.chiave.slice(1))) out.push([5, 1, k, l]); });
  }
  return out.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).slice(0, max).map(x => x[3]);
}
const somma = (a, f) => a.reduce((s, x) => s + f(x), 0);
export const persone = q => q.adulti + q.bambini;
export const zona = l => l.paese !== 'IT' ? 'europa' : l.terra === 'cont' ? 'italia' : 'isole';
// Isole dove le auto dei visitatori non sbarcano o che la strada non raggiunge
const SENZA_AUTO = ['CAPRI', 'TREM', 'TEN'], PAESI_SENZA_AUTO = ['Zermatt'];
const SENZA_TRENI_ESTERI = ['GR', 'AL'];                     // nessun treno utile dall'estero
const mareInMezzo = (a, b) => a.terra !== b.terra;
const stretto = (a, b) => [a.terra, b.terra].sort().join() === 'SIC,cont';   // 3 km di mare: i km restano validi

// Regola: ogni voce ha una fonte. Se la fonte non c'è, prezzo è null e la voce resta "da verificare".
const voce = (nome, qta, prezzo, base, dove) => ({ voce: nome, qta, prezzo, base, dove });

export function aeroportiVicini(rete, i) {
  const tutti = rete.aeroporti.map((a, k) => ({ ...a, min: rete.min(i, rete.n + k) })).filter(a => a.min !== null).sort((x, y) => x.min - y.min);
  const vicini = tutti.filter(a => a.min <= 150).slice(0, 4);                    // entro 2 ore e mezza di strada
  return vicini.length ? vicini : tutti.filter(a => a.min <= 300).slice(0, 1);   // valli e isole: almeno il più vicino
}
export function opzioniViaggio(rete, live, par, i, j, q) {
  if (i === j) return [];
  const a = rete.mete[i], b = rete.mete[j], P = persone(q), km = rete.km(i, j), min = rete.min(i, j), mare = mareInMezzo(a, b), italia = a.paese === 'IT' && b.paese === 'IT', out = [];
  if (km !== null && ![a.terra, b.terra].some(t => SENZA_AUTO.includes(t)) && ![a.nome, b.nome].some(n => PAESI_SENZA_AUTO.includes(n))) {
    const righe = [], certi = !mare || stretto(a, b), ar = km * 2;
    if (q.tipo === 'lavoro' && q.rimborsoKm > 0 && certi) righe.push(voce(`Rimborso chilometrico, ${ar} km`, ar, q.rimborsoKm, 'La tua tariffa per i km di OpenStreetMap', 'strada'));
    else if (certi) {
      const p = q.carburante === 'elettrica' ? q.prezzoKwh : live.carburanti[q.carburante];
      righe.push(voce(`${q.carburante === 'elettrica' ? 'Ricariche' : 'Carburante'}, ${ar} km`, 1, ar / 100 * q.consumo * p, `${q.carburante === 'elettrica' ? 'Il tuo prezzo' : `Prezzo medio MIMIT del ${live.carburantiData.split('-').reverse().join('/')}`} per ${String(q.consumo).replace('.', ',')} ogni 100 km`, 'strada'));
    } else righe.push(voce('Carburante', 1, null, 'I km su strada dipendono dal traghetto scelto', 'strada'));
    if (italia && certi && ![a.terra, b.terra].every(t => t === 'SAR')) righe.push(voce('Pedaggi, al massimo', 1, Math.round(ar * par.pedaggio.euroKm * 10) / 10, 'Tariffa Autostrade 2026, come se fosse tutto a pagamento', 'strada'));
    else if (!(a.terra === 'SAR' && b.terra === 'SAR')) righe.push(voce(italia ? 'Pedaggi' : 'Pedaggi e vignette', 1, null, italia ? 'Dipendono dal porto scelto' : 'Ogni paese ha regole proprie', 'strada'));
    if (mare) righe.push(voce(b.terra === 'GB' || a.terra === 'GB' ? 'Traghetto o tunnel della Manica' : 'Traghetto', 1, null, 'Nessun listino pubblico unico: cambia per data e compagnia', 'nave'));
    out.push({ mezzo: 'auto', km, min, righe });
  }
  const treniEsteri = a.paese === b.paese || (km !== null && km <= 1500 && ![a.paese, b.paese].some(p => SENZA_TRENI_ESTERI.includes(p)));
  if (a.treno && b.treno && treniEsteri && (!mare || stretto(a, b))) out.push({ mezzo: 'treno', km: null, min: null, righe: [voce('Treno, andata e ritorno', P, null, 'Prezzo variabile: guarda l\'orario che ti serve', 'treno')] });
  if (mare && italia && !stretto(a, b) && ![a.terra, b.terra].includes('TEN')) out.push({ mezzo: 'nave', km: null, min: null, righe: [
    voce('Mezzi pubblici fino al porto', P, null, 'Dipende dal porto e dall\'orario', 'mezzi'), voce('Traghetto o aliscafo, andata e ritorno', P, null, 'Nessun listino pubblico unico: cambia per data e compagnia', 'nave')] });
  const da = aeroportiVicini(rete, i), ad = aeroportiVicini(rete, j);
  if (da.length && ad.length && !da.some(x => ad.some(y => x.iata === y.iata)) && (mare || km > 400)) {
    const f = par.volo;
    out.push({ mezzo: 'aereo', km: null, min: null, da, ad, righe: [
      voce('Volo, andata e ritorno', P * 2, f.tariffa, 'Tariffa media Ryanair 2025-26, non di questa rotta', 'volo'),
      ...(q.bagaglio ? [voce('Bagaglio e servizi del volo', P * 2, f.accessori, 'Spesa media accessoria Ryanair 2025-26', 'volo')] : []),
      voce('Collegamenti con gli aeroporti', 1, null, `Più vicini: ${da[0].nome} e ${ad[0].nome}`, 'mezzi')] });
  }
  return out;
}
export function massimali(par, paese) { return par.missioni.valori[paese] ?? par.missioniExtraUE.valori[paese]; }
export function soggiorno(par, l, q) {
  const notti = giorniTra(q.da, q.a), [camera, giorno] = massimali(par, l.paese), P = persone(q), ue = l.paese in par.missioni.valori;
  const fonte = ue ? 'Massimale UE 2025/693' : 'Massimale Commissione UE, importo datato', righe = [], camere = q.tipo === 'lavoro' ? P : Math.ceil(P / 2);
  if (notti) righe.push(voce(`Alloggio, ${camere} ${camere === 1 ? 'camera' : 'camere'} per ${notti} ${notti === 1 ? 'notte' : 'notti'}`, camere * notti, q.camera || camera, q.camera ? 'Il tuo prezzo a notte' : fonte, 'alloggio'));
  if (q.temi.includes('s') && l.temi.includes('s')) righe.push(voce('Skipass e noleggio sci', 1, null, 'Cambia per comprensorio, giorni ed età', 'neve'));
  righe.push(voce('Pasti, mezzi locali e piccole spese', P * Math.max(1, notti), q.giorno || giorno, q.giorno ? 'La tua spesa al giorno a persona' : `${fonte}, una quota ogni 24 ore`, ''));
  return righe;
}
export function valuta(rete, live, par, i, j, q) {
  const l = rete.mete[j], S = soggiorno(par, l, q);
  const opz = opzioniViaggio(rete, live, par, i, j, q).filter(o => q.mezzi.includes(o.mezzo === 'nave' ? 'treno' : o.mezzo));
  for (const o of opz) { o.righe = [...o.righe, ...S]; o.totale = somma(o.righe, r => r.prezzo === null ? 0 : r.qta * r.prezzo); o.mancano = o.righe.filter(r => r.prezzo === null).map(r => r.voce); }
  // Regola di scelta: auto se si arriva in 6 ore senza traghetti, altrimenti aereo, poi treno, poi auto.
  const di = m => opz.find(o => o.mezzo === m), auto = di('auto');
  const scelta = auto && auto.min <= 360 && !mareInMezzo(rete.mete[i], l) ? auto : di('aereo') ?? di('treno') ?? auto ?? di('nave') ?? null;
  return { i: j, luogo: l, zona: zona(l), opzioni: opz, scelta };
}
const DATATI = ['CH', 'NO'];
export function proponi(rete, live, par, q, quante = 15) {
  const notti = giorniTra(q.da, q.a), tutti = [];
  rete.mete.slice(0, rete.n).forEach((l, j) => {
    if (j === q.origine || !q.zone.includes(zona(l)) || (q.temi.length && !q.temi.some(t => l.temi.includes(t)))) return;
    if (DATATI.includes(l.paese) && !(q.camera && q.giorno)) return;                // il massimale vecchio le farebbe sembrare economiche
    const km = rete.km(q.origine, j); if (!mareInMezzo(rete.mete[q.origine], l) && km !== null && km < 40) return;
    const v = valuta(rete, live, par, q.origine, j, q); if (!v.scelta) return;
    if (v.scelta.mezzo === 'auto' && v.scelta.min > Math.min(720, 180 + notti * 120)) return;   // 3 ore di guida, più 2 per ogni notte
    v.dentro = v.scelta.totale <= q.budget;
    v.voto = q.temi.filter(t => l.temi.includes(t)).length * 100 + (q.bambini && l.temi.includes('f') ? 50 : 0) - v.scelta.mancano.length * 10;
    tutti.push(v);
  });
  const dentro = tutti.filter(v => v.dentro).sort((a, b) => b.voto - a.voto || a.i - b.i);
  const base = dentro.length ? dentro : tutti.sort((a, b) => a.scelta.totale - b.scelta.totale).slice(0, 5);
  // al massimo tre mete per regione; se possibile almeno tre per ogni zona scelta
  const conta = {}, ok = base.filter(v => (conta[v.luogo.regione] = (conta[v.luogo.regione] ?? 0) + 1) <= 3);
  const garantite = new Set(q.zone.flatMap(z => ok.filter(v => v.zona === z).slice(0, 3)));
  // il resto a turno fra mete vicine (fino a 2 ore di guida), medie (fino a 4) e lontane
  const fascia = v => v.scelta.mezzo !== 'auto' || v.scelta.min > 240 ? 2 : v.scelta.min > 120 ? 1 : 0;
  const file = [0, 1, 2].map(f => ok.filter(v => !garantite.has(v) && fascia(v) === f));
  while (garantite.size < quante && file.some(f => f.length)) for (const f of file) if (f.length && garantite.size < quante) garantite.add(f.shift());
  return { proposte: [...garantite].slice(0, quante).sort((a, b) => a.scelta.totale - b.scelta.totale), dentroBudget: dentro.length > 0, trovate: dentro.length };
}

// ---- preventivo
export function totali(p) {
  const netto = somma(p.righe, r => (+r.qta || 0) * (+r.prezzo || 0)), ricarico = netto * (+p.ricarico || 0) / 100;
  const imponibile = netto + ricarico, iva = imponibile * (+p.iva || 0) / 100;
  const a2 = x => Math.round((x + Number.EPSILON) * 100) / 100;
  return { netto: a2(netto), ricarico: a2(ricarico), imponibile: a2(imponibile), iva: a2(iva), totale: a2(a2(imponibile) + a2(iva)) };
}
export function diaria(parametri, estero, rimborsi) {        // rimborsi: 0 nessuno, 1 vitto o alloggio, 2 entrambi
  return parametri.trasferta.diaria[estero ? 'estero' : 'italia'][rimborsi];
}
