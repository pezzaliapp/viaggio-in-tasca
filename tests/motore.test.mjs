import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as M from '../js/motore.js';
const leggi = f => JSON.parse(fs.readFileSync(new URL(`../data/${f}.json`, import.meta.url)));
const rete = M.creaRete(leggi('luoghi')), live = leggi('live');
const id = n => rete.nodi.findIndex(x => x.nome === n);
const Q = o => ({ tipo: 'vacanza', origine: id('Milano'), da: '2027-05-07', a: '2027-05-10', adulti: 2, bambini: 0, budget: 900, livello: 'comodo', temi: [], zone: ['italia', 'isole', 'europa'], mezzi: ['auto', 'treno', 'aereo'], consumo: 6.5, carburante: 'benzina', bagaglio: false, ...o });
const opz = (a, b, o) => M.opzioniViaggio(rete, live, id(a), id(b), Q(o), '2027-01-10');

test('Pasqua e ponti', () => {
  assert.equal(M.pasqua(2026), '2026-04-05'); assert.equal(M.pasqua(2027), '2027-03-28'); assert.equal(M.pasqua(2028), '2028-04-16');
  const o = M.occasioni('2026-12-30');
  assert.deepEqual(o[0], { nome: 'Capodanno', da: '2027-01-01', a: '2027-01-03', ferie: 0 });
  for (const x of o) assert.ok(x.da > '2026-12-30' && x.a > x.da);
});
test('ogni luogo è raggiungibile da ogni parte d\'Italia', () => {
  for (const da of ['Milano', 'Palermo', 'Lampedusa', 'Cagliari']) rete.nodi.forEach((l, i) => {
    if (l.t !== 'l' || i === id(da)) return;
    const o = M.opzioniViaggio(rete, live, id(da), i, Q(), '2027-01-10');
    assert.ok(o.length, `${da} - ${l.nome}`);
    for (const x of o) { assert.ok(x.ore > 0 && x.totale > 0 && Number.isFinite(x.totale)); assert.equal(rete.nodi[x.tratte[0].da].nome, da); assert.equal(x.tratte.at(-1).a, i);
      for (let k = 1; k < x.tratte.length; k++) assert.equal(x.tratte[k].da, x.tratte[k - 1].a); }
  });
});
test('tempi credibili', () => {
  const ore = (a, b, m) => opz(a, b).find(o => o.mezzo === m)?.ore;
  for (const [a, b, m, min, max] of [['Milano','Roma','treno',2.8,3.8],['Milano','Roma','auto',5.5,7],['Torino','Milano','treno',.6,1.4],['Roma','Napoli','treno',1,1.8],['Milano','Parigi','treno',6,9],['Milano','Nizza','treno',4,6],['Milano','Zurigo','treno',2.8,4],['Venezia','Vienna','treno',5.5,8.5],['Milano','Palermo','aereo',3.5,6],['Roma','Cagliari','aereo',3,5.5],['Bologna','Lampedusa','aereo',4,9]])
    assert.ok(ore(a, b, m) >= min && ore(a, b, m) <= max, `${a}-${b} ${m}: ${ore(a, b, m)}`);
});
test('Capri senza auto, isole con traghetto', () => {
  assert.ok(!opz('Milano', 'Capri').some(o => o.mezzo === 'auto'));
  assert.ok(opz('Milano', 'Olbia').find(o => o.mezzo === 'auto').tratte.some(t => t.via === 'nave'));
});
test('le proposte rispettano budget, zona e temi', () => {
  const r = M.proponi(rete, live, Q({ zone: ['isole'], temi: ['m'], budget: 1500 }), '2027-01-10');
  assert.ok(r.dentroBudget && r.proposte.length >= 3);
  for (const p of r.proposte) { assert.equal(p.zona, 'isole'); assert.ok(p.scelta.totale <= 1500); assert.ok(p.luogo.temi.includes('m')); }
  const b = M.proponi(rete, live, Q({ budget: 50 }), '2027-01-10'); assert.equal(b.dentroBudget, false); assert.ok(b.proposte.length);
});
test('andata e ritorno in giornata: niente alloggio', () => {
  const v = M.valuta(rete, live, id('Milano'), id('Bologna'), Q({ a: '2027-05-07', tipo: 'lavoro', adulti: 1, rimborsoKm: .5 }), '2027-01-10');
  assert.ok(!v.scelta.tutte.some(r => r.cat === 'alloggio'));
  const a = v.opzioni.find(o => o.mezzo === 'auto'); assert.equal(a.righe[0].prezzo, .5); assert.equal(a.righe[0].qta, a.km * 2);
});
test('totali del preventivo', () => {
  assert.deepEqual(M.totali({ righe: [{ qta: 2, prezzo: 100 }, { qta: 1, prezzo: 50.5 }], ricarico: 10, iva: 22 }), { netto: 250.5, ricarico: 25.05, imponibile: 275.55, iva: 60.62, totale: 336.17 });
});
test('le proposte mescolano Italia, isole ed Europa', () => {
  const r = M.proponi(rete, live, Q({ budget: 1300 }), '2027-01-10');
  assert.equal(r.proposte.length, 10);
  for (const z of ['italia', 'isole', 'europa']) assert.ok(r.proposte.filter(p => p.zona === z).length >= 2, z);
});
