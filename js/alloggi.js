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
