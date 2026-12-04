// Shared spherical coordinates, noise, mip filtering and normal reconstruction.
export const sampling = /* glsl */ `
  uniform sampler2D terrainMap, detailMap, grains;
  uniform vec3 tint;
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
    if(footprint>=1.5) return 0.;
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
