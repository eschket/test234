# Getriebe 100:1 (1000 → 10 U/min)

3 Stufen Stirnräder (Modul 1, 25°): 12→60 · 12→60 · 12→48 = **100:1**.
Eingang unten, Ausgang oben (koaxial), beide **1/4"-Sechskant**. Gleitlager mitgedruckt.
Außenmaß ca. 107 × 117 × 45 mm (ohne Wellen).

## Druckteile (`out/*.stl`, liegen schon richtig, keine Stützen)
| Datei | Anzahl |
|---|---|
| gehaeuse.stl | 1 |
| deckel.stl | 1 |
| welle_A_eingang.stl | 1 |
| rad_B.stl, rad_C.stl | je 1 |
| welle_D_ausgang.stl | 1 |
| sicherungsring.stl | **2** |

Dazu: **4× Schraube M3 × 16–20** (selbstschneidend ins Gehäuse) und etwas Fett (z. B. Silikon- oder PTFE-Fett).

## Druckeinstellungen (Empfehlung)
- Material: **PETG** (besser als PLA bei 1000 U/min), alternativ PA/Nylon
- 0,2 mm Schicht, 0,4 mm Düse, 4 Wände, 40 % Füllung
- Zahnräder: „Elefantenfuß-Kompensation“ an lassen

## Zusammenbau
1. Welle A (rot) von innen durch den Boden stecken, unten Sicherungsring in die Nut klipsen.
2. Rad B (gelb) auf die dicke Achse, Rad C (grün) auf die Achse mit Absatz stecken.
3. Welle D (blau) einsetzen, Zähne fetten.
4. Deckel aufsetzen, 4 Schrauben, oben Sicherungsring auf Welle D.
5. Von Hand drehen → muss leicht laufen. Erst dann Motor/Akkuschrauber dran.

## Anpassen
Alle Maße stehen oben in `getriebe.py` (z. B. `FIT` = Lagerspiel, `BACKLASH` = Zahnspiel).
`pip install manifold3d trimesh numpy` → `python3 getriebe.py` erzeugt die STLs neu.
