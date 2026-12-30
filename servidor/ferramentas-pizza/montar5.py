import sys;sys.path.insert(0,sys.argv[2])
import numpy as np,cv2,json
S=sys.argv[1];d=np.load(S+'/q.npz');Q,I,UV=d['Q'],d['I'],d['UV'];t=np.load(S+'/topo.npz')['img'].astype(float);N=1400;m=.56/N
cx,cy=693,706;K=720;R=np.zeros(K)
g=cv2.GaussianBlur(t,(0,0),1.5).mean(2)
for i in range(K):
  a=2*np.pi*i/K;R[i]=545
  for r in np.arange(490,545,.5):
    v=g[int(round(cy+r*np.sin(a))),int(round(cx+r*np.cos(a)))]
    if v<62 or v>250: R[i]=r;break
W=25;ext=np.concatenate([R[-W:],R,R[:W]]);R=np.array([np.median(ext[i:i+2*W+1]) for i in range(K)])
R=np.convolve(np.concatenate([R[-10:],R,R[:10]]),np.ones(21)/21,'valid')-3
print('raio px',R.min(),R.max())
dz=np.load(S+'/relevo.npz')['dz'];ix=(Q[:,0]/m+N/2).round().astype(int).clip(0,N-1);iz=(Q[:,2]/m+N/2).round().astype(int).clip(0,N-1);dz=cv2.GaussianBlur(dz,(0,0),1.2);Q[:,1]+=dz[iz,ix]*(Q[:,1]>-.012)
c=np.array([(cx-N/2)*m,0,(cy-N/2)*m]);Q=Q-c;R=R*m
def lim(p):
  a=(np.arctan2(p[:,2],p[:,0])/(2*np.pi)*K)%K;i=a.astype(int)%K;f=a-np.floor(a);return R[i]*(1-f)+R[(i+1)%K]*f
def clip(P,U,I,f):
  F=f(P);P=list(P);U=list(U);F=list(F);out=[];mem={}
  def corte(a,b):
    k=(min(a,b),max(a,b))
    if k not in mem:
      s=F[a]/(F[a]-F[b]);P.append(P[a]+s*(P[b]-P[a]));U.append(U[a]+s*(U[b]-U[a]));F.append(0);mem[k]=len(P)-1
    return mem[k]
  for tr in I:
    q=[]
    for j in range(3):
      a,b=tr[j],tr[(j+1)%3]
      if F[a]>=0:q.append(a)
      if (F[a]>0 and F[b]<0) or (F[a]<0 and F[b]>0):q.append(corte(a,b))
    for j in range(1,len(q)-1):out.append((q[0],q[j],q[j+1]))
  I=np.array(out);us,inv=np.unique(I,return_inverse=True);return np.array(P)[us],np.array(U)[us],inv.reshape(-1,3)
SL=-.0100
P,U,I=clip(Q,UV,I,lambda p:lim(p)-np.hypot(p[:,0],p[:,2]));P,U,I=clip(P,U,I,lambda p:p[:,1]-(SL-.002))
# saia: fecha a borda da massa ate a chapa, nas arestas soltas do contorno
from collections import Counter
e=Counter();
for tr in I:
  for j in range(3): e[(tr[j],tr[(j+1)%3])]+=1
P=list(P);U=list(U);I=list(I);novo={}
def baixo(v):
  if v not in novo: p=P[v].copy();p[1]=SL-.002;P.append(p);U.append(U[v]);novo[v]=len(P)-1
  return novo[v]
ns=0
for (a,b) in list(e):
  if (b,a) not in e and min(np.hypot(*P[a][[0,2]]),np.hypot(*P[b][[0,2]]))>.19 and max(P[a][1],P[b][1])>SL-.001:
    x,y=baixo(a),baixo(b);I+=[(b,a,x),(b,x,y)];ns+=1
P=np.array(P);U=np.array(U);I=np.array(I);print('triangulos',len(I),'saia',ns,'y',P[:,1].min(),P[:,1].max())
# forma nova: chapa escura + aro de cobre + alcas
H=1024;rng=np.random.default_rng(3)
def ruido(h,w,s):
  n=rng.normal(size=(h,w));n=cv2.GaussianBlur(np.concatenate([n,n,n],1),(0,0),s)[:,w:2*w];return n/n.std()
tx=np.zeros((H,2048,3));h2=H//2;Rm=R.mean()
v=np.linspace(0,1,h2)[:,None]
sombra=np.clip((v-.35)/.45,.12,1)   # contato escuro junto da massa
tx[:h2]=np.array([56,62,60])*(sombra*(1+.10*ruido(h2,2048,3)+.07*ruido(h2,2048,14)))[...,None]
luz=.78+.32*np.exp(-((v-.12)/.10)**2)-.30*v
cob=luz*(1+.05*ruido(h2,2048,4)+.07*ruido(h2,2048,25))*(1+.10*np.cos(np.linspace(0,4*np.pi,2048))[None])
tx[h2:]=np.array([150,102,82])*cob[...,None]
cv2.imwrite(S+'/forma.png',tx.clip(0,255).astype(np.uint8)[:,:,::-1])
FP,FU,FI=[],[],[];M=192
def torno(perfil,vs):
  b=len(FP);L=len(perfil)
  for i in range(M+1):
    a=2*np.pi*i/M
    for (r,y),w in zip(perfil,vs): FP.append((r*np.cos(a),y,r*np.sin(a)));FU.append((i/M,w))
  for i in range(M):
    for j in range(L-1):
      a,c,p,q=b+i*L+j,b+i*L+j+1,b+(i+1)*L+j,b+(i+1)*L+j+1;FI.extend([(a,p,c),(p,q,c)])
Ro=R.max()+.009
torno([(.19,SL),(R.min(),SL),(Ro,SL)],[.002,.17,.495])
# aro (de dentro p/ fora, de cima p/ baixo) e fundo
torno([(Ro,SL),(Ro+.0005,SL+.005),(Ro+.002,SL+.0062),(Ro+.0035,SL+.005),(Ro+.0035,SL-.006),(Ro+.0015,SL-.022),(Ro-.002,SL-.0245),(0,SL-.0245)],[.60,.55,.56,.58,.66,.9,.985,.995])
# alcas: arco de tubo
base=np.arctan2(430-cy,1290-cx)
for a0 in (base,base+np.pi):
  b=len(FP);n1,n2=40,12;o=np.array([np.cos(a0),0,np.sin(a0)]);l=np.array([-np.sin(a0),0,np.cos(a0)]);y0=np.array([0,SL-.004,0])
  for i in range(n1+1):
    f=np.pi*i/n1;s=np.sin(f)
    cc=o*(Ro+.001+.040*s**.8)+l*(-.043*np.cos(f))+y0+np.array([0,.010*s,0])
    tg=o*np.cos(f)*.04+l*.043*np.sin(f);tg/=np.linalg.norm(tg);nn=np.cross(tg,[0,1,0]);nn/=np.linalg.norm(nn)
    for j in range(n2+1):
      g2=2*np.pi*j/n2;FP.append(cc+.0036*(nn*np.cos(g2)+np.array([0,1,0])*np.sin(g2)));FU.append((.1+.2*i/n1,.70-.13*np.sin(g2)))
  for i in range(n1):
    for j in range(n2):
      a,c,p,q=b+i*(n2+1)+j,b+i*(n2+1)+j+1,b+(i+1)*(n2+1)+j,b+(i+1)*(n2+1)+j+1;FI.extend([(a,c,p),(p,c,q)])
FP=np.array(FP);FU=np.array(FU);FI=np.array(FI)
k=.35/(2*Rm);P*=k;FP*=k
def nor(P,I):
  n=np.zeros_like(P);f=np.cross(P[I[:,1]]-P[I[:,0]],P[I[:,2]]-P[I[:,0]])
  for j in range(3):np.add.at(n,I[:,j],f)
  return n/np.linalg.norm(n,axis=1,keepdims=True).clip(1e-12)
json.dump([dict(p=a.ravel().tolist(),n=nor(a,i).ravel().tolist(),u=u.ravel().tolist(),i=i.ravel().tolist()) for a,u,i in((P,U,I),(FP,FU,FI))],open(S+'/m.json','w'))
al=np.concatenate([P,FP]);print('largura cm',(np.ptp(al,0)*100).round(1))
