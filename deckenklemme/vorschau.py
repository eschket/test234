import pickle,numpy as np,trimesh,matplotlib;matplotlib.use('Agg');import matplotlib.pyplot as plt
from matplotlib.patches import Polygon as P, Circle, Rectangle
from mpl_toolkits.mplot3d.art3d import Poly3DCollection
shape=pickle.load(open('profil.pkl','rb'))
fig=plt.figure(figsize=(16,7.5),dpi=130)
ax=fig.add_subplot(1,2,1)
ax.add_patch(Rectangle((-9,-75),18,43,fc='#c9b48f',ec='#8a7550')); ax.text(0,-60,'Platte /\nRahmen',ha='center',fontsize=9)
ax.add_patch(Circle((0,0),32.5+4.5,fc='#7d8794',ec='#555')); ax.add_patch(Circle((0,0),32.5,fc='#3b3f44'))
ax.text(0,0,'Rohr-\nisolierung\nØ65',ha='center',va='center',color='w',fontsize=10)
ax.text(0,34.6,'Decke 4–5 mm',ha='center',fontsize=8,color='w')
for g in getattr(shape,'geoms',[shape]):
    ax.add_patch(P(np.array(g.exterior.coords),fc='#e07b39',ec='#8a3d10',alpha=0.95))
    for i in g.interiors: ax.add_patch(P(np.array(i.coords),fc='w'))
ax.annotate('Federzungen\ndrücken die Decke\nan den Schaum',xy=(-33,15),xytext=(-75,30),arrowprops=dict(arrowstyle='->'),fontsize=9)
ax.annotate('aufgebogene Enden\n= leicht aufdrücken',xy=(30,-36),xytext=(42,-62),arrowprops=dict(arrowstyle='->'),fontsize=9)
ax.set_xlim(-85,85);ax.set_ylim(-78,50);ax.set_aspect('equal');ax.axis('off');ax.set_title('Querschnitt (Klemme orange)',fontsize=12)
m=trimesh.load('klemme_einzeln.stl')
ax3=fig.add_subplot(1,2,2,projection='3d')
tri=m.vertices[m.faces]; n=m.face_normals; L=np.array([0.4,-0.5,0.75]); L/=np.linalg.norm(L)
sh=0.35+0.65*np.clip(n@L,0,1); col=np.array([0.88,0.48,0.22])[None,:]*sh[:,None]
ax3.add_collection3d(Poly3DCollection(tri,facecolors=col,edgecolors='none'))
ax3.set_xlim(-45,45);ax3.set_ylim(-45,45);ax3.set_zlim(-37,53);ax3.set_box_aspect((1,1,1));ax3.view_init(28,-60);ax3.axis('off')
ax3.set_title('3D – 15 mm breit, PETG, flach gedruckt',fontsize=12)
plt.tight_layout();plt.savefig('vorschau_klemme.png',bbox_inches='tight')
