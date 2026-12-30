import sys;sys.path.insert(0,sys.argv[2])
import numpy as np,cv2
S=sys.argv[1];P=np.fromfile(S+'/P.f32','f4').reshape(-1,3).astype(float);UV=np.fromfile(S+'/UV.f32','f4').reshape(-1,2);I=np.fromfile(S+'/I.u32','u4').reshape(-1,3)
P=np.stack([P[:,0],-P[:,2],P[:,1]],1)
T=cv2.imread(S+'/tex.jpg')[:,:,::-1];h,w=T.shape[:2]
C=T[np.clip((UV[:,1]*h).astype(int),0,h-1),np.clip((UV[:,0]*w).astype(int),0,w-1)].astype(float)
fn=np.cross(P[I[:,1]]-P[I[:,0]],P[I[:,2]]-P[I[:,0]]);A=np.linalg.norm(fn,axis=1);cen=P[I].mean(1)
up=fn[:,1]/np.maximum(A,1e-12)>.6;q=cen[up];wt=A[up]
c=np.average(q,0,wt)
for _ in range(20):
  c=np.average(q,0,wt);M=((q-c)*wt[:,None]).T@(q-c);e,v=np.linalg.eigh(M);n=v[:,0]*np.sign(v[1,0]);r=np.abs((q-c)@n);wt=A[up]*(r<np.percentile(r,75))
print('normal',n,'inclinacao',np.degrees(np.arccos(n[1])))
x=np.array([1,0,0])-n[0]*n;x/=np.linalg.norm(x);z=np.cross(x,n);R=np.stack([x,n,z]);Q=(P-c)@R.T
b=C.mean(1);print('bounds',Q.min(0),Q.max(0))
s=.56
# mapa visto de cima
px=lambda v:((v/s+.5)*900).astype(int)
img=np.full((900,900,3),255,np.uint8);o=np.argsort(Q[:,1])
for i in o: cv2.circle(img,(px(Q[i,0])+0,px(Q[i,2])),2,tuple(int(k) for k in C[i][::-1]),-1)
cv2.imwrite(S+'/topo.png',img)
np.savez(S+'/q.npz',Q=Q,C=C,UV=UV,I=I)
th=np.degrees(np.arctan2(Q[:,2],Q[:,0]))%360;r=np.hypot(Q[:,0],Q[:,2])
for a in range(0,360,30):
  k=(np.abs(th-a)<4)&(r>.14);k=np.where(k)[0];k=k[np.argsort(r[k])]
  pass
# lado x altura
im=np.full((300,900,3),255,np.uint8)
for i in o: cv2.circle(im,(px(Q[i,0]),int(150-Q[i,1]/s*900)),2,tuple(int(k) for k in C[i][::-1]),-1)
cv2.imwrite(S+'/lado.png',im)
