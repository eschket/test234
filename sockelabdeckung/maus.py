# Freche Maus zum Einklipsen in eine Wabe der Sockelabdeckung
import numpy as np, math, trimesh, manifold3d as m3, pickle
from shapely.geometry import Point, Polygon, LineString, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
from shapely import affinity

K=1.15            # Größenfaktor der Figur
LH=0.2            # Schichthöhe der Treppenstufen

def cs(poly):
    ps=[]
    for g in (poly.geoms if hasattr(poly,'geoms') else [poly]):
        if g.is_empty or g.area<1e-4: continue
        g=orient(g,1.0); ps.append(np.array(g.exterior.coords[:-1])); ps+=[np.array(i.coords[:-1]) for i in g.interiors]
    return m3.CrossSection(ps)
def ell(cx,cy,rx,ry): return affinity.scale(Point(cx,cy).buffer(1,resolution=48),rx,ry)
def cap(p,q,w): return LineString([p,q]).buffer(w/2,resolution=24)
def S(g): return affinity.scale(g,K,K,origin=(0,0))

def pillow(poly,z0,H,rr):
    """gerundete 'Kissen'-Form, als 0,2-mm-Stufen (druckt ohne Stütze)"""
    out=[]; n=int(round(H/LH)); rr=min(rr,H)
    for k in range(n):
        t=(k+1)*LH
        ins = 0 if t<=H-rr else rr-math.sqrt(max(rr*rr-(t-(H-rr))**2,0))
        sh=poly.buffer(-ins,resolution=24)
        if sh.is_empty or sh.area<0.3: break
        out.append(cs(sh).extrude(LH).translate([0,0,z0+k*LH]))
    return out

# ---------- Formen (Ursprung = Mitte der Wabe/Clip) ----------
head = S(ell(0,2,12,11))
earL, earR = S(Point(-12,13).buffer(8,resolution=48)), S(Point(12,13).buffer(8,resolution=48))
innL, innR = S(Point(-12.6,13.6).buffer(5.2,resolution=48)), S(Point(12.6,13.6).buffer(5.2,resolution=48))
body = S(ell(0,-15,12.5,8.5))
armL, armR = S(cap((-8,-15),(-18,-23),5.2)), S(cap((8,-15),(19,-19),5.2))
pawL = S(ell(-20,-25,5.2,4.4))
fingL = [S(Point(x,y).buffer(1.9,resolution=24)) for x,y in [(-23.6,-29),(-20.2,-30),(-16.8,-29)]]
fist = S(box(16.5,-23.5,25.5,-16.5).buffer(1.5,resolution=16).buffer(-0.01))
mid  = S(cap((21,-17),(21,-6.5),3.4))
knuc = [S(Point(x,-16.2).buffer(1.6,resolution=24)) for x in (17.9,24.1)]
thumb= S(cap((17,-21.5),(22.5,-22.5),2.6))
snout= S(ell(0,-3.2,6.2,4.6))
nose = S(Point(0,-0.6).buffer(1.9,resolution=32))
teeth= [S(box(-1.9,-9.6,-0.15,-6.8)), S(box(0.15,-9.6,1.9,-6.8))]
whisk= []
for sgn in (-1,1):
    for a,b in [((6,-2.2),(20,0.5)),((6.2,-3.6),(20.5,-4.2)),((5.8,-5),(19,-8.5))]:
        whisk.append(S(cap((sgn*a[0],a[1]),(sgn*b[0],b[1]),1.1)))

parts=[]
parts+=pillow(unary_union([earL,earR]),0,3.6,2.0)
parts+=pillow(unary_union([body,armL,armR]),0,4.2,2.5)
parts+=pillow(pawL,0,4.8,2.5); [parts.extend(pillow(f,0,4.4,1.8)) for f in fingL]
parts+=pillow(fist,0,4.8,2.4); parts+=pillow(mid,0,4.8,1.6); [parts.extend(pillow(k,0,5.4,1.5)) for k in knuc]
parts+=pillow(thumb,0,6.0,1.3)
parts+=pillow(head,0,7.4,5.5)
parts+=pillow(snout,0,8.6,3.0)
parts+=pillow(nose,0,10.0,1.8)
for t in teeth: parts+=pillow(t,0,6.4,0.6)
for w in whisk: parts.append(cs(w.difference(head.buffer(-1.5))).extrude(1.4))
fig=m3.Manifold.batch_boolean(parts,m3.OpType.Add)

def cut(poly,z0): return cs(poly).extrude(30).translate([0,0,z0])
# Innenohren vertieft
for inn in (innL,innR): fig-=cut(inn,2.6)
# linkes Auge offen (Vertiefung + Pupille), rechtes Auge zwinkert
fig-=cut(S(ell(-4.6,5.2,2.1,2.7)),5.6)
fig+=cs(S(Point(-4.2,4.6).buffer(0.9,resolution=24))).extrude(6.9-0.01)
wink=S(LineString([(2.4,5.6),(4.6,4.4),(6.8,5.6)]).buffer(0.55,resolution=12))
fig-=cut(wink,6.4)
# Augenbrauen frech schräg
fig-=cut(S(cap((-7.2,9.6),(-2.4,8.4),1.0)),6.4)
fig-=cut(S(cap((2.4,9.0),(7.0,10.2),1.0)),6.4)
# schiefes Grinsen
fig-=cut(S(LineString([(-4.6,-8.4),(-2.2,-7.6)]).buffer(0.5,resolution=12)),5.0)
# Fingernagel
fig-=cut(S(cap((20.2,-8.3),(21.8,-8.3),0.9)),4.2)

# Tasche für den Clip-Stift auf der Rückseite (Öffnung am Druckbett)
o,plate,*_=pickle.load(open('geo.pkl','rb'))
from shapely.geometry import Polygon as P
hole=min((P(i) for i in plate.interiors), key=lambda p:p.centroid.distance(Point(125.8,90.8)))
hx,hy=hole.centroid.x,hole.centroid.y; hb=hole.bounds
HOLE_H=hb[3]-hb[1]                                # lichte Höhe (Schlüsselweite) der Wabe
print('Wabe',round(hx,1),round(hy,1),'Schlüsselweite',round(HOLE_H,2),'Eckmaß',round(hb[2]-hb[0],2))
PIN_T=4.0; HEAD_D=4.0; HEAD_H=HOLE_H-0.3
fig-=cs(box(-PIN_T/2-0.08,-HEAD_H/2-0.08,PIN_T/2+0.08,HEAD_H/2+0.08)).extrude(HEAD_D+1.2).translate([0,0,-1])

def tm(b): me=b.to_mesh(); return trimesh.Trimesh(np.array(me.vert_properties)[:,:3],np.array(me.tri_verts))
mouse=tm(fig); print('Maus dicht',mouse.is_watertight,'Teile',len(mouse.split(only_watertight=False)),'Größe',(mouse.bounds[1]-mouse.bounds[0]).round(1).tolist())

# ---------- Clip-Stift (flach gedruckt) ----------
# Achse = x: Kopf (in Maus) x<0, Plattendurchgang 0..2.5, Spreizflügel bis Spitze
PT=2.5; a=HOLE_H/2; L_TIP=14.0; WT=1.0
core=box(-HEAD_D,-1.3,L_TIP,1.3)
headp=box(-HEAD_D,-HEAD_H/2,0,HEAD_H/2)
collar=box(0,-(a-0.15),2.0,(a-0.15))
tip=Polygon([(L_TIP-2.5,-1.3),(L_TIP+1.2,0),(L_TIP-2.5,1.3)])
wings=[]
for s in (1,-1):
    root=(L_TIP-1.0,s*1.0); end=(PT+0.15,s*(a+0.5))
    w=LineString([root,end]).buffer(WT/2,cap_style=2)
    foot=Polygon([(PT+0.15,s*(a+0.0)),(PT+0.15,s*(a+1.2)),(PT+1.3,s*(a+1.2)),(PT+1.3,s*(a+0.0))])
    wings.append(w.union(foot))
pin2d=unary_union([core,headp,collar,tip]+wings)
print('Stift-Profil: Ringe/Löcher',len(pin2d.interiors),'(0 = Flügel frei)')
pin=tm(cs(pin2d).extrude(PIN_T)); print('Stift dicht',pin.is_watertight,'Größe',(pin.bounds[1]-pin.bounds[0]).round(1).tolist())
m=mouse.copy(); m.apply_translation([128-m.bounds[:,0].mean(),128-m.bounds[:,1].mean(),0]); m.export('maus.stl')
p1=pin.copy(); p2=pin.copy(); p2.apply_translation([0,16,0])
pp=trimesh.util.concatenate([p1,p2]); pp.apply_translation([128-pp.bounds[:,0].mean(),128-pp.bounds[:,1].mean(),0]); pp.export('maus_clipstift_2x.stl')
# gemeinsame Druckplatte
m2=mouse.copy(); m2.apply_translation(-m2.bounds[0]); q=pp.copy(); q.apply_translation(-q.bounds[0]+[m2.bounds[1,0]+8,0,0])
allp=trimesh.util.concatenate([m2,q]); allp.apply_translation([128-allp.bounds[:,0].mean(),128-allp.bounds[:,1].mean(),0]); allp.export('maus_mit_clips_P1S.stl')
pickle.dump((hx,hy,pin2d),open('maus.pkl','wb'))
mouse.export('maus_lokal.stl')
