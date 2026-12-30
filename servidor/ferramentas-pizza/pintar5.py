import sys;sys.path.insert(0,sys.argv[2])
import numpy as np,cv2
S=sys.argv[1];d=np.load(S+'/q.npz');Q,I,UV=d['Q'],d['I'],d['UV'];T=cv2.imread(S+'/tex.jpg');A=4096
rv,tv,_=np.load(S+'/poses.npy',allow_pickle=True).item()[0]
K=np.array([[3077,0,960],[0,3077,540],[0,0,1.]]);D=np.array([.063,0,0,0]);Rm=cv2.Rodrigues(rv)[0];cam=-(Rm.T@tv)[:,0]
cap=cv2.VideoCapture(sys.argv[3]);F=cap.read()[1];Hh,Ww=F.shape[:2]
fn=np.cross(Q[I[:,1]]-Q[I[:,0]],Q[I[:,2]]-Q[I[:,0]])
# normais suaves por posicao
_,g=np.unique(Q.round(6),axis=0,return_inverse=True);g=g.ravel();nn=np.zeros((g.max()+1,3))
for j in range(3):np.add.at(nn,g[I[:,j]],fn)
nv=(nn/np.linalg.norm(nn,axis=1,keepdims=True).clip(1e-12))[g]
def raster(a,attr,W,H,prof=None):
  out=np.zeros((H,W,attr.shape[-1]),'f4');zb=np.full((H,W),np.inf);
  for t in range(len(a)):
    p=a[t];lo=np.floor(p.min(0)-1).astype(int).clip(0,[W-1,H-1]);hi=np.ceil(p.max(0)+1).astype(int).clip(0,[W-1,H-1]);M=np.array([p[1]-p[0],p[2]-p[0]]).T;D_=M[0,0]*M[1,1]-M[0,1]*M[1,0]
    if abs(D_)<1e-9:continue
    X,Y=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1));x=X.ravel()-p[0,0];y=Y.ravel()-p[0,1]
    u=(M[1,1]*x-M[0,1]*y)/D_;v=(-M[1,0]*x+M[0,0]*y)/D_;e=.02 if prof is not None else .25
    k=(u>=-e)&(v>=-e)&(u+v<=1+e)
    if not k.any():continue
    b=np.stack([1-u-v,u,v],1)[k];X=X.ravel()[k];Y=Y.ravel()[k]
    z=b@prof[t] if prof is not None else np.maximum(0,-b.min(1))
    q=z<zb[Y,X];zb[Y[q],X[q]]=z[q];out[Y[q],X[q]]=b[q]@attr[t]
  return out,zb
proj=lambda P:cv2.projectPoints(P.astype(float),rv,tv,K,D)[0][:,0]
dep=(Q@Rm.T+tv.T)[:,2]
uvv,zc=raster(proj(Q)[I],UV[I],Ww,Hh,dep[I])
G=cv2.remap(T,uvv[...,0].astype('f4')*A,uvv[...,1].astype('f4')*A,cv2.INTER_LINEAR);mask=np.isfinite(zc)
G[~mask]=F[~mask];cv2.imwrite(S+'/g.png',G)
dis=cv2.DISOpticalFlow_create(2);fl=dis.calc(cv2.cvtColor(G,6),cv2.cvtColor(F,6),None);fl=cv2.GaussianBlur(cv2.medianBlur(fl,5),(0,0),6)
print('ajuste fino px',np.percentile(np.linalg.norm(fl[mask],axis=1),[50,90,99]))
at,za=raster(UV[I]*A,np.concatenate([Q,nv],1)[I],A,A);ok=np.isfinite(za)
idx=np.flatnonzero(ok.ravel());at=at.reshape(-1,6)[idx];del za
def am(img,xy,i=cv2.INTER_LINEAR):
  L=2048;m=int(np.ceil(len(xy)/L))*L;q=np.zeros((m,2),'f4');q[:len(xy)]=xy;r=cv2.remap(img,q.reshape(-1,L,2),None,i,borderMode=cv2.BORDER_REPLICATE);return r.reshape(m,-1)[:len(xy)]
zz=zc.copy();zz[~mask]=9;zz=zz.astype('f4');w=np.zeros(len(idx),'f4');som=np.load(S+'/relevo.npz')['som'];sm=np.ones(len(idx),'f4');novo=np.zeros((len(idx),3),'u1');fl=fl.astype('f4')
for j in range(0,len(idx),500000):
  s_=slice(j,j+500000);P=at[s_,:3].astype(float);sm[s_]=am(som,np.stack([P[:,0]/(.56/1400)+700,P[:,2]/(.56/1400)+700],1).astype('f4'))[:,0];n=at[s_,3:];pp=proj(P).astype('f4');zr=am(zz,pp,cv2.INTER_NEAREST)[:,0];de=(P@Rm.T+tv.T)[:,2]
  v=cam-P;v/=np.linalg.norm(v,axis=1,keepdims=True);w[s_]=np.clip(((n*v).sum(1)-.32)/.25,0,1)*(de<zr+.004);novo[s_]=am(F,pp+am(fl,pp),cv2.INTER_CUBIC)
del at
W=np.zeros(A*A,'f4');W[idx]=w;W=cv2.GaussianBlur(cv2.erode(W.reshape(A,A),np.ones((3,3))),(0,0),4).ravel()
w=np.minimum(W[idx],np.clip(w*1.5,0,1))[:,None];del W
R=cv2.addWeighted(T,1.9,cv2.GaussianBlur(T,(0,0),3),-.9,0).reshape(-1,3);R[idx]=((w*novo+(1-w)*R[idx])*np.stack([sm**1.25,sm**1.05,sm**.7],1)).clip(0,255).astype('u1')
cv2.imwrite(S+'/tex2.jpg',R.reshape(A,A,3),[1,96]);print('coberto pelo video',(w>.5).mean().round(3))
