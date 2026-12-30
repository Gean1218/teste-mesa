import sys;sys.path.insert(0,sys.argv[2])
import numpy as np,cv2,glob
S=sys.argv[1];d=np.load(S+'/topo.npz');t=d['img'];zb=d['zb'];N=1400;m=.56/N
sift=cv2.SIFT_create(12000);kt,dt=sift.detectAndCompute(cv2.cvtColor(t,cv2.COLOR_RGB2GRAY),None)
V=sys.argv[3];cap=cv2.VideoCapture(V);n=int(cap.get(7));K=np.array([[3077,0,960],[0,3077,540],[0,0,1.]]);D=np.array([.063,0,0,0])
res={}
for f in range(0,n,8):
  cap.set(1,f);ok,im=cap.read()
  if not ok:continue
  k,q=sift.detectAndCompute(cv2.cvtColor(im,cv2.COLOR_BGR2GRAY),None)
  g=[a for a,b in cv2.BFMatcher().knnMatch(q,dt,k=2) if a.distance<.78*b.distance]
  p2=np.float64([k[a.queryIdx].pt for a in g]);p=np.float64([kt[a.trainIdx].pt for a in g]);z=zb[p[:,1].astype(int),p[:,0].astype(int)];u=z>-1
  p3=np.stack([(p[:,0]-N/2)*m,z,(p[:,1]-N/2)*m],1)[u];p2=p2[u]
  if len(p3)<30: print(f,'poucos',len(p3));continue
  ok,rv,tv,i=cv2.solvePnPRansac(p3,p2,K,D,reprojectionError=8,iterationsCount=5000)
  if not ok:continue
  i=i[:,0];pr=cv2.projectPoints(p3[i],rv,tv,K,D)[0][:,0];e=np.linalg.norm(pr-p2[i],axis=1)
  C=-cv2.Rodrigues(rv)[0].T@tv[:,0];el=np.degrees(np.arcsin(C[1]/np.linalg.norm(C)));az=np.degrees(np.arctan2(C[2],C[0]))
  res[f]=(rv,tv,len(i));print(f,'pares',len(p3),'ok',len(i),'erro',np.median(e).round(2),'elev',el.round(1),'az',az.round(0))
np.save(S+'/poses.npy',res,allow_pickle=True)
