from model import *
import moderngl as gl,subprocess,time,qrcode
ctx=gl.create_standalone_context()
print(ctx.info['GL_RENDERER'],flush=True)
preview='test' in sys.argv
W,H=(960,540) if preview else (2880,1620)
vertex="""#version 330
in vec3 p,n,c;in vec2 uv;in float kind;
uniform mat4 model,vp;
out vec3 pos,norm,col;out vec2 st;flat out int mat;
void main(){pos=(model*vec4(p,1)).xyz;norm=mat3(model)*n;st=uv;col=c;mat=int(kind);gl_Position=vp*vec4(pos,1);}
"""
program=ctx.program(vertex_shader=vertex,fragment_shader=Path('light.glsl').read_text())
shadow=ctx.program(vertex_shader=vertex,fragment_shader='#version 330\nvoid main(){}')
post=ctx.program(vertex_shader="""#version 330
out vec2 uv;
void main(){uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(uv*2.-1.,0.,1.);}
""",fragment_shader=Path('lens.glsl').read_text())
quad=ctx.vertex_array(post,[])
vao={}
for name,objects in groups.items():
 if not objects:continue
 vs=[];ix=[];a=0
 for p,n,u,f,c,k in objects:
  vs.append(np.hstack([p,n,u,np.tile([*rgb(c),k],(len(p),1))]))
  ix.append(f+a);a+=len(p)
 vbo=ctx.buffer(np.vstack(vs).astype('f4'));ibo=ctx.buffer(np.vstack(ix).astype('i4'))
 vao[name]=[ctx.vertex_array(program,[(vbo,'3f 3f 2f 3f 1f','p','n','uv','c','kind')],ibo),ctx.vertex_array(shadow,[(vbo,'3f 36x','p')],ibo)]
def view(E,T):
 v=np.eye(4);v[:3,:3]=frame(E-T).T;v[:3,3]=-v[:3,:3]@E;return v
def lens(a):
 z=.037;f=40;y=1/math.tan(rad(a)/2)
 return np.array([[y*H/W,0,0,0],[0,y,0,0],[0,0,-(f+z)/(f-z),-2*f*z/(f-z)],[0,0,-1,0]])
def mat(p,k,v):p[k].write(np.ascontiguousarray(v.T,dtype='f4'))
sun=np.diag([1/7,1/6,-1/17,1])@view(np.array([-.87,.52,.31])*14+[0,1,3],np.array([0,1,3]))
sun[2,3]-=.85
depth=ctx.depth_texture((4096,4096));depth.compare_func=''
sh=ctx.framebuffer(depth_attachment=depth)
tex=ctx.texture((W,H),4);z=ctx.depth_texture((W,H));z.compare_func=''
buf=ctx.framebuffer([tex],z)
out=ctx.simple_framebuffer((W,H))
program['skin']=0;program['depthMap']=1;mat(program,'sun',sun)
post['zbuf']=2;post['colorBuf']=3;post['pixel']=(1/W,1/H);post['nearZ']=.037
program['feed']=4
def upload(img):
 m=img.convert('RGBA').transpose(Image.Transpose.FLIP_TOP_BOTTOM)
 t=ctx.texture(m.size,4,m.tobytes());t.build_mipmaps();t.anisotropy=8;t.repeat_x=t.repeat_y=False;return t
@lru_cache(None)
def font(sz,b=True):return ImageFont.truetype('C:/Windows/Fonts/msjh'+('bd' if b else '')+'.ttc',sz)
green='#12644e'
def lettering(d,xy,s,size,c=green,anchor='mm',b=True):d.text(xy,s,font=font(size,b),fill=c,anchor=anchor)
def canvas(w,h):return Image.new('RGBA',(w,h),'#f5faf7')
logo=Image.open('../assets/soil-sign-family/B-horizontal-2016.png').convert('RGBA')
def logoAt(m,w,x,y):
 l=logo.resize((w,round(w/2.8)),Image.Resampling.LANCZOS);m.alpha_composite(l,(x-w//2,y-l.height//2))
@lru_cache(50)
def graphic(key):
 kind,*args=key.split(':')
 if kind=='hero':
  a=canvas(1920,1080);d=ImageDraw.Draw(a)
  logoAt(a,1160,960,412)
  lettering(d,(960,704),'一掃報到，專注教學。',73,'#184333')
  lettering(d,(960,848),'soil-sign.chunyifish.chatgpt.site',46,green,b=False)
 elif kind=='opening':
  a=canvas(1920,1080);d=ImageDraw.Draw(a)
  logoAt(a,1180,960,474)
  lettering(d,(960,774),'課  堂  點  名',58)
 elif kind=='cam':
  a=Image.new('RGBA',(780,1688),(14,23,22,255));d=ImageDraw.Draw(a)
  d.rectangle((0,220,780,1420),fill=(0,0,0,0))
  for x,dx in [(79,1),(701,-1)]:
   for y,dy in [(510,1),(1132,-1)]:
    d.line([(x+85*dx,y),(x,y),(x,y+85*dy)],'#80f792',12)
  lettering(d,(390,126),'掃描 QR Code',36,'white')
  d.ellipse((327,1453,453,1579),outline='white',width=6);d.ellipse((337,1463,443,1569),fill='white')
 elif kind=='ok':
  a=canvas(780,1688);d=ImageDraw.Draw(a)
  logoAt(a,398,390,327)
  d.rounded_rectangle((36,536,744,1245),30,'white','#bcd6ca',2)
  d.ellipse((298,627,482,811),green)
  d.line([(343,716),(380,751),(442,683)],'white',15,joint='curve')
  lettering(d,(390,914),'報到成功',68)
  lettering(d,(390,1037),'教學媒體與運用',44,'#193c34')
  lettering(d,(390,1130),'已記錄出席  ·  09:02',32,'#576f61',b=False)
 elif kind=='wall':
  count,sec=map(int,args)
  a=Image.open('../outputs/brand-check/projection.png').convert('RGBA');d=ImageDraw.Draw(a)
  bg=a.getpixel((1190,440))
  url='https://soil-sign.chunyifish.chatgpt.site/'
  code=qrcode.make(url,box_size=14,border=4).convert('RGBA')
  d.rectangle((55,52,613,609),fill='white')
  a.alpha_composite(code,(334-code.width//2,331-code.height//2))
  d.rectangle((670,356,1240,595),fill=bg)
  lettering(d,(686,428),'04:'+str(sec).zfill(2),111,green,'lm')
  lettering(d,(690,529),f'已到 {count} / 8 人',33,'#15382f','lm')
  d.rounded_rectangle((690,563,1226,579),8,'#d7e6dd')
  if count:d.rounded_rectangle((690,563,690+67*count,579),8,green)
 elif kind=='student':
  a=Image.open('../outputs/brand-check/phone.png').convert('RGBA');d=ImageDraw.Draw(a)
  if args[0]!='0':lettering(d,(50,407),'S001',18,'#1f3831','lm',False)
  if args[0]=='2':lettering(d,(50,507),'林小禾',18,'#1f3831','lm',False)
 elif kind=='courses':
  a=Image.open('../outputs/brand-check/courses.png').convert('RGBA')
  if args:
   x,y=map(int,args)
   ImageDraw.Draw(a).polygon([(x,y),(x+3,y+31),(x+10,y+24),(x+16,y+35),(x+22,y+32),(x+16,y+21),(x+27,y+20)],fill='#1c2830',outline='white',width=2)
 elif kind=='history':
  a=canvas(1366,850);d=ImageDraw.Draw(a)
  logoAt(a,155,149,40)
  lettering(d,(265,38),'我的課程　　 資料備份',16,green,'lm')
  lettering(d,(74,135),'教學媒體與運用',34,'#15382f','lm')
  lettering(d,(72,218),'歷史紀錄　　 學期出席表',20,green,'lm')
  d.rectangle((198,244,302,248),green)
  d.rounded_rectangle((1110,108,1290,163),10,green);lettering(d,(1200,135),'匯出學期表',21,'white')
  d.rounded_rectangle((74,284,1292,812),20,'white','#cddbd3')
  for x,s in zip([157,361,576,747,918,1169],['學號','姓名','11/26','12/03','12/10','出席率']):lettering(d,(x,318),s,21)
  for i,name in enumerate(['林小禾','陳子晴','張明哲','許心怡','葉欣妤','江允文','周思安','楊家瑋']):
   y=377+56*i
   d.line((74,y-28,1292,y-28),'#d4e3d9')
   for x,s in [(157,'S00'+str(i+1)),(361,name),(1169,'100%')]:lettering(d,(x,y),s,20)
   for x in (576,747,918):
    d.rounded_rectangle((x-28,y-18,x+28,y+18),9,'#dceee3')
    d.line([(x-8,y),(x-3,y+6),(x+10,y-8)],green,3)
 else:raise KeyError(kind)
 return upload(a)
def smooth(x):
 x=max(0,min(1,x));return x*x*(3-2*x)
def mix(a,b,t):return (1-t)*np.array(a)+t*np.array(b)
def shoot(t):
 shot=min(int(t/3.75),6);u=t/3.75-shot;v=.56*u+.44*smooth(u)
 comp=place(L);phone=None;panel='courses';wall='hero';glass='ok';iris=6
 if shot==0:
  E=mix([-3.78,1.09,7.9],[.22,1.65,4.51],v)
  T=mix([-.64,1.44,.45],[0,2.04,.26],v)
  angle=46-7*v;iris=8;wall='opening'
 if shot==1:
  E=L+mix([.177,.195,.344],[.024,.15,.237],v)
  T=L+mix([-.045,.126,0],[-.091,.137,-.018],v)
  angle=34-10*v;iris=16
  h=smooth((u-.27)/.43)
  panel='courses:'+str(round(576-411*h))+':'+str(round(467-94*h)) if u<.78 else 'wall:0:59'
  if u>=.78:wall=panel
 if shot==2:
  E=mix([-.73,1.36,3.25],[-.89,1.42,3.03],v)
  T=Q;angle=53+5*v;iris=11*smooth(u*2.5)
  F=frame(E-T)
  phone=place(E+F@np.array([.001,-.198*(1-smooth((u-.02)/.5)), -.168]),F@rot(0,14*(1-smooth(u*1.7)),(1-v)*-4))
  wall='wall:0:'+str(58-int(u*3.75));glass='cam' if u<.87 else 'student:0'
 if shot==3:
  T=np.array([.017,1.17,2.47]);phone=place(T,rot(-8,-13,-6))
  E=T+rot(-8,-13,-6)@mix([-.069,.019,.164],[.038,-.009,.189],v)
  T=T+[0,-.013*sin(pi*v),0]
  angle=40+13*v;iris=12
  wall='wall:0:'+str(54-int(u*3.75));glass='student:0' if u<.1 else 'student:1' if u<.24 else 'student:2' if u<.58 else 'ok'
 if shot==4:
  E=mix([2.68,1.56,2.23],[.44,2.02,3.81],v)
  T=mix([1.03,1.983,.26],[0,2.24,.26],v)
  angle=29+15*v;iris=3
  wall='wall:'+str(min(8,1+int(u*9)))+':'+str(50-int(u*3.75))
 if shot==5:
  E=L+mix([-.166,.148,.246],[.069,.17,.336],v)
  T=L+mix([-.04,.115,-.017],[.006,.123,-.016],v)
  angle=29+6*v;iris=11;panel='history';wall='wall:8:46'
 if shot==6:
  E=L+mix([.176,.192,.727],[.045,.164,.78],v)
  T=L+[.052,.103,.021];angle=29;iris=3
  panel='hero'
  phone=place(L+[.24,.082,.158],rot(-12,-19,0))
  wall='opening'
 scene=[('hall',place((0,0,0)),None),('computer',comp,None),('panel',comp,panel),('screen',place((0,0,0)),wall)]
 if phone is not None:scene.extend([('phone',phone,None),('scan' if glass=='cam' else 'glass',phone,glass)])
 scene.append(('windows',place((0,0,0)),None))
 return scene,E,T,angle,iris
def render(t):
 scene,E,T,angle,iris=shoot(t)
 ctx.enable(gl.DEPTH_TEST)
 sh.use();sh.clear(depth=1);mat(shadow,'vp',sun)
 for name,M,skin in scene:
  if not skin and name!='windows' and not(name=='phone' and 7.5<=t<15):
   mat(shadow,'model',M);vao[name][1].render()
 buf.use();buf.clear(.85,.86,.8,1);depth.use(1)
 mat(program,'vp',lens(angle)@view(E,T));program['eye']=tuple(E);program['tm']=t
 for name,M,skin in scene:
  mat(program,'model',M)
  if skin:graphic(skin).use(0)
  if name=='screen':graphic(skin).use(4)
  vao[name][0].render()
 ctx.disable(gl.DEPTH_TEST);out.use();tex.use(3);z.use(2)
 post['t']=t;post['focus']=float(np.linalg.norm(E-T)) if not 7.5<=t<11.25 else .169;post['iris']=iris*W/1920;post['fade']=smooth(t/.38)*smooth((26.25-t)/.46)
 quad.render(vertices=3)
 return out.read(components=3,alignment=1)
if __name__=='__main__':
 start=time.time()
 if preview:
  for i,t in enumerate([.8,5.7,10.2,12.7,14.5,15.5,17.9,20,24.7]):
   im=Image.frombytes('RGB',(W,H),render(t)).transpose(Image.Transpose.FLIP_TOP_BOTTOM);im.save(f'frames/p{i}.jpg',quality=95)
  print('preview',time.time()-start)
 else:
  cmd=['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s','2880x1620','-r','24','-i','-','-vf','vflip,scale=1920:1080:flags=lanczos,format=yuv420p','-vcodec','libx264','-threads','8','-crf','15','-preset','fast','silent.mp4']
  pipe=subprocess.Popen(cmd,stdin=subprocess.PIPE)
  for i in range(630):
   pipe.stdin.write(render(i/24))
   if i%90==0: print(i,time.time()-start,flush=True)
  pipe.stdin.close();assert pipe.wait()==0
