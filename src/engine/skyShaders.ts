// Display-referred output. Both star and lens contributions use additive
// blending in the same space as the baked, raw RGB celestial photograph study.
export const screenVertex = /* glsl */ `
  uniform vec3 lightDirection;
  uniform float skySpread;
  varying vec3 ray;
  varying vec3 solar;
  varying vec2 focal;
  void main(){
    focal = vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
    ray = vec3(position.xy / (focal * skySpread),-1.);
    solar = mat3(viewMatrix)*lightDirection;
    gl_Position = vec4(position.xy,1.,1.);
  }
`;

// Apparent angular radius in radians. The disk is slightly larger than the
// Sun as seen from Earth to remain resolvable on narrow displays.
export const solarRadius = 0.0075;

export const fieldFragment = /* glsl */ `
  uniform sampler2D field;
  uniform mat3 galactic;
  uniform float visibility, exposure, skyLight;
  varying vec3 ray;
  varying vec3 solar;
  void main(){
    vec3 view = normalize(ray);
    vec3 d = galactic * (view * mat3(viewMatrix));
    vec2 uv = vec2(atan(d.x,-d.z)*.159154943,asin(clamp(d.y,-1.,1.))*.318309886)+.5;
    // Avoid sampling an entire mip level at the longitude seam.
    vec2 dx=dFdx(uv), dy=dFdy(uv);
    dx.x -= floor(dx.x+.5);
    dy.x -= floor(dy.x+.5);
    vec3 c = textureGrad(field,uv,dx,dy).rgb;
    vec3 low = textureGrad(field,uv,dx*4.,dy*4.).rgb;
    c = max(vec3(0.),c + .45*(c-low) - vec3(.007,.013,.029));
    float luma = dot(c,vec3(.30,.55,.15));
    // Dust is gently warm in the core, blue-grey at the edges. Preserve
    // dark lanes and leave room above the diffuse sky for resolved stars.
    c = mix(c,luma*vec3(1.,.984,.96),.28);
    c *= mix(vec3(.67,.83,.96),vec3(1.18,1.07,.93),smoothstep(.038,.31,luma));
    c *= pow(exposure,.78);
    c += vec3(.001,.002,.004);
    float distanceToSun = length(view-solar);
    float r = distanceToSun / ${solarRadius};
    float aa = max(.0001,fwidth(r));
    float disc = 1.-smoothstep(1.-aa*.5,1.+aa*.5,r);
    float limb = sqrt(max(0.,1.-r*r));
    c *= 1.-.83*visibility*exp(-r*.034);
    c += vec3(1.,.79,.50)*visibility*(.35*exp(-max(0.,r-1.)*.46)+.09*exp(-r*.074));
    c = mix(c,vec3(1.,.96,.85)+limb*.34,disc);
    gl_FragColor = vec4(c*skyLight,1.);
  }
`;

export const starVertex = /* glsl */ `
  attribute vec2 photometry;
  uniform float starSpread;
  uniform bool starTrails;
  uniform vec2 resolution;
  uniform vec3 lightDirection;
  uniform float visibility, exposure, skyLight;
  varying vec2 center;
  varying vec3 tint;
  varying float spread;
  varying float magnitude;
  varying vec3 trail;
  void main(){
    vec4 clip = projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
    // Move the actual catalogue. Temperature gives each star a fixed,
    // slightly different arrival rate without changing its final direction.
    float travel = 1.-pow(1.-starSpread, .75+.9*photometry.y);
    clip.xy *= travel;
    gl_Position = clip.xyww;
    center = (.5+.5*clip.xy/max(.00001,clip.w))*resolution;
    float m = photometry.x;
    float temperature = photometry.y;
    tint = mix(vec3(.65,.78,1.),vec3(1.,.96,.9),smoothstep(.0,.65,temperature));
    tint = mix(tint,vec3(1.,.67,.43),smoothstep(.75,1.,temperature));
    magnitude = m*pow(exposure,mix(.95,.44,smoothstep(.7,3.,m)))*(1.-.96*visibility*exp(-length(position-lightDirection)*6.));
    magnitude *= smoothstep(.01,.25,travel)*(1.+1.4*(1.-travel));
    spread = clamp(resolution.y/1000.,.85,1.8);
    gl_PointSize = ceil(3.+spread*(2.5+3.*m+20.*smoothstep(1.8,3.5,m)));
    // Extend a sparse subset of actual stars toward the release point.
    // Keep the whole stroke at sky depth, including its bright leading tip.
    trail = vec3(0.);
    if(starTrails && clip.w>0. && fract(temperature*137.5)<.024){
      vec2 radial = center-.5*resolution;
      float distance = length(radial);
      float strength = smoothstep(.025,.22,starSpread)*(1.-smoothstep(.48,.96,starSpread));
      float len = min(64.*spread,distance*.14*(1.-starSpread)*(.55+fract(m*71.)));
      strength*=smoothstep(1.,3.,len);
      if(strength>0.){
        vec2 tail = radial/max(1.,distance)*len;
        trail = vec3(tail/spread,strength*(.25+.55*fract(m*31.)));
        // Center the sprite halfway down the stroke to avoid clipping the tail.
        gl_Position.xy -= tail/resolution*clip.w;
        gl_PointSize += ceil(max(abs(tail.x),abs(tail.y)));
      }
    }
  }
`;

export const starFragment = /* glsl */ `
  varying vec2 center;
  varying vec3 tint;
  varying float spread;
  varying float magnitude;
  varying vec3 trail;
  void main(){
    // Continuous centre coordinates prevent one-pixel snapping during pans.
    vec2 q = (gl_FragCoord.xy-center)/spread;
    float r2 = dot(q,q);
    float m = magnitude;
    float core = exp(-r2/(.61+.14*m));
    float halo = .055*exp(-sqrt(r2)/(.72+.6*m));
    float spike = 0.;
    if(m>1.8){
      float a = min(abs(q.x),abs(q.y));
      spike = smoothstep(1.8,3.5,m)*.064*exp(-a*3.-sqrt(r2)*.23);
    }
    vec3 light = tint*m*(core+halo+spike);
    if(trail.z>0.){
      float along = clamp(-dot(q,trail.xy)/dot(trail.xy,trail.xy),0.,1.);
      vec2 delta = q+along*trail.xy;
      float line = exp(-dot(delta,delta)*2.3)*(1.-smoothstep(.05,1.,along));
      light += mix(tint,vec3(.78,.88,1.),.65)*trail.z*line;
    }
    gl_FragColor = vec4(light,1.);
  }
`;

export const lensFragment = /* glsl */ `
  uniform float visibility, exposure, skyLight;
  varying vec3 ray;
  varying vec3 solar;
  varying vec2 focal;
  void main(){
    vec2 source = solar.xy/max(.00001,-solar.z);
    vec2 edge = abs(source*focal);
    float inLens = 1.-smoothstep(1.,1.48,max(edge.x,edge.y));
    if(inLens<=0.) discard;
    vec2 delta = ray.xy-source;
    float r = length(normalize(ray)-solar) / ${solarRadius};
    float a = atan(delta.y,delta.x);
    float visible = sqrt(visibility)*inLens;
    // Exposed highlights scatter near-white light close to the disc, then
    // lose blue as the faint amber veil falls off across the frame.
    vec3 glow = vec3(1.,.91,.72)*(.86*exp(-r*.53)+.26*exp(-r*.13));
    glow += vec3(1.,.68,.40)*(.21*exp(-r*.040)+.08*exp(-r*.011));
    if(r<25.){
      float filaments = .5+.25*cos(39.*a+2.*sin(11.*a))+.25*cos(73.*a+sin(21.*a));
      float blades = pow(abs(cos(5.*a+.5)),84.);
      glow += vec3(1.,.76,.46)*(.13*filaments*exp(-.24*r)+.074*blades*exp(-.17*r));
    }
    float line = exp(-abs(delta.y)*950.)+.20*exp(-abs(delta.y)*190.);
    glow += vec3(1.,.75,.45)*.055*line*exp(-abs(delta.x)*6.);
    // Weak internal reflections follow the axis between sun and lens center.
    vec2 ghost = ray.xy+.43*source;
    float g = length(ghost);
    float mask = smoothstep(.04,.28,length(source));
    glow += mask*vec3(.13,.58,.55)*(.019*exp(-g*20.)+.014*exp(-abs(g-.043)*330.));
    glow += mask*vec3(.85,.33,.17)*.018*exp(-length(ray.xy+.76*source)*18.);
    gl_FragColor = vec4(glow*visible*skyLight,1.);
  }
`;
