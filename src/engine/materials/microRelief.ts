// The two original fields use the same encoding. Each projects in three
// planes, in rotating surface space, so longitude seams and poles disappear.
// Explicit mip levels keep the shadow samples stable across oblique views.
export const microRelief = /* glsl */ `
#ifdef MICRO_RELIEF
  uniform sampler2D microMap;

  vec4 reliefField(vec3 p,vec3 weights,float lod) {
    vec3 a=vec3(0.),b=vec3(0.),c=vec3(0.);
    if(weights.x>0.) a=weights.x*(textureLod(microMap,p.yz,lod).rgb-.5);
    if(weights.y>0.) b=weights.y*(textureLod(microMap,p.zx,lod).rgb-.5);
    if(weights.z>0.) c=weights.z*(textureLod(microMap,p.xy,lod).rgb-.5);
    return vec4(vec3(b.y+c.x,a.x+c.y,a.y+b.x)/3.,a.z+b.z+c.z);
  }

  float fieldHeight(vec3 p,vec3 w,float lod) {
    float h=0.;
    if(w.x>0.) h+=w.x*textureLod(microMap,p.yz,lod).b;
    if(w.y>0.) h+=w.y*textureLod(microMap,p.zx,lod).b;
    if(w.z>0.) h+=w.z*textureLod(microMap,p.xy,lod).b;
    return h-.5;
  }

  // The same heights drive material exposure, slope and cast shadows.
  // Distances here are texels, with height expressed in the same units.
  void closeRelief(vec3 n, vec3 l, float pixel, float strength,
                   inout vec3 normal, inout vec3 albedo, inout float visibility) {
    float close=1.-smoothstep(.00018,.0012,pixel);
    if(close*strength<.001) return;
    // Fade nearly tangent projections all the way to zero so the
    // common single-plane case skips two reads per shadow sample.
    vec3 w=n*n; w*=w; w*=w;
    w=max(w-.001,vec3(0.));
    w/=dot(w,vec3(1.));
    float size=float(textureSize(microMap,0).x);
    vec3 warp=vec3(noiseAt(n*73.,pixel*73.),noiseAt(n.yzx*89.,pixel*89.),noiseAt(n.zxy*61.,pixel*61.));
    vec3 q=n+.0016*warp;
    #ifdef ICE
      float frequency=14.;
      float height=2.35*sqrt(strength)*(.82+.56*warp.x);
    #else
      float frequency=18.;
      float height=4.25*strength*(.94+.32*warp.y);
    #endif
    float lod=max(0.,log2(max(pixel*frequency*size,1.e-5)));
    vec3 p=q*frequency;
    vec4 field=reliefField(p,w,lod);
    float day=dot(n,l);
    vec3 tangent=l-day*n;
    float lengthT=max(.001,length(tangent));
    float shade=1.;
    if(day>-.08 && day<.84 && detailQuality>0.) {
      vec3 stepDir=tangent/(size*lengthT);
      float rise=day/lengthT;
      float horizon=-1.;
      for(int i=0;i<4;i++){
        float d=2.*exp2(float(i));
        float h=fieldHeight(p+d*stepDir,w,max(lod,float(i)*.65));
        horizon=max(horizon,(h-field.w)*height/d);
      }
      shade=mix(1.,.24+.76*smoothstep(-.07,.10,rise-horizon),
                detailQuality*(1.-smoothstep(.64,.84,day)));
    }
    float fine=detailQuality*(1.-smoothstep(.000065,.00037,pixel));
    vec3 slope=field.xyz;
    float h=field.w;
    if(fine>.001){
      vec4 small=reliefField(q.zxy*(frequency*5.7)+vec3(.13,.51,.86),w.zxy,
                            max(0.,log2(max(pixel*frequency*5.7*size,1.e-5))));
      slope+=.59*fine*small.yzx;
      h+=.29*fine*small.w;
    }
    vec3 tilt=slope-n*dot(n,slope);
    normal=normalize(normal-close*height*tilt);
    #ifdef ICE
      // Exposed ice breaks into angular grains along pressure ridges.
      float broken=smoothstep(.008,.080,length(tilt));
      float frostGrain=noiseAt(n*7100.,pixel*7100.)+.61*noiseAt(n*17100.,pixel*17100.);
      h+=detailQuality*(.065+.23*broken)*frostGrain;
      float crevice=1.-smoothstep(-.37,-.085,h);
      float snow=smoothstep(.03,.33,h);
      vec3 pigment=mix(vec3(1.),vec3(.10,.39,.58),crevice)+snow*vec3(.26,.22,.18);
      pigment*=1.+detailQuality*(.14+.38*broken)*frostGrain;
    #else
      float escarpment=smoothstep(.024,.12,length(tilt));
      vec3 pigment=clamp(1.+.62*h,.55,1.42)*mix(vec3(1.03,1.,.96),vec3(.84,.88,.94),escarpment);
    #endif
    albedo*=mix(vec3(1.),pigment,close*min(1.,strength));
    visibility*=mix(1.,shade,close);
  }
#endif
`;
