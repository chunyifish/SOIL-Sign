#version 330
in vec3 pos,norm,col;
in vec2 st;
flat in int mat;
uniform sampler2D skin,depthMap,feed;
uniform mat4 sun;
uniform vec3 eye;
uniform float tm;
out vec4 frag;
float h(vec2 a){vec3 b=fract(a.xyx*.1031);b+=dot(b,b.yzx+33.33);return fract((b.x+b.y)*b.z);}
float noise(vec2 x){vec2 i=floor(x),t=fract(x);t=t*t*(3.-2.*t);return mix(mix(h(i),h(i+vec2(1,0)),t.x),mix(h(i+vec2(0,1)),h(i+1.),t.x),t.y);}
float shadow(vec3 p){
 vec3 q=(sun*vec4(p,1)).xyz*.5+.5;
 if(max(abs(q.x-.5),abs(q.y-.5))>.497)return 1.;
 float a=0.;
 for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)a+=step(q.z-.00022,texture(depthMap,q.xy+vec2(i,j)/4096.).r);
 return a/9.;
}
void main(){
 vec3 N=normalize(norm),V=normalize(eye-pos),L=normalize(vec3(-.87,.52,.31));
 if(dot(N,V)<0.)N=-N;
 vec3 R=reflect(-V,N);
 float nv=max(0.,dot(N,V)),nl=max(0.,dot(N,L));
 float window=(1.-smoothstep(-.87,-.24,R.x))*smoothstep(-.15,.24,R.y);
 float strip=pow(max(0.,dot(R,normalize(vec3(-.6,.83,.25)))),12.);
 if(mat>=6){
  vec4 sampleColor=texture(skin,st);
  if(mat==7&&sampleColor.a<.5){
    vec2 coord=vec2(.261,.54)+(st-vec2(.5,.514))*vec2(.45,1.724);
    sampleColor=texture(feed,coord);
    if(coord.y<.04||coord.y>.99)sampleColor=vec4(.1,.16,.14,1);
    float scan=.35+.28*sin(tm*5.);
    sampleColor.rgb=mix(sampleColor.rgb,vec3(.13,.82,.5),.65*exp(-abs(st.y-scan)*220.));
  }
  vec3 display=sampleColor.rgb;
  float glint=pow(1.-nv,4.)*.45+window*.12+strip*.048;
  frag=vec4(display*vec3(.982,.994,.992)+glint*vec3(1,.97,.92),1);return;
 }
 if(mat==5){frag=vec4(col,1);return;}
 vec3 base=col;
 if(mat==1){
  vec2 uv=vec2(pos.x,pos.z+pos.y*1.45);uv.y+=.012*noise(uv*vec2(2,7));
  base*=.89+.095*noise(uv*vec2(3,111))+.09*noise(uv*vec2(9,472))+.04*noise(uv*vec2(1,11));
 }
 if(mat==3)base*=.968+.064*h(floor(st*260.));
 float occ=.96;
 if(abs(pos.y-.768)<.001){
  vec2 q=abs(pos.xz-vec2(-1.42,1.47))-vec2(.166,.1);
  occ-=.66*exp(-length(max(q,0.))*82.);
  occ-=.54*exp(-length(max(abs(pos.xz-vec2(-1.18,1.535))-vec2(.034,.005),vec2(0)))*100.);
  occ-=.26*exp(-length(pos.xz-vec2(-1.82,1.46))*10.);
 }
 if(pos.y<.01)occ*=.8;
 float sh=shadow(pos+.003*N);
 float beam=pos.z+.356*pos.x;
 float bands=smoothstep(.035,.092,abs(fract(beam/1.42+.5)-.5));
 float cloud=.91+.09*noise(vec2(pos.x+pos.y,beam)*1.8+tm*.025);
 vec3 light=vec3(.35,.44,.48)*(.72+.24*N.y-.12*N.x)+vec3(.147,.115,.082)*(1.-N.y);
 light+=vec3(2.,1.57,1.1)*nl*sh*mix(.1,1.,bands)*cloud;
 vec3 c=base*sqrt(light)*occ;
 c+=pow(max(0.,dot(R,L)),24.)*sh*.16;
 c*=1.-.18*exp(-abs(pos.y-.77)*28.)*float(pos.z<.2);
 if(mat==2)c=c*(.67+.36*R.y)+vec3(.08+.34*window+.35*strip+.32*pow(1.-nv,3.));
 if(mat==4)c+=vec3(.15,.18,.06)*sh;
 c+=vec3(.05,.044,.026)*pow(1.-nv,4.);
 c=mix(c,vec3(.95,.84,.64),1.-exp(-length(eye-pos)*.012));
 frag=vec4(c,1);
}
