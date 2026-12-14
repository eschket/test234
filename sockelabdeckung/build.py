import numpy as np, math, trimesh, manifold3d as m3
from shapely.geometry import box, Polygon, MultiPolygon
from shapely.ops import unary_union
from shapely import affinity

# ---- Maße (mm) ----
NW, NH, WOOD_H = 275.0, 66.0, 70.0      # Ausschnitt-Breite, -Höhe, Höhe Unterbrett
GAP_W = 15.0                            # Spalt rechts neben Unterbrett
T_WOOD = 13.0
CL = 0.3                                # Spiel
FL = 4.0                                # Überlappung aufs Holz
PT = 2.5                                # Frontplattenstärke
TOP = WOOD_H + NH                       # 136
WX = NW - GAP_W                         # 260: Ende Unterbrett

# Frontplatte (Umriss)
main = box(-FL, WOOD_H-FL, NW-CL, TOP-CL)
strip = box(WX-FL, 1.0, NW-CL, WOOD_H)
outline = unary_union([main, strip])
# linke Ecken runden
outline = outline.buffer(-2, join_style=1).buffer(2, join_style=1)
outline = unary_union([outline, box(NW-CL-3, 1, NW-CL, TOP-CL)])  # rechte Kante gerade

# Rückseitige Wände (x,y-Rechtecke) + Tiefe
D = PT + T_WOOD          # Wandende = Holzrückseite
walls = []  # (poly, zmax)
ARM_T, ARM_W, BARB = 1.6, 8.0, 0.9
arms = []   # (kind, pos)
bot_arms = [40, 105, 172, 232]; left_arms = [WOOD_H+NH/2-ARM_W/2]; gap_arms=[WOOD_H/2-ARM_W/2]
def cut(seg_lo, seg_hi, holes):
    segs=[]; cur=seg_lo
    for h in sorted(holes):
        segs.append((cur, h-1.0)); cur=h+ARM_W+1.0
    segs.append((cur, seg_hi)); return [s for s in segs if s[1]-s[0]>1]
y0=WOOD_H+CL
XS=140.0
for a,b in cut(CL, WX-CL, bot_arms): walls.append((box(a,y0,b,y0+2),D))
for a,b in cut(y0, TOP-CL, left_arms): walls.append((box(CL,a,CL+2,b),D))
for a,b in cut(1.0, WOOD_H+CL, gap_arms): walls.append((box(WX+CL,a,WX+CL+2,b),D))
walls.append((box(CL, TOP-CL-2, NW-CL, TOP-CL), PT+6))    # oben (Versteifung)
walls.append((box(NW-CL-2, 1.0, NW-CL, TOP-CL), PT+6))    # rechts am Kühlschrank

# Waben-Bereich
arm_fp=[]
for x in bot_arms: arm_fp.append(box(x,y0,x+ARM_W,y0+ARM_T))
for y in left_arms: arm_fp.append(box(CL,y,CL+ARM_T,y+ARM_W))
for y in gap_arms: arm_fp.append(box(WX+CL,y,WX+CL+ARM_T,y+ARM_W))
solid_back = unary_union([w for w,_ in walls]+arm_fp)
region = outline.buffer(-6.5).difference(solid_back.buffer(1.4)).difference(box(XS-7,-10,XS+8,200))

# Waben mit Verlauf (links klein -> rechts groß)
WEB=1.4
def rad(x):
    f=min(max((x-0)/NW,0),1); return 2.2+6.3*f
def hexp(cx,cy,r): return Polygon([(cx+r*math.cos(math.pi/3*i), cy+r*math.sin(math.pi/3*i)) for i in range(6)])
cells=[]; x=-2; col=0
while x<NW+10:
    r=rad(x); R=r+WEB/math.sqrt(3); h=math.sqrt(3)*R
    yy=WOOD_H-20+(h/2 if col%2 else 0)
    while yy<TOP+10: cells.append([x,yy,r]); yy+=h
    rn=rad(x+1.5*R); Rn=rn+WEB/math.sqrt(3)
    x+=0.75*(R+Rn); col+=1
# Mindeststeg sicherstellen
polys=[hexp(*c) for c in cells]
from shapely.strtree import STRtree
for it in range(3):
    tree=STRtree(polys)
    for i,p in enumerate(polys):
        for j in tree.query(p.buffer(WEB)):
            if j!=i and p.distance(polys[j])<WEB*0.95:
                cells[i][2]*=0.93; polys[i]=hexp(*cells[i])
holes=[]
for p in polys:
    q=p.intersection(region)
    if q.is_empty: continue
    for g in (q.geoms if hasattr(q,'geoms') else [q]):
        if g.area>0.45*p.area and g.area>4 and g.buffer(-0.6).area>0: holes.append(g)
holes=unary_union(holes)
plate2d = outline.difference(holes)

def cs(poly):
    from shapely.geometry.polygon import orient
    ps=[]
    for g in (poly.geoms if hasattr(poly,'geoms') else [poly]):
        g=orient(g,1.0)
        ps.append(np.array(g.exterior.coords[:-1]))
        ps+= [np.array(i.coords[:-1]) for i in g.interiors]
    return m3.CrossSection(ps)

body = cs(plate2d).extrude(PT)
for w,z in walls: body += cs(w).extrude(z-PT).translate([0,0,PT])

# Rastarme: Profil (u = Richtung Holz, v = z)
ZC = PT+T_WOOD+CL
prof = unary_union([box(-ARM_T,PT-0.01,0,ZC+3.2),
        Polygon([(0,ZC),(BARB,ZC),(BARB,ZC+0.7),(0,ZC+3.2)])])
def arm_mesh(mapping):
    v=[]; f=[]
    mm = cs(prof).extrude(ARM_W)  # coords (u,v,w)
    me = mm.to_mesh(); P=np.array(me.vert_properties)[:,:3]; F=np.array(me.tri_verts)
    Q=np.array([mapping(*p) for p in P])
    t=trimesh.Trimesh(Q,F,process=True)
    if t.volume<0: t.invert()
    return m3.Manifold(m3.Mesh(vert_properties=t.vertices.astype(np.float32), tri_verts=t.faces.astype(np.uint32)))
for x in bot_arms: body += arm_mesh(lambda u,v,w: (x+w, y0-u, v))
for y in left_arms: body += arm_mesh(lambda u,v,w: (CL-u, y+w, v))
for y in gap_arms: body += arm_mesh(lambda u,v,w: (WX+CL-u, y+w, v))


keys=[Polygon([(XS-0.01,yc-3),(XS+4,yc-4.5),(XS+4,yc+4.5),(XS-0.01,yc+3)]) for yc in (88,118)]
Lp=unary_union([box(-50,-50,XS,250)]+keys)
Lm=cs(Lp).extrude(60).translate([0,0,-5])
Rcut=cs(Lp.buffer(0.15,join_style=2)).extrude(60).translate([0,0,-5])
parts={'links':body^Lm,'rechts':body-Rcut}
def tomesh(b):
    me=b.to_mesh(); return trimesh.Trimesh(np.array(me.vert_properties)[:,:3], np.array(me.tri_verts))
import pickle
full=tomesh(body); full.export('gesamt_vorschau.stl')
for n,b in parts.items():
    mesh=tomesh(b)
    print(n,'watertight',mesh.is_watertight,'vol cm3',round(mesh.volume/1000,1),'size',(mesh.bounds[1]-mesh.bounds[0]).round(1).tolist(), 'bodies',len(mesh.split(only_watertight=False)))
    mesh.apply_translation([128-mesh.bounds[:,0].mean(),128-mesh.bounds[:,1].mean(),-mesh.bounds[0,2]])
    mesh.export(f'sockelabdeckung_{n}.stl')
pickle.dump((outline,plate2d,walls,arm_fp,Lp),open('geo.pkl','wb'))
