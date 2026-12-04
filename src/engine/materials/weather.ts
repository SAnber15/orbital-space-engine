// Positions are measured in planet radii. Both the ground and the off-disk
// limb march the same spherical medium in wind-relative coordinates.
export const weather = /* glsl */ `
#ifdef CLOUDS
  uniform sampler2D weatherMap;
  uniform float cloudCoverage, cloudDensity, cloudHeight;

  // The map sets the large weather systems. Use an explicit mip everywhere
  // inside the march, where neighboring pixels can take different branches.
  float frontAt(vec3 n, float pixel) {
    float cap=smoothstep(.88,.98,abs(n.y));
    float lod=log2(max(1.,pixel*float(textureSize(weatherMap,0).x)*.21));
    vec2 polar=vec2(.38,.50)+n.xz*vec2(.20,.32);
    float front=textureLod(weatherMap,cap>=1.?polar:longitudeLatitude(n),lod).g;
    if(cap>0. && cap<1.) front=mix(front,textureLod(weatherMap,polar,lod).g,cap);
    return clamp(front+(cloudCoverage-.55)*1.24,0.,1.);
  }

  // A low, fairly level condensation base gives way to vertically developed
  // towers. The upper boundary, holes and edges come from a 3D density field.
  // Distant shadow samples omit fine erosion.
  float cloudAt(vec3 p,float pixel,bool fine) {
    float r=length(p);
    float h=(r-1.)/cloudHeight;
    if(h<.045 || h>.83) return 0.;
    float front=frontAt(p/r,pixel);
    if(front<.012) return 0.;
    // Upper winds shear the tops while the lower deck follows the front.
    // Bound the offset so long-running scenes retain vertical coherence.
    float shear=.00085+.00038*sin(7.*p.y+wind*26.);
    vec3 q=p+h*(shear*vec3(p.z,0.,-p.x)+vec3(.00031,-.00019,.00042));
    float a=noiseAt(q*176.,pixel*176.);
    float b=noiseAt(q.yzx*543.+37.,pixel*543.);
    float cells=.69*a+.53*b;
    float tower=0.;
    if(fine) {
      float lobe=noiseAt(q.zxy*1510.+18.,pixel*1510.);
      cells+=.35*lobe;
      if(detailQuality>0.) {
        float tufts=noiseAt(q*4230.,pixel*4230.);
        // Scour thin edges into wisps and leave denser cauliflower crowns.
        float edge=1.-smoothstep(.22,.65,.86*front+cells);
        cells+=detailQuality*(.22*tufts-.10*edge*abs(tufts));
        // Curl the smaller lobes around their parent tower. Cut pockets
        // into exposed edges, keeping the core of a thick bank continuous.
        float close=detailQuality*(1.-smoothstep(.00008,.00038,pixel));
        if(close>0.) {
          vec3 curl=q+.00029*vec3(b,tufts,-a);
          float folds=noiseAt(curl*8600.,pixel*9200.);
          float spray=noiseAt(curl.yzx*21900.,pixel*23600.);
          cells+=close*(.19*folds+.108*spray-.16*abs(folds)*edge);
          // Rounded tops separated by narrow channels. Even an unbroken
          // deck has relief, so height varies after coverage saturates.
          float channel=abs(lobe+.41*tufts+.22*folds);
          tower=close*(.08*b+.10*tufts+.045*folds+.024*spray
                       -.13*(1.-smoothstep(.0,.17,channel)));
        }
      }
    }
    float billow=clamp(.86*front+cells,.0,1.);
    // Broad stratiform sheets give way to deeper convective towers where
    // moist fronts collect. Shadow and eye rays see the same vertical shape.
    float convection=smoothstep(.18,.73,front+.55*a+.20*b);
    float ceiling=clamp(.18+.31*billow+.27*convection+.085*a+tower,.105,.79);
    float base=smoothstep(.045,.115,h);
    float crown=1.-smoothstep(ceiling-.14,ceiling+.09,h);
    float mass=smoothstep(.055,.57,billow-.17*h);
    return base*crown*mass*smoothstep(.01,.22,front);
  }

  // Positive distance from a point inside the shell to its outer boundary.
  float shellExit(vec3 p,vec3 ray,float radius) {
    float b=dot(p,ray);
    return sqrt(max(0.,b*b+radius*radius-dot(p,p)))-b;
  }

  // Integrate the nearest puff first. Resolve the gap before the distant
  // blocker on the high setting to deepen shadows between adjacent towers.
  float cloudShadow(vec3 p,vec3 ray,float pixel,float sigma,float overhead) {
    float reach=min(shellExit(p,ray,1.+.82*cloudHeight),2.7*cloudHeight);
    float nearLength=min(.19*cloudHeight,reach*.40);
    float farLength=reach-nearLength;
    float a=cloudAt(p+ray*(nearLength*.5),pixel,false);
    float b=cloudAt(p+ray*(nearLength+farLength*.38),max(pixel,farLength*.15),false);
    if(detailQuality>0.) {
      float middle=cloudAt(p+ray*(nearLength+.12*farLength),max(pixel,farLength*.08),false);
      b=mix(b,middle,.35*detailQuality);
    }
    // Resolve a shorter path through the local crown before averaging
    // the longer shadow. This gives each sun-facing lobe a lit shoulder.
    // Only overhead sunlight needs this short ray through the top.
    // At grazing angles the longer horizontal path dominates.
    if(overhead>0.) {
      float cap=cloudAt(p+ray*(nearLength*.18),pixel,true);
      a=mix(a,cap,.63*overhead);
    }
    return sigma*(a*nearLength+b*farLength);
  }

  float groundShadow(vec3 p,vec3 l,float pixel,float sigma) {
    if(dot(p,l)<-.06) return 1.;
    float reach=min(shellExit(p,l,1.+.82*cloudHeight),8.*cloudHeight);
    // Long grazing rays pass through several separated banks. Resolve
    // the intervening gaps instead of projecting a few broad stripes.
    float grazing=1.-smoothstep(.04,.52,dot(p,l));
    float steps=mix(2.,6.+6.*grazing,detailQuality);
    float stepSize=reach/steps;
    float depth=0.;
    for(int i=0;i<12;i++) {
      float weight=min(1.,steps-float(i));
      if(weight<=0.) break;
      float center=(float(i)+.5*weight)*stepSize;
      float footprint=max(pixel,max(stepSize*.09,center*SUN_RADIUS));
      depth+=weight*cloudAt(p+l*center,footprint,false);
    }
    return mix(1.,.23+.77*exp(-depth*stepSize*sigma),smoothstep(-.06,.0,dot(p,l)));
  }

  // Integrate toward the ground or across the entire visible chord. A fixed
  // screen-space sample offset breaks up terraces at grazing incidence.
  vec4 marchClouds(vec3 start,vec3 v,vec3 l,float distanceToEnd,
                   float pixel,vec3 fill,float sigma,float count) {
    float mu=dot(v,l);
    float forward=.32/pow(max(.09,1.49+1.4*mu),1.5);
    float backscatter=.13/pow(max(.49,1.09-.60*mu),1.5);
    float nightExposure=.19+.81*smoothstep(.12,.78,-mu);
    vec3 bounce=rotatePole(normalize(vec3(-.94,.35,-.23)),spin+wind);
    vec3 radiance=vec3(0.);
    float throughCloud=1.;
    // Keep the same spacing across the disk. Grow fractional steps at the
    // shell boundary to avoid jumping between sample grids during approach.
    float ds=distanceToEnd/count;
    float offset=ceil(count)-count;
    float close=detailQuality*(1.-smoothstep(.00014,.0007,pixel));
    float footprint=max(pixel,ds*mix(.14,.087,close));
    float grainPhase=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
    float phase=.5+(grainPhase-.5)*mix(.12,.72,smoothstep(2.,10.,distanceToEnd/cloudHeight));
    for(int i=0;i<28;i++) {
      if(float(i)>=count || throughCloud<.009) break;
      float end=float(i+1)-offset;
      float weight=min(1.,end);
      vec3 p=start-v*((end-(1.-phase)*weight)*ds);
      float d=cloudAt(p,footprint,true);
      if(d<.001) continue;
      float r=length(p), h=r-1.;
      vec3 n=p/r;
      float day=dot(n,l),high=clamp(h/cloudHeight,0.,1.);
      float dusk=1.-smoothstep(-.17,.12,day);
      float capLight=smoothstep(-.12,.12,day);
      vec3 dir=normalize(mix(bounce,l,capLight)+vec3(.00001));
      float overhead=close*smoothstep(.02,.51,day);
      float tau=cloudShadow(p,dir,footprint,sigma,overhead);
      float beam=exp(-tau);
      float scatter=exp(-.22*tau);
      vec3 sun=solarTransmission(h,day)*sunlight;
      // Broad multiple scattering fills deep banks. A directional component
      // brightens sun-facing towers and the silver edges of backlit fronts.
      float rim=(1.-smoothstep(.08,.65,d))*beam;
      vec3 source=sun*((.21+.96*max(0.,day))*(.20+.43*scatter+(.46+backscatter)*beam)
                       +.22*forward*(.18*scatter+.82*beam+.40*rim));
      // Deep channels see less direct light. A blue sky contribution
      // remains in shadow. Preserve the grazing sunrise exposure.
      source*=1.+close*(.28*beam-.11*(1.-scatter));
      source*=mix(vec3(1.),vec3(.15,.19,.26)+.79*beam,overhead);
      source+=sun*close*rim*(.10+.16*forward);
      source+=capLight*(fill+vec3(.062,.095,.15))*(.44+.56*high)*(.4+.6*scatter);
      // Dim blue skylight keeps the dark side legible near a sunrise.
      source+=dusk*nightExposure*vec3(.048,.105,.25)
              *(.28+.44*scatter+.50*beam)*(.60+.55*high);
      source+=vec3(.24,.091,.019)*smoothstep(-.24,-.055,day)
              *(1.-smoothstep(-.045,.12,day))*min(1.,forward)*(.18+.82*beam);
      float transmission=exp(-sigma*d*ds*weight);
      radiance+=throughCloud*(1.-transmission)*source;
      throughCloud*=transmission;
    }
    return vec4(radiance,1.-throughCloud);
  }

  // Shear a finer band of weather along curved streamlines. Filtering the
  // streaks independently keeps whole fronts visible when individual
  // towers and their shadows fall below the angular size of a pixel.
  float filaments(vec3 n,float pixel) {
    vec3 q=n;
    q.y+=.072*noiseAt(n*8.,pixel*8.)+.021*noiseAt(n*25.,pixel*25.)
          +.004*noiseAt(n*86.,pixel*86.);
    return noiseAt(q*vec3(24.,133.,31.),pixel*143.)
          +.64*noiseAt(q*vec3(63.,375.,54.),pixel*390.)
          +.43*noiseAt(n.yzx*218.+12.,pixel*218.);
  }

  // Thin wind-stretched ice veils travel faster than the lower weather.
  // Their optical depth increases continuously toward the grazing horizon.
  vec4 cirrusAt(vec3 p,vec3 v,vec3 l,float pixel) {
    vec3 n=normalize(p);
    vec3 q=rotatePole(n,.29*wind+1.18);
    float waves=noiseAt(q*123.,pixel*123.);
    q.y+=.0015*waves;
    float streaks=noiseAt(q*vec3(190.,1480.,390.),pixel*1000.);
    streaks+=.48*noiseAt(q.yzx*1910.,pixel*1910.);
    if(detailQuality>0.) {
      vec3 veil=q;
      veil.y+=.00012*streaks;
      streaks+=detailQuality*(.33*noiseAt(veil*vec3(730.,6200.,970.),pixel*5400.)
                            +.18*noiseAt(veil*vec3(1900.,15600.,3100.),pixel*13600.));
    }
    float day=dot(n,l);
    float broad=smoothstep(-.16,.19,day);
    streaks+=broad*filaments(q,pixel);
    float front=frontAt(q,pixel);
    float cover=smoothstep(.12,.96,front+.58*streaks)*smoothstep(.0,.26,front);
    float a=1.-exp(-mix(.16,.094,broad)*cloudDensity*cover/max(.18,abs(dot(n,v))));
    vec3 c=solarTransmission(length(p)-1.,day)*sunlight*(.31+.7*max(0.,day));
    c+=vec3(.017,.036,.091)*(.19+.81*smoothstep(.12,.78,-dot(v,l)));
    return vec4(a*c,a);
  }

  vec3 applyWeather(vec3 surface,vec3 n,vec3 v,vec3 l,vec3 fill) {
    if(cloudCoverage<=0.) return surface;
    vec3 ground=rotatePole(n,wind);
    v=rotatePole(v,wind);
    l=rotatePole(l,wind);
    float lengthToTop=shellExit(ground,v,1.+.84*cloudHeight);
    vec3 start=ground+v*lengthToTop;
    float pixel=max(length(dFdx(start)),length(dFdy(start)));
    float sigma=10.5*cloudDensity/cloudHeight;
    // At orbital scale the mean optical depth of a broken cloud bank
    // overstates its opacity. Average clear gaps with the marched column.
    // Use the same fractional coverage for the underlying shadow.
    float unresolved=smoothstep(.00025,.0020,pixel);
    float weight=smoothstep(-.18,.12,dot(ground,l))*mix(.58,1.,unresolved);
    vec3 columnPoint=normalize(mix(start,ground,.57));
    float front=frontAt(columnPoint,pixel);
    float fiber=filaments(columnPoint,pixel);
    float area=clamp(.04+.74*front+.65*fiber,0.,1.);
    float fraction=mix(1.,.014+.986*area*area*area,weight);
    float shade=mix(1.,groundShadow(ground,l,pixel,sigma),fraction);
    // A cloud blocks the warm beam more strongly than diffuse blue sky.
    surface*=mix(vec3(.0,.048,.13),vec3(1.),shade);
    // Spend extra samples on sunlit crowns. Keep grazing and night
    // views on the shorter march even when the camera is close.
    float crown=(1.-unresolved)*smoothstep(.0,.48,dot(ground,l));
    float steps=mix(8.,19.+8.*crown,detailQuality);
    vec4 bank=marchClouds(start,v,l,lengthToTop,pixel,fill,sigma,steps)*fraction;
    vec3 high=ground+v*shellExit(ground,v,1.+.91*cloudHeight);
    vec4 veil=cirrusAt(high,v,l,pixel);
    return veil.rgb+(1.-veil.a)*(bank.rgb+(1.-bank.a)*surface);
  }

  vec4 weatherLimb(vec3 closest,vec3 towardEye,vec3 light) {
    float radius=1.+.91*cloudHeight;
    float r2=dot(closest,closest);
    float pixel=max(length(dFdx(closest)),length(dFdy(closest)));
    if(cloudCoverage<=0. || r2>=radius*radius) return vec4(0.);
    vec3 p=rotatePole(closest,spin+wind);
    vec3 v=rotatePole(towardEye,spin+wind);
    vec3 l=rotatePole(light,spin+wind);
    float t=sqrt(max(0.,radius*radius-r2));
    vec4 veil=cirrusAt(p+v*t,v,l,pixel);
    veil*=smoothstep(0.,.028,t);
    float ceiling=1.+.84*cloudHeight;
    float halfPath=sqrt(max(0.,ceiling*ceiling-r2));
    float steps=mix(14.,28.,detailQuality);
    vec4 bank=marchClouds(p+v*halfPath,v,l,2.*halfPath,pixel,
                          vec3(.038,.047,.075),10.5*cloudDensity/cloudHeight,steps);
    return veil+(1.-veil.a)*bank;
  }
#endif
`;
