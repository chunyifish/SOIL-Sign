#version 330
in vec2 uv;
uniform sampler2D colorBuf,zbuf;
uniform vec2 pixel;
uniform float nearZ,focus,iris,fade,t;
out vec4 outColor;
float radius(vec2 pt){
 float z=texture(zbuf,pt).r;
 float d=nearZ*40./(40.-z*(40.-nearZ));
 return min(17.,abs(1.-focus/d)*iris);
}
void main(){
 float blur=radius(uv);
 vec3 c=texture(colorBuf,uv).rgb;
 if(blur>.6){
  vec3 a=c*c;
  float total=1.;
  vec2 v=vec2(.0,1.);
  for(int i=1;i<=36;i++){
   v=mat2(-.73737,.67549,-.67549,-.73737)*v;
   vec2 p=uv+pixel*v*blur*sqrt(float(i)/36.);
   vec3 s=texture(colorBuf,p).rgb;
   float k=smoothstep(.0,.6,radius(p)/blur);
   a+=s*s*k;total+=k;
  }
  c=sqrt(a/total);
 }
 vec2 xy=uv*2.-1.;
 c*=1.-.085*dot(xy,xy);
 c+=vec3(.019,.021,.024)*(1.-c);
 c+=vec3(.105,.064,.019)*exp(-3.8*length(uv-vec2(.04,.88)));
 float grain=fract(52.982*fract(dot(gl_FragCoord.xy+fract(t)*120.,vec2(.06711056,.00583715))));
 c+=.012*(grain-.5);
 outColor=vec4(c*fade,1.);
}
