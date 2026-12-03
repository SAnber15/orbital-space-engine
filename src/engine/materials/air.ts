// All lengths in this shader are relative to a unit planet. Uniform parent
// scale lets the same optical model work at any engine distance.
export const vertex = /* glsl */ `
  uniform vec3 sunDirection;
  #ifdef DISPLACE
    uniform sampler2D detailMap;
    uniform float spin,reliefScale;
    float elevation(vec3 p) {
      float c=cos(spin),s=sin(spin);
      vec3 n=vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z);
      vec2 uv=vec2(atan(n.z,-n.x)*.159154943,asin(clamp(n.y,-1.,1.))*.318309886+.5);
      float h=textureLod(detailMap,uv,2.).b;
      vec2 polar=vec2(.45,.53)+n.xz*vec2(.20,.32);
      h=mix(h,textureLod(detailMap,polar,2.).b,smoothstep(.89,.985,abs(n.y)));
      #ifdef ICE
        return .005*(h-.48)*reliefScale;
      #elif defined(OCEAN)
        return .003*max(0.,h-.48)*textureLod(detailMap,uv,2.).r*reliefScale;
      #else
        return .016*(h-.48)*reliefScale;
      #endif
    }
  #endif
  varying vec3 point, viewRay, lightRay;
  void main() {
    mat3 axes = transpose(mat3(modelMatrix));
    point=position;
    #ifdef DISPLACE
      point*=1.+elevation(position);
    #endif
    vec4 world = modelMatrix * vec4(point, 1.);
    viewRay = axes * (cameraPosition - world.xyz);
    lightRay = normalize(axes * sunDirection);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const film = /* glsl */ `
  varying vec3 point, viewRay, lightRay;
  const vec3 sunlight = vec3(1., .95, .86);
  #if BLOCKERS > 0
    uniform vec4 blockers[BLOCKERS];
  #endif
  float unobscured(vec3 p) {
    float f=1.;
    #if BLOCKERS > 0
      for(int i=0;i<BLOCKERS;i++){
        vec3 d=blockers[i].xyz-p;
        float z=dot(d,lightRay);
        float penumbra=max(.00001,z*SUN_RADIUS);
        float edge=length(cross(d,lightRay))-blockers[i].w;
        float coverage=min(1.,pow(blockers[i].w/penumbra,2.));
        if(z>0.)f*=1.-coverage*(1.-smoothstep(-penumbra,penumbra,edge));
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

  // Approximate the outgoing column of an exponential spherical atmosphere.
  // Far below the horizon the planet itself blocks the incident ray.
  float column(float mu) {
    return 1. / (.5*mu + sqrt(.25*mu*mu + .64*scaleHeight));
  }
  vec3 solarTransmission(float altitude, float mu) {
    float tangentHeight = altitude - .5*min(mu,0.)*min(mu,0.);
    float visible = smoothstep(-.002, .001, tangentHeight);
    float depth = exp(-altitude/scaleHeight) * column(abs(mu));
    if (mu < 0.) {
      depth = 2.*exp(-max(0.,tangentHeight)/scaleHeight)*column(0.) - depth;
    }
    return visible * exp(-(rayleighDepth+aerosolDepth)*depth);
  }
  // Concentrate samples around the lowest altitude on each ray. That is
  // the midpoint for an unobstructed chord and the endpoint over ground.
  float sampleDistance(float t, bool chord) {
    float centered=2.*t-1.;
    return chord ? .5+.5*centered*abs(centered) : 1.-(1.-t)*(1.-t);
  }
  vec3 atmosphere(vec3 start, vec3 inward, float distanceToEnd, bool chord, out vec3 transmission) {
    float angle = dot(inward,lightRay);
    float rayPhase = .75*(1.+angle*angle);
    // Henyey-Greenstein forward lobe for sunward haze.
    float miePhase = .39 / pow(max(.048,1.61-1.56*angle),1.5);
    vec3 sum = vec3(0.);
    transmission = vec3(1.);
    const int steps = 8;
    for(int i=0;i<steps;i++) {
      float a = sampleDistance(float(i)/float(steps),chord);
      float b = sampleDistance(float(i+1)/float(steps),chord);
      float t = (a+b)*.5;
      float ds = distanceToEnd*(b-a);
      vec3 samplePoint = start + inward*(distanceToEnd*t);
      float r = length(samplePoint);
      float h = max(0.,r-1.);
      float mu = dot(samplePoint,lightRay)/r;
      vec3 sun = solarTransmission(h,mu);
      vec3 molecular = rayleighDepth*exp(-h/scaleHeight)/scaleHeight;
      float mist = aerosolDepth*exp(-h/(scaleHeight*.34))/(scaleHeight*.34);
      vec3 extinction = molecular + mist;
      vec3 through = exp(-extinction*ds);
      // Weak diffuse skylight softens the twilight boundary.
      vec3 diffuse = vec3(.04,.12,.23)*smoothstep(-.25,.16,mu);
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
      glow=glow*(1.-.30*cloud.a)+cloud.rgb*sqrt(through);
      opacity=1.-(1.-opacity)*(1.-cloud.a);
    #endif
    gl_FragColor = vec4(display(glow*mix(.05,1.,unobscured(closest))),opacity);
  }
`;
