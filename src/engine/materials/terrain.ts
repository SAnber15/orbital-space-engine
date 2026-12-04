// Rocky and frozen surfaces share the same height convention as the displaced
// globe. The largest relief changes the silhouette. Finer scales affect shading.
export const terrain = /* glsl */ `
  uniform float reliefScale;
  #ifdef ICE
    const float rockAmplitude=.005;
  #else
    const float rockAmplitude=.016;
  #endif

  vec2 polarChart(vec3 p) { return vec2(.45,.53)+p.xz*vec2(.20,.32); }

  float groundHeight(vec3 p,float mip) {
    float polar=smoothstep(.89,.985,abs(p.y));
    if(polar>=1.) return textureLod(detailMap,polarChart(p),mip).b;
    float h=textureLod(detailMap,longitudeLatitude(p),mip).b;
    if(polar>0.) h=mix(h,textureLod(detailMap,polarChart(p),mip).b,polar);
    return h;
  }

  // Follow the direction toward the sun over a curved surface. Distant
  // obstacles fall below the local tangent by approximately d²/2. Broader
  // samples use coarser mips so a narrow ridge cannot flicker in and out.
  float terrainSun(vec3 n,vec3 l,float h,float mip,float spacing) {
    float day=dot(n,l);
    if(reliefScale==0. || day>.8 || day<-.08) return 1.;
    vec3 tangent=normalize(l-day*n);
    float sunSlope=day*inversesqrt(max(.01,1.-day*day));
    float horizon=-1.;
    float d=spacing;
    float taps=mix(5.,9.,detailQuality);
    // Keep the same shadow reach when tracing fewer intermediate ridges.
    float stride=8./(taps-1.);
    float growth=pow(1.65,stride);
    for(int i=0;i<9;i++) {
      if(float(i)>=taps) break;
      float sampleMip=mip+max(0.,min(8.,float(i)*stride)*.53-2.1);
      float rise=groundHeight(normalize(n+d*tangent),sampleMip)-h;
      float slope=rockAmplitude*reliefScale*(rise-.009)/d-.5*d;
      horizon=max(horizon,slope);
      d=min(d*growth,spacing*pow(1.65,8.));
    }
    float shadow=smoothstep(-.10,.069,sunSlope-horizon);
    return mix(shadow,1.,smoothstep(.62,.8,day));
  }

  #ifndef ICE
    // Sub-resolution impact basins have a floor, terraced wall, raised rim
    // and faded ejecta. Keep each profile inside its cell, randomize size,
    // age and offset, then blend three projections to avoid pole stretching.
    vec3 impactSeed(vec2 cell) {
      vec3 h=fract(vec3(cell.xyx)*vec3(.1031,.1030,.0973));
      h+=dot(h,h.yxz+33.33);
      return fract((h.xxy+h.yzz)*h.zyx);
    }
    // A tetrahedral stencil recovers the local slope of the bedrock noise
    // independently at every fragment. The footprint filter in noiseAt
    // fades distant octaves before the grit turns into moving speckles.
    vec3 rubbleSlope(vec3 n,float frequency,float footprint) {
      vec3 q=n*frequency;
      float pixel=frequency*footprint;
      vec3 a=vec3(1.,-1.,-1.);
      return .69*(a*noiseAt(q+.36*a,pixel)
                +a.yxy*noiseAt(q+.36*a.yxy,pixel)
                +a.yyx*noiseAt(q+.36*a.yyx,pixel)
                +a.xxx*noiseAt(q+.36*a.xxx,pixel));
    }
    // Derive slopes directly from the radial profile. Screen derivatives
    // share a normal across a 2x2 pixel quad and staircase these fine rims.
    float rampSlope(float lo,float hi,float x) {
      float t=clamp((x-lo)/(hi-lo),0.,1.);
      return 6.*t*(1.-t)/(hi-lo);
    }
    vec4 impact(vec2 p,vec2 light,float sunSlope,float wear,float footprint) {
      vec3 seed=impactSeed(floor(p));
      float radius=.075+.19*pow(seed.z,2.);
      vec2 delta=fract(p)-.5-.39*(seed.xy-.5);
      float d=length(delta);
      float r=d/radius;
      float age=fract(dot(seed,vec3(5.1,17.7,11.3)));
      float pixel=footprint/radius;
      float strength=smoothstep(.23,.68,age)*(1.-smoothstep(.10,.47,pixel));
      if(strength<=0.) return vec4(0.);
      float erosion=smoothstep(-.26,.31,wear+.12*(1.-age));
      vec2 radial=delta/max(.00001,d);
      // Uneven slumps, radial gullies and terraces interrupt the circular
      // rim. Filtering in crater radii keeps small impacts from sparkling.
      float az=d>0.?atan(radial.y,radial.x):0.;
      float phase=6.283185*age;
      float slump=sin(5.*az+phase)+.58*sin(9.*az-2.*phase);
      float gully=sin(23.*az+3.*slump+4.*wear)*(1.-smoothstep(.022,.13,pixel));
      r*=1.+(.12+.17*(1.-age))*wear+.035*slump+.016*gully;

      float rimWidth=.20+.13*erosion+.58*pixel;
      float bowl=1.-smoothstep(.42,1.05,r);
      float ridge=1.-smoothstep(.0,rimWidth,abs(r-1.));
      float apron=1.-smoothstep(1.,1.55,r);
      float intact=1.-.61*erosion;
      float wall=smoothstep(.38,.72,r)*(1.-smoothstep(.92,1.12,r));
      float benches=sin(38.*r+slump+3.*wear)*(1.-smoothstep(.013,.09,pixel));
      float tilt=(.18-.074*erosion)*rampSlope(.42,1.05,r)
                -.068*intact*sign(r-1.)*rampSlope(0.,rimWidth,abs(r-1.))
                -.035*rampSlope(0.,.32,r)*smoothstep(.19,.26,radius)
                -.018*rampSlope(1.,1.55,r);
      tilt+=wall*(.12*benches+.095*gully+.18*wear);
      // A broken peak survives in some broad bowls. Keep the central
      // floor comparatively smooth where loose material has accumulated.
      float peak=smoothstep(.18,.25,radius)*smoothstep(.42,.83,age);
      tilt-=.055*peak*rampSlope(.02,.24,r+.035*slump);
      // Trace to the sunward rim in crater radii. Even flat crater floors
      // fall into shadow at low sun angles, while the far wall stays lit.
      float along=r*dot(radial,light)/max(.001,length(light));
      float reach=sqrt(max(0.,1.-r*r+along*along))-along;
      float drop=reliefScale*(.18*bowl+.068*intact*(1.-ridge));
      float blur=.018+.25*pixel;
      float shade=bowl*smoothstep(-blur,blur,drop-sunSlope*reach);
      float ray=pow(max(0.,.55+.26*slump+.19*gully),3.);
      float ejecta=smoothstep(.95,1.12,r)*(1.-smoothstep(1.12,1.69,r));
      float colour=-.18*bowl+.37*intact*ridge+.12*apron
                   +.26*ejecta*ray+.13*wall*gully+.14*peak*(1.-smoothstep(.0,.25,r));
      return strength*vec4(tilt*radial,colour,shade);
    }
    vec4 impacts(vec3 p,vec3 weights,vec3 light,float sunSlope,float wear,
                 float footprint,float frequency,out float shade) {
      vec3 q=p*frequency;
      float pixel=footprint*frequency;
      vec4 a=weights.x*impact(q.yz,light.yz,sunSlope,wear,pixel);
      vec4 b=weights.y*impact(q.zx,light.zx,sunSlope,wear,pixel);
      vec4 c=weights.z*impact(q.xy,light.xy,sunSlope,wear,pixel);
      shade=a.w+b.w+c.w;
      return vec4(b.y+c.x,a.x+c.y,a.y+b.x,a.z+b.z+c.z);
    }
  #endif

  vec3 terrainLight(vec3 n,vec3 v,vec3 l,vec2 uv,vec3 albedo,vec3 direct,vec3 fill) {
    float footprint=max(length(dFdx(n)),length(dFdy(n)));
    float texel=6.2831853/float(textureSize(detailMap,0).x);
    float mip=max(0.,log2(max(footprint,1.e-6)/texel));
    float stepSize=max(.74*texel,.75*footprint);
    float cap=smoothstep(.89,.985,abs(n.y));
    vec2 polar=polarChart(n);
    #ifdef ICE
      // Break up long color streaks in the source map, keeping the large
      // relief aligned with the actual displaced mesh.
      vec2 iceUV=uv+vec2(.006,.003)*(grain(n,32.)+.33*grain(n,91.)+.09*grain(n,281.));
      albedo=pow(sampleMap(terrainMap,iceUV),vec3(2.2));
    #endif
    albedo=mix(albedo,pow(sampleMap(terrainMap,polar),vec3(2.2)),cap);

    // Central differences in true angular distance keep slopes consistent
    // even where the longitude chart narrows. The chart blend closes poles.
    vec3 east=dot(n.xz,n.xz)>1.e-10?normalize(vec3(n.z,0.,-n.x)):vec3(1.,0.,0.);
    vec3 north=cross(n,east);
    float h=groundHeight(n,mip);
    float left=groundHeight(normalize(n-east*stepSize),mip);
    float right=groundHeight(normalize(n+east*stepSize),mip);
    float south=groundHeight(normalize(n-north*stepSize),mip);
    float northH=groundHeight(normalize(n+north*stepSize),mip);
    vec3 slope=(right-left)*east+(northH-south)*north;
    vec3 normal=normalize(n-slope*(rockAmplitude*reliefScale/(2.*stepSize)));
    float convexity=h-groundHeight(n,mip+2.4);
    float cavity=clamp(1.+reliefScale*2.8*min(0.,convexity),.44,1.);
    float visibility=terrainSun(n,l,h,mip,stepSize);
    float day=dot(n,l),mu=max(0.,dot(n,v));

    float grit=grain(n,960.)+.6*grain(n,3200.);
    vec2 warped=uv+.0003*vec2(grain(n,215.),grain(n,311.));
    float ridges=sampleMap(detailMap,tiled(warped,vec2(8.,7.))).b-.48;
    float pits=sampleMap(detailMap,tiled(uv+vec2(.31,.19),vec2(41.,39.))).b-.48;
    ridges=mix(ridges,sampleMap(detailMap,tiled(polar,vec2(8.,7.))).b-.48,cap);
    pits=mix(pits,sampleMap(detailMap,tiled(polar,vec2(41.,39.))).b-.48,cap);
    // Repeated broad-map grains are useful at orbital scale. At close
    // range the local field supplies the detail without magnifying the
    // source map's compression blocks and repeated crater patterns.
    #ifdef MICRO_RELIEF
      float distant=smoothstep(.00013,.0009,footprint);
      ridges*=distant;
      pits*=distant;
    #endif
    float fine=.00085*ridges+.00015*pits+.000023*grit;
    albedo*=clamp(1.+.95*ridges+.63*pits+.24*grit,.38,1.75);
    #ifdef ICE
      vec3 q=n+.012*vec3(grain(n,19.),grain(n.yzx,23.),grain(n.zxy,31.));
      float weather=grain(q,43.)+.32*grain(n,182.);
      float shear=weather+.21*grain(n,416.)+.11*grit;
      float a=dot(q,vec3(4.,7.,-3.))+.23*grain(q,15.)+.042*shear;
      float b=dot(q,vec3(-9.,3.,12.))+.31*grain(q,22.)+.084*shear;
      vec2 cracks=(fract(vec2(a,b))-.5)*vec2(1.,.56);
      bool first=abs(cracks.x)<abs(cracks.y);
      float side=first?cracks.x:cracks.y;
      float fault=abs(side);
      float width=.0045+.002*weather;
      float aa=max(.002,footprint*11.);
      float intact=smoothstep(-.19,.18,weather+.34*grain(n,93.)+.18*grit)
                  *(1.-smoothstep(.001,.005,footprint));
      float fissure=(1.-smoothstep(0.,width+aa,fault))*intact;
      float rim=(1.-smoothstep(0.,width+aa,abs(fault-width*1.7)))*intact;
      // Fine branches follow the disturbed ice beside the principal fault.
      // Fade them before their width falls below the projected footprint.
      float branch=abs(fract(a+2.3*b+.21*shear)-.5);
      float nearby=1.-smoothstep(.015,.13,fault);
      float fineIce=detailQuality*(1.-smoothstep(.001,.008,aa));
      fissure+=.46*fineIce*nearby*intact*(1.-smoothstep(0.,.004+aa,branch));
      fissure=min(1.,fissure);
      float frost=smoothstep(-.3,.35,grain(q,7.)+.55*weather+.15*grit);
      albedo=mix(albedo,vec3(.52,.68,.75),.40*frost);
      albedo=mix(albedo,vec3(.009,.042,.08),.92*fissure);
      albedo+=vec3(.14,.16,.18)*rim;
      // Resolve the long fault wall in surface space. Differentiating
      // the narrow bright line in screen space left stripes at high zoom.
      vec3 axis=first?vec3(4.,7.,-3.):vec3(-9.,3.,12.);
      vec3 across=normalize(axis-n*dot(axis,n)+vec3(1.e-6));
      float wall=sign(side)*smoothstep(0.,width,fault)*(.22*rim+.38*fissure);
      normal=normalize(normal-reliefScale*wall*across);
      fine*=.42;
    #else
      vec3 weights=n*n;
      weights*=weights;
      weights/=dot(weights,vec3(1.));
      vec3 q=n+.003*vec3(grain(n,53.),grain(n.zxy,67.),grain(n.yzx,79.));
      float wear=grain(n,196.)+.55*grain(n,460.)+.26*grit;
      vec3 tangentLight=l-day*n;
      float sunSlope=max(0.,day)/max(.01,length(tangentLight));
      float largeShade,smallShade;
      vec4 basins=impacts(q,weights,tangentLight,sunSlope,wear,footprint,37.,largeShade);
      basins+=impacts(q+vec3(.21,.13,.07),weights,tangentLight,sunSlope,wear,footprint,149.,smallShade);
      float shade=largeShade+smallShade;
      if(detailQuality>0. && footprint<.00024) {
        float dustShade;
        vec4 pitsClose=impacts(q.zxy,weights.zxy,tangentLight.zxy,sunSlope,
                               wear,footprint,527.,dustShade);
        basins+=detailQuality*pitsClose.yzxw;
        shade+=detailQuality*dustShade;
      }
      visibility*=1.-.87*min(1.,shade)*min(1.,reliefScale);
      // Outcrops and fresh scarps expose loose rubble. Dust fills depressions
      // and softens their slopes. The same grains modulate color and light.
      float rock=smoothstep(-.18,.26,wear+.68*basins.w+1.5*convexity);
      vec3 rubble=.115*rubbleSlope(n,1150.,footprint);
      if(detailQuality>0.) {
        rubble+=detailQuality*(.076*rubbleSlope(n,3510.,footprint)
                             +.048*rubbleSlope(n,9300.,footprint));
      }
      vec3 tilt=basins.xyz+(.52+.91*rock)*rubble;
      normal=normalize(normal-reliefScale*(tilt-n*dot(n,tilt)));
      // Fresh exposed walls break into talus. Fine material on the floor
      // retains smaller impacts but has less pronounced rock slopes.
      float scarp=smoothstep(.035,.40,length(basins.xyz)+length(cross(normal,n)));
      float substrate=.53+.30*rock+.78*scarp;
      fine=.00050*ridges+.000065*pits;
      albedo=mix(albedo,vec3(dot(albedo,vec3(.3,.56,.14))),.21)*.77;
      float fines=grit+.37*grain(n,6300.);
      if(detailQuality>0.) fines+=detailQuality*.24*noiseAt(n*19400.,footprint*19400.);
      float mineral=clamp(1.+basins.w+.14*clamp(4.*convexity,-1.,1.)
                        +(.28+.25*rock)*fines+.32*ridges+.35*pits,.33,1.88);
      albedo*=mineral*mix(vec3(1.04,1.,.94),vec3(.91,.96,1.02),rock);
    #endif

    // Blend unresolved detail away before a grazing view can turn a few
    // pixels of relief into glints that jump between neighboring frames.
    fine*=1.-smoothstep(.0008,.0035,footprint);
    normal=perturb(n,normal,reliefScale*fine);
    #ifdef MICRO_RELIEF
      #ifdef ICE
        closeRelief(n,l,footprint,reliefScale,normal,albedo,visibility);
      #else
        closeRelief(n,l,footprint,reliefScale*substrate,normal,albedo,visibility);
      #endif
    #endif
    // Average the transition over the unresolved distribution of local
    // slopes. Around the terminator this also softens individual shadow dots.
    float nl=dot(normal,l);
    float incidence=.5*(nl+sqrt(nl*nl+.0036));
    float regolith=incidence/max(.24,incidence+max(0.,dot(normal,v)));
    // Sky visibility falls inside steep walls. Sunlight scattered back
    // by fine regolith is strongest near opposition, especially on moons.
    float skyView=.48+.52*max(0.,dot(n,normal));
    float opposition=1.+.16*pow(max(0.,dot(l,v)),24.);
    vec3 surface=albedo*(fill*cavity*skyView+direct*visibility*mix(incidence,regolith*opposition,.46));
    #ifdef ICE
      float sheen=pow(max(0.,dot(normal,normalize(l+v))),mix(54.,18.,frost));
      surface+=direct*visibility*((.035+.24*pow(1.-mu,4.))*sheen*(1.-.7*frost)
               +vec3(.025,.095,.14)*rim*max(0.,day));
    #else
      // Weak warm interreflection inside sunlit impact bowls.
      surface+=albedo*direct*vec3(.17,.083,.036)*(1.-visibility)*max(day,0.)*cavity;
    #endif
    return surface;
  }
`;
