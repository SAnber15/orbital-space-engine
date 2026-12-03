// All lengths in this shader are relative to a unit planet. Uniform parent
// scale lets the same optical model work at any engine distance.
export const vertex = /* glsl */ `
  uniform vec3 sunDirection;
  varying vec3 point, viewRay, lightRay;
  void main() {
    mat3 axes = transpose(mat3(modelMatrix));
    vec4 world = modelMatrix * vec4(position, 1.);
    point = position;
    viewRay = axes * (cameraPosition - world.xyz);
    lightRay = normalize(axes * sunDirection);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const film = /* glsl */ `
  varying vec3 point, viewRay, lightRay;
  const vec3 sunlight = vec3(1., .95, .86);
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

export const limb =
  air +
  /* glsl */ `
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
    gl_FragColor = vec4(display(glow),opacity);
  }
`;
