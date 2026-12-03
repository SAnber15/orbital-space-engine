import { air, film, limbMain } from "./air.js";
import { weather } from "./weather.js";
import { terrain } from "./terrain.js";

const ringProfile = /* glsl */ `
  uniform sampler2D ringMap;
  // The same radial optical-depth profile casts the rings' shadow onto
  // the globe and controls both light transmission and visible particles.
  float ringDepth(float radius) {
    float s = (radius-1.17)/.62;
    float depth = texture2D(ringMap,vec2(s,.5)).r;
    return depth*smoothstep(0.,.004,s)*(1.-smoothstep(.996,1.,s));
  }
`;

export const rings =
  film +
  ringProfile +
  /* glsl */ `
  void main() {
    vec3 v = normalize(viewRay), l = lightRay;
    float r = length(point);
    float depth = ringDepth(r);
    float width = fwidth(r);
    // Fine divisions resolve only as the camera approaches the ring plane.
    depth *= 1.+.09*sin(4120.*r)*(1.-smoothstep(.0003,.0017,width));
    float opacity = 1.-exp(-1.1*depth/max(.035,abs(v.y)));
    float incidence = max(.04,abs(l.y));
    float transmitted = exp(-1.2*depth/incidence);
    float penumbra = .052 + 1.5*width;
    float shadow = dot(point,l)<0. ?
      smoothstep(1.-penumbra,1.+penumbra,length(cross(point,l))) : 1.;
    float forward = pow(max(0.,-dot(v,l)),5.);
    float energy = l.y*v.y<0. ?
      .12+.88*transmitted+.48*forward : .34+.55*depth+.13*forward;
    vec3 dust = mix(vec3(.64,.47,.31), vec3(.98,.88,.72),smoothstep(.16,.64,depth));
    dust = mix(dust,vec3(.69,.64,.58),smoothstep(1.57,1.67,r)*.64);
    // Denser ice bands reflect more light on both faces. A dim blue
    // planet-facing component remains visible across the umbra.
    energy *= (.55 + 2.03*depth) * (1.+.22*sin(175.*r)*(1.-smoothstep(.005,.023,width))+.075*sin(612.*r)*(1.-smoothstep(.001,.007,width)));
    vec3 radiance = dust*(vec3(.024,.031,.043)*(.62+depth) + sunlight*shadow*energy*unobscured(point));
    gl_FragColor = vec4(display(radiance),opacity);
  }
`;

const sampling = /* glsl */ `
  uniform sampler2D terrainMap, detailMap, grains;
  uniform vec3 tint;
  uniform float spin, wind;

  vec3 rotatePole(vec3 n,float radians) {
    float c=cos(radians),s=sin(radians);
    return vec3(c*n.x+s*n.z,n.y,-s*n.x+c*n.z);
  }
  vec2 longitudeLatitude(vec3 n) {
    return vec2(atan(n.z,-n.x)*.159154943,asin(clamp(n.y,-1.,1.))*.318309886+.5);
  }
  // Unwrap longitude derivatives at the seam before selecting a mip.
  vec2 uvGradient(vec2 d) {
    return vec2(d.x-floor(d.x+.5),d.y);
  }
  vec3 sampleMap(sampler2D image,vec2 uv) {
    return textureGrad(image,uv,uvGradient(dFdx(uv)),uvGradient(dFdy(uv))).rgb;
  }
  // Packed adjacent slices turn one bilinear texture read into smooth
  // 3D value noise. Fade unresolved octaves to avoid shimmer in motion.
  float noiseAt(vec3 p,float footprint) {
    vec3 cell = floor(p);
    vec3 f = fract(p);
    f = f*f*(3.-2.*f);
    vec2 coord = cell.xy + cell.z*vec2(37.,17.) + f.xy;
    vec2 pair = textureLod(grains,(coord+.5)/256.,0.).rg;
    return (mix(pair.x,pair.y,f.z)-.5)*(1.-smoothstep(.45,1.5,footprint));
  }
  float grain(vec3 n,float frequency) {
    vec3 p=n*frequency;
    return noiseAt(p,max(length(dFdx(p)),length(dFdy(p))));
  }
  vec2 tiled(vec2 uv,vec2 repeats) {
    uv*=repeats;
    return vec2(uv.x,abs(2.*fract(.5*uv.y)-1.));
  }
  // Recover a world tangent gradient from the projected surface footprint.
  // This lets a second and third scale of the existing relief map resolve
  // individual crater rims and ice fissures during a steep approach.
  vec3 perturb(vec3 n,vec3 normal,float height) {
    vec3 dx=dFdx(n),dy=dFdy(n);
    vec3 x=cross(dy,n),y=cross(n,dx);
    float determinant=dot(dx,x);
    vec3 slope=(dFdx(height)*x+dFdy(height)*y)*sign(determinant);
    return normalize(normal-slope/max(1.e-12,abs(determinant)));
  }
  vec3 relief(vec3 n,vec2 uv,float strength) {
    vec2 texel=1./vec2(textureSize(detailMap,0));
    float dx = sampleMap(detailMap,uv+vec2(texel.x,0.)).b
             - sampleMap(detailMap,uv-vec2(texel.x,0.)).b;
    float dy = sampleMap(detailMap,uv+vec2(0.,texel.y)).b
             - sampleMap(detailMap,uv-vec2(0.,texel.y)).b;
    vec3 east = normalize(vec3(n.z,0.,-n.x)+vec3(1.e-6,0.,0.));
    vec3 north = cross(n,east);
    return normalize(n-strength*(dx*east/max(.46,length(n.xz))+dy*north));
  }
`;

const ocean = /* glsl */ `
  // A rough microfacet ocean picks up a long solar reflection where the
  // half-vector aligns with the local wave normal. Land masks the glint.
  vec3 oceanLight(vec3 n,vec3 v,vec3 l,vec2 uv,vec3 albedo,vec3 direct,vec3 fill) {
    float land=sampleMap(detailMap,uv).r;
    float rough=grain(n,79.)+.52*grain(n,383.)+.31*grain(n,1900.);
    vec3 normal=relief(n,uv,2.2*reliefScale*land*(1.-smoothstep(.94,.99,abs(n.y))));
    normal=perturb(n,normal,.000038*rough*land*reliefScale);
    float day=max(0.,dot(n,l)),mu=max(.001,dot(n,v));
    vec3 h=normalize(v+l);
    float fresnel=.021+.979*pow(1.-max(0.,dot(v,h)),5.);
    float a=clamp(.072+.064*rough,.038,.13);
    float nh=max(0.,dot(n,h));
    float d=1.+nh*nh*(a*a-1.);
    float distribution=a*a/(3.14159*d*d);
    float geometry=1./max(.016,2.*(mu*mix(day,1.,a)+day*mix(mu,1.,a)));
    vec3 surface=albedo*(fill+direct*max(0.,dot(normal,l)))*(1.+.20*rough*land);
    surface+=(1.-land)*direct*(day*fresnel*distribution*geometry);
    surface+=(1.-land)*vec3(.003,.013,.035)*pow(1.-mu,3.)*smoothstep(-.1,.25,dot(n,l));
    return surface;
  }
`;

const gas = /* glsl */ `
  // Advect fine ammonia filaments along the latitude bands. Shear changes
  // direction across jets, with soft eddies that also shade the lower deck.
  vec3 gasLight(vec3 n,vec3 l,vec2 uv,vec3 direct,vec3 fill){
    float latitude=n.y;
    float jet=sin(latitude*47.+.6*sin(latitude*76.));
    vec3 q=rotatePole(n,.012*jet+.6*wind*jet);
    vec3 shear=q*vec3(.38,1.,.38);
    float plume=grain(q,56.)+.47*grain(q,151.)+.19*grain(q,330.);
    shear.y+=.008*plume;
    float wisps=grain(shear,410.)+.53*grain(shear,1370.)+.32*grain(shear,3600.);
    // A long-lived anticyclone deflects the surrounding jets. Wind its
    // cloud bands more tightly near the eye, fading into the ambient flow.
    vec2 center=vec2(-.083,.603);
    vec2 span=vec2(.032,.026);
    vec2 offset=uv-center;
    offset.x-=floor(offset.x+.5);
    vec2 eddy=offset/span+vec2(.045,.073)*plume;
    float radius=length(eddy);
    float curl=4.6*exp(-1.58*radius*radius);
    vec2 swirl=mat2(cos(curl),sin(curl),-sin(curl),cos(curl))*eddy;
    vec2 belt=uv+(swirl-eddy)*span+vec2(.004*jet,.0017*plume+.0006*wisps);
    vec3 base=pow(sampleMap(terrainMap,belt),vec3(2.2));
    float storm=smoothstep(.04,.59,plume+.66*wisps);
    base=mix(base,vec3(.34,.26,.19),.13);
    base=mix(base,vec3(.87,.80,.65),.16*storm);
    float edge=radius+.062*wisps+.036*plume;
    float arc=sin(26.*edge+3.*swirl.x+3.2*plume);
    vec3 ochre=vec3(.46,.165,.065)*(.9+.14*arc+.38*wisps+.18*plume);
    base=mix(base,ochre,.69*(1.-smoothstep(.42,.88,edge)));
    base+=vec3(.12,.099,.068)*(1.-smoothstep(.0,.17,abs(edge-.83)));
    base*=1.+.21*wisps;
    vec3 normal=perturb(n,n,.000085*(plume+.4*wisps));
    float diffuse=.8*max(0.,dot(n,l))+.2*max(0.,dot(normal,l));
    return base*(fill+direct*pow(diffuse,.78));
  }
`;

export const limb = air + sampling + weather + limbMain;
export const globe =
  air +
  ringProfile +
  sampling +
  weather +
  terrain +
  ocean +
  gas +
  /* glsl */ `
  void main() {
    vec3 n=normalize(point),v=normalize(viewRay),l=lightRay;
    float day=dot(n,l),mu=max(0.,dot(n,v));
    vec3 transmission=vec3(1.),haze=vec3(0.),direct=1.28*sunlight;
    #ifndef AIRLESS
      float distanceToSky=sqrt(mu*mu+top*top-1.)-mu;
      haze=atmosphere(n+distanceToSky*v,-v,distanceToSky,false,transmission);
      direct*=solarTransmission(max(0.,length(point)-1.),day);
    #endif
    float lit=unobscured(point);
    #ifdef RINGS
      float t=-n.y/(abs(l.y)<.00001?.00001:l.y);
      float depth=ringDepth(length(n+t*l));
      if(t>0.)lit*=.038+.962*exp(-1.35*depth/max(.04,abs(l.y)));
    #endif
    vec3 fill=vec3(.022,.030,.049);
    n=rotatePole(n,spin);
    l=rotatePole(l,spin);
    v=rotatePole(v,spin);
    vec2 uv=longitudeLatitude(n);
    vec3 albedo=pow(sampleMap(terrainMap,uv),vec3(2.2));
    vec3 surface;
    #ifdef OCEAN
      albedo=mix(albedo,vec3(.63,.73,.82)*(.97+.06*grain(n,170.)),smoothstep(.96,.995,abs(n.y)));
      surface=oceanLight(n,v,l,uv,albedo,direct,fill);
    #elif defined(RINGED)
      surface=gasLight(n,l,uv,direct,fill);
    #else
      surface=terrainLight(n,v,l,uv,albedo,direct,fill);
    #endif
    surface*=tint;
    #ifdef CLOUDS
      surface=applyWeather(surface,n,v,l,fill);
    #endif
    vec3 radiance=surface*transmission*mix(.046,1.,lit)+haze*mix(.14,1.,lit);
    gl_FragColor=vec4(display(radiance),1.);
  }
`;
