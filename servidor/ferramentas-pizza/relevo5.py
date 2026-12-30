# mapa de altura suave, relevo ampliado e sombras
import sys;sys.path.insert(0,sys.argv[2])
import numpy as np,cv2
S=sys.argv[1];G=float(sys.argv[3]);zb=np.load(S+'/topo.npz')['zb'];N=1400;m=.56/N;cx,cy=693,706
Y,X=np.mgrid[:N,:N];r=np.hypot(X-cx,Y-cy);ok=(zb>-.02)&(r<528);z=np.where(ok,zb,0).astype('f4');k=ok.astype('f4')
def bl(a,s): return cv2.GaussianBlur(a*k,(0,0),s)/np.maximum(cv2.GaussianBlur(k,(0,0),s),1e-3)
z=bl(z,1.2);base=bl(z,28);fade=np.clip((500-r)/50,0,1)
dz=(z-base)*(G-1)*fade*ok;H=z+dz
print('relevo mm antes/depois',np.percentile((z-base)[r<440],[2,98])*1000,np.percentile((H-base)[r<440],[2,98])*1000)
ao=np.ones((N,N))
for s,f in((3,.55),(8,.6),(20,.5)): ao*=1-np.clip(f*np.maximum(0,bl(H,s)-H)/(s*m)*.55,0,.16)
gy,gx=np.gradient(bl(H,1.5),m);l=np.array([-.45,.78,-.44]);l/=np.linalg.norm(l)
nz=1/np.sqrt(gx**2+gy**2+1);nl=(-gx*l[0]+l[1]-gy*l[2])*nz/l[1];sh=1+.22*np.clip(nl-1,-.6,.5)
som=np.clip(ao*sh/np.median((ao*sh)[ok]),.66,1.12);som=np.where(ok,som,1);som=1+(som-1)*np.clip((527-r)/12,0,1)
np.savez(S+'/relevo.npz',dz=dz.astype('f4'),som=som.astype('f4'));cv2.imwrite(S+'/som.png',(som*200).clip(0,255).astype('u1'))
