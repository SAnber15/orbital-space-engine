import { film } from "./air.js";
import { ringProfile, fragmentShadows } from "./rings.js";

// The same transform runs in the eye and light passes. No camera-relative
// random seeds, time wrapping, or replacement population during a zoom.
export const particleVertex =
  ringProfile +
  /* glsl */ `
  attribute vec4 orbit; // angle, radius, height, longest semiaxis
  attribute vec4 shape; // independent tilt, tumble, mineral mix, acceptance
  uniform float clock,rotationSpeed,focalLength,fieldWeight,nearClip;
  uniform vec3 eyeLocal,sunLocal;
  uniform mat3 eyeBasis;
  varying vec3 point,viewRay,lightRay,stone,rounded;
  varying vec4 info;
  mat2 turn(float t){return mat2(cos(t),sin(t),-sin(t),cos(t));}
  void main(){
    float r=orbit.y, size=orbit.w;
    float angle=orbit.x+clock*rotationSpeed*pow(band.y/r,1.5);
    vec3 center=vec3(sin(angle)*r,orbit.z,cos(angle)*r);
    vec3 sight=eyeLocal-center;
    float distanceToEye=length(sight);
    float projected=focalLength*size/max(.00001,distanceToEye);
    // Fringe particles follow a faint tail beyond the bright outer rim.
    if(projected<.035){gl_Position=vec4(2.,2.,2.,1.);return;}
    float depth=column(r,.001);
    float abundance=r>band.y?min(1.,density):smoothstep(.0,.51,depth);
    float accept=smoothstep(shape.w-.12,shape.w+.12,abundance+.06);
    float fade=fieldWeight*smoothstep(3.1,11.,distanceToEye/size);
    fade*=smoothstep(2.*nearClip,5.*nearClip,distanceToEye);
    float alpha=accept*fade*smoothstep(.105,1.8,projected);
    float spin=shape.x+clock*abs(rotationSpeed)*(6.+27.*shape.y)*(shape.z>.5?1.:-1.);
    mat3 basis=mat3(1.);
    basis[0].xy=turn(spin)*basis[0].xy;
    basis[1].xy=turn(spin)*basis[1].xy;
    mat2 tilt=turn(shape.y*6.28);
    basis[0].yz=tilt*basis[0].yz;
    basis[1].yz=tilt*basis[1].yz;
    basis[2].yz=tilt*basis[2].yz;
    mat2 yaw=turn(angle+shape.w*6.28);
    basis[0].xz=yaw*basis[0].xz;
    basis[1].xz=yaw*basis[1].xz;
    basis[2].xz=yaw*basis[2].xz;
    #ifdef MOTES
      float radius=max(.93,projected);
      alpha=clamp(dustDensity/.22,0.,1.)*accept*fade*min(1.,projected*projected/.55)*smoothstep(.035,.33,projected);
      point=center+eyeBasis*position*(radius*distanceToEye/focalLength);
      stone=position;
      rounded=normalize(sight);
    #else
      vec3 stretch=vec3(.70+.30*shape.y,.41+.54*shape.w,1.);
      vec3 offset=basis*(position*stretch);
      point=center+size*offset;
      stone=position+17.*shape.xyz;
      rounded=basis*(normal/stretch);
    #endif
    info=vec4(alpha,shape.z,size,depth);
    lightRay=sunLocal;
    viewRay=eyeLocal-point;
    #ifdef CAST
      // Let the shadow grow with the projected coverage of the caster.
      point=mix(center,point,sqrt(alpha));
    #endif
    gl_Position=alpha<.0005?vec4(2.,2.,2.,1.):projectionMatrix*modelViewMatrix*vec4(point,1.);
  }
`;

export const particleFragment =
  film +
  ringProfile +
  fragmentShadows +
  /* glsl */ `
  varying vec3 stone,rounded;
  varying vec4 info;
  uniform vec3 planetTint;
  float hash(vec3 p){
    p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
  }
  float noise(vec3 p){
    vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    vec2 k=vec2(0,1);
    return mix(mix(mix(hash(i),hash(i+k.yxx),f.x),mix(hash(i+k.xyx),hash(i+k.yyx),f.x),f.y),
      mix(mix(hash(i+k.xxy),hash(i+k.yxy),f.x),mix(hash(i+k.xyy),hash(i+1.),f.x),f.y),f.z);
  }
  // Approximate the column still between a fragment and the eye or sun.
  // Tilt shifts the intersection across radial gaps in the ring.
  float escapeLight(vec3 p,vec3 d){
    float slope=max(.012,abs(d.y));
    float fraction=.5-.5*tanh(4.7*p.y*sign(d.y)/thickness);
    float t=max(0.,-p.y*d.y)/(slope*slope);
    float r=length(p.xz+t*d.xz);
    float depth=column(r,.18*thickness/slope);
    return exp(-depth*fraction/slope);
  }
  void main(){
    vec3 l=normalize(lightRay),v=normalize(viewRay);
    float opacity=info.x*escapeLight(point,v);
    float lit=globeLight(point,l,.001)*unobscured(point)*escapeLight(point,l);
    lit*=fragmentLight(point,info.z);
    float forward=pow(max(0.,-dot(l,v)),5.);
    vec3 toPlanet=-normalize(point);
    vec3 bounce=planetTint*(.026+.12*max(0.,-dot(toPlanet,l)))/dot(point,point);
    float frost=smoothstep(info.y-.20,info.y+.20,ice);
    vec3 pigment=mix(vec3(.33,.235,.16),vec3(.78,.87,.98),frost);
    #ifdef MOTES
      opacity*=1.-smoothstep(.04,1.,dot(stone.xy,stone.xy));
      vec3 color=pigment*(bounce+sunlight*lit*(.29+.8*forward));
    #else
      vec3 dx=dFdx(point),dy=dFdy(point);
      vec3 facet=normalize(cross(dx,dy));
      vec3 n=normalize(mix(facet,normalize(rounded),.46));
      float pixel=max(length(dFdx(stone)),length(dFdy(stone)));
      float coarse=noise(stone*4.);
      float grain=.42*coarse+.28*noise(stone*13.)+.17*noise(stone*39.);
      grain+=.09*mix(noise(stone*98.),.5,smoothstep(.003,.015,pixel));
      grain+=.04*mix(noise(stone*235.),.5,smoothstep(.001,.006,pixel));
      float split=(1.-smoothstep(.0,.030,abs(noise(stone*6.+grain*.32)-.51)))
                   *(1.-smoothstep(.004,.023,pixel));
      grain-=.025*split;
      vec3 a=cross(dy,facet),b=cross(facet,dx);
      vec3 slope=(a*dFdx(grain)+b*dFdy(grain))/max(1.e-18,abs(dot(dx,a)));
      n=normalize(n-.066*info.z*slope);
      float day=max(0.,dot(n,l));
      float through=frost*forward*(.07+.26*pow(1.-max(0.,dot(n,v)),2.));
      float sheen=frost*.18*pow(max(0.,dot(n,normalize(v+l))),36.);
      float mineral=smoothstep(.09,.83,grain+.20*(info.y-.5));
      pigment=mix(vec3(.083,.079,.074),pigment,mineral);
      pigment*=mix(.38,.86,smoothstep(.16,.76,grain))*(1.-.34*split);
      vec3 color=pigment*(.008+bounce*(.13+.87*max(0.,dot(n,toPlanet)))+
                 lit*sunlight*(day+through+sheen));
    #endif
    if(opacity<.003)discard;
    gl_FragColor=vec4(mix(display(color),accent,.22*highlight),opacity);
  }
`;
