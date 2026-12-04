export const gas = /* glsl */ `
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
    // Wind drags thin bright streamers off larger eddies. Bend them at
    // two different scales, then light their tops above the darker deck.
    float crest=0.;
    if(detailQuality>0.) {
      shear.y+=.00051*wisps;
      float filament=grain(shear,7100.)+.54*grain(shear,16400.);
      wisps+=.26*detailQuality*filament;
      float ribbon=grain(shear*vec3(.27,1.,.27),1830.);
      crest=detailQuality*(smoothstep(.01,.37,ribbon+.36*filament+.28*wisps)-.17);
    }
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
    base*=1.+.29*wisps+.22*crest;
    vec3 normal=perturb(n,n,.000085*(plume+.4*wisps+.18*storm+.16*crest));
    float diffuse=.70*max(0.,dot(n,l))+.30*max(0.,dot(normal,l));
    return base*(fill+direct*pow(diffuse,.78));
  }
`;
