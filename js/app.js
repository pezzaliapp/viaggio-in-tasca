import * as M from './motore.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const vista = $('#vista');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const eur = (n, d = 0) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always' }).format(n);
const num = n => new Intl.NumberFormat('it-IT', { useGrouping: 'always' }).format(n);
const circa = n => eur(n < 100 ? Math.round(n) : Math.round(n / 10) * 10);
const ore = h => { const m = Math.round(h * 12) * 5; return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
const dt = (s, o = { day: 'numeric', month: 'short' }) => new Intl.DateTimeFormat('it-IT', { timeZone: 'UTC', ...o }).format(M.data(s));
const periodo = q => q.da === q.a ? dt(q.da, { weekday: 'short', day: 'numeric', month: 'long' }) : `${dt(q.da)} - ${dt(q.a, { day: 'numeric', month: 'short', year: 'numeric' })}`;
const oggi = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const memoria = {
  leggi(k, d) { try { return JSON.parse(localStorage.getItem(`vit.${k}`)) ?? d; } catch { return d; } },
  scrivi(k, v) { try { localStorage.setItem(`vit.${k}`, JSON.stringify(v)); return true; } catch { return false; } },
};
let timer; const avvisa = t => { const a = $('#avviso'); a.textContent = t; a.classList.add('su'); clearTimeout(timer); timer = setTimeout(() => a.classList.remove('su'), 3500); };

let rete, live, parametri, q, esito, mezzoScelto = {}, preventivi = memoria.leggi('preventivi', []);
if (!Array.isArray(preventivi)) preventivi = [];
const luoghi = () => rete.nodi.map((l, i) => ({ l, i })).filter(x => x.l.t === 'l').sort((a, b) => a.l.nome.localeCompare(b.l.nome, 'it'));

function ricercaIniziale() {
  const o = M.occasioni(oggi())[0], base = {
    tipo: 'vacanza', origineNome: 'Milano', metaNome: '', da: o.da, a: o.a, adulti: 2, bambini: 0, budget: 700, livello: 'comodo', temi: [],
    zone: ['italia', 'isole', 'europa'], mezzi: ['auto', 'treno', 'aereo'], consumo: 6.5, carburante: 'benzina', prezzoKwh: .55, rimborsoKm: 0, bagaglio: false };
  const s = { ...base, ...memoria.leggi('ricerca', {}) };
  if (!(s.da > oggi()) || !(s.a >= s.da)) { s.da = o.da; s.a = o.a; }   // date passate: si riparte dalla prossima occasione
  return prepara(s);
}
function prepara(s) {
  const trova = n => rete.nodi.findIndex(x => x.t === 'l' && x.nome === n);
  s.origine = trova(s.origineNome); if (s.origine < 0) { s.origineNome = 'Milano'; s.origine = trova('Milano'); }
  s.meta = s.metaNome ? trova(s.metaNome) : -1; if (s.meta < 0) s.metaNome = '';
  return s;
}
const cerca = () => { esito = q.meta >= 0 ? { singola: M.valuta(rete, live, q.origine, q.meta, q, oggi()) } : M.proponi(rete, live, q, oggi(), 10); };

// ---------- ricerca
const opzioni = (sel, vuota) => (vuota ? `<option value="">${vuota}</option>` : '') + ['IT', 'altri'].map(g => `<optgroup label="${g === 'IT' ? 'Italia' : 'Europa'}">${luoghi().filter(x => (x.l.paese === 'IT') === (g === 'IT')).map(x => `<option${x.l.nome === sel ? ' selected' : ''}>${esc(x.l.nome)}</option>`).join('')}</optgroup>`).join('');
const spunte = (nome, voci, attive, tipo = 'checkbox', cls = () => '') => voci.map(([v, t]) => `<label class="${cls(v)}"><input type="${tipo}" name="${nome}" value="${v}"${attive.includes(v) ? ' checked' : ''}><span>${t}</span></label>`).join('');

function vistaCerca() {
  const c = live.carburanti;
  vista.innerHTML = `
  <section class="cartello"><div><h1>Da dove parti, quanto vuoi spendere?</h1><p>Ti propongo viaggi in Italia, sulle isole e in Europa, e preparo il preventivo.</p></div></section>
  <div class="due">
  <form id="modulo" novalidate>
    <fieldset><legend>Che viaggio è</legend><div class="scelte piena">${spunte('tipo', [['vacanza', 'Vacanza'], ['lavoro', 'Lavoro']], [q.tipo], 'radio')}</div></fieldset>
    <label>Parto da<select name="origineNome">${opzioni(q.origineNome)}</select></label>
    <label>Vado a<select name="metaNome">${opzioni(q.metaNome, 'Proponimi tu')}</select></label>
    <fieldset><legend>Quando</legend>
      <div class="scelte date-rapide">${M.occasioni(oggi(), 4).map(o => `<button type="button" data-da="${o.da}" data-a="${o.a}">${o.nome}${o.ferie ? ', 1 giorno di ferie' : ''}</button>`).join('')}</div>
      <div class="coppia date"><label>Partenza<input type="date" name="da" min="${oggi()}" value="${q.da}"></label><label>Ritorno<input type="date" name="a" min="${oggi()}" value="${q.a}"></label></div>
    </fieldset>
    <div class="coppia"><label>Adulti<input type="number" inputmode="numeric" name="adulti" min="1" max="12" value="${q.adulti}"></label><label>Bambini<input type="number" inputmode="numeric" name="bambini" min="0" max="8" value="${q.bambini}"></label></div>
    <label>Budget totale in euro<input type="number" inputmode="numeric" name="budget" min="50" step="50" value="${q.budget}"></label>
    <fieldset class="solo-idee"><legend>Zone</legend><div class="scelte">${spunte('zone', [['italia', 'Italia'], ['isole', 'Isole italiane'], ['europa', 'Europa']], q.zone, 'checkbox', v => `z-${v}`)}</div></fieldset>
    <fieldset class="solo-idee"><legend>Cosa ti va (facoltativo)</legend><div class="scelte">${spunte('temi', Object.entries(M.TEMI), q.temi)}</div></fieldset>
    <details class="altro"><summary>Mezzi, comfort e auto</summary><div>
      <fieldset><legend>Mezzi ammessi</legend><div class="scelte">${spunte('mezzi', Object.entries(M.NOMI_MEZZO), q.mezzi)}</div></fieldset>
      <fieldset><legend>Comfort</legend><div class="scelte">${spunte('livello', [['economico', 'Economico'], ['comodo', 'Comodo'], ['premium', 'Premium']], [q.livello], 'radio')}</div></fieldset>
      <label class="spunta"><input type="checkbox" name="bagaglio"${q.bagaglio ? ' checked' : ''}>In aereo aggiungi un bagaglio a testa</label>
      <label>Alimentazione dell'auto<select name="carburante">${[['benzina', `Benzina, ${num(c.benzina)} €/l`], ['diesel', `Gasolio, ${num(c.diesel)} €/l`], ['gpl', `GPL, ${num(c.gpl)} €/l`], ['metano', `Metano, ${num(c.metano)} €/kg`], ['elettrica', 'Elettrica']].map(([v, t]) => `<option value="${v}"${q.carburante === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Consumo ogni 100 km (litri, kg o kWh)<input type="number" inputmode="decimal" step="0.1" min="1" max="40" name="consumo" value="${q.consumo}"></label>
      <label class="solo-elettrica">Costo della ricarica, €/kWh<input type="number" inputmode="decimal" step="0.01" min="0" max="2" name="prezzoKwh" value="${q.prezzoKwh}"></label>
      <label class="solo-lavoro">Rimborso chilometrico, €/km (0 per usare il carburante)<input type="number" inputmode="decimal" step="0.01" min="0" max="2" name="rimborsoKm" value="${q.rimborsoKm}"></label>
    </div></details>
    <button class="primo" type="submit">Trova i viaggi</button>
  </form>
  <section id="risultati" aria-live="polite"></section></div>`;
  const f = $('#modulo');
  const adatta = () => { const v = new FormData(f); $$('.solo-idee', f).forEach(e => e.hidden = !!v.get('metaNome')); $$('.solo-lavoro', f).forEach(e => e.hidden = v.get('tipo') !== 'lavoro'); $$('.solo-elettrica', f).forEach(e => e.hidden = v.get('carburante') !== 'elettrica'); };
  adatta(); mostraRisultati();
  f.addEventListener('change', e => {
    if (e.target.name === 'carburante') f.consumo.value = { benzina: 6.5, diesel: 5.5, gpl: 8.5, metano: 4.5, elettrica: 18 }[e.target.value];
    if (e.target.name === 'da' && f.a.value < f.da.value) f.a.value = f.da.value;
    if (e.target.name === 'tipo' && e.target.value === 'lavoro' && +f.adulti.value === 2) f.adulti.value = 1;
    adatta();
  });
  f.addEventListener('click', e => { const b = e.target.closest('[data-da]'); if (b) { f.da.value = b.dataset.da; f.a.value = b.dataset.a; if (leggiModulo(f)) mostraRisultati(); } });
  f.addEventListener('submit', e => { e.preventDefault(); if (!leggiModulo(f)) return; mostraRisultati(); $('#risultati').scrollIntoView({ block: 'start' }); });
}
function leggiModulo(f) {
  const v = new FormData(f), n = (k, min, max, d) => { const x = parseFloat(v.get(k)); return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : d; };
  const da = v.get('da'), a = v.get('a');
  const errore = !da || !a ? 'Scegli le date di partenza e ritorno' : da < oggi() ? 'La partenza è già passata: scegli una data futura' : a < da ? 'Il ritorno viene prima della partenza' : M.giorniTra(da, a) > 60 ? 'Il viaggio può durare al massimo 60 giorni'
    : !v.getAll('mezzi').length ? 'Scegli almeno un mezzo' : !v.get('metaNome') && !v.getAll('zone').length ? 'Scegli almeno una zona' : v.get('metaNome') === v.get('origineNome') ? 'Partenza e destinazione coincidono' : '';
  if (errore) { avvisa(errore); return false; }
  q = prepara({ tipo: v.get('tipo'), origineNome: v.get('origineNome'), metaNome: v.get('metaNome'), da, a, adulti: Math.round(n('adulti', 1, 12, 1)), bambini: Math.round(n('bambini', 0, 8, 0)), budget: n('budget', 50, 1e6, 700), livello: v.get('livello'), temi: v.getAll('temi'), zone: v.getAll('zone').length ? v.getAll('zone') : ['italia', 'isole', 'europa'], mezzi: v.getAll('mezzi'), carburante: v.get('carburante'), consumo: n('consumo', 1, 40, 6.5), prezzoKwh: n('prezzoKwh', 0, 2, .55), rimborsoKm: n('rimborsoKm', 0, 2, 0), bagaglio: v.has('bagaglio') });
  memoria.scrivi('ricerca', q); mezzoScelto = {}; cerca(); return true;
}
const freccia = v => `<li><a class="freccia ${v.zona}" href="#luogo-${v.i}"><b>${esc(v.luogo.nome)}</b><span class="euro">${circa(v.scelta.totale)}</span><small>${[M.NOMI_MEZZO[v.scelta.mezzo], ...(v.motivi ?? []).slice(0, 1)].join(', ')}</small><small>${ore(v.scelta.ore)}</small></a></li>`;
function mostraRisultati() {
  const r = $('#risultati'), chi = `${periodo(q)}, ${q.adulti + q.bambini === 1 ? '1 persona' : `${q.adulti + q.bambini} persone`}`;
  if (esito.singola) {
    const v = esito.singola;
    r.innerHTML = v.scelta ? `<h2>${esc(q.origineNome)} - ${esc(v.luogo.nome)}</h2><p class="tenue">${chi}. Totale stimato, tutto compreso; tempo di sola andata.</p><ul class="palo">${freccia(v)}</ul>${v.scelta.totale > q.budget ? `<p class="nota">Supera il budget di circa ${circa(v.scelta.totale - q.budget)}. Prova un comfort più economico, meno notti o altre date.</p>` : ''}`
      : '<h2>Nessun percorso con questi mezzi</h2><p class="nota">Apri "Mezzi, comfort e auto" e aggiungi un altro mezzo.</p>';
    return;
  }
  const p = esito.proposte;
  r.innerHTML = !p.length ? '<h2>Nessuna meta con questi filtri</h2><p class="nota">Togli qualche interesse, aggiungi una zona o ammetti un altro mezzo.</p>'
    : `<h2>${esito.dentroBudget ? `Le mete migliori con ${eur(q.budget)}` : `${eur(q.budget)} non bastano: ecco le più vicine al budget`}</h2><p class="tenue">${chi}. Totale stimato, tutto compreso; tempo di sola andata.</p><ul class="palo">${p.map(freccia).join('')}</ul>`;
}

// ---------- dettaglio
const nodo = i => { const n = rete.nodi[i]; return esc(n.t === 'a' ? `Aeroporto ${n.nome} (${n.iata})` : n.nome); };
const VIA = { auto: 'in auto', treno: 'in treno', bus: 'in autobus o navetta', nave: 'in nave', tunnel: 'nel tunnel della Manica', aereo: 'in aereo' };
const link = (u, t) => `<li><a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${t}</a></li>`;
function collegamentiReali(v, o) {
  const da = rete.nodi[q.origine], a = v.luogo, P = encodeURIComponent, pulito = n => n.replace(/ \(.*/, ''), out = [];
  const maps = m => `https://www.google.com/maps/dir/?api=1&origin=${P(`${da.lat},${da.lon}`)}&destination=${P(`${a.lat},${a.lon}`)}&travelmode=${m}`;
  if (o.mezzo === 'aereo') out.push(link(`https://www.google.com/travel/flights?q=${P(`voli da ${o.aeroporti[0]} a ${o.aeroporti[1]} il ${q.da} ritorno ${q.a}`)}`, `Voli ${o.aeroporti.join('-')} su Google Voli`));
  if (o.mezzo === 'auto') out.push(link(maps('driving'), 'Percorso e traffico su Google Maps'));
  if (o.tratte.some(t => t.via === 'treno')) {
    out.push(link('https://www.trenitalia.com/', 'Orari e biglietti Trenitalia'), link('https://www.italotreno.com/it', 'Orari e biglietti Italo'));
  }
  if (o.mezzo !== 'auto') out.push(link(maps('transit'), 'Percorso con i mezzi su Google Maps'));
  if (o.tratte.some(t => t.via === 'nave')) out.push(link(`https://www.google.com/search?q=${P(`traghetto ${o.tratte.filter(t => t.via === 'nave').map(t => `${pulito(rete.nodi[t.da].nome)} ${pulito(rete.nodi[t.a].nome)}`).join(' ')} orari prezzi`)}`, 'Traghetti: orari e compagnie'));
  if (q.a > q.da) out.push(link(`https://www.booking.com/searchresults.it.html?ss=${P(`${pulito(a.nome)}, ${a.paese === 'IT' ? 'Italia' : a.regione}`)}&checkin=${q.da}&checkout=${q.a}&group_adults=${q.adulti}&no_rooms=${q.tipo === 'lavoro' ? q.adulti : Math.ceil(q.adulti / 2)}&group_children=0`, 'Alloggi su Booking.com'));
  return out.join('');
}
function vistaLuogo(i) {
  const v = M.valuta(rete, live, q.origine, i, q, oggi());
  if (!v.scelta || v.luogo.t !== 'l') { location.replace('#cerca'); return; }
  const l = v.luogo, disegna = () => {
    const o = v.opzioni.find(x => x.mezzo === mezzoScelto[i]) ?? v.scelta, sec = $('#conti');
    const estero = l.paese !== 'IT', cambio = { CH: 'CHF', GB: 'GBP', CZ: 'CZK', HU: 'HUF', PL: 'PLN', DK: 'DKK', SE: 'SEK', NO: 'NOK', RO: 'RON' }[l.paese];
    sec.innerHTML = `
    <section class="blocco"><h2>Quanto costa</h2>
      <table class="conti"><tbody>${o.tutte.map(r => `<tr><td>${esc(r.voce)}</td><td>${circa(r.qta * r.prezzo)}</td></tr>`).join('')}</tbody><tfoot><tr><th>Totale stimato</th><td>${circa(o.totale)}</td></tr></tfoot></table>
      <p class="tenue">Stima, non un'offerta: il prezzo reale può stare fra ${circa(o.totale * (1 - M.MARGINE))} e ${circa(o.totale * (1 + M.MARGINE))}, o fuori da questi limiti in alta stagione.${cambio && live.cambi[cambio] ? ` Un euro vale ${num(+live.cambi[cambio].toFixed(3))} ${cambio} (BCE, ${dt(live.cambiData)}).` : ''}</p>
      <div class="tasti"><button class="primo" id="crea">Crea il preventivo</button></div></section>
    <section class="blocco"><h2>Il percorso</h2><table class="conti"><tbody>${o.tratte.map(t => `<tr><td>${nodo(t.da)} - ${nodo(t.a)}<br><span class="tenue">${VIA[t.via]}${t.via === 'aereo' ? ', attese in aeroporto comprese' : ''}</span></td><td>${ore(t.ore)}</td></tr>`).join('')}</tbody></table>
      <p class="tenue">${o.scalo ? 'Fra questi due aeroporti è probabile uno scalo. ' : ''}${o.tratte.some(t => t.stag || t.via === 'nave' || t.via === 'aereo') ? 'Verifica che la tratta sia attiva nelle tue date.' : ''}</p></section>
    <section class="blocco"><h2>Prezzi reali e prenotazioni</h2><ul class="collegamenti">${collegamentiReali(v, o)}</ul></section>
    ${q.tipo === 'lavoro' ? `<section class="blocco"><h2>Trasferta: limiti fiscali</h2><table class="conti"><tbody>
      ${['Indennità esente al giorno, senza altri rimborsi', 'con vitto o alloggio rimborsato', 'con vitto e alloggio rimborsati'].map((t, k) => `<tr><td>${t}</td><td>${eur(M.diaria(parametri, estero, k), 2)}</td></tr>`).join('')}
      <tr><td>Vitto e alloggio deducibili al giorno</td><td>${eur(parametri.deducibilita[estero ? 'estero' : 'italia'], 2)}</td></tr></tbody></table>
      <p class="tenue">Dipendenti fuori dal comune di lavoro, artt. 51 e 95 TUIR, controllati il ${dt(parametri.verificato, { day: 'numeric', month: 'long', year: 'numeric' })}. In Italia vitto, alloggio e taxi vanno pagati con mezzi tracciabili. Chiedi conferma al commercialista.</p></section>` : ''}`;
    $('#crea').onclick = () => creaPreventivo(v, o);
  };
  vista.innerHTML = `
  <p><a href="#cerca">Torna alle proposte</a></p>
  <section class="targa ${v.zona}"><h1>${esc(l.nome)}</h1><p>${esc(l.regione)}. ${esc(l.frase)}.</p></section>
  <p>${periodo(q)}, da ${esc(q.origineNome)}, ${q.adulti} ${q.adulti === 1 ? 'adulto' : 'adulti'}${q.bambini ? ` e ${q.bambini} ${q.bambini === 1 ? 'bambino' : 'bambini'}` : ''}.</p>
  <section class="blocco"><h2>Come arrivarci</h2><div class="mezzi">${v.opzioni.map(o => `<label><input type="radio" name="mezzo" value="${o.mezzo}"${o.mezzo === (mezzoScelto[i] ?? v.scelta.mezzo) ? ' checked' : ''}><b>${M.NOMI_MEZZO[o.mezzo]}</b><span class="prezzo">${circa(o.costoViaggio)}</span><span class="tenue d">${ore(o.ore)} all'andata${o === v.scelta ? ', miglior equilibrio fra tempo e spesa' : ''}</span></label>`).join('')}</div></section>
  <div id="conti"></div><section class="blocco" id="meteo"></section>`;
  disegna(); $$('[name=mezzo]').forEach(r => r.onchange = () => { mezzoScelto[i] = r.value; disegna(); });
  meteo(l);
}
const CIELO = c => c === 0 ? 'sereno' : c <= 2 ? 'poco nuvoloso' : c === 3 ? 'coperto' : c <= 48 ? 'nebbia' : c <= 67 || (c >= 80 && c <= 82) ? 'pioggia' : c <= 77 || c === 85 || c === 86 ? 'neve' : 'temporali';
async function meteo(l) {
  const box = $('#meteo'), g = M.giorniTra(oggi(), q.da); if (g > 13) return;
  const fine = [q.a, M.piu(oggi(), 14)].sort()[0];
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${l.lat}&longitude=${l.lon}&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&start_date=${q.da}&end_date=${fine}`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return; const d = (await r.json()).daily; if (!d?.time?.length || !box.isConnected) return;
    box.innerHTML = `<h2>Meteo previsto</h2><ul class="meteo">${d.time.map((t, k) => `<li>${dt(t, { weekday: 'short', day: 'numeric' })}<b>${Math.round(d.temperature_2m_min[k])}° / ${Math.round(d.temperature_2m_max[k])}°</b>${CIELO(d.weather_code[k])}</li>`).join('')}</ul><p class="tenue">Dati <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>, CC BY 4.0</p>`;
  } catch { /* senza rete il meteo non compare */ }
}

// ---------- preventivi
const salva = () => { if (!memoria.scrivi('preventivi', preventivi)) avvisa('Memoria del browser non disponibile: stampa o condividi prima di uscire'); };
function creaPreventivo(v, o) {
  const id = Date.now().toString(36), anno = oggi().slice(0, 4), n = preventivi.filter(p => p.numero?.startsWith(anno)).reduce((m, p) => Math.max(m, parseInt(p.numero.slice(5)) || 0), 0) + 1;
  const mio = memoria.leggi('emittente', '');
  preventivi.unshift({ id, numero: `${anno}-${String(n).padStart(3, '0')}`, data: oggi(), titolo: `${q.origineNome} - ${v.luogo.nome}`, emittente: mio, cliente: '', periodo: periodo(q), persone: q.adulti + q.bambini, mezzo: M.NOMI_MEZZO[o.mezzo], validita: 7, ricarico: 0, iva: 0, note: '',
    righe: o.tutte.map(r => ({ voce: r.voce, qta: r.qta, prezzo: Math.round(r.prezzo * 100) / 100, reale: r.voce.startsWith('Rimborso') })) });
  salva(); location.hash = `preventivo-${id}`;
}
function vistaSalvati() {
  vista.innerHTML = `<h2>I tuoi preventivi</h2>${preventivi.length ? `<ul class="elenco">${preventivi.map(p => `<li><a href="#preventivo-${esc(p.id)}"><b>${esc(p.titolo)}</b><br><span class="tenue">${esc(p.numero)}, ${esc(p.periodo)}, ${eur(M.totali(p).totale)}</span></a><button data-via="${esc(p.id)}" aria-label="Elimina ${esc(p.titolo)}">Elimina</button></li>`).join('')}</ul>` : '<p class="nota">Nessun preventivo salvato. Scegli una meta e tocca "Crea il preventivo".</p>'}
  <div class="tasti"><button id="esporta"${preventivi.length ? '' : ' disabled'}>Salva una copia</button><button id="importa">Ripristina una copia</button><input id="file" type="file" accept="application/json,.json" hidden></div>
  <p class="tenue blocco">I preventivi restano solo in questo browser. Salva una copia se cambi telefono o cancelli i dati di navigazione.</p>`;
  $$('[data-via]').forEach(b => b.onclick = () => { const p = preventivi.find(x => x.id === b.dataset.via); if (confirm(`Eliminare il preventivo ${p.numero}, ${p.titolo}?`)) { preventivi = preventivi.filter(x => x !== p); salva(); vistaSalvati(); } });
  $('#esporta').onclick = () => { const u = URL.createObjectURL(new Blob([JSON.stringify({ app: 'viaggio-in-tasca', preventivi }, null, 1)], { type: 'application/json' })); const a = Object.assign(document.createElement('a'), { href: u, download: `preventivi-${oggi()}.json` }); a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); };
  $('#importa').onclick = () => $('#file').click();
  $('#file').onchange = async e => {
    try {
      const d = JSON.parse(await e.target.files[0].text()); if (d.app !== 'viaggio-in-tasca' || !Array.isArray(d.preventivi)) throw 0;
      const nuovi = d.preventivi.filter(p => /^[a-z0-9]+$/.test(p?.id) && Array.isArray(p.righe) && !preventivi.some(x => x.id === p.id));
      preventivi.push(...nuovi); salva(); vistaSalvati(); avvisa(nuovi.length === 1 ? '1 preventivo ripristinato' : `${nuovi.length} preventivi ripristinati`);
    } catch { avvisa('Il file non è una copia di Viaggio in Tasca'); }
  };
}
function vistaPreventivo(id) {
  const p = preventivi.find(x => x.id === id); if (!p) { location.replace('#salvati'); return; }
  vista.innerHTML = `
  <p><a href="#salvati">Tutti i preventivi</a></p>
  <h2>Preventivo ${esc(p.numero)}</h2><p class="tenue">${esc(p.periodo)}, ${p.persone} ${p.persone === 1 ? 'persona' : 'persone'}, ${esc(p.mezzo)}</p>
  <form id="prev" class="blocco" novalidate>
    <label>Titolo<input name="titolo" value="${esc(p.titolo)}"></label>
    <label>Per chi (facoltativo)<input name="cliente" value="${esc(p.cliente)}" placeholder="Nome o azienda"></label>
    <label>I tuoi dati in intestazione (facoltativo)<textarea name="emittente" placeholder="Nome, contatti">${esc(p.emittente)}</textarea></label>
    <section><h3>Voci</h3><p class="tenue">Quando trovi il prezzo vero, scrivilo qui e spunta "Prezzo verificato".</p><div id="righe"></div><div class="tasti"><button type="button" id="piu">Aggiungi una voce</button></div></section>
    <div class="coppia"><label>Ricarico %<input type="number" inputmode="decimal" min="0" max="100" step="0.5" name="ricarico" value="${p.ricarico}"></label><label>IVA %<input type="number" inputmode="decimal" min="0" max="30" step="1" name="iva" value="${p.iva}"></label></div>
    <label>Valido per giorni<input type="number" inputmode="numeric" min="1" max="90" name="validita" value="${p.validita}"></label>
    <label>Note<textarea name="note">${esc(p.note)}</textarea></label>
  </form>
  <div class="somma" id="somma"></div>
  <div class="tasti"><button class="primo" id="stampa">Stampa o salva PDF</button><button id="condividi">Condividi il testo</button></div>
  <p class="tenue blocco">Pensato per le tue vacanze e per le trasferte della tua azienda. Organizzare e vendere pacchetti di viaggio ad altri è riservato ad agenzie e tour operator autorizzati.</p>
  <article class="stampa" id="carta"></article>`;
  const f = $('#prev'), righe = $('#righe');
  const aggiorna = () => {
    const t = M.totali(p), coda = [...(p.ricarico > 0 ? [['Ricarico', t.ricarico]] : []), ...(p.iva > 0 ? [['Imponibile', t.imponibile], [`IVA ${num(p.iva)}%`, t.iva]] : [])];
    const tot = `<tfoot><tr><th>Totale</th><td>${eur(t.totale, 2)}</td></tr></tfoot>`;
    $('#somma').innerHTML = `<table class="conti"><tbody>${coda.length ? `<tr><td>Somma delle voci</td><td>${eur(t.netto, 2)}</td></tr>` : ''}${coda.map(([a, b]) => `<tr><td>${a}</td><td>${eur(b, 2)}</td></tr>`).join('')}<tr><td>A persona</td><td>${eur(t.totale / Math.max(1, p.persone), 2)}</td></tr></tbody>${tot}</table>`;
    // sul foglio il ricarico è già dentro i prezzi: resta un dato tuo
    const k = 1 + (+p.ricarico || 0) / 100, stime = p.righe.some(r => !r.reale);
    $('#carta').innerHTML = `<header><div><h1>${esc(p.titolo)}</h1><p>Preventivo ${esc(p.numero)} del ${dt(p.data, { day: 'numeric', month: 'long', year: 'numeric' })}</p>${p.cliente ? `<p>Per ${esc(p.cliente)}</p>` : ''}</div><p class="pre">${esc(p.emittente)}</p></header>
      <p>${esc(p.periodo)}, ${p.persone} ${p.persone === 1 ? 'persona' : 'persone'}, ${esc(p.mezzo)}</p><h2>Voci</h2>
      <table class="conti"><thead><tr><th>Descrizione</th><th class="n">Quantità</th><th class="n">Prezzo</th><td>Importo</td></tr></thead><tbody>${p.righe.map(r => `<tr><td>${esc(r.voce)}${r.reale ? '' : ' (stima)'}</td><td class="n">${num(+r.qta || 0)}</td><td class="n">${eur((+r.prezzo || 0) * k, 2)}</td><td>${eur((+r.qta || 0) * (+r.prezzo || 0) * k, 2)}</td></tr>`).join('')}${p.iva > 0 ? `<tr><td colspan="3">Imponibile</td><td>${eur(t.imponibile, 2)}</td></tr><tr><td colspan="3">IVA ${num(p.iva)}%</td><td>${eur(t.iva, 2)}</td></tr>` : ''}</tbody><tfoot><tr><th colspan="3">Totale</th><td>${eur(t.totale, 2)}</td></tr></tfoot></table>
      ${p.note ? `<h2>Note</h2><p class="pre">${esc(p.note)}</p>` : ''}<footer><p>Valido fino al ${dt(M.piu(p.data, p.validita), { day: 'numeric', month: 'long', year: 'numeric' })}. ${stime ? 'Le voci segnate come stima sono indicative e vanno confermate al momento della prenotazione.' : 'Prezzi soggetti a disponibilità al momento della prenotazione.'}</p></footer>`;
  };
  const disegnaRighe = () => { righe.innerHTML = p.righe.map((r, k) => `<div class="riga" data-k="${k}"><label class="v">Descrizione<input data-c="voce" value="${esc(r.voce)}"></label><label>Quantità<input data-c="qta" type="number" inputmode="decimal" min="0" step="any" value="${esc(r.qta)}"></label><label>Prezzo, €<input data-c="prezzo" type="number" inputmode="decimal" min="0" step="any" value="${esc(r.prezzo)}"></label><button type="button" class="via" aria-label="Togli la voce ${esc(r.voce)}">×</button><label class="spunta stato"><input type="checkbox" data-c="reale"${r.reale ? ' checked' : ''}>Prezzo verificato</label></div>`).join(''); };
  disegnaRighe(); aggiorna();
  f.addEventListener('input', e => {
    const t = e.target, r = t.closest('.riga'), positivo = () => Math.max(0, parseFloat(t.value) || 0);
    if (r) p.righe[r.dataset.k][t.dataset.c] = t.dataset.c === 'reale' ? t.checked : t.dataset.c === 'voce' ? t.value : positivo();
    else if (t.name) { p[t.name] = t.name === 'validita' ? Math.min(90, Math.max(1, Math.round(positivo()))) : t.type === 'number' ? positivo() : t.value; if (t.name === 'emittente') memoria.scrivi('emittente', t.value); }
    aggiorna(); salva();
  });
  f.addEventListener('submit', e => e.preventDefault());
  righe.addEventListener('click', e => { const b = e.target.closest('.via'); if (b) { p.righe.splice(b.parentElement.dataset.k, 1); disegnaRighe(); aggiorna(); salva(); } });
  $('#piu').onclick = () => { p.righe.push({ voce: '', qta: 1, prezzo: 0, reale: false }); disegnaRighe(); aggiorna(); salva(); $('.riga:last-child input').focus(); };
  $('#stampa').onclick = () => { const t = document.title; document.title = `Preventivo ${p.numero}`; window.print(); document.title = t; };
  $('#condividi').onclick = async () => {
    const t = M.totali(p), k = 1 + (+p.ricarico || 0) / 100;
    const testo = [`Preventivo ${p.numero}: ${p.titolo}`, `${p.periodo}, ${p.persone} ${p.persone === 1 ? 'persona' : 'persone'}, ${p.mezzo}`, '', ...p.righe.map(r => `${r.voce}: ${eur(r.qta * r.prezzo * k, 2)}${r.reale ? '' : ' (stima)'}`), ...(p.iva > 0 ? [`IVA ${num(p.iva)}%: ${eur(t.iva, 2)}`] : []), '', `Totale: ${eur(t.totale, 2)}`, ...(p.note ? ['', p.note] : [])].join('\n');
    try { if (navigator.share) await navigator.share({ title: `Preventivo ${p.numero}`, text: testo }); else { await navigator.clipboard.writeText(testo); avvisa('Testo copiato'); } } catch (e) { if (e.name !== 'AbortError') avvisa('Condivisione non riuscita: usa la stampa'); }
  };
}
function vistaInfo() {
  const lungo = { day: 'numeric', month: 'long', year: 'numeric' };
  vista.innerHTML = `<div class="testo"><h2>Come funziona</h2>
  <p>L'app calcola percorsi e spese sul tuo telefono, partendo da ${luoghi().length} luoghi fra Italia, isole ed Europa. Confronta auto, treno e aereo, aggiunge i traghetti dove servono e sceglie il miglior equilibrio fra tempo e spesa.</p>
  <h3>Cosa si aggiorna da solo</h3>
  <ul><li>Carburanti: media italiana del ${dt(live.carburantiData, lungo)}. Benzina ${num(live.carburanti.benzina)} €/l, gasolio ${num(live.carburanti.diesel)} €/l</li><li>Cambi: tassi del ${dt(live.cambiData, lungo)}</li><li>Meteo: previsioni al momento della ricerca, per partenze entro due settimane</li><li>Weekend, festività e ponti</li></ul>
  <h3>Cosa è una stima</h3>
  <p>Treni, voli, traghetti, pedaggi, alloggi e pasti si basano su prezzi medi inseriti nell'app, corretti per stagione e anticipo. Non sono prezzi in tempo reale. I chilometri sono approssimati, di solito entro il 15%; anche all'estero si usa il prezzo italiano del carburante. Prima di decidere apri i collegamenti ai siti e scrivi nel preventivo il prezzo che trovi.</p>
  <h3>I tuoi dati</h3>
  <p>Nessuna registrazione, nessuna pubblicità, nessun tracciamento. Ricerche e preventivi restano in questo browser. Per il meteo l'app invia a Open-Meteo le coordinate della meta; i siti esterni ricevono dati solo se apri un collegamento.</p>
  <h3>Fonti</h3>
  <ul><li>Prezzi dei carburanti: <a href="https://www.mimit.gov.it/it/open-data/elenco-dataset/carburanti-prezzi-praticati-e-anagrafica-degli-impianti" target="_blank" rel="noopener">MIMIT</a>, licenza IODL 2.0, medie elaborate dall'app</li><li>Cambi: <a href="https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html" target="_blank" rel="noopener">Banca centrale europea</a></li><li>Meteo: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>, CC BY 4.0</li><li>Coste per il calcolo delle distanze: Natural Earth</li><li>Carattere: Overpass, licenza OFL</li></ul>
  <p>Un progetto <a href="https://alessandropezzali.it/">PezzaliAPP</a> di Alessandro Pezzali.</p></div>`;
}

// ---------- navigazione
let primo = true, scorri = {};
function vai() {
  const h = location.hash.slice(1) || 'cerca', [n, x] = h.split('-');
  ({ cerca: vistaCerca, salvati: vistaSalvati, info: vistaInfo, luogo: () => vistaLuogo(+x), preventivo: () => vistaPreventivo(x) }[n] ?? vistaCerca)();
  const sez = n === 'luogo' ? 'cerca' : n === 'preventivo' ? 'salvati' : n;
  $$('[data-nav]').forEach(a => a.dataset.nav === sez ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (!primo) { scrollTo(0, n === 'cerca' ? scorri.cerca ?? 0 : 0); vista.focus({ preventScroll: true }); }
  primo = false;
}
addEventListener('scroll', () => { if (/^(#cerca)?$/.test(location.hash) && $('#modulo')) scorri.cerca = scrollY; }, { passive: true });
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

const json = f => fetch(f, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
try {
  const [db, l, p] = await Promise.all(['data/luoghi.json', 'data/live.json', 'data/parametri.json'].map(json));
  rete = M.creaRete(db); live = l; parametri = p; q = ricercaIniziale(); cerca();
  addEventListener('hashchange', vai); vai();
} catch (e) {
  console.error(e); vista.innerHTML = '<p class="nota">Non riesco a caricare i dati. Controlla la connessione e ricarica la pagina.</p>';
}
// chi torna sull'app dopo ore riceve i dati freschi
let ultimo = Date.now();
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || Date.now() - ultimo < 6 * 36e5 || !rete) return;
  try { live = await json('data/live.json'); ultimo = Date.now(); rete.memo.clear(); cerca(); if ($('#risultati')) mostraRisultati(); } catch { /* si continua con i dati che ci sono */ }
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
