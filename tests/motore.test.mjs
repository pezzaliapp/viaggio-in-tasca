import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as M from '../js/motore.js';
import * as R from '../js/richiesta.js';
import * as A from '../js/alloggi.js';
const leggi = f => JSON.parse(fs.readFileSync(new URL(`../data/${f}.json`, import.meta.url)));
const par = leggi('parametri'), live = leggi('live'), rete = M.creaRete(leggi('luoghi'), leggi('strade'));
const id = n => rete.mete.findIndex(x => x.nome === n);
const Q = o => ({ tipo: 'vacanza', origine: id('Milano'), da: '2027-05-07', a: '2027-05-10', adulti: 2, bambini: 0, budget: 1500, camera: 0, giorno: 0, temi: [], zone: ['italia', 'isole', 'europa'], mezzi: ['auto', 'treno', 'aereo'], consumo: 7.89, carburante: 'benzina', bagaglio: false, ...o });
const val = (a, b, o) => M.valuta(rete, live, par, id(a), id(b), Q(o));

test('Pasqua e ponti', () => {
  assert.equal(M.pasqua(2026), '2026-04-05'); assert.equal(M.pasqua(2027), '2027-03-28'); assert.equal(M.pasqua(2028), '2028-04-16');
  const o = M.occasioni('2026-12-30');
assert.deepEqual(o.slice(0, 2), [{ nome: 'Capodanno', da: '2026-12-31', a: '2027-01-03', ferie: 0 }, { nome: 'Prossimo weekend', da: '2027-01-01', a: '2027-01-03', ferie: 0 }]);
  for (const x of o) assert.ok(x.da > '2026-12-30' && x.a > x.da);
});
test('ogni cifra fissa ha una fonte con indirizzo', () => {
  for (const k of ['consumi', 'trasferta']) { assert.match(par[k].url, /^https:\/\//, k); assert.ok(par[k].nome, k); }
});
test('ogni voce ha un prezzo documentato oppure resta da verificare', () => {
  let n = 0;
  for (const da of ['Milano', 'Roma', 'Palermo', 'Cagliari', 'Lampedusa']) rete.mete.slice(0, rete.n).forEach((l, j) => {
    if (j === id(da)) return;
    const v = M.valuta(rete, live, par, id(da), j, Q()); 
    for (const o of v.opzioni) for (const r of o.righe) { n++; assert.ok(r.base, r.voce); assert.ok(r.prezzo === null || r.prezzo > 0, `${da} ${l.nome} ${r.voce}`); if (/^(Treno|Traghetto|Collegamenti|Volo|Alloggio|Pasti|Pedaggi)/.test(r.voce)) assert.equal(r.prezzo, null); }
  });
  assert.ok(n > 3000);
});
test('conti a mano: Milano-Verona in auto', () => {
  const o = val('Milano', 'Verona').opzioni.find(x => x.mezzo === 'auto'), km = rete.km(id('Milano'), id('Verona')) * 2;
  const atteso = km / 100 * 7.89 * live.carburanti.benzina;
  assert.ok(Math.abs(o.totale - atteso) < .01); assert.equal(o.mancano.length, 3); assert.ok(o.noto);
});
test('i prezzi scritti dalla persona sostituiscono i massimali', () => {
  const o = val('Milano', 'Verona', { camera: 80, giorno: 40 }).opzioni[0];
  assert.equal(o.righe.find(r => /^Alloggio/.test(r.voce)).prezzo, 80); assert.equal(o.righe.at(-1).prezzo, 40);
});
test('isole: niente auto a Capri, traghetto da verificare per la Sardegna', () => {
  assert.ok(!val('Milano', 'Capri').opzioni.some(o => o.mezzo === 'auto'));
  assert.ok(val('Milano', 'Olbia').opzioni.find(o => o.mezzo === 'auto').mancano.includes('Traghetto'));
  assert.ok(!val('Milano', 'Olbia').opzioni.some(o => o.mezzo === 'treno'));
});
test('le proposte rispettano budget, zone e interessi', () => {
  const r = M.proponi(rete, live, par, Q({ temi: ['m'] }));
  assert.equal(r.proposte.length, 15);
  for (const p of r.proposte) { assert.ok(p.scelta.totale <= 1500 && p.luogo.temi.includes('m')); }
  for (const z of ['italia', 'isole', 'europa']) assert.ok(r.proposte.some(p => p.zona === z), z);
  const b = M.proponi(rete, live, par, Q({ budget: 50, camera: 80, giorno: 40 })); assert.equal(b.dentroBudget, false); assert.ok(b.proposte.length);
});
test('in giornata niente alloggio, rimborso km della persona', () => {
  const o = val('Milano', 'Bologna', { a: '2027-05-07', tipo: 'lavoro', adulti: 1, rimborsoKm: .5 }).opzioni.find(x => x.mezzo === 'auto');
  assert.ok(!o.righe.some(r => /^Alloggio/.test(r.voce))); assert.equal(o.righe[0].prezzo, .5);
});
test('totali del preventivo', () => {
  assert.deepEqual(M.totali({ righe: [{ qta: 2, prezzo: 100 }, { qta: 1, prezzo: 50.5 }], ricarico: 10, iva: 22 }), { netto: 250.5, ricarico: 25.05, imponibile: 275.55, iva: 60.62, totale: 336.17 });
});
test('per un weekend niente mete a troppe ore di guida', () => {
  for (const p of M.proponi(rete, live, par, Q({ a: '2027-05-09', budget: 1000 })).proposte) if (p.scelta.mezzo === 'auto') assert.ok(p.scelta.min <= 420, p.luogo.nome);
});
test('Capodanno sulla neve', () => {
  const r = M.proponi(rete, live, par, Q({ da: '2026-12-31', a: '2027-01-03', temi: ['s'] }));
  assert.ok(r.dentroBudget && r.proposte.length >= 6);
  for (const p of r.proposte) { assert.ok(p.luogo.temi.includes('s')); assert.ok(p.scelta.mancano.includes('Skipass e noleggio sci')); }
});
const elenco = M.leggiLocalita(fs.readFileSync(new URL('../data/localita.txt', import.meta.url), 'utf8'));
test('la ricerca trova le località, anche con errori di battitura', () => {
  const primo = t => M.cercaNome(rete, elenco, t)[0]?.nome;
  for (const [t, n] of [['garmish', 'Garmisch-Partenkirchen'], ['insbruck', 'Innsbruck'], ['seefeld', 'Seefeld in Tirol'], ['mitenwald', 'Mittenwald'], ['val di non', 'Cles'], ['cles', 'Cles'], ['brixen', 'Bressanone'], ['Grosseto', 'Grosseto'], ['forli', 'Forlì'], ['romeno', 'Romeno'], ['cusano', 'Cusano'], ['cuneo', 'Cuneo']]) assert.equal(primo(t), n, t);
  assert.ok(elenco.length > 30000);
  assert.equal(elenco.find(l => l.nome === 'Anacapri').terra, 'CAPRI');
});
test('una località libera dà un preventivo completo', () => {
  const l = M.cercaNome(rete, elenco, 'Grosseto')[0], i = M.aggiungiLocalita(rete, l), v = id('Verona');
  assert.ok(i >= rete.base); assert.equal(M.aggiungiLocalita(rete, l), i);
  assert.deepEqual(M.mancanti(rete, i, [v]), [v]); rete.mete[i].percorsi[v] = [370, 240];
  assert.equal(rete.km(v, i), 370); assert.equal(rete.min(i, v), 240);
  const a = M.valuta(rete, live, par, v, i, Q()).opzioni.find(o => o.mezzo === 'auto'); assert.equal(a.km, 370); assert.ok(a.totale > 0);
  assert.ok(!M.proponi(rete, live, par, Q()).proposte.some(p => p.i >= rete.base));
});
test('le proposte mescolano mete vicine e lontane', () => {
  const r = M.proponi(rete, live, par, Q()).proposte, auto = r.filter(p => p.scelta.mezzo === 'auto');
  assert.ok(auto.some(p => p.scelta.min <= 120) && auto.some(p => p.scelta.min > 120)); assert.ok(r.some(p => p.scelta.mezzo === 'aereo' || p.scelta.min > 240));
});
test('da ogni grande città ogni meta ha almeno una soluzione', () => {
  for (const da of ['Milano', 'Roma', 'Napoli', 'Bari', 'Palermo', 'Cagliari', 'Torino', 'Venezia']) rete.mete.slice(0, rete.n).forEach((l, j) => { if (j !== id(da)) assert.ok(M.valuta(rete, live, par, id(da), j, Q()).scelta, `${da} - ${l.nome}`); });
});
test('niente soluzioni impossibili', () => {
  const mezzi = (a, b) => val(a, b).opzioni.map(o => o.mezzo);
  assert.ok(!mezzi('Milano', 'Zermatt').includes('auto')); assert.ok(!mezzi('Roma', 'Atene').includes('treno')); assert.deepEqual(mezzi('Napoli', 'Capri'), ['nave']);
});
test('email alle strutture in tutte le lingue', () => {
  const d = { da: '2026-12-31', a: '2027-01-03', notti: 3, adulti: 2, bambini: 1, eta: '6', camere: 1, trattamento: 'm', note: 'parcheggio & culla', nome: 'Anna Neri' };
  for (const lingua of Object.keys(R.LINGUE)) { const m = R.scriviRichiesta({ ...d, lingua }); assert.ok(m.testo.includes('2026') && m.testo.includes('2027') && m.testo.includes('parcheggio & culla') && m.testo.endsWith('Anna Neri')); assert.ok(!/undefined|null/.test(m.testo + m.oggetto), lingua);
    const u = new URL(R.mailto('info@hotel.it', m)); assert.equal(u.pathname, 'info@hotel.it'); assert.equal(u.searchParams.get('subject'), m.oggetto); assert.equal(u.searchParams.get('body').replace(/\r/g, ''), m.testo); }
  assert.ok(R.emailValida('info@hotel-alpi.it')); assert.ok(!R.emailValida('a@b.it?bcc=x@y.it')); assert.ok(!R.emailValida('ciao'));
});
test('filtri per tipo, stelle e Superior', () => {
  const r = (n, t, s, x, la) => [n, t, s, x, 'a@b.it', '', '', la, 110000], L = A.leggi([r('Quattro', 'hotel', 4, 0, 460100), r('QuattroS', 'hotel', 4, 1, 460000), r('Tre', 'hotel', 3, 0, 460200), r('Lusso', 'hotel', 5, 2, 460300), r('Ignoto', 'hotel', 0, 0, 460100), r('Casa', 'bb', 0, 0, 460050), r('Lontano', 'hotel', 4, 0, 461500)], 46, 11);
  const f = o => { const x = A.filtra(L, { tipi: [], stelle: [], raggio: 10, ...o }); return [x.scelti.map(a => a.nome).sort().join(), x.senza.length]; };
  assert.equal(L[0].nome, 'QuattroS'); assert.ok(Math.abs(L.at(-1).km - 16.7) < .1);
  assert.deepEqual(f({ stelle: ['4'] }), ['Quattro', 1]); assert.deepEqual(f({ stelle: ['4s', '5s'] }), ['Lusso,QuattroS', 1]);
  assert.deepEqual(f({ tipi: ['bb'] }), ['Casa', 0]); assert.deepEqual(f({ tipi: ['bb', 'hotel'], stelle: ['3'] }), ['Casa,Tre', 1]); assert.deepEqual(f({ stelle: ['4'], raggio: 20 }), ['Lontano,Quattro', 1]);
  assert.equal(A.descrivi(L[0]), 'Hotel, 4 stelle Superior'); assert.ok(A.fileVicini(46, 11, 20).length >= 4);
});

test('ricerca online: etichette lette come nei file e unite senza doppioni', () => {
  const o = A.daOSM({ name: 'Hotel Prova', tourism: 'hotel', stars: '4S', 'contact:email': 'Info@Prova.de; x@y.de', phone: '+49 8821 7580', website: 'www.prova.de' }, 47.48, 11.08);
  assert.deepEqual(o, ['Hotel Prova', 'hotel', 4, 1, 'info@prova.de', '+49 8821 7580', 'https://www.prova.de', 474800, 110800]);
  assert.equal(A.daOSM({ name: 'Gasthof Post', tourism: 'guest_house' }, 47, 11)[1], 'gasthof'); assert.equal(A.daOSM({ name: 'B&B Rosa', tourism: 'guest_house' }, 47, 11)[1], 'bb');
  assert.equal(A.daOSM({ name: 'Edificio', building: 'hotel' }, 47, 11)[1], 'hotel'); assert.equal(A.daOSM({ name: 'Museo', tourism: 'museum' }, 47, 11), null);
  const u = A.unisci([['Hotel Prova', 'hotel', 0, 0, '', '1234567', '', 474805, 110803]], [o, ['Altro', 'hotel', 3, 0, '', '', '', 474805, 110803]]);
  assert.equal(u.length, 2); assert.deepEqual(u[0].slice(2, 6), [4, 1, 'info@prova.de', '1234567']);
});
test('le strutture aggiunte a mano hanno posizione e fonte', () => {
  const d = leggi('aggiunte'); for (const r of d.righe) { assert.ok(r.length === 9 && r[7] > 340000 && r[8] !== 0, r[0]); assert.match(d.fonti[r[0]]?.[0] ?? '', /^https:/); }
});

test('chi chiede di non comparire sparisce, gli omonimi altrove restano', () => {
  const a = ['Hotel Rosa', 'hotel', 0, 0, '', '', '', 450000, 100000], b = ['Hotel Rosa', 'hotel', 0, 0, '', '', '', 460000, 100000];
  assert.deepEqual(A.togli([a, b], [['hotel rosa', 450001, 100001]]), [b]); assert.equal(A.togli([a, b], []).length, 2);
});
