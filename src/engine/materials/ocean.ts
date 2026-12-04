export const ocean = /* glsl */ `
  // A rough microfacet ocean picks up a long solar reflection where the
  // half-vector aligns with the local wave normal. Land masks the glint.
  vec3 oceanLight(vec3 n,vec3 v,vec3 l,vec2 uv,vec3 albedo,vec3 direct,vec3 fill) {
    float land=sampleMap(detailMap,uv).r;
    float rough=grain(n,79.)+.52*grain(n,383.)+.31*grain(n,1900.);
    float mainland=land*(1.-smoothstep(.94,.99,abs(n.y)));
    vec3 normal=relief(n,uv,2.2*reliefScale*mainland);
    float rock=0.,waves=0.;
    if(detailQuality>0.) {
      // Secondary folds break up smooth map texels at inspection distance.
      // Fade them independently from the ocean's fine capillary glint.
      float ridge=grain(n,740.)+.37*grain(n.yzx,2350.);
      float pixel=max(length(dFdx(n)),length(dFdy(n)));
      rock=detailQuality*(.19-abs(ridge))*(1.-smoothstep(.0004,.0018,pixel));
      vec3 windward=rotatePole(n,.19*wind);
      waves=detailQuality*grain(windward*vec3(.62,1.,.62),4800.);
    }
    normal=perturb(n,normal,(.000038*rough+.00013*rock)*mainland*reliefScale);
    albedo*=1.+.47*rock*mainland;
    float day=max(0.,dot(n,l)),mu=max(.001,dot(n,v));
    vec3 h=normalize(v+l);
    float fresnel=.021+.979*pow(1.-max(0.,dot(v,h)),5.);
    float a=clamp(.072+.064*rough+.035*waves,.038,.13);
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
