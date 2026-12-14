# Deckenklemme für Rohrisolierung Ø65 + Decke (doppelt ~4-5 mm), Variante B mit Federzungen, PETG
import numpy as np, math, trimesh, manifold3d as m3
from shapely.geometry import Polygon, Point
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
D_ROHR=65.0; DECKE=4.5
R_IN=38.0; T=3.0; R_OUT=R_IN+T; W=15.0           # Ring
OPEN=55.0                                         # halbe Öffnung unten (Grad)
R_CONTACT=35.2; TT=1.6                            # Federzungen: Anlage-Radius, Stärke
def arc(r0,r1,a0,a1,n=120):                       # Band zwischen Radius-Verläufen r0(t)..r1(t)
    t=np.linspace(0,1,n); a=np.radians(a0+(a1-a0)*t)
    ri=r0(t); ro=r1(t)
    pts=[(ri[i]*math.cos(a[i]),ri[i]*math.sin(a[i])) for i in range(n)]+[(ro[i]*math.cos(a[i]),ro[i]*math.sin(a[i])) for i in range(n)][::-1]
    return Polygon(pts).buffer(0)
c=lambda v: (lambda t: np.full_like(t,v))
a_start=-90+OPEN; a_end=270-OPEN
ring=arc(c(R_IN),c(R_OUT),a_start,a_end,400)
# aufgebogene Enden (Einführhilfe)
flare=lambda t: R_IN+8*t**1.6
lipR=arc(flare,lambda t: flare(t)+T*(1-0.3*t),a_start,a_start-22,60)
lipL=arc(flare,lambda t: flare(t)+T*(1-0.3*t),a_end,a_end+22,60)
shape=unary_union([ring,lipR,lipL])
# Federzungen: Wurzel am Ring, Spitze nach innen auf R_CONTACT
def tongue(a_root,a_tip):
    rin=lambda t: R_IN-0.02-(R_IN-R_CONTACT-TT*0)*np.sin(t*math.pi/2)**1.3 - TT*np.clip(t*6,0,1)
    rout=lambda t: rin(t)+TT
    tg=arc(rin,rout,a_root,a_tip,80)
    tip_a=math.radians(a_tip); r=R_CONTACT+0.2
    pad=Point(r*math.cos(tip_a),r*math.sin(tip_a)).buffer(1.5)
    return unary_union([tg,pad])
tongues=[tongue(100,138),tongue(152,190),tongue(80,42),tongue(28,-10)]
shape=unary_union([shape]+tongues).buffer(0.3,join_style=1).buffer(-0.3,join_style=1)
# Kanten außen leicht runden
shape=shape.buffer(-0.4,join_style=1).buffer(0.4,join_style=1)
def cs(poly):
    ps=[]
    for g in (poly.geoms if hasattr(poly,'geoms') else [poly]):
        g=orient(g,1.0); ps.append(np.array(g.exterior.coords[:-1])); ps+=[np.array(i.coords[:-1]) for i in g.interiors]
    return m3.CrossSection(ps)
me=cs(shape).extrude(W).to_mesh()
mesh=trimesh.Trimesh(np.array(me.vert_properties)[:,:3],np.array(me.tri_verts))
print('dicht',mesh.is_watertight,'Größe',(mesh.bounds[1]-mesh.bounds[0]).round(1),'cm3',round(mesh.volume/1000,1))
import pickle; pickle.dump(shape,open('profil.pkl','wb'))
mesh.export('klemme_einzeln.stl')
