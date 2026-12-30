import datetime as dt, pathlib, sys, unittest
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "scripts"))
import aggiorna_dati as a

OGGI = dt.date(2026, 12, 30)


def finto(sep):
    r = ["Estrazione del 2026-12-30", sep.join(["idImpianto", "descCarburante", "prezzo", "isSelf", "dtComu"])]
    for i in range(60):
        r += [sep.join([str(i), "Benzina", "1.800" if i % 2 else "1.900", "1", "29/12/2026 08:00:00"]),
              sep.join([str(i), "Benzina", "2.500", "0", "29/12/2026 08:00:00"]),      # servito: escluso
              sep.join([str(i), "Benzina", "1.100", "1", "01/06/2026 08:00:00"]),      # vecchio: escluso
              sep.join([str(i), "Gasolio", "2.100", "1", "29/12/2026 08:00:00"])]
    return "\n".join(r)


class T(unittest.TestCase):
    def test_carburanti(self):
        for sep in "|;":
            self.assertEqual(a.carburanti(finto(sep), OGGI), ({"benzina": 1.85, "diesel": 2.1}, "2026-12-30"))

    def test_pagina_errore(self):
        with self.assertRaises(ValueError):
            a.carburanti("<html>Errore</html>", OGGI)

    def test_cambi(self):
        c = "".join(f"<Cube currency='{v}' rate='1.5'/>" for v in ["CHF", "GBP", "CZK", "HUF", "PLN", "USD"])
        out, d = a.cambi(f"<x xmlns='urn:e'><Cube><Cube time='2026-12-29'>{c}</Cube></Cube></x>")
        self.assertEqual((d, len(out)), ("2026-12-29", 5))


unittest.main()
