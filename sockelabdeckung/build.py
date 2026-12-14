# Sockelabdeckung Variante C, zweiteilig mit unsichtbarer Teilung entlang der Wabenstege
import numpy as np, math, trimesh, manifold3d as m3, pickle, shapely
from shapely.geometry import box, Polygon, MultiPoint, LineString
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
from shapely.strtree import STRtree

NW, NH, WOOD_H = 275.0, 66.0, 70.0
GAP_W, T_WOOD, CL, FL, PT = 15.0, 13.0, 0.3, 4.0, 2.5
TOP = WOOD_H + NH; WX = NW - GAP_W
D = PT + T_WOOD
ARM_T, ARM_W, BARB = 1.6, 8.0, 0.9
WEB, SEAM_WEB = 1.4, 2.0
XS_T = 138.0                         # ungefähre Teilungsstelle

main = box(-FL, WOOD_H-FL, NW-CL, TOP-CL)
strip = box(WX-FL, 1.0, NW-CL, WOOD_H)
outline = unary_union([main, strip]).buffer(-2, join_style=1).buffer(2, join_style=1)
outline = unary_union([outline, box(NW-CL-3, 1, NW-CL, TOP-CL)])

# Waben erzeugen (Spalten merken)
def rad(x): return 2.2+6.3*min(max(x/NW,0),1)
def hexp(cx,cy,r): return Polygon([(cx+r*math.cos(math.pi/3*i), cy+r*math.sin(math.pi/3*i)) for i in range(6)])
cells=[]; x=-2; col=0; colx=[]
while x<NW+10:
    r=rad(x); R=r+WEB/math.sqrt(3); h=math.sqrt(3)*R
    yy=WOOD_H-20+(h/2 if col%2 else 0)
    while yy<TOP+10: cells.append([x,yy,r,col]); yy+=h
    colx.append(x)
    rn=rad(x+1.5*R); x+=0.75*(R+rn+WEB/math.sqrt(3)); col+=1
SC = int(np.argmin([abs(c-XS_T) for c in colx]))     # Spalte links der Naht
XS = colx[SC]
hp=lambda c: hexp(c[0],c[1],c[2])
polys=[hp(c) for c in cells]
for it in range(4):
    tree=STRtree(polys)
    for i,p in enumerate(polys):
        for j in tree.query(p.buffer(SEAM_WEB)):
            if j==i: continue
            seam = {cells[i][3],cells[j][3]}=={SC,SC+1}
            need = SEAM_WEB if seam else WEB*0.95
            if p.distance(polys[j])<need:
                cells[i][2]*=0.95; polys[i]=hp(cells[i]); p=polys[i]

# Rückseite: Wände, Rastarme
y0=WOOD_H+CL
bot_arms=[40,105,172,232]; left_arms=[WOOD_H+NH/2-ARM_W/2]; gap_arms=[WOOD_H/2-ARM_W/2]
def cut(lo,hi,holes):
    segs=[];cur=lo
    for h in sorted(holes): segs.append((cur,h-1.0)); cur=h+ARM_W+1.0
    segs.append((cur,hi)); return [s for s in segs if s[1]-s[0]>1]
walls=[]
for a,b in cut(CL,WX-CL,bot_arms): walls.append((box(a,y0,b,y0+2),D))
for a,b in cut(y0,TOP-CL,left_arms): walls.append((box(CL,a,CL+2,b),D))
for a,b in cut(1.0,WOOD_H+CL,gap_arms): walls.append((box(WX+CL,a,WX+CL+2,b),D))
walls.append((box(CL,TOP-CL-2,NW-CL,TOP-CL),PT+6))
walls.append((box(NW-CL-2,1.0,NW-CL,TOP-CL),PT+6))
arm_fp=[box(x,y0,x+ARM_T*0+ARM_W,y0+ARM_T) for x in bot_arms]+[box(CL,y,CL+ARM_T,y+ARM_W) for y in left_arms]+[box(WX+CL,y,WX+CL+ARM_T,y+ARM_W) for y in gap_arms]
solid_back=unary_union([w for w,_ in walls]+arm_fp)
region=outline.buffer(-6.5).difference(solid_back.buffer(1.4))

holes=[]; hole_col=[]
for c,p in zip(cells,polys):
    q=p.intersection(region)
    if q.is_empty: continue
    for g in (q.geoms if hasattr(q,'geoms') else [q]):
        if g.area>0.45*p.area and g.area>4 and g.buffer(-0.6).area>0: holes.append(g); hole_col.append(c[3])
plate2d=outline.difference(unary_union(holes))

# Naht: Mittellinie der Stege (Voronoi der Lochränder) im Wabenfeld
ylo=region.intersection(box(XS-20,0,XS+20,300)).bounds[1]-0.7
yhi=region.intersection(box(XS-20,0,XS+20,300)).bounds[3]+0.7
pts=[];side=[]
for g,c in zip(holes,hole_col):
    if abs(g.centroid.x-XS)>30: continue
    L=g.exterior; n=max(int(L.length/0.4),12)
    for k in range(n):
        p=L.interpolate(k/n,normalized=True); pts.append((p.x,p.y)); side.append(c<=SC)
vor=shapely.voronoi_polygons(MultiPoint(pts),extend_to=box(XS-60,ylo-20,XS+60,yhi+20),ordered=True)
left=shapely.union_all([v.buffer(0) for v,s in zip(vor.geoms,side) if s],grid_size=0.0005)
band=box(-100,ylo,400,yhi)
zig=left.intersection(band).intersection(box(XS-40,ylo,XS+40,yhi))
zig=unary_union([zig, box(-100,ylo,XS-40,yhi)]).buffer(0.01).buffer(-0.01)
# Nahtpunkte an Bandkanten -> senkrecht weiter durch den Rahmen
def xat(y):
    b=zig.boundary.intersection(LineString([(XS-40,y),(XS+40,y)]))
    xs=[g.x for g in getattr(b,'geoms',[b]) if hasattr(g,'x') and XS-39<g.x<XS+39]
    return max(xs)
xb, xt = xat(ylo+0.001), xat(yhi-0.001)
Lp_front=unary_union([zig, box(-100,-100,xb,ylo+0.001), box(-100,yhi-0.001,xt,300)]).buffer(0.001)
# Feder/Nut in unterer Wand und oberer Leiste (nur Rückseite)
tongues=[box(xb-0.01,y0+0.55,xb+3.5,y0+1.45), box(xt-0.01,TOP-CL-1.45,xt+3.5,TOP-CL-0.55)]
Lp_back=unary_union([box(-100,-100,xb,ylo+0.001)]+tongues+[box(-100,yhi-0.001,xt,300)] + [zig])
seamline=Lp_front.boundary.intersection(outline)
dmin=min(seamline.distance(h) for h in holes)
print('Naht bei x≈',round(XS,1),'unten',round(xb,1),'oben',round(xt,1),'min. Abstand Naht-Loch',round(dmin,2),'mm')

def cs(poly):
    ps=[]
    for g in (poly.geoms if hasattr(poly,'geoms') else [poly]):
        g=orient(g,1.0); ps.append(np.array(g.exterior.coords[:-1])); ps+=[np.array(i.coords[:-1]) for i in g.interiors]
    return m3.CrossSection(ps)
body=cs(plate2d).extrude(PT)
for w,z in walls: body+=cs(w).extrude(z-PT).translate([0,0,PT])
ZC=PT+T_WOOD+CL
prof=unary_union([box(-ARM_T,PT-0.01,0,ZC+3.2),Polygon([(0,ZC),(BARB,ZC),(BARB,ZC+0.7),(0,ZC+3.2)])])
def arm(mapping):
    me=cs(prof).extrude(ARM_W).to_mesh(); P=np.array(me.vert_properties)[:,:3]
    t=trimesh.Trimesh(np.array([mapping(*p) for p in P]),np.array(me.tri_verts))
    if t.volume<0: t.invert()
    return m3.Manifold(m3.Mesh(vert_properties=t.vertices.astype(np.float32),tri_verts=t.faces.astype(np.uint32)))
for x in bot_arms: body+=arm(lambda u,v,w:(x+w,y0-u,v))
for y in left_arms: body+=arm(lambda u,v,w:(CL-u,y+w,v))
for y in gap_arms: body+=arm(lambda u,v,w:(WX+CL-u,y+w,v))
# Verstärkung der Wände an der Naht (für Feder/Nut)
for blk,z in [(box(xb-10,y0,xb+10,y0+2.0),D),(box(xt-10,TOP-CL-2.0,xt+10,TOP-CL),PT+6)]:
    body+=cs(blk).extrude(z-PT).translate([0,0,PT])

def prism(poly,z0,z1): return cs(poly).extrude(z1-z0).translate([0,0,z0])
Lm=prism(Lp_front,-5,PT)+prism(Lp_back,PT,40)
Rc=prism(Lp_front.buffer(0.1,join_style=2),-5,PT)+prism(Lp_back.buffer(0.15,join_style=2),PT,40)
# vorne keine Fuge: Platte exakt an der Mittellinie geteilt (Spiel nur hinten an der Feder)
parts={'links':body^Lm,'rechts':body-Rc}
def tm(b): me=b.to_mesh(); return trimesh.Trimesh(np.array(me.vert_properties)[:,:3],np.array(me.tri_verts))
tm(body).export('gesamt_vorschau.stl')
out={}
for n,b in parts.items():
    m=tm(b); m.apply_transform(np.diag([-1.0,1,1,1])); m.fix_normals()   # spiegeln: Sichtseite liegt unten auf dem Bett
    print(n,'dicht',m.is_watertight,'Körper',len(m.split(only_watertight=False)),'Größe',(m.bounds[1]-m.bounds[0]).round(1).tolist(),'cm3',round(m.volume/1000,1))
    m.apply_translation(-m.bounds[0]); out[n]=m
    mm=m.copy(); mm.apply_translation([128-mm.bounds[:,0].mean(),128-mm.bounds[:,1].mean(),0]); mm.export(f'sockelabdeckung_{n}.stl')
L,R=out['links'].copy(),out['rechts'].copy(); L.apply_translation([0,R.bounds[1,1]+8,0])
both=trimesh.util.concatenate([L,R]); print('Platte',(both.bounds[1]-both.bounds[0]).round(1).tolist())
both.apply_translation([128-both.bounds[:,0].mean(),128-both.bounds[:,1].mean(),0]); both.export('sockelabdeckung_beide_teile_P1S.stl')
pickle.dump((outline,plate2d,walls,arm_fp,Lp_front),open('geo.pkl','wb'))
