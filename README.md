# Viaggio in Tasca

Dà a chiunque preventivi di viaggio già pronti per Italia, isole ed Europa, di vacanza o di lavoro. Si indicano partenza, date e budget; l'app propone le mete, le soluzioni complete e i collegamenti per prenotare da sé, senza agenzia.

**App:** https://alessandropezzali.it/viaggio-in-tasca/

## Costi

Zero: niente chiavi, abbonamenti o server. Gira su GitHub Pages e GitHub Actions, gratuiti per i repository pubblici.

## Prima attivazione

*Settings* > *Pages* > *Build and deployment* > *Source*: **GitHub Actions**. Poi *Actions* > *Aggiorna i dati e pubblica* > *Run workflow*.

Non aggiungere un file `CNAME`: il dominio appartiene già a `pezzaliapp.github.io`.

## Cosa si aggiorna da solo

| Dato | Fonte | Quando |
|---|---|---|
| Carburanti, media italiana | MIMIT, IODL 2.0 | ogni mattina |
| Cambi | Banca centrale europea | ogni mattina |
| Meteo | Open-Meteo, CC BY 4.0, uso non commerciale | alla ricerca |
| Weekend, festività, ponti | calcolo interno | sempre |

Se una fonte non risponde resta l'ultimo dato valido, con la sua data.

**Non** si aggiornano da soli i prezzi medi di alloggi, pasti, treni, voli, traghetti e pedaggi: sono stime, modificabili in `sorgenti/` e `js/motore.js`. I limiti fiscali sono in `data/parametri.json` e vanno ricontrollati ogni anno.

## Sviluppo

```sh
python3 -m http.server     # avvia in locale
npm test                   # prove del motore
npm i && npm run costruisci   # dopo aver cambiato i file in sorgenti/
```

Per aggiungere una meta basta una riga in `sorgenti/luoghi.txt`, poi `npm run costruisci`.
