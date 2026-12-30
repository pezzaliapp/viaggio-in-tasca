import * as M from './motore.js';
import * as R from './richiesta.js';
import * as A from './alloggi.js';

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

let rete, live, parametri, q, esito, sceltaFatta = {}, preventivi = memoria.leggi('preventivi', []);
if (!Array.isArray(preventivi)) preventivi = [];
// Le stime salvate prima usavano massimali e medie: quelle cifre tornano "da verificare".
const ripulisci = p => { for (const r of p.righe ?? []) { const vecchia = b => /^(Massimale|Tariffa media Ryanair|Spesa media accessoria|Tariffa Autostrade)/.test(b ?? ''), base = 'Da chiedere: la vecchia stima non era un prezzo vero'; if (vecchia(r.base0)) { r.base0 = base; r.stima = null; } if (vecchia(r.base)) { if (r.reale) r.stima = null; else { r.prezzo = null; if (r.stima !== undefined) r.stima = null; } r.base = base; } if (r.voce === 'Pedaggi, al massimo') r.voce = 'Pedaggi'; } return p; };
preventivi.forEach(ripulisci);
// ---------- località libere
let elenco = null, caricaElenco = null;
const localita = () => caricaElenco ??= fetch('data/localita.txt').then(r => { if (!r.ok) throw 0; return r.text(); }).then(t => elenco = M.leggiLocalita(t)).catch(e => { caricaElenco = null; throw e; });
const attesa = ms => new Promise(f => setTimeout(f, ms));
const PAESI = ['IT', 'FR', 'ES', 'PT', 'IE', 'BE', 'NL', 'DE', 'AT', 'CZ', 'HU', 'PL', 'DK', 'SE', 'SI', 'HR', 'GR', 'MT', 'RO', 'BG', 'GB', 'CH', 'NO', 'AL'];
const nomiPaesi = new Intl.DisplayNames('it', { type: 'region' });
// Paesi troppo piccoli per l'elenco: una sola richiesta a OpenStreetMap, solo quando la persona tocca il pulsante.
async function cercaOSM(testo) {
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&accept-language=it&countrycodes=${PAESI.join().toLowerCase()}&q=${encodeURIComponent(testo)}`, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(r.status); await localita();
  return (await r.json()).map(x => {
    const lat = +(+x.lat).toFixed(4), lon = +(+x.lon).toFixed(4), paese = x.address?.country_code?.toUpperCase(); if (!PAESI.includes(paese)) return null;
    let v = null, d = Infinity; for (const l of elenco) if (l.paese === paese) { const k = (l.lat - lat) ** 2 + ((l.lon - lon) * .7) ** 2; if (k < d) { d = k; v = l; } }
    return { nome: x.name || x.display_name.split(',')[0], paese, regione: paese === 'IT' ? x.address.state ?? 'Italia' : nomiPaesi.of(paese), dettaglio: x.display_name, lat, lon, terra: v?.terra ?? 'cont', treno: !!v?.treno && d < .0007 };
  }).filter((x, k, a) => x && a.findIndex(y => y && y.nome === x.nome && Math.abs(y.lat - x.lat) < .03) === k);
}
// Percorsi reali per una località libera: OSRM accetta fino a 100 punti per volta, al massimo una richiesta al secondo.
async function scaricaPercorsi(i, altri) {
  const da = rete.mete[i], manca = M.mancanti(rete, i, altri);
  for (let k = 0; k < manca.length; k += 95) {
    if (k) await attesa(1100);
    const pezzo = manca.slice(k, k + 95), punti = [da, ...pezzo.map(j => M.punto(rete, j))];
    const r = await fetch(`https://router.project-osrm.org/table/v1/driving/${punti.map(p => `${p.lon},${p.lat}`).join(';')}?sources=0&annotations=duration,distance`, { signal: AbortSignal.timeout(25000) });
    const d = r.ok ? await r.json() : null; if (d?.code !== 'Ok') throw new Error('percorsi');
    pezzo.forEach((j, x) => { const km = d.distances[0][x + 1], s = d.durations[0][x + 1]; da.percorsi[j] = km === null ? [null, null] : [Math.round(km / 1000), Math.round(s / 60)]; });
  }
}
async function preparaPercorsi() {
  const aeroporti = Array.from({ length: rete.base - rete.n }, (_, k) => rete.n + k), libera = i => i >= rete.base;
  if (q.meta >= 0) { if (libera(q.meta)) await scaricaPercorsi(q.meta, [q.origine, ...aeroporti]); if (libera(q.origine)) await scaricaPercorsi(q.origine, [q.meta, ...aeroporti]); }
  else if (libera(q.origine)) await scaricaPercorsi(q.origine, Array.from({ length: rete.base }, (_, k) => k));
  if (libera(q.origine)) memoria.scrivi('percorsi', { chiave: chiavePercorsi(rete.mete[q.origine]), p: Object.fromEntries(Object.entries(rete.mete[q.origine].percorsi).filter(([k]) => k < rete.base)) });
}
const chiavePercorsi = l => `${l.lat},${l.lon},${rete.base},${rete.stradeData}`;
const senza = ({ percorsi, chiave, i, dettaglio, ...l }) => l;

function ricercaIniziale() {
  const o = M.occasioni(oggi())[0], base = {
    tipo: 'vacanza', origineNome: 'Milano', metaNome: '', da: o.da, a: o.a, adulti: 2, bambini: 0, budget: 1500, temi: [], tipi: [], stelle: [], camera: 0, giorno: 0,
    zone: ['italia', 'isole', 'europa'], mezzi: ['auto', 'treno', 'aereo'], consumo: parametri.consumi.benzina, carburante: 'benzina', prezzoKwh: 0, rimborsoKm: 0 };
  const s = { ...base, ...memoria.leggi('ricerca2', {}) };
  if (!(s.da > oggi()) || !(s.a >= s.da)) { s.da = o.da; s.a = o.a; }   // date passate: si riparte dalla prossima occasione
  return prepara(s);
}
function prepara(s) {
  // origineLoc e metaLoc: località libere, salvate per intero; altrimenti basta il nome della meta
  const trova = (nome, loc) => { if (loc) return M.aggiungiLocalita(rete, loc); const i = rete.mete.findIndex((x, k) => k < rete.n && x?.nome === nome); return i; };
  s.origine = trova(s.origineNome, s.origineLoc); if (s.origine < 0) { s.origineNome = 'Milano'; s.origineLoc = null; s.origine = trova('Milano'); }
  const p = memoria.leggi('percorsi', null), o = rete.mete[s.origine]; if (s.origineLoc && p?.chiave === chiavePercorsi(o)) Object.assign(o.percorsi, p.p);
  s.meta = s.metaNome ? trova(s.metaNome, s.metaLoc) : -1; if (s.meta < 0) { s.metaNome = ''; s.metaLoc = null; }
  return s;
}
const cerca = () => { esito = q.meta >= 0 ? { singola: M.valuta(rete, live, parametri, q.origine, q.meta, q) } : M.proponi(rete, live, parametri, q); };

// ---------- ricerca
const campoLuogo = (nome, etichetta, valore, aiuto) => `<div class="luogo"><label for="c-${nome}">${etichetta}</label><input id="c-${nome}" name="${nome}" value="${esc(valore)}" placeholder="${aiuto}" autocomplete="off" autocapitalize="words" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="l-${nome}" aria-autocomplete="list"><div class="tendina" hidden><ul id="l-${nome}" role="listbox" aria-label="${etichetta}"></ul><div class="osm" role="status"></div></div></div>`;
const scelti = {};                                             // ciò che la persona ha scelto dall'elenco, per campo
function attivaCampo(f, nome) {
  const c = f[nome], ul = $(`#l-${nome}`), tenda = ul.parentElement, coda0 = ul.nextElementSibling; let voci = [], att = -1, giro = 0;
  const chiudi = () => { tenda.hidden = true; c.setAttribute('aria-expanded', 'false'); c.removeAttribute('aria-activedescendant'); att = -1; };
  const scegli = v => { scelti[nome] = v; c.value = v.nome; chiudi(); f.dispatchEvent(new Event('change')); };
  const mostra = (lista, coda = '') => { voci = lista; att = -1;
    ul.innerHTML = lista.map((v, k) => `<li role="option" id="o-${nome}-${k}" data-k="${k}" aria-selected="false"><b>${esc(v.nome)}</b> <span>${esc(v.dettaglio ? v.dettaglio.split(',').slice(1).join(',').trim() : v.i !== undefined && v.frase ? `${v.regione}. ${v.frase}` : v.regione + (v.paese === 'IT' ? '' : ''))}</span></li>`).join(''); coda0.innerHTML = coda; ul.hidden = !lista.length;
    tenda.hidden = !lista.length && !coda; c.setAttribute('aria-expanded', String(!tenda.hidden)); };
  const cercaQui = async () => {
    const t = c.value.trim(), g = ++giro; if (M.semplice(t).length < 2) return chiudi();
    const osm = `<button type="button" data-osm>Non c'è? Cerca "${esc(t)}" su OpenStreetMap</button>`;
    if (!elenco) { mostra(M.cercaNome(rete, [], t), 'Carico tutte le località…'); try { await localita(); } catch { if (g === giro) mostra(M.cercaNome(rete, [], t), osm); return; } }
    if (g === giro) mostra(M.cercaNome(rete, elenco, t), osm);
  };
  c.addEventListener('focus', () => { localita().catch(() => {}); if (scelti[nome] || c.value) c.select(); });
  c.addEventListener('input', () => { scelti[nome] = null; cercaQui(); });
  c.addEventListener('keydown', e => {
    if (tenda.hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!voci.length) return; att = (att + (e.key === 'ArrowDown' ? 1 : -1) + voci.length) % voci.length; $$('[role=option]', ul).forEach((l, k) => l.setAttribute('aria-selected', String(k === att))); c.setAttribute('aria-activedescendant', `o-${nome}-${att}`); $(`#o-${nome}-${att}`).scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter' && voci.length) { e.preventDefault(); scegli(voci[Math.max(0, att)]); }
    else if (e.key === 'Escape') chiudi();
  });
  tenda.addEventListener('pointerdown', e => e.preventDefault());  // il campo non perde il fuoco prima del tocco
  tenda.addEventListener('click', async e => {
    const li = e.target.closest('[data-k]'); if (li) return scegli(voci[li.dataset.k]);
    if (!e.target.closest('[data-osm]')) return;
    const g = ++giro; mostra([], 'Cerco su OpenStreetMap…');
    try { const v = await cercaOSM(c.value.trim()); if (g === giro) mostra(v, v.length ? '' : 'Nessun risultato. Controlla come è scritto o usa il comune più vicino.'); }
    catch { if (g === giro) mostra([], 'OpenStreetMap non risponde. Riprova o usa il comune più vicino.'); }
  });
  c.addEventListener('blur', () => setTimeout(() => { if (!f.contains(document.activeElement) || document.activeElement !== c) chiudi(); }, 150));
}
// Da testo a luogo: la scelta fatta, oppure un nome scritto per intero.
async function risolvi(f, nome) {
  const t = f[nome].value.trim(); if (!t) return null; if (scelti[nome]?.nome === t) return scelti[nome];
  try { await localita(); } catch { /* restano le mete principali */ }
  const v = M.cercaNome(rete, elenco ?? [], t, 40), uguali = v.filter(x => M.semplice(x.nome) === M.semplice(t) || (x.alias && M.semplice(x.alias) === M.semplice(t)));
  return uguali.length === 1 || uguali[0]?.i !== undefined ? uguali[0] : v.length === 1 ? v[0] : undefined;
}
const spunte = (nome, voci, attive, tipo = 'checkbox', cls = () => '') => voci.map(([v, t]) => `<label class="${cls(v)}"><input type="${tipo}" name="${nome}" value="${v}"${attive.includes(v) ? ' checked' : ''}><span>${t}</span></label>`).join('');

function vistaCerca() {
  const c = live.carburanti;
  vista.innerHTML = `
  <section class="cartello"><div><h1>Da dove parti, quanto vuoi spendere?</h1><p>Calcolo il carburante, trovo gli alloggi della categoria che vuoi e preparo l'email per chiedere il prezzo vero. Senza agenzia e senza commissioni.</p></div></section>
  <div class="due">
  <form id="modulo" novalidate>
    <fieldset><legend>Che viaggio è</legend><div class="scelte piena">${spunte('tipo', [['vacanza', 'Vacanza'], ['lavoro', 'Lavoro']], [q.tipo], 'radio')}</div></fieldset>
    ${campoLuogo('origineNome', 'Parto da', q.origineNome, 'Scrivi la tua località')}
    ${campoLuogo('metaNome', 'Vado a', q.metaNome, 'Scrivi dove, o lascia vuoto per avere idee')}
    <fieldset><legend>Quando</legend>
      <div class="scelte date-rapide">${M.occasioni(oggi(), 4).map(o => `<button type="button" data-da="${o.da}" data-a="${o.a}">${o.nome}${o.ferie ? ', 1 giorno di ferie' : ''}</button>`).join('')}</div>
      <div class="coppia date"><label>Partenza<input type="date" name="da" min="${oggi()}" value="${q.da}"></label><label>Ritorno<input type="date" name="a" min="${oggi()}" value="${q.a}"></label></div>
    </fieldset>
    <div class="coppia"><label>Adulti<input type="number" inputmode="numeric" name="adulti" min="1" max="12" value="${q.adulti}"></label><label>Bambini<input type="number" inputmode="numeric" name="bambini" min="0" max="8" value="${q.bambini}"></label></div>
    <label>Budget totale in euro<input type="number" inputmode="numeric" name="budget" min="50" step="50" value="${q.budget}"></label>
    <fieldset class="solo-idee"><legend>Zone</legend><div class="scelte">${spunte('zone', [['italia', 'Italia'], ['isole', 'Isole italiane'], ['europa', 'Europa']], q.zone, 'checkbox', v => `z-${v}`)}</div></fieldset>
    <fieldset class="solo-idee"><legend>Cosa ti va (facoltativo)</legend><div class="scelte">${spunte('temi', Object.entries(M.TEMI), q.temi)}</div></fieldset>
    <fieldset><legend>Che alloggio cerchi (facoltativo)</legend><div class="scelte">${spunte('tipi', Object.entries(A.TIPI), q.tipi)}</div></fieldset>
    <fieldset><legend>Categoria (facoltativo)</legend><div class="scelte">${spunte('stelle', A.STELLE, q.stelle)}</div></fieldset>
    <details class="altro"><summary>I tuoi prezzi, mezzi e auto</summary><div>
      <p class="tenue">Se scrivi le tue cifre entrano nel totale. Altrimenti alloggio e pasti restano da chiedere: nessun prezzo inventato.</p>
      <div class="coppia"><label>Camera a notte, €<input type="number" inputmode="decimal" min="0" step="any" name="camera" value="${q.camera || ''}"></label><label>Al giorno a testa, €<input type="number" inputmode="decimal" min="0" step="any" name="giorno" value="${q.giorno || ''}"></label></div>
      <fieldset><legend>Mezzi ammessi</legend><div class="scelte">${spunte('mezzi', [['auto', 'Auto'], ['treno', 'Treno, bus e nave'], ['aereo', 'Aereo']], q.mezzi)}</div></fieldset>
      <label>Alimentazione dell'auto<select name="carburante">${[['benzina', `Benzina, ${num(c.benzina)} €/l`], ['diesel', `Gasolio, ${num(c.diesel)} €/l`], ['gpl', `GPL, ${num(c.gpl)} €/l`], ['metano', `Metano, ${num(c.metano)} €/kg`], ['elettrica', 'Elettrica']].map(([v, t]) => `<option value="${v}"${q.carburante === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Consumo ogni 100 km (litri, kg o kWh)<input type="number" inputmode="decimal" step="any" min="1" max="40" name="consumo" value="${q.consumo}"></label>
      <label class="solo-elettrica">Costo della ricarica, €/kWh<input type="number" inputmode="decimal" step="any" min="0" max="3" name="prezzoKwh" value="${q.prezzoKwh || ''}"></label>
      <label class="solo-lavoro">Rimborso chilometrico, €/km (vuoto per usare il carburante)<input type="number" inputmode="decimal" step="any" min="0" max="3" name="rimborsoKm" value="${q.rimborsoKm || ''}"></label>
    </div></details>
    <button class="primo" type="submit">Trova i viaggi</button>
  </form>
  <section id="risultati" aria-live="polite"></section></div>`;
  const f = $('#modulo');
  scelti.origineNome = { ...senza(rete.mete[q.origine]), ...(q.origineLoc ? {} : { i: q.origine }) }; scelti.metaNome = q.meta < 0 ? null : { ...senza(rete.mete[q.meta]), ...(q.metaLoc ? {} : { i: q.meta }) };
  attivaCampo(f, 'origineNome'); attivaCampo(f, 'metaNome');
  const adatta = () => { const v = new FormData(f); $$('.solo-idee', f).forEach(e => e.hidden = !!v.get('metaNome')); $$('.solo-lavoro', f).forEach(e => e.hidden = v.get('tipo') !== 'lavoro'); $$('.solo-elettrica', f).forEach(e => e.hidden = v.get('carburante') !== 'elettrica'); };
  adatta(); mostraRisultati();
  f.addEventListener('input', adatta);                           // i filtri si spostano mentre scrivi, non mentre tocchi il pulsante
  f.addEventListener('change', e => {
    if (e.target.name === 'carburante') f.consumo.value = parametri.consumi[e.target.value] ?? '';
    if (e.target.name === 'da' && f.a.value < f.da.value) f.a.value = f.da.value;
    if (e.target.name === 'tipo' && e.target.value === 'lavoro' && +f.adulti.value === 2) f.adulti.value = 1;
    adatta();
    if (['tipi', 'stelle'].includes(e.target.name)) { const v = new FormData(f); q.tipi = v.getAll('tipi'); q.stelle = v.getAll('stelle'); memoria.scrivi('ricerca2', q); mostraAlloggi(); }
  });
  f.addEventListener('click', e => { const b = e.target.closest('[data-da]'); if (b) { f.da.value = b.dataset.da; f.a.value = b.dataset.a; } });
  f.addEventListener('submit', async e => {
    e.preventDefault(); const b = $('[type=submit]', f); if (b.disabled) return; b.disabled = true; b.textContent = 'Calcolo i percorsi…';
    try { if (await leggiModulo(f)) { mostraRisultati(); $('#risultati').scrollIntoView({ block: 'start' }); } } finally { b.disabled = false; b.textContent = 'Trova i viaggi'; }
  });
}
async function leggiModulo(f) {
  const v = new FormData(f), n = (k, min, max, d) => { const x = parseFloat(v.get(k)); return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : d; };
  const da = v.get('da'), a = v.get('a');
  const errore = !da || !a ? 'Scegli le date di partenza e ritorno' : da < oggi() ? 'La partenza è già passata: scegli una data futura' : a < da ? 'Il ritorno viene prima della partenza' : M.giorniTra(da, a) > 60 ? 'Il viaggio può durare al massimo 60 giorni'
    : !v.getAll('mezzi').length ? 'Scegli almeno un mezzo' : !v.get('metaNome') && !v.getAll('zone').length ? 'Scegli almeno una zona' : '';
  const auto = v.getAll('mezzi').includes('auto') && (!(parseFloat(v.get('consumo')) > 0) ? 'Scrivi il consumo della tua auto' : v.get('carburante') === 'elettrica' && !(parseFloat(v.get('prezzoKwh')) > 0) ? 'Scrivi quanto paghi la ricarica al kWh' : '');
  if (errore || auto) { if (!errore) $('details', f).open = true; avvisa(errore || auto); return false; }
  const da0 = await risolvi(f, 'origineNome'), a0 = await risolvi(f, 'metaNome');
  if (!da0) { avvisa(da0 === null ? 'Scrivi da dove parti' : 'Scegli la partenza dall\'elenco che compare mentre scrivi'); f.origineNome.focus(); return false; }
  if (a0 === undefined) { avvisa('Scegli la destinazione dall\'elenco che compare mentre scrivi'); f.metaNome.focus(); return false; }
  if (a0 && a0.lat === da0.lat && a0.lon === da0.lon) { avvisa('Partenza e destinazione coincidono'); return false; }
  const libero = l => l && l.i === undefined ? senza(l) : null, prima = q;
  q = prepara({ tipo: v.get('tipo'), origineNome: da0.nome, origineLoc: libero(da0), metaNome: a0?.nome ?? '', metaLoc: libero(a0), da, a, adulti: Math.round(n('adulti', 1, 12, 1)), bambini: Math.round(n('bambini', 0, 8, 0)), budget: n('budget', 50, 1e6, 1000), camera: n('camera', 0, 5000, 0), giorno: n('giorno', 0, 5000, 0), temi: v.getAll('temi'), tipi: v.getAll('tipi'), stelle: v.getAll('stelle'), zone: v.getAll('zone').length ? v.getAll('zone') : ['italia', 'isole', 'europa'], mezzi: v.getAll('mezzi'), carburante: v.get('carburante'), consumo: n('consumo', 1, 40, parametri.consumi.benzina), prezzoKwh: n('prezzoKwh', 0, 3, 0), rimborsoKm: n('rimborsoKm', 0, 3, 0) });
  try { await preparaPercorsi(); } catch { q = prima; avvisa('Non riesco a scaricare i percorsi stradali. Controlla la connessione e riprova fra poco.'); return false; }
  memoria.scrivi('ricerca2', q); sceltaFatta = {}; cerca(); return true;
}
const breve = v => v.replace(/, andata e ritorno/, '').replace('Collegamenti con gli aeroporti', 'aeroporti').replace('Mezzi pubblici fino al porto', 'mezzi fino al porto').replace('Pedaggi e vignette', 'pedaggi').replace('Skipass e noleggio sci', 'skipass e sci').replace(/^Alloggio,.*/, 'alloggio').replace(/^Pasti,.*/, 'pasti').toLowerCase();
const breviTutte = o => [...new Set(o.mancano.map(breve))].join(', ');
const conAlloggio = o => o.righe.some(r => r.dove === 'alloggio' && r.prezzo !== null);
// Una cifra grande dice sempre a che cosa si riferisce: totale solo se dentro c'è anche l'alloggio.
const freccia = v => { const o = v.scelta, m = M.NOMI_MEZZO[o.mezzo], tot = conAlloggio(o);
  return `<li><a class="freccia ${v.zona}" href="#luogo-${v.i}"><b>${esc(v.luogo.nome)}</b><span class="euro"><i>${tot ? 'Totale' : o.mezzo === 'nave' ? 'Bus e nave' : o.mezzo === 'auto' && !/^Rimborso/.test(o.righe[0].voce) ? 'Carburante' : m}</i>${o.noto ? circa(o.totale) : ''}</span><small>${o.mancano.length ? `Da aggiungere: ${esc(breviTutte(o))}` : 'Tutto compreso'}${o.mezzo !== 'treno' && v.opzioni.some(x => x.mezzo === 'treno') ? '. Anche in treno' : ''}<span data-conta="${v.i}"></span></small><small>${o.min ? ore(o.min / 60) : ''}</small></a></li>`; };
const linkBooking = l => { const s = [...new Set(q.stelle.flatMap(x => x === '2' ? [1, 2] : [+x[0]]))].sort(), n = l.nome.replace(/ \(.*/, '');
  return `https://www.booking.com/searchresults.it.html?ss=${encodeURIComponent(`${n}, ${l.paese === 'IT' ? 'Italia' : l.regione}`)}&checkin=${q.da}&checkout=${q.a}&group_adults=${q.adulti}&no_rooms=${q.tipo === 'lavoro' ? M.persone(q) : Math.ceil(M.persone(q) / 2)}&group_children=0${s.length ? `&nflt=${encodeURIComponent(s.map(x => `class=${x}`).join(';'))}` : ''}`; };
const nomeStelle = () => { const s = [...new Set(q.stelle.flatMap(x => x === '2' ? [1, 2] : [+x[0]]))].sort(); return s.length ? ` a ${s.join(', ').replace(/, (\d)$/, ' e $1')} stelle` : ''; };
// Alloggi della categoria scelta: si aggiornano appena si tocca un tipo o una stella.
let giroAlloggi = 0;
async function mostraAlloggi() {
  const g = ++giroAlloggi, f = { tipi: q.tipi, stelle: q.stelle, testo: '' }, v = esito.singola, box = $('#trovati');
  if (v) {
    if (!box || !v.scelta) return; const l = v.luogo;
    let tutti; try { tutti = await alloggiVicini(l, 20); } catch { if (g === giroAlloggi) box.innerHTML = '<p class="nota">Non riesco a caricare gli alloggi. Controlla la connessione e riprova.</p>'; return; }
    if (g !== giroAlloggi || !box.isConnected) return;
    if (!online.has(chiaveOnline(l)) && !falliti.has(chiaveOnline(l))) cercaOnline(l).catch(() => falliti.add(chiaveOnline(l))).then(() => { if (esito.singola === v && box.isConnected) mostraAlloggi(); });
    f.raggio = A.raggioUtile(tutti, f); const { scelti: S, senza: N } = A.filtra(tutti, f), filtrati = q.tipi.length || q.stelle.length;
    box.innerHTML = `<h3>${S.length ? `${S.length === 1 ? '1 alloggio' : `${num(S.length)} alloggi`}${filtrati ? ' come lo cerchi' : ''} entro ${f.raggio} km` : `Nessun alloggio con questi filtri entro ${f.raggio} km`}</h3>
      ${S.length ? `<ul class="alloggi">${S.slice(0, 5).map(a => `<li><div><b>${esc(a.nome)}</b><span class="tenue">${A.descrivi(a)}, a ${A.distanza(a.km)}</span></div></li>`).join('')}</ul>` : ''}
      ${N.length ? `<h3>${N.length === 1 ? '1 hotel' : `${num(N.length)} hotel`} senza stelle indicate</h3><p class="tenue">Potrebbero essere della categoria giusta: controlla sul loro sito.</p><ul class="alloggi">${N.slice(0, 5).map(a => `<li><div><b>${esc(a.nome)}</b><span class="tenue">A ${A.distanza(a.km)}</span>${/^https?:\/\//.test(a.web) ? `<span class="contatti"><a href="${esc(a.web)}" target="_blank" rel="noopener noreferrer nofollow" aria-label="Sito di ${esc(a.nome)}">Sito</a></span>` : ''}</div></li>`).join('')}</ul>` : ''}
      <p class="tenue">${statoOnline(l)}</p>
      <div class="tasti"><a class="tasto primo" href="#luogo-${v.i}">Scegli e chiedi il prezzo</a><a class="tasto" href="${esc(googleHotel(l))}" target="_blank" rel="noopener noreferrer">Cerca su Google Hotel</a><a class="tasto" href="${esc(linkBooking(l))}" target="_blank" rel="noopener noreferrer">Vedi i prezzi${nomeStelle()} su Booking</a></div>`;
    return;
  }
  $$('[data-conta]').forEach(e => e.textContent = '');
  if (!q.tipi.length && !q.stelle.length) return;
  for (const e of $$('[data-conta]')) {
    try { const t = await alloggiVicini(rete.mete[e.dataset.conta], 10); if (g !== giroAlloggi) return; const n = A.filtra(t, { ...f, raggio: 10 }).scelti.length; e.textContent = `. ${n ? n === 1 ? '1 alloggio' : `${num(n)} alloggi` : 'Nessun alloggio'} come lo cerchi entro 10 km`; } catch { return; }
  }
}
function mostraRisultati() {
  const r = $('#risultati'), chi = `${periodo(q)}, ${q.adulti + q.bambini === 1 ? '1 persona' : `${q.adulti + q.bambini} persone`}`;
  if (esito.singola) {
    const v = esito.singola, o = v.scelta, notti = M.giorniTra(q.da, q.a), resta = o && q.budget - o.totale;
    r.innerHTML = o ? `<h2>${esc(q.origineNome)} - ${esc(v.luogo.nome)}</h2><p class="tenue">${chi}. Tempo di guida della sola andata.</p><ul class="palo">${freccia(v)}</ul>${resta < 0 ? `<p class="nota">Supera il budget di circa ${circa(-resta)}.</p>` : o.noto && o.mancano.length ? `<p class="nota">Dei tuoi ${eur(q.budget)} restano circa ${circa(resta)} per ciò che manca${notti && !conAlloggio(o) ? `: ${circa(resta / notti)} per ogni notte, pasti compresi` : ''}.</p>` : ''}${notti ? '<div id="trovati" class="blocco"><p class="tenue">Cerco gli alloggi…</p></div>' : ''}`
      : '<h2>Nessun percorso con questi mezzi</h2><p class="nota">Apri "I tuoi prezzi, mezzi e auto" e aggiungi un altro mezzo.</p>';
    mostraAlloggi(); return;
  }
  const p = esito.proposte;
  r.innerHTML = !p.length ? '<h2>Nessuna meta con questi filtri</h2><p class="nota">Togli qualche interesse, aggiungi una zona o ammetti un altro mezzo.</p>'
    : `<h2>${!esito.dentroBudget ? `${eur(q.budget)} non bastano: ecco le più vicine` : q.camera && q.giorno ? `Le mete migliori con ${eur(q.budget)}` : 'Idee per il tuo viaggio'}</h2><p class="tenue">${chi}. Tempo di guida della sola andata.${q.camera ? '' : ' Alloggio e pasti non sono compresi: apri una meta per chiedere il prezzo vero.'}</p><ul class="palo">${p.map(freccia).join('')}</ul>`;
  mostraAlloggi();
}

// ---------- dettaglio
const sicuro = u => /^https:\/\//.test(u ?? '');
const esterno = (u, t, voce) => sicuro(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(`${t}: ${voce}`)}">${esc(t)}</a>` : '';
// Ogni voce porta con sé la fonte della cifra e, dove serve, la pagina per il prezzo reale.
function conCollegamenti(l, o) {
  const da = rete.mete[q.origine], P = encodeURIComponent, pulito = n => n.replace(/ \(.*/, '');
  const maps = m => `https://www.google.com/maps/dir/?api=1&origin=${P(`${da.lat},${da.lon}`)}&destination=${P(`${l.lat},${l.lon}`)}&travelmode=${m}`;
  const dove = {
    strada: ['Vedi percorso e pedaggi', maps('driving')], treno: ['Vedi treni e orari', maps('transit')], mezzi: ['Vedi i mezzi pubblici', maps('transit')],
    volo: ['Cerca il volo', `https://www.google.com/travel/flights?q=${P(`voli da ${da.nome} a ${pulito(l.nome)} il ${q.da} ritorno ${q.a}`)}`],
    nave: ['Cerca il traghetto', `https://www.google.com/search?q=${P(`traghetto per ${pulito(l.nome)}${l.paese === 'IT' ? '' : ` ${l.regione}`} da ${da.nome} orari prezzi`)}`],
    neve: ['Cerca skipass e impianti aperti', `https://www.google.com/search?q=${P(`skipass ${pulito(l.nome)} prezzi impianti aperti`)}`],
    alloggio: [`Vedi i prezzi${nomeStelle()} su Booking`, linkBooking(l)] };
  return o.righe.map(r => { const [t, u] = dove[r.dove] ?? []; return { voce: r.voce, qta: r.qta, prezzo: r.prezzo === null ? null : Math.round(r.prezzo * 100) / 100, base: r.base, reale: false, ...(u ? { t, u } : {}) }; });
}
const importo = r => r.prezzo === null ? 'da verificare' : r.reale ? eur(r.qta * r.prezzo, 2) : circa(r.qta * r.prezzo);
const mancanti = p => p.righe.filter(r => r.prezzo === null).length;
const righeConti = p => p.righe.map(r => `<tr><td>${esc(r.voce)}<br><span class="tenue">${r.reale ? esc(/^Offerta/.test(r.base) ? r.base : 'Prezzo trovato da te') : esc(r.base)}</span>${r.u ? `<br>${esterno(r.u, r.t, p.titolo)}` : ''}</td><td>${importo(r)}</td></tr>`).join('');
const totale = p => { const t = M.totali(p).totale; if (p.righe.every(r => r.prezzo === null)) return 'da chiedere'; return p.righe.every(r => r.reale) ? eur(t, 2) : circa(t); };
const tuttoReale = p => p.righe.every(r => r.reale);
const nomeTotale = p => tuttoReale(p) ? 'Totale' : mancanti(p) ? 'Totale finora, mancano le voci da verificare' : 'Totale stimato';
const tabella = p => `<table class="conti"><tbody>${righeConti(p)}</tbody><tfoot><tr><th>${nomeTotale(p)}</th><td>${totale(p)}</td></tr>${p.persone > 1 && !mancanti(p) ? `<tr class="testa"><td>A persona</td><td>${circa(M.totali(p).totale / p.persone)}</td></tr>` : ''}</tfoot></table>`;
const gente = n => n === 1 ? '1 persona' : `${n} persone`;
const lungo = { day: 'numeric', month: 'long', year: 'numeric' };
const foglio = p => `<header><div><h1>${esc(p.titolo)}</h1><p>${esc(p.periodo)}, ${gente(p.persone)}</p><p>${esc(p.come)}</p></div><p>Viaggio in Tasca<br>${dt(p.data, lungo)}</p></header>
  <table class="conti"><tbody>${p.righe.map(r => `<tr><td>${esc(r.voce)}<br><span class="tenue">${r.reale ? esc(/^Offerta/.test(r.base) ? r.base : 'Prezzo trovato') : esc(r.base)}</span></td><td>${importo(r)}</td></tr>`).join('')}</tbody><tfoot><tr><th>${nomeTotale(p)}</th><td>${totale(p)}</td></tr></tfoot></table>
  <footer><p>${tuttoReale(p) ? 'Prezzi inseriti da chi viaggia, da confermare al momento della prenotazione.' : 'Il totale comprende solo le voci con un prezzo: il carburante è calcolato, le altre vanno chieste.'} Il prezzo vale quando prenoti.</p></footer>`;
const testo = p => [p.titolo, `${p.periodo}, ${gente(p.persone)}`, p.come, '', ...p.righe.map(r => `${r.voce}: ${importo(r)}`), '', `${nomeTotale(p)}: ${totale(p)}`, 'Calcolato con Viaggio in Tasca: https://alessandropezzali.it/viaggio-in-tasca/'].join('\n');
function stampaECondividi(p) {
  $('#carta').innerHTML = foglio(p);
  $('#stampa').onclick = () => { const t = document.title; document.title = `Preventivo ${p.titolo}`; window.print(); document.title = t; };
  $('#condividi').onclick = async () => {
    try { if (navigator.share) await navigator.share({ title: p.titolo, text: testo(p) }); else { await navigator.clipboard.writeText(testo(p)); avvisa('Testo copiato'); } } catch (e) { if (e.name !== 'AbortError') avvisa('Condivisione non riuscita: usa il PDF'); }
  };
}
const feste = q => /-12-(2[3-9]|3\d)$|-01-0[1-6]$/.test(q.da) || /-12-(2[4-9]|3\d)$|-01-0[1-6]$/.test(q.a);
const inverno = q => [11, 12, 1, 2, 3, 4].includes(+q.da.slice(5, 7));
// ---------- alloggi e richiesta del prezzo vero
const mazzi = new Map(); let indice = null;
async function alloggiVicini(l, raggio) {
  indice ??= await json('data/alloggi/indice.json').then(d => ({ ...d, file: new Set(d.file) }));
  const chiavi = A.fileVicini(l.lat, l.lon, raggio).filter(k => indice.file.has(k));
  const pezzi = await Promise.all(chiavi.map(k => mazzi.get(k) ?? json(`data/alloggi/${k}.json`).then(d => (mazzi.set(k, d), d))));
  aggiunte ??= await json('data/aggiunte.json').catch(() => ({ righe: [], escluse: [] }));
  return A.leggi(A.togli(A.unisci(A.unisci(pezzi.flat(), online.get(chiaveOnline(l)) ?? []), aggiunte.righe), aggiunte.escluse), l.lat, l.lon).filter(x => x.km <= raggio);
}
// Ricerca online: la mappa com'è adesso, una sola domanda per meta. Se il servizio non risponde resta l'elenco salvato.
let aggiunte = null; const online = new Map(), inCorso = new Map(), chiaveOnline = l => `${l.lat},${l.lon}`;
function cercaOnline(l) {
  const k = chiaveOnline(l); if (online.has(k)) return Promise.resolve(false); if (inCorso.has(k)) return inCorso.get(k);
  const p = (async () => {
    for (const s of ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']) try {
      const r = await fetch(s, { method: 'POST', body: new URLSearchParams({ data: A.domanda(l.lat, l.lon, 10) }), signal: AbortSignal.timeout(25000) }); if (!r.ok) continue;
      const d = await r.json(); if (!Array.isArray(d.elements) || d.remark) continue;
      online.set(k, d.elements.map(e => A.daOSM(e.tags, e.lat ?? e.center?.lat, e.lon ?? e.center?.lon)).filter(Boolean)); return true;
    } catch { /* si prova il servizio successivo */ }
    throw new Error('online');
  })().finally(() => inCorso.delete(k));
  inCorso.set(k, p); return p;
}
async function cercaNomeOnline(nome, l) {
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&extratags=1&limit=10&accept-language=it&viewbox=${l.lon - .3},${l.lat + .2},${l.lon + .3},${l.lat - .2}&bounded=1&q=${encodeURIComponent(nome)}`, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(r.status);
  const v = (await r.json()).map(x => A.daOSM({ ...x.extratags, name: x.name, [x.category]: x.type }, +x.lat, +x.lon)).filter(Boolean), k = chiaveOnline(l);
  online.set(k, A.unisci(online.get(k) ?? [], v)); return v.length;
}
const falliti = new Set(), statoOnline = l => online.has(chiaveOnline(l)) ? 'Elenco aggiornato adesso con la ricerca online, entro 10 km.' : falliti.has(chiaveOnline(l)) ? 'La ricerca online non risponde: vedi l\'elenco salvato. Riprova più tardi.' : 'Cerco anche online…';
const googleHotel = (l, nome = '') => `https://www.google.com/travel/search?q=${encodeURIComponent(nome ? `${nome} ${l.nome}` : `hotel${nomeStelle().replace(' a ', ' ')} ${l.nome.replace(/ \(.*/, '')} ${l.paese === 'IT' ? '' : l.regione}`.trim())}`;
async function richiesta(l, notti) {
  const box = $('#chiedi'), io = memoria.leggi('richiesta', {}), camere = q.tipo === 'lavoro' ? M.persone(q) : Math.ceil(q.adulti / 2);
  box.innerHTML = `<h2>Scegli l'alloggio e chiedi il prezzo vero</h2>
  <form id="ric" novalidate><h3>1. La tua richiesta</h3>
    <p class="tenue">Finisce nell'email, che si apre nella tua posta: controlli e invii tu.</p>
    <label>Il tuo nome<input name="nome" autocomplete="name" value="${esc(io.nome ?? '')}"></label>
    <div class="coppia"><label>Camere<input type="number" inputmode="numeric" min="1" max="12" name="camere" value="${camere}"></label><label>Trattamento<select name="trattamento">${Object.entries(R.TRATTAMENTI).map(([k, t]) => `<option value="${k}"${k === io.trattamento ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div>
    ${q.bambini ? '<label>Età dei bambini<input name="eta" placeholder="Per esempio 4 e 9 anni"></label>' : ''}
    <label>Richieste (facoltativo)<input name="note" placeholder="Parcheggio, animali, culla, deposito sci"></label>
    <label>Lingua dell'email<select name="lingua">${Object.entries(R.LINGUE).map(([k, t]) => `<option value="${k}"${k === R.linguaDi(l.paese) ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    <details class="altro"><summary>Leggi l'email</summary><p class="lettera" id="lettera"></p></details>
  </form>
  <div id="alloggi"><p class="tenue">Carico gli alloggi…</p></div>
  <form id="altra" class="blocco" novalidate><h3>Manca una struttura?</h3><p class="tenue">Se l'hai trovata online, aggiungila qui: entra nel confronto delle offerte.</p><label>Nome della struttura<input name="struttura" autocomplete="off"></label><label>La sua email<input type="email" name="email" inputmode="email" autocapitalize="off" placeholder="info@…"></label><div class="tasti"><button type="submit">Scrivi a questo indirizzo</button><button type="button" id="copia">Copia il testo</button></div></form>`;
  const f = $('#ric'), messaggio = () => R.scriviRichiesta({ lingua: f.lingua.value, da: q.da, a: q.a, notti, adulti: q.adulti, bambini: q.bambini, eta: f.eta?.value, camere: Math.max(1, parseInt(f.camere.value) || 1), trattamento: f.trattamento.value, note: f.note.value, nome: f.nome.value });
  const aggiorna = () => { const m = messaggio(); $('#lettera').textContent = `${m.oggetto}\n\n${m.testo}`; $$('[data-mail]', box).forEach(a => a.href = R.mailto(a.dataset.mail, m)); };
  f.addEventListener('input', () => { memoria.scrivi('richiesta', { nome: f.nome.value, trattamento: f.trattamento.value }); aggiorna(); });
  f.addEventListener('submit', e => e.preventDefault());
  $('#altra').addEventListener('submit', e => { e.preventDefault(); const m = e.target.email.value.trim(); if (!R.emailValida(m)) { avvisa('Controlla l\'indirizzo email'); e.target.email.focus(); return; } annota({ nome: e.target.struttura.value.trim() || m, email: m }); segna(); location.href = R.mailto(m, messaggio()); });
  $('#copia').onclick = async () => { const m = messaggio(); try { await navigator.clipboard.writeText(`${m.oggetto}\n\n${m.testo}`); avvisa('Testo copiato'); } catch { avvisa('Copia non riuscita: apri "Leggi l\'email" e seleziona il testo'); } };
  aggiorna();
  const dove = $('#alloggi'), cerca = `<a href="https://www.google.com/search?q=${encodeURIComponent(`hotel ${l.nome.replace(/ \(.*/, '')} ${l.regione} email contatti`)}" target="_blank" rel="noopener noreferrer">Cerca altre strutture sul web</a>`;
  const pratica = () => preventivi.find(y => y.chiave === `${stimaAttuale.titolo}|${stimaAttuale.periodo}|${stimaAttuale.persone}`);
  const segna = () => { const x = pratica(), n = x?.offerte?.length ?? 0, p = $('#raccolta'); if (p) p.innerHTML = n ? `<p class="nota">${n === 1 ? '1 struttura contattata' : `${n} strutture contattate`}. Quando rispondono, <a href="#preventivo-${esc(x.id)}">inserisci i prezzi e confronta le offerte</a>.</p>` : ''; };
  let tutti; const rileggi = async () => { tutti = await alloggiVicini(l, 20); };
  try { await rileggi(); } catch { if (dove.isConnected) dove.innerHTML = `<p class="nota">Non riesco a caricare gli alloggi. Controlla la connessione e ricarica, oppure ${cerca.replace('Cerca', 'cerca')}.</p>`; return; }
  if (!dove.isConnected) return;
  const filtri = { tipi: [...q.tipi], stelle: [...q.stelle], testo: '', senza: true }; filtri.raggio = A.raggioUtile(tutti, filtri);
  let quanti = 10;
  dove.innerHTML = `<form id="filtri" novalidate><h3>2. Scegli a chi scrivere</h3>
      <fieldset><legend>Tipo</legend><div class="scelte">${spunte('tipi', Object.entries(A.TIPI), filtri.tipi)}</div></fieldset>
      <fieldset><legend>Categoria</legend><div class="scelte">${spunte('stelle', A.STELLE, filtri.stelle)}</div></fieldset>
      <div class="coppia"><label>Distanza dal centro<select name="raggio">${A.RAGGI.map(r => `<option value="${r}"${r === filtri.raggio ? ' selected' : ''}>Fino a ${r} km</option>`).join('')}</select></label><label>Nome<input name="testo" placeholder="Cerca per nome" autocomplete="off"></label></div>
      <label class="spunta"><input type="checkbox" name="email">Solo strutture con email</label></form>
    <div id="raccolta"></div><div id="elenco" aria-live="polite"></div>`;
  const ff = $('#filtri');
  const mostra = () => {
    const { scelti, senza } = A.filtra(tutti, filtri), ok = a => !filtri.email || a.email, N = senza.filter(ok).length, C = scelti.filter(ok).length, S = [...scelti, ...senza].filter(ok), cercato = filtri.testo.trim();
    const pochi = filtri.tipi.length && filtri.tipi.some(t => A.PICCOLI.includes(t)) && !A.PICCOLI.every(t => filtri.tipi.includes(t)) && S.length < 15;
    const contattate = new Set((pratica()?.offerte ?? []).map(o => o.nome + o.email));
    $('#elenco').innerHTML = `<h3 class="conto">${C ? C === 1 ? '1 alloggio' : `${num(C)} alloggi` : 'Nessun alloggio con questi filtri'}${N ? `, più ${N === 1 ? '1 hotel' : `${num(N)} hotel`} senza stelle indicate` : ''}</h3><p class="tenue">${statoOnline(l)}</p>
    ${S.length ? `<ul class="alloggi">${S.slice(0, quanti).map((a, k) => `<li><div><b>${esc(a.nome)}</b><span class="tenue">${A.descrivi(a)}${filtri.stelle.length && k >= C ? ', stelle non indicate' : ''}, a ${A.distanza(a.km)}</span><span class="contatti">${a.tel ? `<a href="tel:${esc(a.tel.replace(/[^+\d]/g, ''))}" aria-label="Chiama ${esc(a.nome)}">Chiama</a>` : ''}${/^https?:\/\//.test(a.web) ? `<a href="${esc(a.web)}" target="_blank" rel="noopener noreferrer nofollow" aria-label="Sito di ${esc(a.nome)}">Sito</a>` : ''}${a.email || a.tel || a.web ? '' : `<a href="https://www.google.com/search?q=${encodeURIComponent(`${a.nome} ${l.nome} email`)}" target="_blank" rel="noopener noreferrer" aria-label="Cerca i contatti di ${esc(a.nome)}">Cerca i contatti</a>`}${contattate.has(a.nome + a.email) ? '<span>In elenco</span>' : ''}</span></div>${a.email ? `<a class="tasto primo" data-k="${k}" data-mail="${esc(a.email)}" href="#" aria-label="Scrivi a ${esc(a.nome)}">Scrivi</a>` : `<button type="button" data-k="${k}" aria-label="Aggiungi ${esc(a.nome)} al confronto">Aggiungi</button>`}</li>`).join('')}</ul>` : ''}
    <div class="tasti">${S.length > quanti ? '<button type="button" id="altri">Mostra altri alloggi</button>' : ''}${cercato.length > 2 ? `<button type="button" id="nomeOnline">Cerca "${esc(cercato)}" online</button>` : ''}<a class="tasto" href="${esc(googleHotel(l, cercato))}" target="_blank" rel="noopener noreferrer">Cerca su Google Hotel</a>${pochi ? '<button type="button" id="simili">Aggiungi B&B, Gasthof, pensioni e guest house</button>' : ''}</div>
    <p class="tenue">Dati <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> del ${dt(indice.scaricato, lungo)}, in ordine di distanza: non è una classifica. Categoria e contatti possono essere cambiati, chiedi conferma alla struttura. Scrivi a tre o quattro strutture per volta. ${cerca}.</p>`;
    $('#altri')?.addEventListener('click', () => { quanti += 15; mostra(); });
    $('#simili')?.addEventListener('click', () => { $$('[name=tipi]', ff).forEach(c => { if (A.PICCOLI.includes(c.value)) c.checked = true; }); ff.dispatchEvent(new Event('input')); });
    $('#nomeOnline')?.addEventListener('click', async e => {
      const b = e.currentTarget; b.disabled = true; b.textContent = 'Cerco online…';
      try { const n = await cercaNomeOnline(cercato, l); await rileggi(); if (!dove.isConnected) return; if (n) { ff.raggio.value = '20'; filtri.raggio = 20; $$('[name=tipi],[name=stelle]', ff).forEach(c => c.checked = false); filtri.tipi = []; filtri.stelle = []; } mostra(); avvisa(n ? 'Ricerca online completata' : 'Online non risulta con questo nome: prova Google Hotel, poi aggiungila qui sotto'); }
      catch { mostra(); avvisa('La ricerca online non risponde: prova Google Hotel'); }
    });
    $$('#elenco [data-k]').forEach(b => b.addEventListener('click', () => { annota(S[b.dataset.k]); segna(); if (!b.dataset.mail) avvisa('Aggiunta al confronto'); setTimeout(mostra, 400); }));
    aggiorna();
  };
  ff.addEventListener('submit', e => e.preventDefault());
  ff.addEventListener('input', e => {
    const v = new FormData(ff); Object.assign(filtri, { tipi: v.getAll('tipi'), stelle: v.getAll('stelle'), testo: v.get('testo'), email: v.has('email') });
    if (['tipi', 'stelle'].includes(e.target.name)) ff.raggio.value = String(Math.max(+ff.raggio.value, A.raggioUtile(tutti, filtri)));
    filtri.raggio = +ff.raggio.value; quanti = 10; mostra();
  });
  segna(); mostra();
  if (!online.has(chiaveOnline(l))) cercaOnline(l).then(rileggi).catch(() => falliti.add(chiaveOnline(l))).then(() => { if (dove.isConnected) mostra(); });
}
function vistaLuogo(i) {
  const v = rete.mete[i] && i !== q.origine ? M.valuta(rete, live, parametri, q.origine, i, q) : null;
  if (!v?.scelta) { location.replace('#cerca'); return; }
  const l = v.luogo, notti = M.giorniTra(q.da, q.a), scelta = () => v.opzioni.find(o => o.mezzo === sceltaFatta[i]) ?? v.scelta;
  const come = o => o.mezzo === 'auto' ? `${num(o.km)} km e ${ore(o.min / 60)} all'andata` : o.mezzo === 'aereo' ? `Aeroporti vicini: ${o.da.slice(0, 2).map(a => a.nome).join(' o ')}; all'arrivo ${o.ad.slice(0, 2).map(a => a.nome).join(' o ')}` : 'Durata e cambi nel collegamento';
  const disegna = () => {
    const o = scelta(), estero = l.paese !== 'IT', cambio = { CH: 'CHF', GB: 'GBP', CZ: 'CZK', HU: 'HUF', PL: 'PLN', DK: 'DKK', SE: 'SEK', NO: 'NOK', RO: 'RON' }[l.paese];
    const p = { titolo: `${q.origineNome} - ${l.nome}`, data: oggi(), periodo: periodo(q), persone: M.persone(q), come: `${M.NOMI_MEZZO[o.mezzo]}${o.mezzo === 'auto' ? `, ${come(o)}` : ''}`, righe: conCollegamenti(l, o) };
    $('#conti').innerHTML = `
    <section class="blocco"><h2>Stima della spesa</h2>${tabella(p)}
      <p class="tenue">Sotto ogni voce c'è la fonte della cifra. Se il prezzo non c'è, lo trovi nel collegamento o lo chiedi alla struttura qui sotto. Non comprende imposta di soggiorno${o.mezzo === 'auto' ? ', parcheggio e accesso alle ZTL' : ''}.${feste(q) ? ' Fra Natale e l\'Epifania gli alloggi possono costare di più e chiedere un numero minimo di notti.' : ''}${l.temi.includes('g') && inverno(q) ? ' In inverno servono gomme invernali o catene dove è segnalato l\'obbligo.' : ''}${o.mezzo === 'aereo' ? ' Controlla che un volo ci sia nelle tue date.' : ''}${estero && o.mezzo === 'auto' ? ' Per il carburante all\'estero uso il prezzo medio italiano.' : ''}${cambio && live.cambi[cambio] ? ` Un euro vale ${num(+live.cambi[cambio].toFixed(3))} ${cambio} (BCE, ${dt(live.cambiData)}).` : ''}</p>
      <div class="tasti"><button class="primo" id="tieni">Completa il preventivo</button><button id="stampa">Scarica il PDF</button><button id="condividi">Condividi</button></div></section>
    ${estero ? '<section class="blocco"><h2>Prima di partire</h2><p>Documenti, sanità e sicurezza cambiano per paese: controlla la scheda aggiornata su <a href="https://www.viaggiaresicuri.it/" target="_blank" rel="noopener noreferrer">Viaggiare Sicuri</a>, il sito della Farnesina.</p></section>' : ''}
    ${q.tipo === 'lavoro' ? `<section class="blocco"><h2>Trasferta: limiti fiscali</h2><table class="conti"><tbody>
      ${['Indennità esente al giorno, senza altri rimborsi', 'con vitto o alloggio rimborsato', 'con vitto e alloggio rimborsati'].map((t, k) => `<tr><td>${t}</td><td>${eur(M.diaria(parametri, estero, k), 2)}</td></tr>`).join('')}
      <tr><td>Vitto e alloggio deducibili al giorno</td><td>${eur(parametri.trasferta.deducibilita[estero ? 'estero' : 'italia'], 2)}</td></tr></tbody></table>
      <p class="tenue">Dipendenti fuori dal comune di lavoro, artt. 51 e 95 TUIR, controllati il ${dt(parametri.verificato, lungo)}. In Italia vitto, alloggio, taxi e NCC vanno pagati con mezzi tracciabili. Chiedi conferma al commercialista.</p></section>` : ''}`;
    stimaAttuale = p; stampaECondividi(p);
    $('#tieni').onclick = () => { const id = conserva(p).id; salva(); location.hash = `preventivo-${id}`; };
  };
  vista.innerHTML = `
  <p><a href="#cerca">Torna alle proposte</a></p>
  <section class="targa ${v.zona}"><h1>${esc(l.nome)}</h1><p>${esc(l.regione)}.${l.frase ? ` ${esc(l.frase)}.` : ''}</p></section>
  <p>${periodo(q)}, da ${esc(q.origineNome)}, ${gente(M.persone(q))}.</p>
  <section class="blocco"><h2>Soluzioni pronte</h2><div class="mezzi">${v.opzioni.map(o => `<label><input type="radio" name="soluzione" value="${o.mezzo}"${o === scelta() ? ' checked' : ''}><b>${M.NOMI_MEZZO[o.mezzo]}</b><span class="prezzo">${o.noto ? circa(o.totale) : 'da chiedere'}</span><span class="tenue d">${esc(come(o))}${o.mancano.length ? `. Da aggiungere: ${esc(breviTutte(o))}` : ''}</span></label>`).join('')}</div></section>
  <div id="conti"></div>${notti ? '<section class="blocco" id="chiedi"></section>' : ''}<section class="blocco" id="meteo"></section><article class="stampa" id="carta"></article>`;
  disegna(); $$('[name=soluzione]').forEach(r => r.onchange = () => { sceltaFatta[i] = r.value; disegna(); });
  if (notti) richiesta(l, notti);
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
let stimaAttuale = null;
// Una sola pratica per meta, date e persone: le offerte si raccolgono tutte lì.
function conserva(p) {
  const chiave = `${p.titolo}|${p.periodo}|${p.persone}`; let x = preventivi.find(y => y.chiave === chiave);
  if (!x) { x = { id: Date.now().toString(36), chiave, offerte: [], ...structuredClone(p) }; preventivi.unshift(x); }
  else if (!x.offerte?.some(o => o.scelta) && !x.righe.some(r => r.reale)) Object.assign(x, structuredClone({ righe: p.righe, come: p.come, data: p.data }));
  return x;
}
function annota(a) {
  const x = conserva(stimaAttuale); x.offerte ??= [];
  if (!x.offerte.some(o => o.nome === a.nome && o.email === a.email)) x.offerte.push({ nome: a.nome, cosa: a.tipo ? A.descrivi(a) : 'Alloggio', email: a.email ?? '', tel: a.tel ?? '', web: a.web ?? '', il: oggi(), prezzo: null, note: '', scelta: false });
  salva(); return x;
}
const salva = () => { const ok = memoria.scrivi('preventivi', preventivi); if (!ok) avvisa('Memoria del browser non disponibile: scarica il PDF prima di uscire'); return ok; };
function vistaSalvati() {
  vista.innerHTML = `<h1>I tuoi preventivi</h1>${preventivi.length ? `<ul class="elenco">${preventivi.map(p => `<li><a href="#preventivo-${esc(p.id)}"><b>${esc(p.titolo)}</b><br><span class="tenue">${esc(p.periodo)}, ${esc(p.come)}, ${tuttoReale(p) ? '' : 'stima '}${totale(p)}${p.offerte?.length ? `. Offerte: ${p.offerte.filter(o => o.prezzo > 0).length} su ${p.offerte.length}` : ''}</span></a><button data-via="${esc(p.id)}" aria-label="Elimina ${esc(p.titolo)}">Elimina</button></li>`).join('')}</ul>` : '<p class="nota">Nessun preventivo salvato. Scegli una meta e tocca "Scrivi" a una struttura, oppure "Completa il preventivo".</p>'}
  <div class="tasti"><button id="esporta"${preventivi.length ? '' : ' disabled'}>Salva una copia</button><button id="importa">Ripristina una copia</button><input id="file" type="file" aria-label="File con la copia dei preventivi" accept="application/json,.json" hidden></div>
  <p class="tenue blocco">I preventivi restano solo in questo browser. Salva una copia se cambi telefono o cancelli i dati di navigazione.</p>`;
  $$('[data-via]').forEach(b => b.onclick = () => { const p = preventivi.find(x => x.id === b.dataset.via); if (confirm(`Eliminare il preventivo ${p.titolo}?`)) { preventivi = preventivi.filter(x => x !== p); salva(); vistaSalvati(); } });
  $('#esporta').onclick = () => { const u = URL.createObjectURL(new Blob([JSON.stringify({ app: 'viaggio-in-tasca', preventivi }, null, 1)], { type: 'application/json' })); const a = Object.assign(document.createElement('a'), { href: u, download: `preventivi-${oggi()}.json` }); a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); };
  $('#importa').onclick = () => $('#file').click();
  $('#file').onchange = async e => {
    try {
      const d = JSON.parse(await e.target.files[0].text()); if (d.app !== 'viaggio-in-tasca' || !Array.isArray(d.preventivi)) throw 0;
      const nuovi = d.preventivi.filter(p => /^[a-z0-9]+$/.test(p?.id) && Array.isArray(p.righe) && /^\d{4}-\d\d-\d\d$/.test(p.data) && !preventivi.some(x => x.id === p.id));
      preventivi.push(...nuovi.map(ripulisci)); salva(); vistaSalvati(); avvisa(nuovi.length === 1 ? '1 preventivo ripristinato' : `${nuovi.length} preventivi ripristinati`);
    } catch { avvisa('Il file non è una copia di Viaggio in Tasca'); }
  };
}
function vistaPreventivo(id) {
  const p = preventivi.find(x => x.id === id); if (!p) { location.replace('#salvati'); return; }
  vista.innerHTML = `
  <p><a href="#salvati">Tutti i preventivi</a></p>
  <h1>${esc(p.titolo)}</h1><p class="tenue">${esc(p.periodo)}, ${gente(p.persone)}. ${esc(p.come)}. Calcolato il ${dt(p.data, lungo)}.</p>
  <p class="nota" id="stato" role="status"></p>
  <section class="blocco"><h2>I prezzi che trovi</h2><p class="tenue">Apri il collegamento, guarda il prezzo e scrivilo qui: il totale si aggiorna e resta salvato.</p><form id="reali" novalidate>${p.righe.map((r, k) => /^Alloggio/.test(r.voce) && p.offerte?.length ? '' : `<div class="prezzo-vero"><label>${esc(r.voce)}, totale in euro<input type="number" inputmode="decimal" min="0" step="any" data-k="${k}" value="${r.reale ? +(r.qta * r.prezzo).toFixed(2) : ''}" placeholder="${(r.reale ? r.stima ?? null : r.prezzo) === null ? 'Da trovare' : esc(circa((r.reale ? r.stima : r.prezzo) * r.qta))}"></label>${r.u ? esterno(r.u, r.t, r.voce) : ''}</div>`).join('')}</form></section>
  <section class="blocco" id="offerte"></section>
  <section class="blocco"><h2>Il preventivo</h2><div id="tabella"></div></section>
  <div class="tasti"><button class="primo" id="stampa">Scarica il PDF</button><button id="condividi">Condividi</button></div>
  <article class="stampa" id="carta"></article>`;
  const aggiorna = () => { const m = p.righe.filter(r => r.prezzo === null).map(r => breve(r.voce)); $('#stato').textContent = m.length ? `${m.length === 1 ? 'Manca 1 prezzo' : `Mancano ${m.length} prezzi`}: ${m.join(', ')}. Totale finora: ${totale(p)}.` : `Preventivo completo: ${totale(p)}.`;
    $('#tabella').innerHTML = tabella(p); stampaECondividi(p); };
  aggiorna(); p.offerte ??= [];
  const alloggio = p.righe.find(r => /^Alloggio/.test(r.voce));
  const applica = () => {                                     // l'offerta scelta diventa il prezzo dell'alloggio
    if (!alloggio) return; const o = p.offerte.find(x => x.scelta && x.prezzo > 0); if (alloggio.stima === undefined) Object.assign(alloggio, { stima: alloggio.prezzo, base0: alloggio.base });
    Object.assign(alloggio, o ? { reale: true, prezzo: o.prezzo / (alloggio.qta || 1), base: `Offerta di ${o.nome}` } : { reale: false, prezzo: alloggio.stima, base: alloggio.base0 }); aggiorna(); salva();
  };
  const offerte = () => {
    $('#offerte').innerHTML = `<h2>Offerte degli alloggi</h2>${p.offerte.length ? `<p>Scrivi il totale che ti hanno proposto per tutto il soggiorno, poi scegli: la spesa si aggiorna.</p><ul class="offerte">${p.offerte.map((o, k) => `<li data-k="${k}"><div class="chi"><b>${esc(o.nome)}</b><span class="tenue">${esc(o.cosa)}, contattato il ${dt(o.il)}<span class="minimo"></span></span><span class="contatti">${o.tel ? `<a href="tel:${esc(o.tel.replace(/[^+\d]/g, ''))}">Chiama</a>` : ''}${/^https?:\/\//.test(o.web) ? `<a href="${esc(o.web)}" target="_blank" rel="noopener noreferrer nofollow">Sito</a>` : ''}</span></div><label>Totale offerto, €<input type="number" inputmode="decimal" min="0" step="any" data-c="prezzo" value="${o.prezzo ?? ''}" placeholder="In attesa"></label><label>Cosa comprende<input data-c="note" value="${esc(o.note)}" placeholder="Colazione, caparra, scadenza"></label><div class="tasti"><label class="spunta"><input type="radio" name="scelta" ${o.scelta ? 'checked' : ''}${o.prezzo > 0 ? '' : ' disabled'}>Scelgo questa</label><button type="button" data-togli aria-label="Togli ${esc(o.nome)}">Togli</button></div></li>`).join('')}</ul>` : '<p class="nota">Nessuna struttura contattata. Apri la meta, scegli categoria e tipo di alloggio e tocca "Scrivi": la trovi qui, pronta per il confronto.</p>'}`;
  };
  const minimo = () => { const v = p.offerte.map(o => o.prezzo).filter(x => x > 0), m = Math.min(...v); $$('#offerte .minimo').forEach((e, k) => e.textContent = v.length > 1 && p.offerte[k].prezzo === m ? '. Il prezzo più basso' : ''); };
  offerte(); minimo(); if (p.offerte.length) applica();
  $('#offerte').addEventListener('input', e => { const li = e.target.closest('[data-k]'); if (!li) return; const o = p.offerte[li.dataset.k];
    if (e.target.dataset.c === 'note') { o.note = e.target.value; salva(); }
    else if (e.target.dataset.c === 'prezzo') { const n = parseFloat(e.target.value); o.prezzo = n > 0 ? n : null; if (!o.prezzo) o.scelta = false; const r = $('[name=scelta]', li); r.disabled = !o.prezzo; if (!o.prezzo) r.checked = false; minimo(); applica(); } });
  $('#offerte').addEventListener('change', e => { const li = e.target.closest('[data-k]'); if (e.target.name === 'scelta') { p.offerte.forEach((o, k) => o.scelta = k === +li.dataset.k); applica(); } });
  $('#offerte').addEventListener('click', e => { const b = e.target.closest('[data-togli]'); if (b) { p.offerte.splice(b.closest('[data-k]').dataset.k, 1); applica(); offerte(); minimo(); } });
  $('#reali').addEventListener('submit', e => e.preventDefault());
  $('#reali').addEventListener('input', e => {
    const r = p.righe[e.target.dataset.k], n = parseFloat(e.target.value); if (r.stima === undefined) r.stima = r.prezzo;   // campo vuoto: torna la cifra di partenza
    r.reale = n >= 0; r.prezzo = r.reale ? n / (r.qta || 1) : r.stima; aggiorna(); salva();
  });
}
function vistaInfo() {
  const F = parametri, fonte = (x, t) => `<li>${t}: <a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.nome)}</a>.${x.nota ? ` ${esc(x.nota)}` : ''}</li>`;
  vista.innerHTML = `<div class="testo"><h1>Da dove vengono le cifre</h1>
  <p>Ogni cifra di un preventivo ha una fonte pubblica o l'hai scritta tu. Dove una fonte non c'è, come per alloggi, pasti, pedaggi, voli, treni, traghetti e skipass, l'app scrive "da verificare" e ti porta al sito giusto. Per l'alloggio puoi chiedere il prezzo vero alla struttura con un'email già pronta.</p>
  <h2>Si aggiornano ogni mattina</h2>
  <ul><li>Carburanti: <a href="https://www.mimit.gov.it/it/open-data/elenco-dataset/carburanti-prezzi-praticati-e-anagrafica-degli-impianti" target="_blank" rel="noopener">open data MIMIT</a>, licenza IODL 2.0, media nazionale calcolata dall'app. Dato del ${dt(live.carburantiData, lungo)}: benzina ${num(live.carburanti.benzina)} €/l, gasolio ${num(live.carburanti.diesel)} €/l.</li>
  <li>Cambi: <a href="https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html" target="_blank" rel="noopener">Banca centrale europea</a>, dato del ${dt(live.cambiData, lungo)}.</li></ul>
  <h2>Cifre fisse, controllate il ${dt(F.verificato, lungo)}</h2>
  <ul>${fonte(F.consumi, `Consumo dell'auto, ${num(F.consumi.benzina)} l a benzina e ${num(F.consumi.diesel)} l a gasolio`)}${fonte(F.trasferta, 'Limiti fiscali delle trasferte')}</ul>
  <h2>Mappe e meteo</h2>
  <ul><li>Chilometri e tempi di guida: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>, licenza ODbL, calcolati con <a href="https://project-osrm.org/" target="_blank" rel="noopener">OSRM</a> il ${dt(rete.stradeData, lungo)}, senza traffico</li><li>Stazioni: <a href="https://github.com/trainline-eu/stations" target="_blank" rel="noopener">trainline-eu/stations</a>, ODbL. Aeroporti: <a href="https://ourairports.com/data/" target="_blank" rel="noopener">OurAirports</a>. Località: <a href="https://www.geonames.org/" target="_blank" rel="noopener">GeoNames</a>, CC BY 4.0, e <a href="https://nominatim.org/" target="_blank" rel="noopener">Nominatim</a> per quelle più piccole. Coste: Natural Earth</li><li>Alloggi, categorie e contatti: OpenStreetMap, con un elenco salvato ogni mese e una ricerca online ogni volta che apri una meta, tramite Overpass. Poche strutture mancanti sono aggiunte a mano, con la fonte nel file aggiunte.json. Le stelle ufficiali vanno da 1 a 5; circa tre hotel su quattro non le indicano, quindi il filtro per stelle non li trova tutti. Se gestisci una struttura e vuoi correggere o togliere il contatto, modificalo su OpenStreetMap: qui sparisce con l'aggiornamento successivo</li><li>Meteo, per partenze entro due settimane: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>, CC BY 4.0</li></ul>
  <h2>Come sceglie le mete</h2>
  <p>Mostra quelle in cui le voci con un prezzo stanno nel budget, mescolando Italia, isole ed Europa, vicine e lontane, scelte in base ai tuoi interessi e a quante voci restano da verificare. Prima vengono i viaggi in auto, dal meno caro. Propone l'auto se si arriva in 6 ore senza traghetti, altrimenti l'aereo. Scarta le mete che richiedono più di 3 ore di guida, più 2 per ogni notte. Puoi scrivere tu qualsiasi località di 24 paesi europei. Le ${rete.n} mete che propone da sola, i loro interessi e le frasi di presentazione sono scelte redazionali. Le camere si contano ogni due persone, una a testa per lavoro; i bambini contano come adulti.</p>
  <h2>Costi e dati personali</h2>
  <p>L'app è gratuita: niente registrazione, pubblicità, tracciamento o commissioni. Quello che scrivi resta in questo browser. Quali dati escono, verso chi e perché è spiegato nell'<a href="#privacy">informativa privacy</a>.</p>
  <p>Un progetto <a href="https://alessandropezzali.it/">PezzaliAPP</a> di Alessandro Pezzali.</p></div>`;
}

function vistaPrivacy() {
  const fuori = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`, posta = '<a href="mailto:pezzaliapp@gmail.com?subject=Privacy%20Viaggio%20in%20Tasca">pezzaliapp@gmail.com</a>';
  vista.innerHTML = `<div class="testo"><h1>Informativa privacy</h1>
  <p>Aggiornata il 30 dicembre 2026, ai sensi degli articoli 13 e 14 del Regolamento UE 2016/679 (GDPR).</p>
  <h2>Titolare</h2>
  <p>Alessandro Pezzali, email ${posta}. Scrivi a questo indirizzo per qualsiasi richiesta sui tuoi dati.</p>
  <h2>In breve</h2>
  <p>L'app non chiede registrazione, non usa cookie, statistiche o pubblicità e non ha un proprio archivio di utenti. Ricerche, preventivi e offerte restano nel tuo dispositivo: il titolare non li riceve e non può vederli.</p>
  <h2>Dati salvati nel tuo dispositivo</h2>
  <p>L'app conserva nella memoria del browser l'ultima ricerca, i percorsi calcolati, i preventivi, le offerte e il nome che scrivi per le email, più una copia delle pagine per funzionare senza rete. Servono solo a farti ritrovare il lavoro. Restano finché non li cancelli.</p>
  <div class="tasti"><button id="svuota">Cancella i miei dati da questo dispositivo</button></div>
  <h2>Dati che escono dal dispositivo</h2>
  <p>Per funzionare l'app si collega a questi servizi. Ognuno riceve il tuo indirizzo IP, come ogni sito che visiti, e i dati indicati:</p>
  <ul>
  <li>${fuori('https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement', 'GitHub Pages')}, che ospita l'app: registra l'indirizzo IP dei visitatori per motivi di sicurezza</li>
  <li>${fuori('https://overpass-api.de/', 'Overpass')}, oppure ${fuori('https://overpass.private.coffee/', 'overpass.private.coffee')} se il primo non risponde: coordinate della meta, per trovare gli alloggi</li>
  <li>${fuori('https://osmfoundation.org/wiki/Privacy_Policy', 'OpenStreetMap Nominatim')}: il nome della località o della struttura, solo quando tocchi il pulsante di ricerca online</li>
  <li>${fuori('https://project-osrm.org/', 'OSRM')}: coordinate di partenza e di arrivo, se scegli una località fuori dalle mete principali, per calcolare i chilometri</li>
  <li>${fuori('https://open-meteo.com/en/terms', 'Open-Meteo')}: coordinate della meta e date, per il meteo dei viaggi entro due settimane</li>
  </ul>
  <p>L'app non usa la posizione del dispositivo. Le coordinate sono quelle delle località che scrivi tu: se indichi il tuo comune come partenza, è quello che viene inviato.</p>
  <h2>Collegamenti ed email</h2>
  <p>Booking, Google e gli altri siti ricevono località, date e numero di persone solo se apri il loro collegamento, e da quel momento vale la loro informativa. Le email agli alloggi partono dalla tua posta: decidi tu se inviarle, e chi le riceve tratta i tuoi dati per conto proprio.</p>
  <h2>Perché è lecito e per quanto tempo</h2>
  <p>I collegamenti ai servizi servono a darti la funzione che hai chiesto e a tenere sicuro il sito: la base è l'esecuzione del servizio richiesto e il legittimo interesse del titolare, articolo 6, paragrafo 1, lettere b e f. Il titolare non conserva questi dati; i tempi dei singoli servizi sono nelle loro informative. GitHub ha sede negli Stati Uniti: le garanzie per il trasferimento sono descritte nella sua. Se scrivi al titolare, la tua email è usata solo per risponderti.</p>
  <h2>Per chi gestisce una struttura</h2>
  <p>Nome, posizione, categoria, telefono, email e sito degli alloggi vengono da ${fuori('https://www.openstreetmap.org/copyright', 'OpenStreetMap')}, una mappa pubblica, e in pochi casi dal sito della struttura. Servono solo a far contattare la struttura da chi cerca un alloggio, in base al legittimo interesse. Per correggerli o toglierli dall'app scrivi a ${posta} indicando nome e località: la richiesta è gratuita. Per toglierli anche dalla mappa vanno modificati su OpenStreetMap.</p>
  <h2>I tuoi diritti</h2>
  <p>Puoi chiedere accesso, rettifica, cancellazione, limitazione e portabilità dei tuoi dati, e opporti al loro uso, scrivendo a ${posta}. Puoi anche presentare reclamo al ${fuori('https://www.garanteprivacy.it/', 'Garante per la protezione dei dati personali')}. L'app non prende decisioni automatizzate che ti riguardano.</p></div>`;
  $('#svuota').addEventListener('click', async e => {
    const b = e.currentTarget; if (!b.dataset.certo) { b.dataset.certo = 1; b.textContent = 'Conferma: cancella ricerche, preventivi e offerte'; return; }
    // il dominio è condiviso con le altre app: si toccano solo i dati di questa
    try { Object.keys(localStorage).filter(k => k.startsWith('vit.')).forEach(k => localStorage.removeItem(k)); } catch { /* memoria non disponibile */ }
    try { for (const n of await caches.keys()) if (n.startsWith('viaggio-in-tasca-')) await caches.delete(n); } catch { /* nessuna copia */ }
    location.hash = ''; location.reload();
  });
}

// ---------- navigazione
let primo = true, scorri = {};
function vai() {
  const h = location.hash.slice(1) || 'cerca', [n, x] = h.split('-');
  ({ cerca: vistaCerca, salvati: vistaSalvati, info: vistaInfo, privacy: vistaPrivacy, luogo: () => vistaLuogo(+x), preventivo: () => vistaPreventivo(x) }[n] ?? vistaCerca)();
  const sez = n === 'luogo' ? 'cerca' : n === 'preventivo' ? 'salvati' : n === 'privacy' ? 'info' : n;
  $$('[data-nav]').forEach(a => a.dataset.nav === sez ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (!primo) { scrollTo(0, n === 'cerca' ? scorri.cerca ?? 0 : 0); vista.focus({ preventScroll: true }); }
  primo = false;
}
addEventListener('scroll', () => { if (/^(#cerca)?$/.test(location.hash) && $('#modulo')) scorri.cerca = scrollY; }, { passive: true });
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

const json = f => fetch(f, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
try {
  const [db, l, p, st] = await Promise.all(['data/luoghi.json', 'data/live.json', 'data/parametri.json', 'data/strade.json'].map(json));
  rete = M.creaRete(db, st); live = l; parametri = p; q = ricercaIniziale();
  try { await preparaPercorsi(); } catch { q = prepara({ ...q, origineNome: 'Milano', origineLoc: null, metaNome: '', metaLoc: null }); avvisa('Percorsi non disponibili: riparto da Milano'); }
  cerca();
  addEventListener('hashchange', vai); vai();
} catch (e) {
  console.error(e); vista.innerHTML = '<p class="nota">Non riesco a caricare i dati. Controlla la connessione e ricarica la pagina.</p>';
}
// chi torna sull'app dopo ore riceve i dati freschi
let ultimo = Date.now();
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || Date.now() - ultimo < 6 * 36e5 || !rete) return;
  try { live = await json('data/live.json'); ultimo = Date.now(); cerca(); if ($('#risultati')) mostraRisultati(); } catch { /* si continua con i dati che ci sono */ }
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
