import { air, limbMain } from "./air.js";
import { gas } from "./gas.js";
import { microRelief } from "./microRelief.js";
import { ocean } from "./ocean.js";
import { ringProfile, ringShadow } from "./rings.js";
import { sampling } from "./sampling.js";
import { terrain } from "./terrain.js";
import { weather } from "./weather.js";

// Compose the atmosphere shell and the opaque disk from the same layer
// library. Planet features select the active branches at shader compile time.
export const limb = air + sampling + weather + limbMain;
export const globe =
  air +
  ringProfile +
  ringShadow +
  sampling +
  weather +
  microRelief +
  terrain +
  ocean +
  gas +
  /* glsl */ `
  uniform float saturation;
  uniform vec3 parentDirection,parentColor;
  void main() {
    vec3 n=normalize(point),v=normalize(viewRay),l=lightRay;
    float day=dot(n,l),mu=max(0.,dot(n,v));
    vec3 transmission=vec3(1.),haze=vec3(0.),direct=1.28*sunlight;
    #ifndef AIRLESS
      float distanceToSky=sqrt(mu*mu+top*top-1.)-mu;
      haze=atmosphere(n+distanceToSky*v,-v,distanceToSky,false,transmission);
      direct*=solarTransmission(max(0.,length(point)-1.),day);
    #endif
    float ringLight=1.;
    #ifdef RINGS
      ringLight=ringShadow(n,l);
    #endif
    float lit=unobscured(point)*ringLight;
    vec3 fill=vec3(.022,.030,.049)+parentColor*max(0.,dot(n,parentDirection));
    n=rotatePole(n,spin);
    l=rotatePole(l,spin);
    v=rotatePole(v,spin);
    vec2 uv=longitudeLatitude(n);
    vec3 albedo=pow(sampleMap(terrainMap,uv),vec3(2.2));
    vec3 surface;
    #ifdef OCEAN
      albedo=mix(albedo,vec3(.63,.73,.82)*(.97+.06*grain(n,170.)),smoothstep(.96,.995,abs(n.y)));
      surface=oceanLight(n,v,l,uv,albedo,direct,fill);
    #elif defined(RINGED)
      surface=gasLight(n,l,uv,direct,fill);
    #else
      surface=terrainLight(n,v,l,uv,albedo,direct,fill);
    #endif
    surface=mix(vec3(dot(surface,vec3(.2126,.7152,.0722))),surface,saturation)*tint;
    #ifdef CLOUDS
      surface=applyWeather(surface,n,v,l,fill);
    #endif
    vec3 radiance=surface*transmission*mix(.046,1.,lit)+haze*mix(.14,1.,ringLight);
    // Keep the terrain readable up close. The strongest cue follows the
    // silhouette, including the night side, without another geometry pass.
    float rim=1.-smoothstep(0.,.38,mu);
    vec3 color=display(radiance);
    color=mix(color,accent,highlight*(.055+.77*rim*rim));
    gl_FragColor=vec4(color,1.);
  }
`;
