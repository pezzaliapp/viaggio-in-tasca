# Viaggio in Tasca

Aiuta a costruire da sé il preventivo di un viaggio in Italia, isole ed Europa, di vacanza o di lavoro. L'app calcola il carburante, trova gli alloggi per tipo e categoria, prepara l'email per chiedere il prezzo e porta ai siti giusti per le altre voci. Il preventivo è completo quando si inseriscono i prezzi trovati: l'app non li conosce e non li inventa.

**App:** https://alessandropezzali.it/viaggio-in-tasca/

## Regola del progetto

Ogni cifra ha una fonte pubblica o l'ha scritta chi usa l'app. Se la fonte non c'è, la voce resta "da verificare" e non entra nel totale. I test falliscono se una voce non rispetta la regola.

## Fonti

| Dato | Fonte | Licenza o natura | Aggiornamento |
|---|---|---|---|
| Carburanti, media nazionale | [MIMIT](https://www.mimit.gov.it/it/open-data/elenco-dataset/carburanti-prezzi-praticati-e-anagrafica-degli-impianti) | IODL 2.0 | ogni mattina |
| Cambi | [BCE](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html) | dati pubblici | ogni mattina |
| Consumo dell'auto | [COM(2024) 122](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:52024DC0122) | media reale misurata | a mano |
| Limiti fiscali delle trasferte | TUIR, artt. 51 e 95 | legge | a mano, ogni gennaio |
| Chilometri e tempi di guida | © OpenStreetMap contributors, via [OSRM](https://project-osrm.org/) | ODbL | quando cambiano le mete |
| Stazioni | [trainline-eu/stations](https://github.com/trainline-eu/stations) | ODbL | controllo a mano |
| Aeroporti | [OurAirports](https://ourairports.com/data/) | pubblico dominio | controllo a mano |
| Elenco delle località | [GeoNames](https://www.geonames.org/) | CC BY 4.0 | a mano |
| Borghi non in elenco | [Nominatim](https://nominatim.org/), OpenStreetMap | ODbL | alla ricerca, su richiesta |
| Alloggi, categorie e contatti | OpenStreetMap, estratti [Geofabrik](https://download.geofabrik.de/) e ricerca dal vivo con [Overpass](https://overpass-api.de/) | ODbL | ogni mese e a ogni apertura di una meta |
| Strutture o stelle mancanti sulla mappa | `data/aggiunte.json`, con la fonte di ognuna | siti pubblici | a mano |
| Meteo | [Open-Meteo](https://open-meteo.com/) | CC BY 4.0, uso non commerciale | alla ricerca |

**Senza prezzo, da verificare:** alloggi (si chiede alla struttura), pasti, voli, treni, traghetti, skipass, pedaggi, collegamenti con gli aeroporti.

**Scelte redazionali, non dati:** elenco delle mete, interessi, frasi di presentazione, regole di selezione.

## Costi

Zero: niente chiavi, abbonamenti o server. GitHub Pages e Actions sono gratuiti per i repository pubblici. Open-Meteo, OSRM e Nominatim sono gratuiti per uso non commerciale: con pubblicità o vendite andrebbero riconsiderati.

## Prima attivazione

*Settings* > *Pages* > *Source*: **GitHub Actions**. Poi *Actions* > *Aggiorna i dati e pubblica* > *Run workflow*. Non aggiungere un file `CNAME`: il dominio appartiene già a `pezzaliapp.github.io`.

## Sviluppo

```sh
python3 -m http.server   # avvia in locale
npm test                 # prove
npm run costruisci       # dopo aver cambiato sorgenti/
npm i && node scripts/genera_localita.mjs stations.csv   # rigenera l'elenco delle località
```

Dopo aver aggiunto una meta il workflow *Scarica le distanze stradali* parte da solo e ripubblica il sito.
