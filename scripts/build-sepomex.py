"""Genera data/sepomex/{dos dígitos}.json desde el catálogo oficial de SEPOMEX.

Fuente: exportación de Correos de México, empaquetada como CSV separado por "|" en
https://github.com/IcaliaLabs/sepomex (lib/sepomex_db.csv). Uso:
  python3 scripts/build-sepomex.py ruta/a/sepomex_db.csv
"""
import csv, json, os, sys
from collections import defaultdict

src = sys.argv[1]
out = os.path.join(os.path.dirname(__file__), "..", "data", "sepomex")
os.makedirs(out, exist_ok=True)
by_prefix = defaultdict(dict)
with open(src, encoding="utf-8") as f:
    for row in csv.reader(f, delimiter="|"):
        if len(row) < 6 or not row[0].isdigit() or len(row[0]) != 5:
            continue
        cp, name, kind, mun, state, city = (x.strip() for x in row[:6])
        e = by_prefix[cp[:2]].setdefault(cp, {"m": mun, "e": state, "c": city, "s": []})
        if not any(s[0] == name for s in e["s"]):
            e["s"].append([name, kind])
total = 0
for p, cps in by_prefix.items():
    for e in cps.values():
        e["s"].sort(key=lambda s: s[0])
        total += len(e["s"])
    with open(os.path.join(out, f"{p}.json"), "w", encoding="utf-8") as f:
        json.dump(cps, f, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
print(f"{len(by_prefix)} archivos, {sum(len(c) for c in by_prefix.values())} códigos postales, {total} colonias")
