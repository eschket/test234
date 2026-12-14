# Realistische Maus (Oberkörper) + Schwanz aus einer Wabe – Höhenfeld-Relief
import numpy as np, math, pickle, matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import Polygon as P
from scipy.ndimage import gaussian_filter
ST=0.12
def grid(x0,x1,y0,y1):
    xs=np.arange(x0,x1,ST); ys=np.arange(y0,y1,ST); return (xs,ys)+tuple(np.meshgrid(xs,ys))
def mk(X,Y):
    def ellip(cx,cy,rx,ry,h,p=0.5,rot=0):
        c,s=math.cos(rot),math.sin(rot); u=(X-cx)*c+(Y-cy)*s; v=-(X-cx)*s+(Y-cy)*c
        return h*np.clip(1-(u/rx)**2-(v/ry)**2,0,None)**p
    def tube(Pp,Q,r0,r1,h0,h1):
        vx,vy=Q[0]-Pp[0],Q[1]-Pp[1]; t=np.clip(((X-Pp[0])*vx+(Y-Pp[1])*vy)/(vx*vx+vy*vy),0,1)
        d=np.hypot(X-(Pp[0]+t*vx),Y-(Pp[1]+t*vy)); r=r0+(r1-r0)*t
        return (h0+(h1-h0)*t)*np.sqrt(np.clip(1-(d/r)**2,0,None)), t
    return ellip,tube
def smax(a,b,k=1.2):
    hh=np.clip(0.5+0.5*(b-a)/k,0,1); r=a*(1-hh)+b*hh+k*hh*(1-hh); return np.where((a>0)&(b>0),r,np.maximum(a,b))

# ================= MAUS =================
xs,ys,X,Y=grid(-36,36,-42,40); ellip,tube=mk(X,Y)
def limb(pts,r0,r1,h0,h1):
    z=np.zeros_like(X); n=len(pts)-1
    for i in range(n):
        a,b=i/n,(i+1)/n; z=smax(z,tube(pts[i],pts[i+1],r0+(r1-r0)*a,r0+(r1-r0)*b,h0+(h1-h0)*a,h0+(h1-h0)*b)[0],0.5)
    return z
Z=np.zeros_like(X)
rng=np.random.default_rng(3)
# Oberkörper: Schultern breit, unten gerade (kommt aus der Wabe)
b=ellip(0,-20,16.5,13,11.5,0.55); b=np.where(Y>-32,b,0)*np.clip((Y+32)/1.2,0,1)**0.35
Z=smax(Z,b,2)
# Unterarme im Fell, zur Brustmitte
Z=smax(Z,tube((-10,-18.5),(-6,-21.5),3.4,3.0,12.0,12.8)[0],1.5)
Z=smax(Z,tube((11,-17),(7,-15.5),3.6,3.0,12.0,13.0)[0],1.5)
# Ohren: rundlich, aufrecht, hinter den oberen Kopfecken, tiefe Muschel
for s_ in (-1,1):
    cx,cy=s_*11.5,17.5; rot=s_*0.35
    c,si=math.cos(rot),math.sin(rot); u=(X-cx)*c+(Y-cy)*si; v=-(X-cx)*si+(Y-cy)*c
    d=np.sqrt((u/6.6)**2+(v/7.6)**2)
    Z=smax(Z,np.where(d<1,(3.0+4.0*d**2.0)*np.sqrt(np.clip((1-d)/0.13,0,1)),0),1.0)
# Kopf: durchgehend zur Nase verjüngt (keine Knollnase)
Z=smax(Z,ellip(0,5,12.5,11,12.5,0.55),2.0)
yy=np.clip((Y+12.2)/16.0,0,1)                       # 0 = Nasenspitze, 1 = Kopfmitte
w=1.9+10.6*np.sin(yy*math.pi/2)**0.75
h=12.6+3.6*(1-yy)**1.4
headf=np.where(Y>-12.2,h*np.clip(1-(X/w)**2,0,None)**0.5,0)*np.clip((8-Y)/6,0,1)**0.6
Z=smax(Z,headf,1.6)
for s_ in (-1,1): Z=smax(Z,ellip(s_*6.5,-1.5,5.5,6.5,12.4,0.6),1.8)   # Wangen
Z=smax(Z,ellip(0,-11.6,1.9,1.4,16.3,0.5),0.8)                        # Nasenspitze
# Fell
R=np.hypot(X,Y+11.6); TH=np.arctan2(Y+11.6,X)
N=gaussian_filter(rng.standard_normal(X.shape),5); N/=N.std()
N2=gaussian_filter(rng.standard_normal(X.shape),1.2); N2/=N2.std()
fur=0.13*np.sin(2*math.pi*(R*TH)/0.9+3.0*N+0.8*N2)*(0.55+0.45*np.tanh(1.5*N2))
mask=(Z>2.0)&(np.hypot(X,(Y+11.6)*1.3)>2.2)
Z=Z+np.where(mask,fur*np.clip((Z-2.0)/1.5,0,1),0)
# Augen: große dunkle Kuppeln seitlich
for s_ in (-1,1):
    ex,ey=s_*7.4,4.6; rot=s_*0.4
    c,si=math.cos(rot),math.sin(rot); u=(X-ex)*c+(Y-ey)*si; v=-(X-ex)*si+(Y-ey)*c
    r=np.sqrt((u/2.8)**2+(v/2.25)**2)
    zc=float(np.median(Z[r<1]))
    Z=np.where(r<1,np.maximum(Z,zc-0.2+1.4*np.sqrt(np.clip(1-r**2,0,None))),Z)
# Pfoten (glatt, zierlich, gut sichtbar)
def fing(p,q,r0,h0,h1,taper=0.75): return tube(p,q,r0,r0*taper,h0,h1)[0]
def paw_left(cx,cy,h):     # Hand liegt auf der Brust, Finger kurz eingerollt
    z=ellip(cx,cy,4.3,3.4,h)
    for dx in (-2.7,-0.9,0.9,2.7):
        z=smax(z,fing((cx+dx*0.85,cy-1.6),(cx+dx,cy-4.4+0.25*abs(dx)),1.05,h-0.1,h-0.5,0.85),0.4)
    z=smax(z,fing((cx+3.4,cy+0.6),(cx+5.0,cy-1.2),1.0,h-0.1,h-0.4,0.85),0.4)  # Daumen
    return z
def paw_right(cx,cy,h):    # Faust mit Mittelfinger
    z=ellip(cx,cy,4.4,3.6,h)
    z=smax(z,fing((cx,cy+2.2),(cx+0.3,cy+12.0),1.5,h+0.2,h-0.2,0.85),0.4)
    for dx in (-2.8,2.8): z=smax(z,ellip(cx+dx,cy+2.6,1.6,1.4,h+0.45),0.4)
    z=smax(z,fing((cx-3.8,cy-0.6),(cx-1.0,cy-2.4),1.05,h+0.7,h+0.6,0.9),0.4)
    return z
Z=np.maximum(Z,paw_left(-4.5,-23.5,14.0))
Z=np.maximum(Z,paw_right(6.0,-16.5,14.6))
# Fingernagel
nail=np.hypot((X-6.3)/0.8,(Y+5.8)/1.1)<1
Z=np.where(nail,Z-0.25,Z)
# Schnurrhaare (dünn, lang)
def poly(pts,r,h):
    z=np.zeros_like(X)
    for i in range(len(pts)-1): z=np.maximum(z,tube(pts[i],pts[i+1],r,r*0.7,h,h)[0])
    return z
for s in (-1,1):
    for dy,bend in ((1.6,0.012),(0.0,0.004),(-1.6,-0.006)):
        pts=[(s*(2.6+u),-10.0+dy+u*0.14*np.sign(dy+0.1)+bend*u*u) for u in np.linspace(0,20,12)]
        w=poly(pts,0.45,1); Z=np.where((w>0)&(Z<1.3),1.3,Z)
ZM=np.where(Z>0.5,np.maximum(Z,1.2),0); XM,YM,xsM,ysM=X,Y,xs,ys

# ================= SCHWANZ aus einer Wabe =================
xs2,ys2,X2,Y2=grid(-12,46,-34,14); ellip2,tube2=mk(X2,Y2)
t=np.linspace(0,1,90)
pts=[]
for tt in t:
    if tt<0.12: pts.append((0.0, 5.0-80*tt))                     # senkrecht aus der Wabe
    else:
        u=(tt-0.12)/0.88; pts.append((34*u+4*math.sin(u*math.pi*1.2), -4.6-24*u**1.2+7*math.sin(u*math.pi*1.6)*u))
ZT=np.zeros_like(X2); arc=np.zeros_like(X2); L=0
for i in range(len(pts)-1):
    a_,b_=i/(len(pts)-1),(i+1)/(len(pts)-1)
    r0=3.7-2.9*a_**0.8; r1=3.7-2.9*b_**0.8
    z,tt=tube2(pts[i],pts[i+1],r0,r1,max(1.2,6.0-4.6*a_**0.7),max(1.2,6.0-4.6*b_**0.7))
    seg=math.dist(pts[i],pts[i+1]); m=z>ZT; ZT=np.where(m,z,ZT); arc=np.where(m,L+tt*seg,arc); L+=seg
ZT=ZT-np.where(ZT>0.8,0.18*(0.5+0.5*np.cos(2*math.pi*arc/1.0)),0)
ZT=np.where(ZT>0.5,np.maximum(ZT,1.2),0)
np.save('maus4.npy',np.array([ZM,xsM,ysM,ZT,xs2,ys2],dtype=object),allow_pickle=True)

# ================= Vorschau =================
o,plate,*_=pickle.load(open('geo.pkl','rb'))
MH=(125.8,90.8); TH_=(170.0,85.0)
from shapely.geometry import Point, Polygon as SP
holes=[SP(i) for i in plate.interiors]
th=min(holes,key=lambda p:p.centroid.distance(Point(*TH_))); TH_=(th.centroid.x,th.centroid.y)
def rgba_of(Z,X,Y,eyes=None,nose=None,col=(0.62,0.60,0.58)):
    global EYE
    gy,gx=np.gradient(Z,ST); n=np.dstack([-gx,-gy,np.ones_like(gx)]); n/=np.linalg.norm(n,axis=2,keepdims=True)
    Lv=np.array([-0.45,0.55,0.70]); Lv/=np.linalg.norm(Lv); sh=np.clip(0.22+0.88*(n@Lv),0,1.15)
    c=np.ones(Z.shape+(3,))*np.array(col)
    if eyes is not None:
        c[eyes]=[0.07,0.06,0.06]
        for ex in (-8.2,6.6): c[np.hypot(X-ex,Y-5.4)<0.55]=[0.95,0.95,0.95]
        pw=(np.hypot((X+4.5)/5.3,(Y+25.0)/4.8)<1)|(np.hypot((X-6.0)/5.2,(Y+15.0)/4.6)<1)|((np.abs(X-6.2)<1.7)&(Y>-15)&(Y<-4))
        c[pw&(Z>12.6)]=[0.80,0.66,0.63]
        c[(np.hypot(X/1.9,(Y+11.6)/1.4)<1)]=[0.80,0.60,0.60]
    return np.dstack([np.clip(c*sh[...,None],0,1),(Z>0).astype(float)])
fig,axs=plt.subplots(1,2,figsize=(20,8.5),dpi=130,gridspec_kw={'width_ratios':[1.6,1]})
for k,ax in enumerate(axs):
    ax.add_patch(P([(-60,0),(260,0),(260,70),(-60,70)],fc='#e9e1d2',ec='#b8ab95'))
    ax.add_patch(P(list(plate.exterior.coords),fc='#d6cec1',ec='#6d665c',lw=0.6))
    for i in plate.interiors: ax.add_patch(P(list(i.coords),fc='#1a1a1a',ec='#6d665c',lw=0.3))
    ax.imshow(rgba_of(ZT,X2,Y2),extent=[xs2[0]+TH_[0],xs2[-1]+TH_[0],ys2[0]+TH_[1],ys2[-1]+TH_[1]],origin='lower',zorder=5,interpolation='bilinear')
    EY=np.zeros_like(ZM,bool)
    for s_ in (-1,1): EY|=np.sqrt(((XM-s_*7.4)/2.8)**2+((YM-4.6)/2.25)**2)<1
    SC=1.25; ax.imshow(rgba_of(ZM,XM,YM,EY),extent=[xsM[0]*SC+MH[0],xsM[-1]*SC+MH[0],ysM[0]*SC+MH[1],ysM[-1]*SC+MH[1]],origin='lower',zorder=6,interpolation='bilinear')
    ax.set_aspect('equal'); ax.axis('off')
m=ZM>0; w=xsM[m.any(0)]; h=ysM[m.any(1)]
axs[0].set_xlim(MH[0]-45,TH_[0]+55); axs[0].set_ylim(MH[1]-55,MH[1]+45)
axs[0].set_title(f'Maus-Oberkörper ca. {(w.max()-w.min())*1.25:.0f} × {(h.max()-h.min())*1.25:.0f} mm  +  Schwanz aus einer Wabe',fontsize=13)
axs[1].set_xlim(MH[0]-34,MH[0]+34); axs[1].set_ylim(MH[1]-44,MH[1]+34); axs[1].set_title('Detail Kopf/Fell',fontsize=13)
plt.tight_layout(); plt.savefig('vorschau_maus4.png',bbox_inches='tight')
print('Schwanz-Wabe',[round(v,1) for v in TH_])
