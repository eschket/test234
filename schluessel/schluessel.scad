// Burg-Wächter "Diamant" Vorhängeschloss-Schlüssel – Nachbau aus Fotos
// Alle Maße in mm. Aus Fotos mit Zollstock vermessen (~29 px/mm) -> Toleranz ca. ±0,2 mm.
// X = von der glatten Rückenkante Richtung Zahnseite, Y = vom Kopf Richtung Spitze.

/* ---- Parameter zum Anpassen ---- */
blade_t   = 2.0;   // Dicke des Schafts (mit Messschieber am Original prüfen!)
head_t    = 3.0;   // Dicke des Griffs (dicker = stabiler)
groove_d  = 0.5;   // Tiefe der Profilrillen (0 = keine Rillen)
cut_scale = 1.0;   // >1 = Zähne tiefer, <1 = flacher (Feintuning)
hole_d    = 6.0;   // Schlüsselring-Loch

// Profilrillen [von X, bis X] – geschätzt aus den Fotos, unsicher!
front_grooves = [[3.4, 4.3], [6.5, 8.3]];
back_grooves  = [[0.7, 1.3], [4.0, 4.7]];

/* ---- Gemessene Kontur des Schafts ---- */
blade_pts=[[0.0, 0.0], [0.0, 33.34], [3.45, 36.52], [4.83, 35.76], [7.24, 32.93], [6.03, 31.45],
 [7.79, 29.03], [7.34, 28.17], [7.86, 27.31], [6.21, 24.72], [7.76, 22.66], [6.9, 21.28],
 [8.34, 19.03], [8.97, 15.24], [9.38, 13.69], [9.38, 9.03], [11.72, 9.03], [11.72, 5.76],
 [11.21, 5.24], [9.59, 5.24], [9.59, 0.0]];

// Zahntiefe skalieren relativ zur ungeschnittenen Kante (X=9.38) im Zahnbereich (Y>15)
function sc(p) = (p[1] > 15 && p[1] < 34) ? [9.38 - (9.38 - p[0]) * cut_scale, p[1]] : p;
pts = [for (p = blade_pts) sc(p)];

head_x = [-4.9, 20.17]; head_y = [-20.9, 0]; hole_c = [1.03, -12.9];
$fn = 64;

module rrect(x0, x1, y0, y1, r) {
  hull() for (x = [x0 + r, x1 - r], y = [y0 + r, y1 - r]) translate([x, y]) circle(r);
}

module blade() {
  difference() {
    linear_extrude(blade_t) polygon(concat([[0, -0.5]], pts, [[9.59, -0.5]]));
    if (groove_d > 0) {
      for (g = front_grooves) translate([g[0], 0, blade_t - groove_d]) cube([g[1] - g[0], 40, 1]);
      for (g = back_grooves)  translate([g[0], 0, -1 + groove_d])      cube([g[1] - g[0], 40, 1]);
    }
  }
}

module head() {
  difference() {
    linear_extrude(head_t) rrect(head_x[0], head_x[1], head_y[0], head_y[1], 2);
    translate([hole_c[0], hole_c[1], -1]) cylinder(d = hole_d, h = head_t + 2);
    // Kleine Kennzeichnung oben
    translate([12, -11, head_t - 0.4]) linear_extrude(1)
      text("KELLER", size = 2.6, halign = "center", valign = "center");
  }
}

union() { head(); blade(); }
