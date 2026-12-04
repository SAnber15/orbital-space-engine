// All lengths in this shader are relative to a unit planet. Uniform parent
// scale lets the same optical model work at any engine distance.
export const vertex = /* glsl */ `
  uniform vec3 sunDirection;
  uniform float meshBlend;
  attribute vec3 parentA,parentB;
  #ifdef DISPLACE
    uniform sampler2D detailMap;
    uniform float spin,reliefScale,nearDetail;
    // Stereographic dilation about the eye-facing pole redistributes the
    // existing sphere without opening a seam or changing its outer radius.
    vec3 concentrate(vec3 p,vec3 axis) {
      float k=mix(1.,.155,nearDetail), z=dot(p,axis), a=1.+k*k,b=1.-k*k;
      return (2.*k*(p-z*axis)+(a*z+b)*axis)/(a+b*z);
    }
    float elevation(vec3 p) {
      float c=cos(spin),s=sin(spin);
      vec3 n=vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z);
      vec2 uv=vec2(atan(n.z,-n.x)*.159154943,asin(clamp(n.y,-1.,1.))*.318309886+.5);
      float level=2.-1.30*nearDetail;
      float h=textureLod(detailMap,uv,level).b;
      vec2 polar=vec2(.45,.53)+n.xz*vec2(.20,.32);
      h=mix(h,textureLod(detailMap,polar,level).b,smoothstep(.89,.985,abs(n.y)));
      #ifdef ICE
        return .005*(h-.48)*reliefScale;
      #elif defined(OCEAN)
        return .003*max(0.,h-.48)*textureLod(detailMap,uv,level).r*reliefScale;
      #else
        return .016*(h-.48)*reliefScale;
      #endif
    }
  #endif
  varying vec3 point, viewRay, lightRay;
  vec3 displaced(vec3 p,vec3 eye){
    #ifdef DISPLACE
      p=concentrate(p,eye);
      p*=1.+elevation(p);
    #endif
    return p;
  }
  void main() {
    mat3 axes = transpose(mat3(modelMatrix));
    vec3 eye=normalize(axes*(cameraPosition-modelMatrix[3].xyz));
    point=displaced(position,eye);
    if(meshBlend<1. && any(notEqual(parentA,parentB))){
      // Interpolate after displacement. Interpolating height first would
      // still move the silhouette on the frame where the grid doubles.
      vec3 coarse=.5*(displaced(parentA,eye)+displaced(parentB,eye));
      point=mix(coarse,point,meshBlend);
    }
    vec4 world = modelMatrix * vec4(point, 1.);
    viewRay = axes * (cameraPosition - world.xyz);
    lightRay = normalize(axes * sunDirection);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

// Shared by the disk, limb and rings. The renderer sends one quality weight
// per body (0 for the cheapest pass, 1 for all close-range samples).
export const film = /* glsl */ `
  varying vec3 point, viewRay, lightRay;
  uniform float detailQuality, highlight;
  const vec3 accent = vec3(.54,.83,1.);
  const vec3 sunlight = vec3(1., .95, .86);
  #if BLOCKERS > 0
    uniform vec4 blockers[BLOCKERS];
    // Fraction of the finite solar disk visible past a circular occluder.
    // Work in apparent solar radii. Only partial eclipses need the lens area.
    float visibleDisk(float d,float radius) {
      if(d>=1.+radius) return 1.;
      if(d<=abs(1.-radius)) return max(0.,1.-radius*radius);
      float x=(d*d+1.-radius*radius)/(2.*d);
      float y=sqrt(max(0.,1.-x*x));
      float lens=acos(clamp(x,-1.,1.))
                +radius*radius*acos(clamp((d-x)/radius,-1.,1.))-d*y;
      return clamp(1.-lens/3.14159265,0.,1.);
    }
  #endif
  float unobscured(vec3 p) {
    float f=1.;
    #if BLOCKERS > 0
      for(int i=0;i<BLOCKERS;i++){
        vec3 d=blockers[i].xyz-p;
        float z=dot(d,lightRay);
        if(z<=0.) continue;
        float penumbra=max(.00001,z*SUN_RADIUS);
        f*=visibleDisk(length(cross(d,lightRay))/penumbra,blockers[i].w/penumbra);
      }
    #endif
    return f;
  }
  // A soft shoulder preserves colour in bright cloud decks and ocean glints.
  vec3 display(vec3 radiance) {
    vec3 c = max(vec3(0.), radiance);
    c = c * (2.51*c + .03) / (c * (2.43*c + .59) + .14);
    c = clamp(c, 0., 1.);
    vec3 srgb = mix(12.92*c, 1.055*pow(c, vec3(1./2.4))-.055,
                    step(vec3(.0031308), c));
    float grain = fract(52.982*fract(dot(gl_FragCoord.xy, vec2(.06711,.00584))));
    return srgb+(grain-.5)/255.;
  }
`;

// Integrate single scattering along the actual visible chord. The same
// integral covers the sky above the limb and the haze over the ground.
// The scale heights and optical depths are art-directed and exaggerated
// slightly to remain visible when a whole planet is only a few pixels wide.
const scattering = /* glsl */ `
  uniform vec3 rayleighDepth;
  uniform float scaleHeight, aerosolDepth;
  const float top = 1.05;

  // Molecular air extends above the denser low aerosol layer. Use the same
  // scale heights on the sunlight path and on the path back to the lens.
  const float aerosolHeightRatio=.34;
  vec2 column(float mu,vec2 heights) {
    return 1. / (.5*mu + sqrt(.25*mu*mu + .64*heights));
  }
  vec3 solarTransmission(float altitude, float mu) {
    float radius=1.+altitude;
    float horizon=-sqrt(max(0.,1.-1./(radius*radius)));
    float visible=smoothstep(-SUN_RADIUS,SUN_RADIUS,mu-horizon);
    if(visible<=0.) return vec3(0.);
    vec2 heights=scaleHeight*vec2(1.,aerosolHeightRatio);
    vec2 depth=exp(-altitude/heights)*column(abs(mu),heights);
    if (mu < 0.) {
      float tangentHeight=radius*sqrt(max(0.,1.-mu*mu))-1.;
      depth=2.*exp(-max(0.,tangentHeight)/heights)*column(0.,heights)-depth;
    }
    return visible*exp(-rayleighDepth*depth.x-aerosolDepth*depth.y);
  }
  // Number samples outward from the densest point. As quality changes, a
  // partial interval appears at the thin outer edge, keeping sunrise steady.
  float sampleDistance(float offset, bool chord) {
    float t=clamp(offset,-1.,1.);
    return chord ? .5+.5*t*abs(t) : 1.-t*t;
  }
  vec3 atmosphere(vec3 start, vec3 inward, float distanceToEnd, bool chord, out vec3 transmission) {
    float angle = dot(inward,lightRay);
    float rayPhase = .75*(1.+angle*angle);
    // Henyey-Greenstein forward lobe for sunward haze.
    float miePhase = .39 / pow(max(.048,1.61-1.56*angle),1.5);
    vec3 sum = vec3(0.);
    transmission = vec3(1.);
    vec3 sky=rayleighDepth/max(.015,max(rayleighDepth.r,max(rayleighDepth.g,rayleighDepth.b)));
    float samples=mix(8.,12.,detailQuality)*(chord ? .5 : 1.);
    float center=ceil(samples);
    int steps=int(center)*(chord ? 2 : 1);
    for(int i=0;i<12;i++) {
      if(i>=steps) break;
      float a = sampleDistance((float(i)-center)/samples,chord);
      float b = sampleDistance((float(i+1)-center)/samples,chord);
      float t = (a+b)*.5;
      float ds = distanceToEnd*(b-a);
      vec3 samplePoint = start + inward*(distanceToEnd*t);
      float r = length(samplePoint);
      float h = max(0.,r-1.);
      float mu = dot(samplePoint,lightRay)/r;
      vec3 sun = solarTransmission(h,mu)*unobscured(samplePoint);
      vec3 molecular = rayleighDepth*exp(-h/scaleHeight)/scaleHeight;
      float mistHeight=scaleHeight*aerosolHeightRatio;
      float mist=aerosolDepth*exp(-h/mistHeight)/mistHeight;
      vec3 extinction = molecular + mist;
      vec3 through = exp(-extinction*ds);
      // Approximate skylight scattered back into shadow. Its colour follows
      // the body's air profile, including the dusty red and icy atmospheres.
      vec3 diffuse=(.024+.18*sky)*smoothstep(-.22,.12,mu);
      vec3 source = (rayPhase*molecular + miePhase*mist)*sunlight*sun + diffuse*molecular;
      sum += transmission*(1.-through)*source/max(extinction,vec3(1.e-7));
      transmission *= through;
    }
    return sum*.255;
  }
`;

export const air = film + scattering;

export const limbMain = /* glsl */ `
  void main() {
    // This is the back surface of the outer shell. Opaque ground already
    // hides its central disk. Intersect the ideal sphere to avoid a polygonal
    // cutoff as the viewing angle becomes tangent.
    vec3 towardEye = normalize(viewRay);
    vec3 closest = point - towardEye*dot(point,towardEye);
    float halfPath = sqrt(max(0.,top*top-dot(closest,closest)));
    vec3 through;
    vec3 glow = atmosphere(closest+towardEye*halfPath, -towardEye, 2.*halfPath, true, through);
    float opacity = 1.-dot(through,vec3(.22,.62,.16));
    #ifdef CLOUDS
      vec4 cloud=weatherLimb(closest,towardEye,lightRay);
      glow=glow*(1.-.30*cloud.a)+cloud.rgb*sqrt(through)*mix(.05,1.,unobscured(closest));
      opacity=1.-(1.-opacity)*(1.-cloud.a);
    #endif
    gl_FragColor = vec4(display(glow),opacity);
  }
`;
