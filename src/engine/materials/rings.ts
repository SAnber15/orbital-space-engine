import { film } from "./air.js";

// One profile supplies the density of the volume, the eclipses it casts
// and the probability of finding individual fragments at a given radius.
export const ringProfile = /* glsl */ `
  uniform sampler2D ringMap;
  uniform vec2 band;
  uniform float thickness, density, variation, dustDensity, ice;
  float ringlets(float r,float width) {
    float wave=sin(91.*r)+.41*sin(210.*r);
    float fine=sin(4120.*r+4.*wave)*(1.-smoothstep(.00022,.00072,width));
    float gaps=sin(12700.*r+6.*wave)*(1.-smoothstep(.00007,.00024,width));
    return .13*fine+.085*gaps+.095*sin(1320.*r+2.*wave)*(1.-smoothstep(.0007,.0023,width));
  }
  float column(float r,float width) {
    float span=band.y-band.x;
    float s=(r-band.x)/span;
    float lod=log2(max(1.,width*float(textureSize(ringMap,0).x)/span));
    float middle=textureLod(ringMap,vec2(s,.5),lod).r;
    float broad=textureLod(ringMap,vec2(s,.5),max(lod,5.)).r;
    float depth=max(0.,mix(broad,middle,variation))*(1.+variation*ringlets(r,width));
    float edge=max(.004,width/span);
    return density*depth*smoothstep(-edge,edge,s)*(1.-smoothstep(1.-edge,1.+edge,s));
  }
  float globeLight(vec3 p,vec3 l,float softness){
    float pen=max(.0002,abs(dot(p,l))*SUN_RADIUS+softness);
    return dot(p,l)<0.?smoothstep(1.-pen,1.+pen,length(cross(p,l))):1.;
  }
`;

export const ringShadow = /* glsl */ `
  float ringShadow(vec3 n,vec3 l) {
    float t=-n.y/(abs(l.y)<.000001?.000001:l.y);
    float width=max(abs(t)*SUN_RADIUS,thickness*.18)/max(.012,abs(l.y));
    float r=length(n+t*l);
    float footprint=max(fwidth(r),width);
    if(t<=0. || r<band.x-width || r>band.y+width) return 1.;
    return .038+.962*exp(-1.35*column(r,footprint)/max(.022,abs(l.y)));
  }
`;

// A closed cylinder bounds the integral, including exactly edge-on rays.
// Its caps only start rays. Neither cap is a visible ring surface.
export const ringVertex = /* glsl */ `
  uniform float halfDepth;
  uniform vec3 sunDirection;
  varying vec3 point,viewRay,lightRay;
  void main(){
    point=position*vec3(1.,halfDepth,1.);
    vec4 world=modelMatrix*vec4(point,1.);
    mat3 axes=transpose(mat3(modelMatrix));
    viewRay=axes*(cameraPosition-world.xyz);
    lightRay=normalize(axes*sunDirection);
    gl_Position=projectionMatrix*viewMatrix*world;
  }
`;

// A local solar depth map resolves mutual shadows near the camera.
// Fade out at the map border before falling back to bulk extinction.
export const fragmentShadows = /* glsl */ `
  uniform sampler2D shadowDepth;
  uniform mat4 solarMatrix;
  uniform float shadowWeight;
  float fragmentLight(vec3 p,float size){
    if(shadowWeight<=0.)return 1.;
    vec3 q=(solarMatrix*vec4(p,1.)).xyz*.5+.5;
    float edge=max(abs(q.x-.5),abs(q.y-.5));
    float strength=shadowWeight*(1.-smoothstep(.34,.49,edge));
    if(strength<=0. || q.z<=0. || q.z>=1.)return 1.;
    float blocked=0.;
    vec2 texel=1./vec2(textureSize(shadowDepth,0));
    vec2 grid=q.xy/texel-.5;
    vec2 f=fract(grid);
    for(int i=0;i<4;i++){
      vec2 offset=vec2(i%2,i/2);
      vec2 weight=mix(1.-f,f,offset);
      float z=texture(shadowDepth,(floor(grid)+offset+.5)*texel).r;
      blocked+=weight.x*weight.y*smoothstep(.00006,.00032,q.z-z-.012*size);
    }
    return 1.-.80*strength*blocked;
  }
`;

export const rings =
  film +
  ringProfile +
  fragmentShadows +
  /* glsl */ `
  uniform float halfDepth, pixelRadius;
  uniform vec3 planetTint,eyeLocal;
  uniform float focalLength,clock,rotationSpeed;
  uniform sampler2D grains;
  // Fine optical clumps are locked to the moving belt. Filter them by
  // angular footprint so the grains merge into the measured radial mean.
  float clumps(vec3 p,float footprint){
    float r=max(band.x,length(p.xz));
    float angle=clock*rotationSpeed*pow(band.y/r,1.5);
    vec2 q=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*p.xz;
    // Rotate and warp adjacent octaves so neither a square texture grid
    // nor the ray's integration steps imprint stripes on the belt.
    vec2 u=mat2(.8,.6,-.6,.8)*q;
    vec2 warp=textureLod(grains,u*1.39,0.).rg-.5;
    q+=.00019*warp;
    float a=textureLod(grains,q*4.7,0.).r-.5;
    float b=textureLod(grains,(u+.00012*warp)*15.9,0.).g-.5;
    float c=textureLod(grains,q*48.1,0.).r-.5;
    return .55*a*(1.-smoothstep(.00041,.0013,footprint))+
           .73*b*(1.-smoothstep(.00012,.0004,footprint))+
           .85*c*(1.-smoothstep(.00004,.00013,footprint));
  }
  // Intersect the projected ray with a circular cylinder. An inverted
  // interval means a miss. Parallel rays can remain inside for all t.
  vec2 cylinder(vec2 p,vec2 d,float radius) {
    float a=dot(d,d),b=dot(p,d),c=dot(p,p)-radius*radius;
    if(a<1.e-12) return c<0.?vec2(-100.,100.):vec2(100.,-100.);
    float det=b*b-a*c;
    if(det<0.) return vec2(100.,-100.);
    return (-b+vec2(-1.,1.)*sqrt(det))/a;
  }
  void integrate(vec2 span,vec3 ray,float pixel,inout vec4 sum){
    if(span.y<=span.x || sum.a>.998) return;
    float lengthRay=span.y-span.x;
    float count=mix(12.,23.,detailQuality);
    float stepSize=lengthRay/count;
    vec3 l=normalize(lightRay);
    float forward=pow(max(0.,dot(ray,l)),6.);
    float incidence=max(.027,abs(l.y));
    float sigma=halfDepth/8.;
    float opening=abs(ray.y);
    float upper=smoothstep(-.035,.035,-l.y*ray.y);
    // Anchor unresolved grains to the dense midplane, independently of
    // the integration grid. Fade this sheet into the volume at grazing angles.
    float grain=0.;
    float resolved=detailQuality*smoothstep(.015,.13,opening);
    if(resolved>0.){
      vec3 mid=point-ray*(point.y/ray.y);
      float footprint=length(mid-eyeLocal)/(focalLength*sqrt(opening));
      grain=resolved*clumps(mid,footprint);
    }
    for(int i=0;i<23;i++){
      float weight=clamp(count-float(i),0.,1.);
      if(weight<=0. || sum.a>.998) break;
      vec3 p=point+ray*(span.x+(float(i)+.5*weight)*stepSize);
      float r=length(p.xz);
      float radial=abs(dot(p.xz,ray.xz))/max(.001,r);
      float localPixel=length(eyeLocal-p)/focalLength;
      float width=max(localPixel,stepSize*radial*.68);
      float depth=column(r,width);
      if(depth<.00001) continue;
      float local=detailQuality*(1.-smoothstep(.00016,.0011,localPixel));
      depth*=max(.04,1.+.83*grain);
      float y=p.y/sigma;
      float core=exp(-.5*y*y);
      float haze=.067*dustDensity*exp(-.058*y*y);
      float tau=.399*depth*(core+haze)*stepSize*weight/sigma;
      float a=(1.-sum.a)*(1.-exp(-tau));
      float sunward=.5-.5*tanh(.82*y*sign(l.y));
      float beam=exp(-depth*sunward/incidence);
      float shadow=globeLight(p,l,pixel)*unobscured(p)*fragmentLight(p,0.);
      float shine=mix(.11+.83*exp(-1.2*depth/incidence),.34+.55*min(depth,1.),upper);
      shine+=.24*beam+.39*forward+.56*forward*haze/(core+haze+.00001);
      float lines=1.+variation*(.17*sin(175.*r)*(1.-smoothstep(.005,.023,width))
                  +.069*sin(612.*r)*(1.-smoothstep(.001,.007,width)));
      vec3 rock=vec3(.46,.31,.21),frost=mix(vec3(.68,.52,.38),vec3(.99,.92,.81),smoothstep(.12,.65,depth));
      vec3 pigment=mix(rock,frost,ice);
      vec3 bounce=planetTint*(.015+.043*max(0.,dot(normalize(p),l)))/(r*r);
      vec3 lit=sunlight*shadow*shine*(.48+1.78*min(1.,depth))*lines;
      // Along the plane we see the loosely packed, partially shadowed edge.
      lit*=mix(.39,1.,smoothstep(.0,.15,opening));
      lit*=max(.07,1.-.25*local+1.43*grain);
      sum.rgb+=a*pigment*(lit+bounce+vec3(.008,.011,.016));
      sum.a+=a;
    }
  }
  void main(){
    vec3 ray=-normalize(viewRay);
    vec2 outer=cylinder(point.xz,ray.xz,band.y);
    float endY=abs(ray.y)<1.e-7?100.:(sign(ray.y)*halfDepth-point.y)/ray.y;
    vec2 span=vec2(max(0.,outer.x),min(endY,outer.y));
    // Stop before the opaque globe. Never integrate the far arc over it.
    float b=dot(point,ray),det=b*b+1.-dot(point,point);
    if(det>0. && b<0.) span.y=min(span.y,-b-sqrt(det));
    if(span.y<=span.x) discard;
    vec2 hole=cylinder(point.xz,ray.xz,band.x);
    vec4 sum=vec4(0.);
    float pixel=1./max(1.,pixelRadius);
    if(hole.x<hole.y){
      integrate(vec2(span.x,min(span.y,hole.x)),ray,pixel,sum);
      integrate(vec2(max(span.x,hole.y),span.y),ray,pixel,sum);
    }else integrate(span,ray,pixel,sum);
    if(sum.a<.0001) discard;
    vec3 color=mix(display(sum.rgb/sum.a),accent,.32*highlight);
    gl_FragColor=vec4(color,sum.a);
  }
`;
