// Testo dell'email per chiedere il prezzo vero a una struttura. Funzioni pure.
export const LINGUE = { it: 'Italiano', en: 'Inglese', de: 'Tedesco', fr: 'Francese', es: 'Spagnolo' };
export const linguaDi = p => ({ IT: 'it', DE: 'de', AT: 'de', FR: 'fr', ES: 'es' }[p] ?? 'en');
export const TRATTAMENTI = { q: 'Indifferente', n: 'Solo pernottamento', c: 'Con colazione', m: 'Mezza pensione', p: 'Pensione completa' };
const TRAT = {
  it: { n: 'solo pernottamento', c: 'pernottamento e colazione', m: 'mezza pensione', p: 'pensione completa' },
  en: { n: 'room only', c: 'bed and breakfast', m: 'half board', p: 'full board' },
  de: { n: 'nur Übernachtung', c: 'Übernachtung mit Frühstück', m: 'Halbpension', p: 'Vollpension' },
  fr: { n: 'nuit seule', c: 'nuit et petit-déjeuner', m: 'demi-pension', p: 'pension complète' },
  es: { n: 'solo alojamiento', c: 'alojamiento y desayuno', m: 'media pensión', p: 'pensión completa' },
};
const L = {
  it: { ogg: (a, b) => `Richiesta di preventivo, ${a} - ${b}`, ciao: 'Buongiorno,', chiedo: 'vorrei sapere se avete disponibilità e il prezzo totale per questo soggiorno:', arrivo: 'Arrivo', partenza: 'Partenza', notti: 'Notti', ospiti: 'Ospiti', adulti: n => `${n} ${n === 1 ? 'adulto' : 'adulti'}`, bambini: (n, e) => `${n} ${n === 1 ? 'bambino' : 'bambini'}${e ? ` (età: ${e})` : ''}`, camere: 'Camere', trat: 'Trattamento', note: 'Richieste', prego: 'Potreste indicarmi anche cosa è compreso, l\'imposta di soggiorno, l\'eventuale caparra e le condizioni di cancellazione?', fine: 'Grazie e buona giornata,' },
  en: { ogg: (a, b) => `Quote request, ${a} - ${b}`, ciao: 'Hello,', chiedo: 'could you please tell me if you have availability, and the total price, for this stay:', arrivo: 'Arrival', partenza: 'Departure', notti: 'Nights', ospiti: 'Guests', adulti: n => `${n} ${n === 1 ? 'adult' : 'adults'}`, bambini: (n, e) => `${n} ${n === 1 ? 'child' : 'children'}${e ? ` (age: ${e})` : ''}`, camere: 'Rooms', trat: 'Board', note: 'Requests', prego: 'Could you also tell me what is included, the tourist tax, any deposit and the cancellation terms?', fine: 'Thank you and kind regards,' },
  de: { ogg: (a, b) => `Preisanfrage, ${a} - ${b}`, ciao: 'Guten Tag,', chiedo: 'haben Sie für folgenden Aufenthalt noch etwas frei, und was kostet er insgesamt?', arrivo: 'Anreise', partenza: 'Abreise', notti: 'Nächte', ospiti: 'Gäste', adulti: n => `${n} ${n === 1 ? 'Erwachsener' : 'Erwachsene'}`, bambini: (n, e) => `${n} ${n === 1 ? 'Kind' : 'Kinder'}${e ? ` (Alter: ${e})` : ''}`, camere: 'Zimmer', trat: 'Verpflegung', note: 'Wünsche', prego: 'Könnten Sie mir bitte auch mitteilen, was im Preis enthalten ist, wie hoch die Kurtaxe ist, ob eine Anzahlung nötig ist und welche Stornobedingungen gelten?', fine: 'Vielen Dank und freundliche Grüße' },
  fr: { ogg: (a, b) => `Demande de prix, ${a} - ${b}`, ciao: 'Bonjour,', chiedo: 'auriez-vous de la disponibilité pour le séjour suivant, et à quel prix total ?', arrivo: 'Arrivée', partenza: 'Départ', notti: 'Nuits', ospiti: 'Personnes', adulti: n => `${n} ${n === 1 ? 'adulte' : 'adultes'}`, bambini: (n, e) => `${n} ${n === 1 ? 'enfant' : 'enfants'}${e ? ` (âge : ${e})` : ''}`, camere: 'Chambres', trat: 'Formule', note: 'Demandes', prego: 'Pourriez-vous aussi m\'indiquer ce qui est compris, la taxe de séjour, l\'acompte éventuel et les conditions d\'annulation ?', fine: 'Merci d\'avance et bonne journée,' },
  es: { ogg: (a, b) => `Solicitud de presupuesto, ${a} - ${b}`, ciao: 'Buenos días:', chiedo: '¿tienen disponibilidad para esta estancia y cuál sería el precio total?', arrivo: 'Llegada', partenza: 'Salida', notti: 'Noches', ospiti: 'Huéspedes', adulti: n => `${n} ${n === 1 ? 'adulto' : 'adultos'}`, bambini: (n, e) => `${n} ${n === 1 ? 'niño' : 'niños'}${e ? ` (edad: ${e})` : ''}`, camere: 'Habitaciones', trat: 'Régimen', note: 'Peticiones', prego: '¿Podrían indicarme también qué está incluido, la tasa turística, si piden un anticipo y las condiciones de cancelación?', fine: 'Gracias y un saludo,' },
};
export function scriviRichiesta(d) {                         // d: lingua, da, a, notti, adulti, bambini, eta, camere, trattamento, note, nome
  const t = L[d.lingua], g = (s, o) => new Intl.DateTimeFormat(d.lingua === 'en' ? 'en-GB' : d.lingua, { timeZone: 'UTC', ...o }).format(new Date(`${s}T12:00:00Z`));
  const lungo = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }, corto = { day: 'numeric', month: 'short', year: 'numeric' };
  const righe = [`${t.arrivo}: ${g(d.da, lungo)}`, `${t.partenza}: ${g(d.a, lungo)}`, `${t.notti}: ${d.notti}`,
    `${t.ospiti}: ${t.adulti(d.adulti)}${d.bambini ? `, ${t.bambini(d.bambini, d.eta?.trim())}` : ''}`, `${t.camere}: ${d.camere}`,
    ...(TRAT[d.lingua][d.trattamento] ? [`${t.trat}: ${TRAT[d.lingua][d.trattamento]}`] : []), ...(d.note?.trim() ? [`${t.note}: ${d.note.trim()}`] : [])];
  return { oggetto: t.ogg(g(d.da, corto), g(d.a, corto)), testo: `${t.ciao}\n\n${t.chiedo}\n\n${righe.join('\n')}\n\n${t.prego}\n\n${t.fine}\n${d.nome?.trim() ?? ''}`.trimEnd() };
}
export const emailValida = e => /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}$/.test(e);
export const mailto = (email, m) => `mailto:${encodeURIComponent(email).replace('%40', '@')}?subject=${encodeURIComponent(m.oggetto)}&body=${encodeURIComponent(m.testo.replace(/\n/g, '\r\n'))}`;
