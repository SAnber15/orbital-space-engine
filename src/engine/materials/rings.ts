import { film } from "./air.js";

export const ringProfile = /* glsl */ `
  uniform sampler2D ringMap;
  // The same radial optical-depth profile casts the rings' shadow onto
  // the globe and controls both light transmission and visible particles.
  // Filter narrow waves by the larger of a pixel and the solar disk.
  // Each frequency has a different spacing drift along the belt.
  float ringlets(float r,float width) {
    float wave=sin(91.*r)+.41*sin(210.*r);
    float fine=sin(4120.*r+4.*wave)*(1.-smoothstep(.00022,.00072,width));
    float gaps=sin(12700.*r+6.*wave)*(1.-smoothstep(.00007,.00024,width));
    return 1.+.13*fine+.085*gaps+.095*sin(1320.*r+2.*wave)*(1.-smoothstep(.0007,.0023,width));
  }
  float ringDepth(float radius) {
    float s = (radius-1.17)/.62;
    float depth = texture2D(ringMap,vec2(s,.5)).r;
    return depth*ringlets(radius,fwidth(radius))*smoothstep(0.,.004,s)*(1.-smoothstep(.996,1.,s));
  }
  // Project the finite sun onto the ring plane. Filtering across that
  // footprint lets narrow gaps light the globe without razor-edged stripes.
  float ringShadow(vec3 n,vec3 l) {
    float t=-n.y/(abs(l.y)<.00001?.00001:l.y);
    float s=(length(n+t*l)-1.17)/.62;
    float width=abs(t)*SUN_RADIUS/(.62*max(.04,abs(l.y)));
    float footprint=max(fwidth(s),width);
    if(t<=0. || s < -width || s > 1.+width) return 1.;
    vec2 dx=vec2(footprint,0.);
    float depth=textureGrad(ringMap,vec2(s,.5),dx,vec2(0.)).r;
    depth*=ringlets(1.17+.62*s,.62*footprint);
    float edge=max(.004,footprint);
    depth*=smoothstep(-edge,edge,s)*(1.-smoothstep(1.-edge,1.+edge,s));
    return .038+.962*exp(-1.35*depth/max(.04,abs(l.y)));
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
    float opacity = 1.-exp(-1.1*depth/max(.035,abs(v.y)));
    float incidence = max(.04,abs(l.y));
    float transmitted = exp(-1.2*depth/incidence);
    float penumbra = abs(dot(point,l))*SUN_RADIUS + 1.5*width;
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
    gl_FragColor = vec4(mix(display(radiance),accent,.32*highlight),opacity);
  }
`;
