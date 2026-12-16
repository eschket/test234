# SDF mouse geometry -> meshes (npz). Units mm. back plane y=0, viewer -y, z up.
import numpy as np, sys
from skimage.measure import marching_cubes
V = 0.25
xs = np.arange(-34, 34+V, V); ys = np.arange(-34, 0.5+V, V); zs = np.arange(-20, 62+V, V)
X, Y, Z = np.meshgrid(xs, ys, zs, indexing='ij')
P = (X, Y, Z)

def sph(c, r): return np.sqrt((X-c[0])**2+(Y-c[1])**2+(Z-c[2])**2)-r
def ell(c, r, R=None):
    x, y, z = X-c[0], Y-c[1], Z-c[2]
    if R is not None:
        R = np.asarray(R); x, y, z = R[0,0]*x+R[1,0]*y+R[2,0]*z, R[0,1]*x+R[1,1]*y+R[2,1]*z, R[0,2]*x+R[1,2]*y+R[2,2]*z
    k0 = np.sqrt((x/r[0])**2+(y/r[1])**2+(z/r[2])**2); k1 = np.sqrt((x/r[0]**2)**2+(y/r[1]**2)**2+(z/r[2]**2)**2)
    return k0*(k0-1)/np.maximum(k1, 1e-9)
def rcone(a, b, ra, rb):           # round cone / capsule with linear radius
    a = np.asarray(a, float); b = np.asarray(b, float); ba = b-a; L2 = ba@ba
    px, py, pz = X-a[0], Y-a[1], Z-a[2]
    t = np.clip((px*ba[0]+py*ba[1]+pz*ba[2])/L2, 0, 1)
    d = np.sqrt((px-t*ba[0])**2+(py-t*ba[1])**2+(pz-t*ba[2])**2)
    return d-(ra+(rb-ra)*t)
def chain(pts, rs):
    d = None
    for i in range(len(pts)-1):
        e = rcone(pts[i], pts[i+1], rs[i], rs[i+1]); d = e if d is None else smin(d, e, 1.2)
    return d
def smin(a, b, k):
    h = np.clip(0.5+0.5*(b-a)/k, 0, 1); return b*(1-h)+a*h-k*h*(1-h)
def smax(a, b, k): return -smin(-a, -b, k)
def rotz(a):
    c, s = np.cos(a), np.sin(a); return np.array([[c,-s,0],[s,c,0],[0,0,1]])
def roty(a):
    c, s = np.cos(a), np.sin(a); return np.array([[c,0,s],[0,1,0],[-s,0,c]])
def rotx(a):
    c, s = np.cos(a), np.sin(a); return np.array([[1,0,0],[0,c,-s],[0,s,c]])

HZ = 6.0          # hex centre height
# ---------------- body ----------------
head = ell((0,-11,36), (10.5,10.5,9.8))
snout = rcone((0,-14,34), (0,-26.5,30.8), 8.2, 3.0)
head = smin(head, snout, 5)
for s in (-1,1):
    head = smin(head, sph((s*5.2,-18.5,31.0), 5.0), 3)   # whisker pads
head = smin(head, ell((0,-10,43.5),(7.5,7,4)), 3)        # forehead
# eye sockets (slight)
for s in (-1,1):
    head = smax(head, -sph((s*6.4,-19.0,37.4), 3.1), 0.8)
torso = smin(ell((0,-9.5,21),(11,8.8,10.5)), ell((0,-4.5,2),(12.5,6.8,14)), 6)
body = smin(head, torso, 6)
# cheeky half-closed lids
for s in (-1,1):
    c=np.array((s*6.4,-19.0,37.4))
    lid = np.maximum(sph(c,3.05), -((Z-c[2]) - 0.35 + s*0.18*(X-c[0]) + 0.25*(Y-c[1])))
    body = smin(body, lid, 0.4)
    body = smin(body, rcone(c+np.array((-s*2.6,-0.5,3.3)), c+np.array((s*2.6,-0.2,2.6)), 0.9, 0.8), 0.8)   # brow
# smirk
body = smax(body, -chain([(-2.4,-26.3,28.4),(0.3,-26.2,28.2),(2.6,-25.4,29.0),(3.6,-24.4,29.9)],[0.55,0.6,0.55,0.45]), 0.4)
body = smin(body, sph((3.9,-23.4,29.6),1.6), 1.0)
for s in (-1,1):
    for (dx,dz) in ((2.5,1.2),(4.2,0.3),(3.0,-0.8),(4.8,-1.6),(1.6,0.0)):
        body = smax(body, -sph((s*dx,-23.2+abs(dx)*0.55,31.0+dz),0.42), 0.15)
# ears: cupped discs touching back plane
ear_inner = []
for s in (-1,1):
    R = roty(s*np.radians(28)) @ rotx(np.radians(-12))
    eo = ell((s*13.0,-4.2,48.0), (9.2,2.6,8.6), R)
    ei = ell((s*13.0,-6.9,48.0), (7.6,2.6,7.0), R)
    ear = smax(eo, -ei, 0.6)
    body = smin(body, ear, 2.0)
    ear_inner.append(ell((s*13.0,-5.6,48.0),(7.0,1.2,6.4),R))
# arm A raised: middle finger
armA = chain([(-10,-13,23),(-17,-15.5,17),(-18.5,-16.5,27)], [4.3,3.4,2.9])
fist = ell((-18.5,-17.5,31.0),(4.4,3.6,4.0))
armA = smin(armA, fist, 1.5)
for dx in (-2.9,2.3,4.1):
    armA = smin(armA, rcone((-18.5+dx*0.9,-19.8,34.0),(-18.5+dx,-21.2,31.0),1.55,1.35), 0.5)
armA = smin(armA, rcone((-18.5,-18.2,33.5),(-18.4,-18.8,45.0),1.75,1.45), 0.6)   # MIDDLE FINGER
armA = smin(armA, rcone((-22.3,-18.5,29.5),(-19.5,-21.4,31.5),1.5,1.3), 0.6)    # thumb
body = smin(body, armA, 2.0)
# arm B over hex rim (bottom bar inner edge z = HZ-19*0.866)
ZB = HZ-21*0.8660
armB = chain([(10,-13,22),(15.5,-16,11),(13,-12.5,ZB+2.5)], [4.3,3.4,2.9])
paw = ell((12.5,-9.5,ZB+1.6),(4.0,4.0,1.8))
armB = smin(armB, paw, 1.5)
for dx in (-2.7,-0.9,0.9,2.7):
    armB = smin(armB, chain([(12.5+dx,-12.0,ZB+1.4),(12.5+dx*1.1,-15.2,ZB+0.6),(12.5+dx*1.1,-16.4,ZB-2.6)],[1.0,0.95,0.85]), 0.5)
body = smin(body, armB, 2.0)
body = np.maximum(body, Y)                         # flat back
# ---------------- hex rim ----------------
def hex2d(R):   # flat-top hex in x/z, distance
    q = np.abs(X); w = np.abs(Z-HZ)
    return np.maximum(q*0.8660+w*0.5, w) - R*0.8660 if False else np.maximum(np.abs(X)*0.5+np.abs(Z-HZ)*0.8660, np.abs(X)) - R
# pointy-top would be different; use flat-left/right hex with apothem
def hexap(a):   # hex with apothem a, vertices top/bottom? -> flat top/bottom
    return np.maximum(np.abs(Z-HZ), np.abs(Z-HZ)*0.5+np.abs(X)*0.8660) - a
ring = np.maximum(hexap(26*0.866), -hexap(21*0.866))
ring = np.maximum(ring, np.maximum(Y, -Y-4.5))
# lower body hidden behind the rim plane only inside opening: cut body below/inside wall
# body must not appear in front of the rim bars outside the opening
outside = -hexap(21*0.866)        # >0 outside opening
body = np.maximum(body, np.minimum(-outside, -(Z-(HZ+12))) * -1 * -1) if False else body
# cut lower torso where it would be in front of the lower bar (it disappears into the hole)
body = smax(body, -np.maximum(-hexap(21*0.866)+0, -(Y+0)) , 0) if False else body

def mesh(d, name):
    v, f, n, _ = marching_cubes(d, 0.0, spacing=(V,V,V))
    v += np.array([xs[0], ys[0], zs[0]])
    return v.astype(np.float32), f.astype(np.int32)
out = {}
for nm, d in (('body', body), ('ring', ring),
              ('eyes', np.minimum(sph((-6.4,-19.0,37.4),2.6), sph((6.4,-19.0,37.4),2.6))),
              ('nose', sph((0,-28.8,31.2),2.2)),
              ('inner', np.minimum(*ear_inner))):
    v, f = mesh(d, nm); out[nm+'_v'] = v; out[nm+'_f'] = f; print(nm, len(f))
np.savez_compressed(sys.argv[1], **out)
