import { air, film } from "./air";

const ringProfile = /* glsl */ `
  uniform sampler2D detailMap;
  // The same radial optical-depth profile casts the rings' shadow onto
  // the globe and controls both light transmission and visible particles.
  float ringDepth(float radius) {
    float s = (radius-1.17)/.62;
    float depth = texture2D(detailMap,vec2(s,.5)).r;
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
    vec3 radiance = dust*(vec3(.024,.031,.043)*(.62+depth) + sunlight*shadow*energy);
    gl_FragColor = vec4(display(radiance),opacity);
  }
`;

const sampling = /* glsl */ `
  uniform sampler2D terrainMap, grains;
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
  // Project onto elevated weather shells. View parallax and offset cloud
  // shadows follow the same wind field as the underlying weather pattern.
  vec3 projectWeather(vec3 n,vec3 ray,float altitude) {
    float mu=dot(n,ray);
    float path=sqrt(mu*mu+2.*altitude+altitude*altitude)-mu;
    return normalize(n+path*ray);
  }
  float weather(vec3 n) {
    vec2 uv=longitudeLatitude(n);
    // A second planar chart across each pole prevents the weather from
    // pinching into radial spokes where all longitudes meet.
    float cap=smoothstep(.89,.984,abs(n.y));
    vec2 polar=vec2(.38,.50)+n.xz*vec2(.20,.32);
    float base=mix(sampleMap(detailMap,uv).g,sampleMap(detailMap,polar).g,cap);
    // Fold a second copy of the weather field into the large-scale
    // fronts at a smaller angular scale. This supplies wispy filaments
    // even near the limb where the base texture spans only a few texels.
    float wisps=mix(sampleMap(detailMap,tiled(uv,vec2(9.,5.))).g,
                    sampleMap(detailMap,tiled(polar,vec2(9.,5.))).g,cap);
    float cells=.72*grain(n,312.)+.80*grain(n,778.)+.68*grain(n,1930.)+.45*grain(n,5460.);
    return clamp(base*(.64+.29*wisps)+cells*(.12+.78*base),0.,1.);
  }
  vec3 oceanLight(vec3 n,vec3 v,vec3 l,vec2 uv,vec3 albedo,vec3 direct,vec3 fill) {
    float land=sampleMap(detailMap,uv).r;
    vec3 normal=relief(n,uv,1.7*land*(1.-smoothstep(.94,.99,abs(n.y))));
    float day=dot(n,l),mu=max(0.,dot(n,v));
    vec3 halfVector=normalize(v+l);
    float fresnel=.025+.975*pow(1.-max(0.,dot(v,halfVector)),5.);
    float roughness=.94+.27*grain(n,145.)+.22*grain(n,880.);
    float glint=pow(max(0.,dot(n,halfVector)),410.*roughness);
    vec3 surface = albedo*(fill+direct*max(0.,dot(normal,l)));
    surface += (1.-land)*direct*fresnel*glint*12.;
    surface += (1.-land)*vec3(.003,.013,.035)*pow(1.-mu,3.)*smoothstep(-.1,.25,day);
    vec3 cloudPoint=projectWeather(n,v,.0019);
    vec3 moving=rotatePole(cloudPoint,wind);
    float density=weather(moving);
    float cover=smoothstep(.018,.73,density);
    float shadow=smoothstep(.03,.73,weather(rotatePole(projectWeather(n,l,.0019),wind)));
    surface *= 1.-.74*shadow;
    // Puffy decks shade their lee slopes. A thin layer of faster cirrus
    // catches light several kilometres above the lower cloud mass.
    float overhead=weather(rotatePole(projectWeather(cloudPoint,l,.00055),wind));
    vec3 highPoint=rotatePole(projectWeather(n,v,.0032),1.23*wind+1.18);
    float cirrus=weather(highPoint);
    float muSun=dot(cloudPoint,l);
    vec3 cloudSun=solarTransmission(.0023,muSun)*sunlight;
    float forward=pow(max(0.,-dot(v,l)),10.);
    float illumination=(.105+max(0.,muSun))*(1.09-.93*overhead+.28*density);
    // A cool secondary light lifts the night-side cloud relief. Estimate
    // self-shadowing along that direction from the same height field.
    vec3 bounce=rotatePole(normalize(vec3(-.94,.35,-.23)),spin+wind);
    float lee=weather(normalize(moving+.0017*bounce));
    float slope=clamp(.49+2.4*(density-lee),.04,1.);
    float night=1.-smoothstep(-.10,.19,muSun);
    // Lower the apparent fill when the bright dayside dominates the
    // view, approximating the exposure change between orbit and sunrise.
    float exposure=.18+.82*smoothstep(.14,.79,-dot(v,l));
    vec3 moon=vec3(.082,.184,.43)*exposure*(.68+.32*max(0.,dot(moving,bounce)));
    vec3 twilight=vec3(.32,.12,.04)*smoothstep(-.29,-.015,muSun)*forward;
    vec3 cloud = vec3(.89,.94,1.)*(.34*fill+vec3(.015,.025,.048)*smoothstep(-.19,.2,muSun));
    cloud += night*(moon+twilight)*slope*(.54+.7*density);
    cloud += cloudSun*(illumination+.33*forward*(1.-.78*cover));
    vec3 result=mix(surface,cloud,cover*.97);
    vec3 high=cloudSun*(.21+.64*max(0.,muSun)+.42*forward)+fill;
    high+=night*(moon*.64+twilight)*(.38+.5*grain(highPoint,1080.));
    result=mix(result,high,.36*smoothstep(.13,.81,cirrus));
    // A long, grazing path picks up blue light from the upper sky, even
    // where the lower decks have already passed into shadow.
    float dusk=smoothstep(-.65,-.025,muSun)*night;
    return result + vec3(.002,.019,.089)*dusk*(.40+.60*cover);
  }
`;

export const globe =
  air +
  ringProfile +
  sampling +
  ocean +
  /* glsl */ `
  void main() {
    vec3 n=normalize(point),v=normalize(viewRay),l=lightRay;
    float day=dot(n,l),mu=max(0.,dot(n,v));
    float distanceToSky=sqrt(mu*mu+top*top-1.)-mu;
    vec3 transmission;
    vec3 haze=atmosphere(n+distanceToSky*v,-v,distanceToSky,false,transmission);
    vec3 direct=1.28*sunlight*solarTransmission(0.,day);
    // A cool, weak bounce represents unresolved reflected light from the
    // surrounding system. It retains some structure on the night side.
    vec3 fill=vec3(.038,.047,.075);
    n=rotatePole(n,spin);
    l=rotatePole(l,spin);
    v=rotatePole(v,spin);
    vec2 uv=longitudeLatitude(n);
    #ifdef ICE
      // Break up long baked lines with continuous lateral displacement.
      uv+=vec2(.006,.003)*(grain(n,32.)+.33*grain(n,91.)+.09*grain(n,281.));
    #endif
    vec3 albedo=pow(sampleMap(terrainMap,uv),vec3(2.2));
    vec3 surface;
    #ifdef OCEAN
      albedo=mix(albedo,vec3(.63,.73,.82)*(.97+.06*grain(n,170.)),smoothstep(.96,.995,abs(n.y)));
      surface=oceanLight(n,v,l,uv,albedo,direct,fill);
    #elif defined(RINGED)
      float t=-n.y/(abs(l.y)<.00001?.00001:l.y);
      float depth=ringDepth(length(n+t*l));
      float lit=t>0.?.055+.945*exp(-1.35*depth/max(.04,abs(l.y))):1.;
      // Fine wind shear breaks the large baked belts at close range.
      vec3 stream=n*vec3(.22,1.,.22);
      stream.y+=.003*grain(n,130.);
      float filaments=grain(stream,1380.)+.45*grain(stream,3370.);
      vec3 veil=vec3(.33,.246,.177);
      albedo=mix(albedo,veil,.18);
      vec2 fineUV=tiled(uv+vec2(.24,.00021*filaments),vec2(13.,15.));
      vec3 fine=sampleMap(terrainMap,fineUV);
      albedo*=1.+.23*filaments+.18*(fine.r-.68);
      surface=albedo*(fill+lit*direct*pow(max(0.,day),.76));
      haze*=.17+.83*lit;
    #else
      #ifdef ICE
        const float strength=1.4;
      #else
        const float strength=3.1;
      #endif
      float cap=smoothstep(.89,.985,abs(n.y));
      vec2 polar=vec2(.45,.53)+n.xz*vec2(.20,.32);
      albedo=mix(albedo,pow(sampleMap(terrainMap,polar),vec3(2.2)),cap);
      vec3 normal=relief(n,uv,strength*(1.-cap));
      float grit=grain(n,960.)+.6*grain(n,3200.);
      vec2 warped=uv+.0003*vec2(grain(n,215.),grain(n,311.));
      float ridges=sampleMap(detailMap,tiled(warped,vec2(8.,7.))).b-.48;
      float pits=sampleMap(detailMap,tiled(uv+vec2(.31,.19),vec2(41.,39.))).b-.48;
      float dust=sampleMap(detailMap,tiled(uv,vec2(153.,147.))).b-.48;
      ridges=mix(ridges,sampleMap(detailMap,tiled(polar,vec2(8.,7.))).b-.48,cap);
      pits=mix(pits,sampleMap(detailMap,tiled(polar,vec2(41.,39.))).b-.48,cap);
      dust=mix(dust,grain(n,830.),cap);
      float height=.0011*ridges+.00022*pits+.000055*dust+.000038*grit;
      #ifdef ICE
        // Sheared ice plates. Trace two fault families in object space so
        // they can cross the poles. Weathering interrupts each paired rim.
        vec3 q=n+.012*vec3(grain(n,19.),grain(n.yzx,23.),grain(n.zxy,31.));
        float weather=grain(q,43.)+.32*grain(n,182.);
        float shear=weather+.21*grain(n,416.)+.11*grit;
        float a=dot(q,vec3(4.,7.,-3.))+.23*grain(q,15.)+.042*shear;
        float b=dot(q,vec3(-9.,3.,12.))+.31*grain(q,22.)+.084*shear;
        float fault=min(abs(fract(a)-.5),abs(fract(b)-.5)*.56);
        float footprint=max(length(dFdx(n)),length(dFdy(n)));
        float width=.0045+.002*weather;
        float aa=max(.002,footprint*11.);
        float intact=smoothstep(-.19,.18,weather+.34*grain(n,93.)+.18*grit)
                    *(1.-smoothstep(.001,.005,footprint));
        float fissure=(1.-smoothstep(0.,width+aa,fault))*intact;
        float rim=(1.-smoothstep(0.,width+aa,abs(fault-width*1.7)))*intact;
        float frost=smoothstep(-.3,.35,grain(q,7.)+.55*weather+.15*grit);
        albedo=mix(albedo,vec3(.52,.68,.75),.40*frost);
        albedo=mix(albedo,vec3(.009,.042,.08),.92*fissure);
        albedo+=vec3(.14,.16,.18)*rim;
        // Average unresolved relief at grazing angles to reduce sparkling.
        height*=.42*(1.-smoothstep(.0006,.0035,footprint));
        height+=.000022*rim-.000025*fissure;
      #endif
      normal=perturb(n,normal,height);
      albedo*=clamp(1.+.95*ridges+.63*pits+.45*dust+.24*grit,.25,1.75);
      #ifndef ICE
        // Desaturate the brightest iron oxide deposits under strong light.
        albedo=mix(albedo,vec3(dot(albedo,vec3(.3,.56,.14))),.21)*.77;
      #endif
      float incidence=max(0.,dot(normal,l));
      // A rough, particulate surface has a shallower falloff at grazing
      // angles than a Lambert diffuse reflector.
      float regolith=incidence/max(.24,incidence+mu);
      surface=albedo*(fill+direct*mix(incidence,regolith,.46));
      #ifdef ICE
        float sheen=pow(max(0.,dot(normal,normalize(l+v))),mix(54.,18.,frost));
        surface+=direct*(.035+.24*pow(1.-mu,4.))*sheen*(1.-.7*frost);
        surface+=vec3(.025,.095,.14)*direct*rim*max(0.,day);
      #endif
    #endif
    gl_FragColor=vec4(display(surface*transmission+haze),1.);
  }
`;
