// Rigenera data/luoghi.json da sorgenti/. Uso: npm run costruisci
// Le distanze stanno in data/strade.json e si riscaricano da sole quando cambiano le mete.
import fs from 'node:fs';
const leggi = f => fs.readFileSync(new URL(`../sorgenti/${f}.txt`, import.meta.url), 'utf8').split('\n').filter(r => r.trim() && !r.startsWith('#')).map(r => r.split('|'));
const mete = leggi('luoghi').map(([nome, paese, regione, lat, lon, terra, temi, treno, frase, alias]) => ({ nome, paese, regione, lat: +lat, lon: +lon, terra, temi: temi.split(','), treno: treno === '1', frase, ...(alias ? { alias } : {}) }));
const aeroporti = leggi('aeroporti').map(([iata, nome, paese, lat, lon, terra]) => ({ iata, nome, paese, lat: +lat, lon: +lon, terra }));
fs.writeFileSync(new URL('../data/luoghi.json', import.meta.url), JSON.stringify({ mete, aeroporti }) + '\n');
console.log(mete.length, 'mete,', aeroporti.length, 'aeroporti');
