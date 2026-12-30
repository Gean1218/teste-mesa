import sys;sys.path.insert(0,sys.argv[2])
import numpy as np,cv2
S=sys.argv[1];d=np.load(S+'/q.npz');Q,C,I,UV=d['Q'],d['C'],d['I'],d['UV'];T=cv2.imread(S+'/tex.jpg')[:,:,::-1];h,w=T.shape[:2]
# vista de cima com textura de verdade: rasteriza por triangulos
N=1400;sc=N/.56;img=np.full((N,N,3),255,np.uint8);Z=np.full((N,N),np.nan)
fn=np.cross(Q[I[:,1]]-Q[I[:,0]],Q[I[:,2]]-Q[I[:,0]]);ordm=np.argsort(Q[I][:,:,1].mean(1))
zb=np.full((N,N),-9.)
for t in ordm:
  if fn[t,1]<=0: continue
  a=Q[I[t]][:,[0,2]]*sc+N/2;lo=np.floor(a.min(0)).astype(int).clip(0,N-1);hi=np.ceil(a.max(0)).astype(int).clip(0,N-1)
  X,Y=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1));M=np.array([a[1]-a[0],a[2]-a[0]]).T
  D=np.linalg.det(M)
  if abs(D)<1e-9: continue
  uv=np.linalg.inv(M)@np.stack([X.ravel()-a[0,0],Y.ravel()-a[0,1]]);k=(uv[0]>=-.01)&(uv[1]>=-.01)&(uv.sum(0)<=1.01)
  if not k.any(): continue
  b=np.stack([1-uv.sum(0),uv[0],uv[1]],1)[k];x=X.ravel()[k];y=Y.ravel()[k];z=b@Q[I[t]][:,1];g=z>zb[y,x]
  t2=b@UV[I[t]];zb[y[g],x[g]]=z[g];img[y[g],x[g]]=T[(t2[g,1]*h).astype(int).clip(0,h-1),(t2[g,0]*w).astype(int).clip(0,w-1)]
cv2.imwrite(S+'/topo.png',img[:,:,::-1]);np.savez(S+'/topo.npz',img=img,zb=zb)
