from studio import *
import trimesh as tri
from collections import defaultdict
outdir=DIR.parent/'outputs'
outdir.mkdir(exist_ok=True)
scene=tri.Scene()
entities,E,T,angle,_=shoot(24.7)
for name,M,skin in entities:
 chunks=defaultdict(list)
 for p,n,uv,f,c,k in groups[name]:chunks[c,k].append((p,n,uv,f))
 for (c,k),items in chunks.items():
  pp=[];nn=[];uu=[];ff=[];idx=0
  for p,n,uv,f in items:
   pp.append(p);nn.append(n);uu.append(uv);ff.append(f+idx);idx+=len(p)
  g=tri.Trimesh(vertices=np.vstack(pp),faces=np.vstack(ff),vertex_normals=np.vstack(nn),process=False)
  tex=None
  if skin:
   raw=graphic('wall:8:47' if name=='screen' else skin)
   tex=Image.frombytes('RGBA',raw.size,raw.read()).transpose(Image.Transpose.FLIP_TOP_BOTTOM)
   tex.save('tex/'+name+'.png')
  material=tri.visual.material.PBRMaterial(name=name+c,baseColorFactor=[*bytes.fromhex(c),255],baseColorTexture=tex,roughnessFactor=.31 if k==2 else .7,metallicFactor=.65 if k==2 else 0,doubleSided=True,emissiveFactor=[.75]*3 if skin else [0]*3,emissiveTexture=tex)
  g.visual=tri.visual.TextureVisuals(uv=np.vstack(uu),material=material)
  scene.add_geometry(g,node_name=name+'_'+c,geom_name=name+'_'+c,transform=M)
scene.camera=tri.scene.Camera(resolution=(1920,1080),fov=(49.43,29),z_near=.01)
scene.camera_transform=np.linalg.inv(view(E,T))
target=outdir/'SOIL-Sign-Classroom.glb'
scene.export(str(target))
test=tri.load(str(target),force='scene')
print('mesh groups',len(test.geometry),'triangles',sum(len(a.faces) for a in test.geometry.values()))
assert test.bounds.shape==(2,3)
