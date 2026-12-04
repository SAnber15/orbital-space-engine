import {
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Object3D,
  ShaderMaterial,
  Vector3,
} from "three";

// A sparse outer stream resolves into separate fragments at grazing range.
// All centers live inside the ring clearance sphere. Fragment sizes and
// vertical dispersion are exaggerated so individual silhouettes are legible.
export function ringField(sun: Vector3) {
  let seed = 2917;
  const rand = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const root = new Group(),
    object = new Object3D(),
    p = new Vector3();
  const material = new ShaderMaterial({
    uniforms: { sun: { value: sun } },
    vertexShader: `
 uniform vec3 sun;
 varying vec3 stone,light,rounded;
 varying float shade;
 void main(){
   vec4 local=instanceMatrix*vec4(position,1.);
   vec3 l=normalize(transpose(mat3(modelMatrix))*sun);
   shade=dot(local.xyz,l)<0.?smoothstep(.98,1.04,length(cross(local.xyz,l))):1.;
   light=normalize(transpose(mat3(instanceMatrix))*l);
   stone=position;
   rounded=normal;
   gl_Position=projectionMatrix*modelViewMatrix*local;
 }`,
    fragmentShader: `
 varying vec3 stone,light,rounded;
 varying float shade;
 float hash(vec3 p){
   p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
 }
 float noise(vec3 p){
   vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
   vec2 k=vec2(0,1);
   return mix(mix(mix(hash(i),hash(i+k.yxx),f.x),mix(hash(i+k.xyx),hash(i+k.yyx),f.x),f.y),
     mix(mix(hash(i+k.xxy),hash(i+k.yxy),f.x),mix(hash(i+k.xyy),hash(i+1.),f.x),f.y),f.z);
 }
 void main(){
   vec3 facet=normalize(cross(dFdx(stone),dFdy(stone)));
   vec3 n=normalize(mix(facet,rounded,.41));
   float rough=.46*noise(stone*5.)+.3*noise(stone*16.)+.17*noise(stone*42.)+.07*noise(stone*91.);
   vec3 dx=dFdx(stone),dy=dFdy(stone);
   float pixel=max(length(dx),length(dy));
   float close=1.-smoothstep(.003,.017,pixel);
   float seam=abs(noise(stone*7.+rough*.4)-.48);
   float split=close*(1.-smoothstep(.0,.042,seam));
   rough+=.038*close*(noise(stone*187.)-.5)-.047*split;
   vec3 a=cross(dy,facet),b=cross(facet,dx);
   vec3 slope=(a*dFdx(rough)+b*dFdy(rough))/max(.0000001,abs(dot(dx,a)));
   n=normalize(n-.052*slope);
   vec3 rock=mix(vec3(.18,.15,.13),vec3(.98,.94,.86),smoothstep(.22,.68,rough));
   rock*=1.-.47*split;
   float day=max(0.,dot(n,light));
   gl_FragColor=vec4(rock*(vec3(.11,.12,.15)+vec3(1.,.91,.8)*shade*pow(day,.62)),1.);
 }`,
  });
  for (let k = 0; k < 3; k++) {
    // Preserve the original radial normals. Blending them with the
    // displaced face normals softens edges while retaining broken facets.
    const geom = new IcosahedronGeometry(1, k === 0 ? 4 : 0);
    const vertices = geom.getAttribute("position");
    for (let i = 0; i < vertices.count; i++) {
      p.fromBufferAttribute(vertices, i);
      const { x, y, z } = p;
      p.multiplyScalar(
        0.94 +
          0.14 * Math.sin(4 * x + z + k) * Math.cos(5 * y - 2 * x) +
          0.09 * Math.cos(11 * z + 6 * y) * Math.sin(8 * x) +
          0.04 * Math.cos(29 * y + 5 * x),
      );
      vertices.setXYZ(
        i,
        p.x,
        Math.min(0.68 + p.x * 0.23, p.y * 0.78),
        p.z * 0.89,
      );
    }
    const count = k === 0 ? 480 : 1800;
    const rocks = new InstancedMesh(geom, material, count);
    for (let i = 0; i < count; i++) {
      const angle = rand() * Math.PI * 2;
      const distance = 1.76 + rand() * 0.084;
      const y = (rand() + rand() + rand() - 1.5) * 0.055;
      const size =
        k === 0 ? 0.002 + 0.009 * rand() ** 4 : 0.00045 + 0.002 * rand() ** 2;
      object.position.set(
        Math.sin(angle) * distance,
        y,
        Math.cos(angle) * distance,
      );
      object.rotation.set(rand() * 6, rand() * 6, rand() * 6);
      object.scale.set(size * (0.85 + rand() * 0.56), size, size);
      object.updateMatrix();
      rocks.setMatrixAt(i, object.matrix);
    }
    rocks.raycast = () => {};
    root.add(rocks);
  }
  return root;
}
