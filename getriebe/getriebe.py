"""
Untersetzungsgetriebe 100:1 (1000 U/min -> 10 U/min)

3 Stufen: 12->60 (5:1), 12->60 (5:1), 12->48 (4:1)  =>  5 * 5 * 4 = 100
Eingang unten, Ausgang oben, koaxial. 1/4"-Sechskant an beiden Enden.
Gleitlager direkt mitgedruckt:
  - Eingang A / Ausgang D: Zapfen laufen in Bohrungen von Gehaeuse bzw. Deckel
  - Zwischenraeder B / C: drehen auf Achsen, die fest am Gehaeuse gedruckt sind

Alle Teile sind ohne Stuetzmaterial druckbar (STL liegen schon richtig herum).

Aufruf:  python3 getriebe.py      -> STL-Dateien in ./out
"""
import math
import os
import numpy as np
from manifold3d import Manifold, CrossSection

# ---------------- Parameter ----------------
MOD = 1.0            # Modul (Zahngroesse) in mm
PA = 25.0            # Eingriffswinkel; 25 Grad -> 12 Zaehne ohne Unterschnitt
BACKLASH = 0.20      # Flankenspiel pro Zahnrad [mm]
FACE = 8.0           # Zahnbreite
GAP = 1.0            # Abstand zwischen den Zahnrad-Ebenen
FIT = 0.40           # Lagerspiel: Bohrung = Zapfen + FIT
HEX_AF = 6.30        # Sechskant-Schluesselweite (1/4" = 6.35)
HEX_LEN = 15.0       # Laenge Sechskant
J_IO = 9.0           # Lagerzapfen Ein-/Ausgang
AX_B = 6.0           # Achse Zwischenrad B (Ritzel-Wandstaerke!)
AX_C_LOW = 8.0       # Achse C unten
AX_C = 6.0           # Achse C oben (Lagerflaeche)
WALL = 3.0
FLOOR = 4.0
LID = 4.0
CLEAR = 1.5          # Abstand Zahnkopf -> Gehaeusewand
POCKET = 3.0         # Tiefe der Achsaufnahmen im Deckel
SEG = 96

Z_P, Z_G1, Z_G2, Z_G3 = 12, 60, 60, 48
RATIO = (Z_G1 / Z_P) * (Z_G2 / Z_P) * (Z_G3 / Z_P)
a1 = MOD * (Z_P + Z_G1) / 2   # A-B
a2 = MOD * (Z_P + Z_G2) / 2   # B-C
a3 = MOD * (Z_P + Z_G3) / 2   # C-D

# Wellenpositionen (A = Eingang, D = Ausgang, koaxial)
A = np.array([0.0, 0.0])
D = A
C = np.array([a3, 0.0])
bx = (a1**2 - a2**2 + a3**2) / (2 * a3)
B = np.array([bx, -math.sqrt(a1**2 - bx**2)])
CEN = (A + B + C) / 3

# Hoehen (z, Boden-Unterseite = 0)
BOSS_A = 12.0                     # Lagerbock Eingang (innen) bis hier
L1 = BOSS_A + 0.5                 # Ebene 1: A-Ritzel + B-Rad
L2 = L1 + FACE + GAP              # Ebene 2: B-Ritzel + C-Rad
L3 = L2 + FACE + GAP              # Ebene 3: C-Ritzel + D-Rad
HUB_TOP = L3 + FACE + 1.5         # Anlaufbund Abtriebsrad
WALL_TOP = HUB_TOP + 0.5          # Gehaeuse-Oberkante = Deckel-Unterseite
LID_TOP = WALL_TOP + LID
BOSS_D = 10.0                     # Lagerbock Ausgang (aussen auf Deckel)
GROOVE_W = 1.6
CLIP_T = 1.4


# ---------------- Grundformen ----------------
def inv(a):
    return math.tan(a) - a


def gear_cs(z, m=MOD, pa_deg=PA, backlash=BACKLASH, n=10):
    """Evolventen-Stirnrad als 2D-Querschnitt."""
    pa = math.radians(pa_deg)
    r = m * z / 2
    rb = r * math.cos(pa)
    ra = r + m
    rf = r - 1.25 * m
    half = (math.pi * m / 2 - backlash) / (2 * r)

    def th(rr):
        rr = max(rr, rb)
        return half + inv(pa) - inv(math.acos(rb / rr))

    radii = ([rf] if rf < rb else []) + list(np.linspace(max(rb, rf), ra, n))
    pts = []
    pitch = 2 * math.pi / z
    for k in range(z):
        c = k * pitch
        seq = [(rr, c - th(rr)) for rr in radii]
        seq += [(ra, a) for a in np.linspace(c - th(ra), c + th(ra), 4)[1:-1]]
        seq += [(rr, c + th(rr)) for rr in reversed(radii)]
        seq += [(rf, a) for a in np.linspace(c + th(rf), c + pitch - th(rf), 5)[1:-1]]
        pts += [(rr * math.cos(a), rr * math.sin(a)) for rr, a in seq]
    return CrossSection([pts])


def gear(z, h, rot=0.0):
    return gear_cs(z).rotate(math.degrees(rot)).extrude(h)


def ang(p, q):
    return math.atan2(q[1] - p[1], q[0] - p[0])


def phase(driver, driven, z_driven):
    """Drehlage, damit die Zaehne ineinandergreifen."""
    phi = ang(driver, driven)
    return phi, phi + math.pi + math.pi / z_driven


def cyl(d, h, z0=0.0, xy=(0, 0), seg=SEG):
    return Manifold.cylinder(h, d / 2, d / 2, seg).translate([xy[0], xy[1], z0])


def hex_prism(af, h, z0=0.0):
    return CrossSection.circle(af / math.sqrt(3), 6).extrude(h).translate([0, 0, z0])


def groove(d, z0, depth=1.0):
    return cyl(d + 2, GROOVE_W, z0) - cyl(d - 2 * depth, GROOVE_W, z0)


def chamfer_bore(d, z0, up=True, c=0.6):
    """Kleine Fase an Bohrungen (leichteres Einfuehren)."""
    r = d / 2
    if up:
        return Manifold.cylinder(c, r, r + c, SEG).translate([0, 0, z0 - c])
    return Manifold.cylinder(c, r + c, r, SEG).translate([0, 0, z0])


# ---------------- Bewegte Teile ----------------
def part_A():
    """Eingangswelle: Sechskant unten, Lagerzapfen, Ritzel 12 Z."""
    z0 = -3.5
    m = hex_prism(HEX_AF, HEX_LEN + 0.01, z0 - HEX_LEN)
    m += cyl(J_IO, L1 - z0, z0)
    m -= groove(J_IO, -2.0)
    m += gear(Z_P, FACE, phase(A, B, Z_G1)[0]).translate([0, 0, L1])
    return m


def part_B():
    """Zwischenrad 1: 60 Z (Ebene 1) + Ritzel 12 Z (Ebene 2), dreht auf Achse B."""
    m = gear(Z_G1, FACE, phase(A, B, Z_G1)[1]).translate([0, 0, L1])
    m += gear(Z_P, FACE + GAP, phase(B, C, Z_G2)[0]).translate([0, 0, L1 + FACE])
    m -= cyl(AX_B + FIT, 40, L1 - 1)
    m -= chamfer_bore(AX_B + FIT, L1, up=False)
    return m.translate([B[0], B[1], 0])


def part_C():
    """Zwischenrad 2: 60 Z (Ebene 2) + Ritzel 12 Z (Ebene 3), dreht auf Achse C."""
    m = gear(Z_G2, FACE, phase(B, C, Z_G2)[1]).translate([0, 0, L2])
    m += gear(Z_P, FACE + GAP, phase(C, D, Z_G3)[0]).translate([0, 0, L2 + FACE])
    m -= cyl(AX_C + FIT, 40, L2 - 1)
    m -= chamfer_bore(AX_C + FIT, L2, up=False)
    return m.translate([C[0], C[1], 0])


def part_D():
    """Ausgangswelle: 48 Z (Ebene 3), Anlaufbund, Lagerzapfen, Sechskant oben."""
    m = gear(Z_G3, FACE, phase(C, D, Z_G3)[1]).translate([0, 0, L3])
    m += cyl(14, HUB_TOP - (L3 + FACE), L3 + FACE)
    j_top = LID_TOP + BOSS_D + 3.0
    m += cyl(J_IO, j_top - HUB_TOP, HUB_TOP)
    m -= groove(J_IO, LID_TOP + BOSS_D + 0.1)
    m += hex_prism(HEX_AF, HEX_LEN, j_top - 0.01)
    return m


def part_clip():
    """Sicherungsring, 2x drucken. Wird in die Nut von A und D geklipst."""
    d_in = J_IO - 2.0 + 0.2
    ring = cyl(d_in + 6, CLIP_T) - cyl(d_in, CLIP_T)
    slot = Manifold.cube([d_in * 0.8, 10, 4]).translate([-d_in * 0.4, 0, -1])
    return ring - slot


# ---------------- Gehaeuse ----------------
def outline(offset):
    circles = [(B, MOD * Z_G1 / 2 + MOD), (C, MOD * Z_G2 / 2 + MOD), (D, MOD * Z_G3 / 2 + MOD)]
    return CrossSection.batch_hull(
        [CrossSection.circle(r + offset, SEG).translate([p[0], p[1]]) for p, r in circles]
    )


def screw_positions():
    pts = []
    for p, r, a in [(B, 31, -100), (C, 31, -20), (C, 31, 70), (D, 25, 160)]:
        a = math.radians(a)
        rr = r + CLEAR + WALL + 3.5
        pts.append((p[0] + rr * math.cos(a), p[1] + rr * math.sin(a)))
    return pts


def tab_cs(x, y):
    return CrossSection.hull(
        CrossSection.circle(4.5, 40).translate([x, y])
        + CrossSection.circle(4.5, 40).translate([x - 0.35 * (x - CEN[0]), y - 0.35 * (y - CEN[1])])
    )


def part_base():
    cav = outline(CLEAR).extrude(WALL_TOP).translate([0, 0, FLOOR])
    m = outline(CLEAR + WALL).extrude(WALL_TOP) - cav
    for x, y in screw_positions():
        m += tab_cs(x, y).extrude(WALL_TOP) - cav
        m -= cyl(2.6, WALL_TOP, 4.0, (x, y), 32)              # M3 selbstschneidend
    # Lagerbock Eingang A
    m += cyl(J_IO + 10, BOSS_A - FLOOR + 0.01, FLOOR - 0.01)
    m -= cyl(J_IO + FIT, BOSS_A + 2, -1)
    m -= chamfer_bore(J_IO + FIT, 0, up=False)
    # Achse B: Sockel + Achse
    top = WALL_TOP + POCKET - 0.5
    m += cyl(15, L1 - 0.5 - FLOOR + 0.01, FLOOR - 0.01, B)
    m += cyl(AX_B, top - (L1 - 0.5), L1 - 0.5, B)
    # Achse C: unten dick, ab Ebene 2 duenner (Absatz = Auflage fuer Rad C)
    m += cyl(AX_C_LOW, L2 - 0.5 - FLOOR + 0.01, FLOOR - 0.01, C)
    m += cyl(AX_C, top - (L2 - 0.5), L2 - 0.5, C)
    return m


def part_lid():
    m = outline(CLEAR + WALL).extrude(LID).translate([0, 0, WALL_TOP])
    for x, y in screw_positions():
        m += tab_cs(x, y).extrude(LID).translate([0, 0, WALL_TOP])
        m -= cyl(3.4, LID + 2, WALL_TOP - 1, (x, y), 32)
    m += cyl(J_IO + 10, BOSS_D, LID_TOP - 0.01)
    m -= cyl(J_IO + FIT, LID + BOSS_D + 2, WALL_TOP - 1)
    for p, d in ((B, AX_B), (C, AX_C)):
        m -= cyl(d + 0.3, POCKET, WALL_TOP - 0.01, p)
    return m


# ---------------- Zusammenbau / Export ----------------
def build():
    return {
        "gehaeuse": part_base(),
        "deckel": part_lid(),
        "welle_A_eingang": part_A(),
        "rad_B": part_B(),
        "rad_C": part_C(),
        "welle_D_ausgang": part_D(),
    }


# Druckausrichtung: Teil umdrehen?
PRINT_FLIP = {
    "welle_A_eingang": True,  # Ritzel aufs Bett
}


def to_trimesh(m):
    import trimesh
    mesh = m.to_mesh()
    v = np.asarray(mesh.vert_properties)[:, :3]
    f = np.asarray(mesh.tri_verts)
    return trimesh.Trimesh(vertices=v, faces=f, process=False)


def for_print(name, m):
    if PRINT_FLIP.get(name):
        m = m.rotate([180, 0, 0])
    (x0, y0, z0), (x1, y1, _) = np.array(m.bounding_box()).reshape(2, 3)
    return m.translate([-(x0 + x1) / 2, -(y0 + y1) / 2, -z0])


def check(parts):
    names = list(parts)
    ok = True
    for i in range(len(names)):
        for j in range(i + 1, len(names)):
            v = (parts[names[i]] ^ parts[names[j]]).volume()
            if v > 0.01:
                ok = False
                print(f"KOLLISION {names[i]} <-> {names[j]}: {v:.2f} mm3")
    return ok


if __name__ == "__main__":
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
    os.makedirs(out, exist_ok=True)
    parts = build()
    print("Kollisionsfrei:", check(parts))
    print(f"Uebersetzung {RATIO:.0f}:1  ->  1000 U/min rein = {1000/RATIO:.1f} U/min raus")
    parts_print = dict(parts, sicherungsring=part_clip())
    for n, m in parts_print.items():
        pm = for_print(n, m)
        to_trimesh(pm).export(os.path.join(out, f"{n}.stl"))
        bb = np.array(pm.bounding_box()).reshape(2, 3)
        print(f"{n:18s} {m.volume()/1000:5.1f} cm3   {np.round(bb[1]-bb[0],1)} mm")
