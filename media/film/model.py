import sys,os,math,random
from pathlib import Path
DIR=Path(__file__).resolve().parent
sys.path.insert(0,str(DIR/'vendor'))
os.chdir(DIR)
import numpy as np
from PIL import Image,ImageDraw,ImageFont
from math import sin,cos,pi,radians as rad
from functools import lru_cache
random.seed(27)
def rot(x=0,y=0,z=0):
 a,b,c=map(rad,(x,y,z))
 return np.array([[cos(b),0,sin(b)],[0,1,0],[-sin(b),0,cos(b)]])@np.array([[1,0,0],[0,cos(a),-sin(a)],[0,sin(a),cos(a)]])@np.array([[cos(c),-sin(c),0],[sin(c),cos(c),0],[0,0,1]])
I=rot()
def unit(x):return x/np.linalg.norm(x)
def frame(n):
 n=unit(np.array(n));u=unit(np.cross([0,1,0] if abs(n[1])<.98 else [0,0,1],n));return np.array([u,np.cross(n,u),n]).T
def rgb(c):return np.array(bytes.fromhex(c).hex() and list(bytes.fromhex(c)))/255
# Groups have independent rigid transforms. All lengths are metres.
groups={k:[] for k in ['hall','computer','phone','screen','panel','glass','scan','book']}
group='hall'
def mesh(p,n,uv,f,c,k=0):
 groups[group].append((np.array(p),np.array(n),np.array(uv),np.array(f),c,k))
def obj(x,q,c,k=0,R=I):
 p,n,u,f=x;mesh(p@R.T+q,n@R.T,u,f,c,k)
@lru_cache(None)
def rounded(w,h,d,r,b,count):
 # concentric fillet loops around the perimeter of a precision moulded case
 points=[];norm=[];faces=[];uv=[]
 loops=[(-d/2+b,b,0),(d/2-b,b,0)] if not b else [(-d/2,0,-pi/2),(-d/2+b*.293,b*.707,-pi/4),(-d/2+b,b,0),(d/2-b,b,0),(d/2-b*.293,b*.707,pi/4),(d/2,b*0,pi/2)]
 for depth,offset,t in loops:
  for j,(sx,sy) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)]):
   for a in np.linspace(j*pi/2,(j+1)*pi/2,count):
    x=sx*(w/2-r)+(r-b+offset)*cos(a);y=sy*(h/2-r)+(r-b+offset)*sin(a)
    points.append((x,y,depth));norm.append((cos(a)*cos(t),sin(a)*cos(t),sin(t)));uv.append((x/w+.5,y/h+.5))
 m=count*4
 for j in range(len(loops)-1):
  for i in range(m):
   a=j*m+i;l=j*m+(i+1)%m;faces.extend([(a,l,l+m),(a,l+m,a+m)])
 for j,z in [(0,-1),(len(loops)-1,1)]:
  start=len(points)
  for i in range(m):
   points.append(points[j*m+i]);norm.append((0,0,z));uv.append(uv[j*m+i])
  for i in range(1,m-1):faces.append((start,start+i,start+i+1) if z==1 else (start,start+i+1,start+i))
 return tuple(map(np.array,(points,norm,uv,faces)))
def box(p,s,c,k=0,r=0,b=0,R=I):
 w,h,d=s
 obj(rounded(w,h,d,r or .000001,b,8 if r else 1),p,c,k,R)
def tube(a,b,r,c,k=0):
 v=np.subtract(b,a)
 box(np.add(a,b)/2,(2*r,2*r,np.linalg.norm(v)),c,k,r,min(.1*r,.0006),frame(v))
def face(p,w,h,c,k,R=I,r=0):
 q=rounded(w,h,0,r or .000001,0,12 if r else 1)
 m=48 if r else 4
 obj((q[0][-m:],q[1][-m:],q[2][-m:],q[3][-(m-2):]-len(q[0])+m),p,c,k,R)
def plant(pos,scale=1):
 global group
 def t(v):return np.array(pos)+scale*np.array(v)
 tube(t((0,0,0)),t((0,.27,0)),.16*scale,'c9ac8b')
 tube(t((0,.27,0)),t((0,.275,0)),.147*scale,'46372a')
 for i in range(27):
  a=i*2.4;u=np.array([cos(a),0,sin(a)]);v=np.array([-sin(a),0,cos(a)])
  e=u*random.uniform(.09,.36)+[0,random.uniform(.45,1.25),0]
  tube(t((0,.23,0)),t(e),.004*scale,'426235')
  p=[];n=[];uv=[];f=[]
  for j in range(13):
   h=j/12
   for l in [-1,0,1]:
    p.append(t(e+.36*h*u+v*l*.085*sin(pi*h)**.72+[0,.21*h-.27*h*h+abs(l)*.035*sin(pi*h),0]))
    n.append(unit(u*(.54*h-.21)+[0,.36,0]-l*v*.12));uv.append((h,l))
   if j:
    for m in (0,1):
     l=3*j-3+m;f.extend([(l,l+1,l+3),(l+1,l+4,l+3)])
  mesh(p,n,uv,f,random.choice(['315635','507b39','749746','375d36']),4)
# hall looking down -Z
oak='d5ab78';dark='192724';steel='82938b';green='185443'
box((0,-.1,3),(14,.2,14),'b8aca0',1)
box((0,2.3,-.24),(13,5,.4),'e7dfcb')
box((0,4.38,3),(13,.18,13),'fff4df')
for x in [-5.98,5.98]:
 if x>0:box((x,2.1,4),(.14,4.4,10),'ded9c7')
 else:
  for j in range(8):
   z=j*1.42
   box((x,2.2,z),(.23,4.4,.11),'e5e3cd')
   box((x,2.22,z+.7),(.075,.064,1.4),steel)
   group='windows'
   groups.setdefault(group,[])
   face((-6.18,2.4,z+.7),1.5,5,'fff9e5',5,rot(y=90))
   group='hall'
  box((x,.32,5),(.32,.64,11),'e0d8be')
for side in [-1,1]:
 box((side*4.38,2.14,.001),(3,4.3,.09),'66452c')
 for i in range(32):box((side*(2.92+i*.096),2.14,.08),(.065,4.3,.13),oak,1,.004,.003)
 plant((side*3.15,0,.8),1.38)
for i in range(9):
 z=.4+i*1.28
 box((0,4.2,z),(12,.12,.14),oak,1)
 for x in [-2.55,2.55]:
  box((x,4.08,z), (3.4,.065,.19),dark)
  box((x,4.04,z),(3.33,.025,.17),'fff8dc',5)
box((0,1.98,.055),(5.7,3.8,.14),'143b32')
box((0,2.25,.174),(4.99,2.86,.13),'171f20',2,.045,.012)
box((0,2.25,.246),(4.92,2.80,.03),'8b8776',2,.03,.006)
box((0,.49,.19),(5.64,.06,.22),oak,1)
group='screen';face((0,2.25,.264),4.88,2.745,'ffffff',6)
group='hall'
def desk(x,z,w):
 box((x,.738,z),(w,.06,.71),oak,1,.012,.008)
 for a in [-1,1]:
  for b in [-1,1]:box((x+a*(w/2-.12),.36,z+.24*b),(.056,.72,.056),dark,2)
 box((x,.53,z-.26),(w-.18,.35,.038),'ae8157',1)
def chair(x,z):
 for a in [-1,1]:
  for b in [-1,1]:
   tube((x+a*.232,.01,z+b*.23),(x+a*.19,.44,z+b*.18),.016,dark,2)
  tube((x+a*.18,.4,z+.18),(x+a*.18,.81,z+.27),.016,dark,2)
 box((x,.45,z),(.5,.47,.078),green,3,.085,.035,rot(90))
 box((x,.758,z+.246),(.49,.32,.065),green,3,.068,.029,rot(11))
 box((x,.758,z+.281),(.465,.303,.019),'247352',3,.066,.008,rot(11))
for j in range(5):
 for x in [-3.64,0,3.64]:
  z=2.75+j*1.42
  desk(x,z,2.88)
  for a in [-.96,0,.96]:chair(x+a,z+.42)
desk(-1.52,1.38,1.92)
desk(1.42,1.38,1.92)
def notebook(x,y,z):
 for h,d,c in [(0,.006,green),(.011,.017,'ffefd2'),(.022,.005,green)]:
  box((x,y+h,z),(.172,.24,d),c,0,.009,.001,rot(90,-13))
 tube((x-.06,y+.03,z+.055),(x+.065,y+.03,z+.026),.004,'e7b962',2)
notebook(-1.82,.772,1.46)
notebook(.19,.772,2.72)
plant((-2.24,.77,1.3),.38)
# hero laptop, hinge origin
group='computer'
box((0,.009,.111),(.355,.235,.013),'9ea8ab',2,.014,.004,rot(90))
box((0,.016,.159),(.143,.078,.001),'899499',2,.005,0,rot(90))
box((0,.0166,.159),(.141,.076,.001),'aab4b6',2,.005,0,rot(90))
box((0,.016,.065),(.31,.099,.002),'3c4448',2,.005,0,rot(90))
for j in range(6):
 for i in range(15):
  if j==5 and 4<=i<=10 and i!=7:continue
  box(((i-7)*.0203,.018,.025+j*.0163),(.140 if j==5 and i==7 else .0183,.0148,.0038),'192329',0,.002,.0008,rot(90))
tube((-.154,.017,0),(.154,.017,0),.005,'252826',2)
R=rot(-10);base=(0,.017,0)
def lid(y,z):return base+R@[0,y,z]
box(lid(.11,0),(.355,.223,.008),'89949a',2,.011,.002,R)
box(lid(.11,.0041),(.353,.221,.001),'0b1218',2,.01,.0003,R)
tube(lid(.215,.0046),lid(.215,.005),.0015,'314252')
group='panel';face(lid(.109,.0047),.341,.201,'ffffff',6,R,.003)
group='phone'
box((0,0,0),(.081,.166,.009),'859191',2,.014,.002)
box((0,0,.004),(.080,.165,.002),'090e13',2,.013,.0008)
for y in [.016,.037]:box((-.0406,y,0),(.0016,.014,.003),'919996',2,.0007,.0005)
box((.0407,.021,0),(.0016,.019,.003),'919996',2,.0007,.0004)
box((0,.074,.0056),(.022,.006,.0006),'07090b',0,.003,0)
tube((.007,.074,.006),(.007,.074,.0062),.0015,'223443',2)
box((0,-.076,.0056),(.027,.0008,.0002),'263634',0,.00035,0)
group='glass';face((0,0,.0051),.074,.159,'ffffff',6,I,.0115)
# phone in scanning mode with live optical viewfinder
group='scan';face((0,0,.0051),.074,.159,'ffffff',7,I,.0115)
L=np.array([-1.42,.769,1.36])
Q=np.array([-1.19,2.25,.264])
def place(pos,R=I):
 M=np.eye(4);M[:3,:3]=R;M[:3,3]=pos;return M
if __name__=='__main__':
 print({g:len(a) for g,a in groups.items()})
