// Cartoon renderer: banded light, ink outlines, and crowds that animate their limbs on the GPU.

const uniforms = {
  uSun: { value: new THREE.Vector3(-0.45, 0.8, 0.55).normalize() },
  uLight: { value: new THREE.Color('#fff') },
  uFog: { value: new THREE.Color('#bdeeff') },
};

const VERT = `
attribute vec3 col; attribute vec3 puff; attribute vec4 anim; attribute vec2 extra;
#ifdef CROWD
attribute vec4 iAnim; attribute vec3 iTint;
#endif
uniform float uInk;
varying vec3 vCol; varying vec3 vN; varying float vFlash; varying float vDepth;
void main(){
  vec3 p = position + puff * uInk; vec3 n = normal;
  vCol = col; vFlash = 0.0;
  mat4 m = modelMatrix;
  #ifdef CROWD
    float a = anim.x * sin(iAnim.x + anim.w) * iAnim.z + extra.x * iAnim.w;
    float c = cos(a), s = sin(a);
    vec2 q = p.yz - anim.yz;
    p.yz = vec2(q.x*c - q.y*s, q.x*s + q.y*c) + anim.yz;
    n.yz = vec2(n.y*c - n.z*s, n.y*s + n.z*c);
    vCol = mix(col, iTint, extra.y); vFlash = iAnim.y;
    m = modelMatrix * instanceMatrix;
  #endif
  vN = normalize(mat3(m) * n);
  vec4 v = viewMatrix * m * vec4(p, 1.0);
  vDepth = -v.z;
  gl_Position = projectionMatrix * v;
}`;

const FRAG = `
uniform vec3 uSun, uLight, uFog; uniform float uInk;
varying vec3 vCol; varying vec3 vN; varying float vFlash; varying float vDepth;
void main(){
  vec3 c;
  if (uInk > 0.0) c = vec3(0.10, 0.07, 0.17);
  else {
    float d = dot(normalize(vN), uSun);
    float band = d > 0.45 ? 1.0 : d > -0.05 ? 0.82 : 0.62;
    c = vCol * band * uLight;
    c = mix(c, vec3(1.0), clamp(vFlash, 0.0, 1.0));
  }
  c = mix(c, uFog, smoothstep(45.0, 120.0, vDepth) * 0.9);
  gl_FragColor = vec4(c, 1.0);
}`;

function toonMaterial(crowd, ink) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, defines: crowd ? { CROWD: 1 } : {},
    uniforms: { ...uniforms, uInk: { value: ink } }, side: ink ? THREE.BackSide : THREE.FrontSide,
  });
}

// ---- building models out of simple parts ----
const G = {
  ball: (w = 9, h = 7) => new THREE.SphereGeometry(0.5, w, h),
  box: () => new THREE.BoxGeometry(1, 1, 1),
  tube: (top = 1, seg = 7) => new THREE.CylinderGeometry(0.5 * top, 0.5, 1, seg),
  cone: (seg = 7) => new THREE.ConeGeometry(0.5, 1, seg),
  dome: () => new THREE.SphereGeometry(0.5, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2),
};

// o: p position, s size, r rotation, swing/pivot/off for walking limbs, slam for boss arms, tint = takes the crowd member's colour
function part(geo, color, o = {}) { return { geo, color, ...o }; }

function buildModel(parts) {
  const out = { position: [], normal: [], puff: [], col: [], anim: [], extra: [] }, index = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), c = new THREE.Color();
  for (const a of parts) {
    const g = a.geo, base = out.position.length / 3;
    g.computeBoundingBox();
    const half = g.boundingBox.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const mid = g.boundingBox.getCenter(new THREE.Vector3());
    const pos = g.attributes.position.clone();
    q.setFromEuler(new THREE.Euler(...(a.r || [0, 0, 0])));
    m.compose(new THREE.Vector3(...(a.p || [0, 0, 0])), q, new THREE.Vector3(...(a.s || [1, 1, 1])));
    const g2 = g.clone().applyMatrix4(m);
    c.set(a.color);
    const piv = a.pivot || [0, 0];
    for (let i = 0; i < pos.count; i++) {
      out.position.push(g2.attributes.position.getX(i), g2.attributes.position.getY(i), g2.attributes.position.getZ(i));
      out.normal.push(g2.attributes.normal.getX(i), g2.attributes.normal.getY(i), g2.attributes.normal.getZ(i));
      v.fromBufferAttribute(pos, i).sub(mid).divide(half).normalize().applyQuaternion(q);
      if (a.noInk) v.set(0, 0, 0);
      out.puff.push(v.x, v.y, v.z);
      out.col.push(c.r, c.g, c.b);
      out.anim.push(a.swing || 0, piv[0], piv[1], a.off || 0);
      out.extra.push(a.slam || 0, a.tint ? 1 : 0);
    }
    for (let i = 0; i < g.index.count; i++) index.push(base + g.index.getX(i));
  }
  const geo = new THREE.BufferGeometry();
  const size = { position: 3, normal: 3, puff: 3, col: 3, anim: 4, extra: 2 };
  for (const k in out) geo.setAttribute(k, new THREE.Float32BufferAttribute(out[k], size[k]));
  geo.setIndex(index);
  return geo;
}

function staticModel(parts, ink = 0.05) {
  const geo = buildModel(parts), g = new THREE.Group();
  g.add(new THREE.Mesh(geo, toonMaterial(false, 0)));
  if (ink) g.add(new THREE.Mesh(geo, toonMaterial(false, ink)));
  g.children.forEach(o => { o.frustumCulled = false; });
  return g;
}

// Many copies of one model, drawn together. Call begin(), then add() for each member, then end().
class Crowd {
  constructor(scene, geo, max, ink = 0.04) {
    this.max = max; this.n = 0;
    this.anim = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iAnim', this.anim);
    geo.setAttribute('iTint', this.tint);
    this.mesh = new THREE.InstancedMesh(geo, toonMaterial(true, 0), max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.meshes = [this.mesh];
    if (ink) {
      const o = new THREE.InstancedMesh(geo, toonMaterial(true, ink), 1);
      o.instanceMatrix = this.mesh.instanceMatrix;
      this.meshes.push(o);
    }
    this.meshes.forEach(o => { o.frustumCulled = false; o.count = 0; scene.add(o); });
  }
  begin() { this.n = 0; }
  add(x, y, z, sx, sy, rot, phase, flash, run, slam, tint) {
    if (this.n >= this.max) return;
    const i = this.n++, m = this.mesh.instanceMatrix.array, o = i * 16, c = Math.cos(rot), s = Math.sin(rot);
    m[o] = sx * c; m[o + 1] = 0; m[o + 2] = -sx * s; m[o + 3] = 0;
    m[o + 4] = 0; m[o + 5] = sy; m[o + 6] = 0; m[o + 7] = 0;
    m[o + 8] = sx * s; m[o + 9] = 0; m[o + 10] = sx * c; m[o + 11] = 0;
    m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
    const a = this.anim.array, j = i * 4;
    a[j] = phase; a[j + 1] = flash; a[j + 2] = run; a[j + 3] = slam;
    if (tint) { const t = this.tint.array, k = i * 3; t[k] = tint.r; t[k + 1] = tint.g; t[k + 2] = tint.b; }
  }
  end() {
    this.meshes.forEach(o => { o.count = this.n; o.visible = this.n > 0; });
    this.mesh.instanceMatrix.needsUpdate = this.anim.needsUpdate = this.tint.needsUpdate = true;
  }
}

// ---- the cast ----
const PI = Math.PI;

function heroModel() {              // seen mostly from behind: big hard hat, backpack tank, toy blaster. Faces -z.
  return buildModel([
    part(G.tube(0.9), '#27407f', { p: [-0.15, 0.17, 0], s: [0.2, 0.34, 0.22], swing: 0.7, pivot: [0.34, 0] }),
    part(G.tube(0.9), '#27407f', { p: [0.15, 0.17, 0], s: [0.2, 0.34, 0.22], swing: 0.7, pivot: [0.34, 0], off: PI }),
    part(G.ball(), '#2f7df6', { p: [0, 0.55, 0], s: [0.58, 0.56, 0.46] }),
    part(G.tube(1, 8), '#ff5a4d', { p: [0, 0.58, 0.27], s: [0.3, 0.42, 0.26] }),
    part(G.ball(7, 5), '#ffd23f', { p: [0, 0.8, 0.27], s: [0.2, 0.14, 0.2] }),
    part(G.ball(), '#ffcf9e', { p: [0, 0.98, -0.03], s: [0.52, 0.48, 0.5] }),
    part(G.dome(), '#ffc21a', { p: [0, 1.02, -0.01], s: [0.62, 0.62, 0.62] }),
    part(G.tube(1, 12), '#ff9d0a', { p: [0, 1.0, -0.06], s: [0.68, 0.07, 0.74] }),
    part(G.box(), '#fff3c4', { p: [0, 1.3, -0.01], s: [0.1, 0.1, 0.36], noInk: true }),
    part(G.tube(), '#2f7df6', { p: [0.27, 0.62, -0.17], s: [0.15, 0.4, 0.15], r: [-1.2, 0.3, 0] }),
    part(G.tube(), '#2f7df6', { p: [-0.2, 0.62, -0.2], s: [0.15, 0.42, 0.15], r: [-1.2, -0.6, 0] }),
    part(G.box(), '#ff7a2f', { p: [0.13, 0.64, -0.45], s: [0.17, 0.2, 0.46] }),
    part(G.tube(1, 7), '#3df0ff', { p: [0.13, 0.65, -0.76], s: [0.17, 0.2, 0.17], r: [PI / 2, 0, 0] }),
  ]);
}

function zombieModel(o) {            // faces +z, arms out, one eye bigger than the other
  const k = o.skin, d = o.dark, w = o.wide || 1, P = [];
  P.push(
    part(G.tube(0.9), o.pants, { p: [-0.15 * w, 0.17, 0], s: [0.21 * w, 0.36, 0.22], swing: 0.75, pivot: [0.34, 0] }),
    part(G.tube(0.9), o.pants, { p: [0.15 * w, 0.17, 0], s: [0.21 * w, 0.36, 0.22], swing: 0.75, pivot: [0.34, 0], off: PI }),
    part(G.ball(), '#fff', { p: [0, 0.55, 0], s: [0.56 * w, 0.58, 0.46 * w], tint: true }),
    part(G.tube(0.9, 6), k, { p: [-0.29 * w, 0.68, 0.27], s: [0.14, 0.52, 0.14], r: [1.45, 0, 0.1], swing: 0.22, pivot: [0.7, 0] }),
    part(G.tube(0.9, 6), k, { p: [0.29 * w, 0.72, 0.27], s: [0.14, 0.52, 0.14], r: [1.35, 0, -0.1], swing: 0.22, pivot: [0.7, 0], off: 2.2 }),
    part(G.ball(6, 5), k, { p: [-0.29 * w, 0.66, 0.55], s: [0.2, 0.18, 0.2], swing: 0.22, pivot: [0.7, 0] }),
    part(G.ball(6, 5), k, { p: [0.29 * w, 0.72, 0.55], s: [0.2, 0.18, 0.2], swing: 0.22, pivot: [0.7, 0], off: 2.2 }),
  );
  const h = { swing: 0.12, pivot: [0.8, 0], off: 1 };   // everything on the head wobbles together
  P.push(
    part(G.ball(10, 8), k, { p: [0, 1.08, 0.04], s: [0.68, 0.64, 0.6], ...h }),
    part(G.box(), d, { p: [0, 0.89, 0.27], s: [0.36, 0.13, 0.18], ...h }),
    part(G.box(), '#fffbe0', { p: [-0.08, 0.94, 0.36], s: [0.08, 0.09, 0.04], noInk: true, ...h }),
    part(G.box(), '#fffbe0', { p: [0.1, 0.92, 0.36], s: [0.07, 0.07, 0.04], noInk: true, ...h }),
    part(G.ball(8, 6), '#fff', { p: [-0.15, 1.17, 0.27], s: [0.27, 0.29, 0.2], ...h }),
    part(G.ball(8, 6), '#ffe95c', { p: [0.16, 1.15, 0.28], s: [0.2, 0.21, 0.18], ...h }),
    part(G.ball(6, 4), '#1a1230', { p: [-0.13, 1.17, 0.37], s: [0.1, 0.11, 0.06], noInk: true, ...h }),
    part(G.ball(6, 4), '#1a1230', { p: [0.15, 1.16, 0.37], s: [0.08, 0.09, 0.05], noInk: true, ...h }),
  );
  if (o.hat === 'tuft') P.push(
    part(G.cone(5), d, { p: [-0.08, 1.43, 0], s: [0.14, 0.26, 0.14], r: [0, 0, 0.4], ...h }),
    part(G.cone(5), d, { p: [0.08, 1.45, 0], s: [0.14, 0.28, 0.14], r: [0, 0, -0.3], ...h }));
  if (o.hat === 'mohawk') [-0.18, 0, 0.18].forEach((z, i) => P.push(
    part(G.cone(5), '#ff4fa0', { p: [0, 1.45 - Math.abs(z) * 0.3, z], s: [0.14, 0.34, 0.2], r: [z * 2, 0, 0], ...h })));
  if (o.hat === 'pot') P.push(
    part(G.tube(0.9, 10), '#9fb2c8', { p: [0, 1.43, 0], s: [0.72, 0.3, 0.72], ...h }),
    part(G.tube(1, 6), '#5a4a5e', { p: [0.55, 1.45, 0], s: [0.1, 0.5, 0.1], r: [0, 0, PI / 2], ...h }));
  return buildModel(P);
}

function bossModel() {               // tiny legs, enormous arms, traffic-cone horns. Unit scale is roughly 2 tall.
  const k = '#ff8a3c', d = '#d9541e', P = [];
  const arm = side => {
    const a = { swing: 0.18, pivot: [1.35, 0], off: side > 0 ? PI : 0, slam: -1 };
    P.push(
      part(G.ball(10, 8), k, { p: [0.78 * side, 1.4, 0.02], s: [0.66, 0.66, 0.66], ...a }),
      part(G.tube(0.8, 8), k, { p: [0.95 * side, 0.98, 0.12], s: [0.42, 0.75, 0.42], r: [-0.2, 0, 0.15 * side], ...a }),
      part(G.tube(1, 8), '#ff5fa8', { p: [1.0 * side, 0.66, 0.2], s: [0.56, 0.17, 0.56], ...a }),
      part(G.ball(9, 7), k, { p: [1.0 * side, 0.42, 0.24], s: [0.64, 0.56, 0.64], ...a }));
  };
  P.push(
    part(G.tube(0.9), k, { p: [-0.28, 0.2, 0], s: [0.34, 0.42, 0.36], swing: 0.5, pivot: [0.4, 0] }),
    part(G.tube(0.9), k, { p: [0.28, 0.2, 0], s: [0.34, 0.42, 0.36], swing: 0.5, pivot: [0.4, 0], off: PI }),
    part(G.ball(10, 8), '#7a3df0', { p: [0, 0.62, 0], s: [1.0, 0.62, 0.78] }),
    part(G.ball(12, 9), k, { p: [0, 1.16, -0.02], s: [1.5, 1.05, 0.98] }),
    part(G.ball(8, 6), '#ffb877', { p: [0, 1.0, 0.33], s: [0.8, 0.62, 0.4] }));
  arm(-1); arm(1);
  const h = { swing: 0.08, pivot: [1.3, 0], off: 1 };
  P.push(
    part(G.ball(10, 8), k, { p: [0, 1.66, 0.3], s: [0.8, 0.66, 0.66], ...h }),
    part(G.ball(9, 6), d, { p: [0, 1.45, 0.42], s: [0.74, 0.3, 0.56], ...h }),
    part(G.cone(5), '#fffbe0', { p: [-0.2, 1.6, 0.66], s: [0.12, 0.2, 0.1], ...h }),
    part(G.cone(5), '#fffbe0', { p: [0.2, 1.6, 0.66], s: [0.12, 0.2, 0.1], ...h }),
    part(G.ball(8, 6), '#fff', { p: [-0.16, 1.78, 0.56], s: [0.27, 0.28, 0.2], ...h }),
    part(G.ball(8, 6), '#fff', { p: [0.17, 1.77, 0.57], s: [0.21, 0.22, 0.18], ...h }),
    part(G.ball(6, 4), '#1a1230', { p: [-0.13, 1.77, 0.67], s: [0.1, 0.11, 0.06], noInk: true, ...h }),
    part(G.ball(6, 4), '#1a1230', { p: [0.15, 1.76, 0.67], s: [0.09, 0.1, 0.05], noInk: true, ...h }),
    part(G.box(), d, { p: [-0.17, 1.95, 0.58], s: [0.32, 0.08, 0.12], r: [0, 0, -0.35], ...h }),
    part(G.box(), d, { p: [0.18, 1.93, 0.58], s: [0.3, 0.08, 0.12], r: [0, 0, 0.35], ...h }));
  [-1, 1].forEach(s => P.push(
    part(G.cone(8), '#ff3d2e', { p: [0.3 * s, 2.08, 0.2], s: [0.26, 0.5, 0.26], r: [0, 0, -0.35 * s], ...h }),
    part(G.tube(0.75, 8), '#fff', { p: [0.31 * s, 2.09, 0.2], s: [0.18, 0.1, 0.18], r: [0, 0, -0.35 * s], ...h })));
  return buildModel(P);
}

// ---- the bridge and everything around it ----
const LANE_Z = -13;                   // the barricades stand here; behind it the lanes are fenced off

function worldModel(theme) {
  const P = [], wood = '#c98544', woodDark = '#94572b';
  P.push(part(G.box(), theme.road, { p: [0, -0.5, -45], s: [13.4, 1, 122], noInk: true }));
  P.push(part(G.box(), '#6c5570', { p: [0, -1.5, -45], s: [12.4, 1.1, 122], noInk: true }));
  for (const s of [-1, 1]) {
    P.push(part(G.box(), '#f4ead8', { p: [6.75 * s, 0, -45], s: [0.4, 0.5, 122] }));
    P.push(part(G.box(), wood, { p: [6.8 * s, 1.0, -45], s: [0.2, 0.2, 122] }));
    for (let z = 14; z > -104; z -= 4) P.push(part(G.box(), woodDark, { p: [6.8 * s, 0.55, z], s: [0.28, 1.2, 0.28], r: [0, 0, 0.04 * (z % 3)] }));
    // fence between the horde and the side lane
    P.push(part(G.box(), wood, { p: [4.05 * s, 0.75, -59], s: [0.18, 0.2, 90] }));
    P.push(part(G.box(), wood, { p: [4.05 * s, 0.32, -59], s: [0.14, 0.16, 90] }));
    for (let z = LANE_Z - 1; z > -104; z -= 3) P.push(part(G.box(), woodDark, { p: [4.05 * s, 0.5, z], s: [0.26, 1.1, 0.26] }));
    P.push(part(G.box(), s < 0 ? '#3f9dff' : '#ffc933', { p: [5.4 * s, 0.02, -59], s: [2.4, 0.04, 90], noInk: true }));
    for (let z = 6; z > -100; z -= 18) {      // lamps
      P.push(part(G.tube(1, 6), '#4b3f63', { p: [7.3 * s, 1.6, z], s: [0.2, 3.4, 0.2] }));
      P.push(part(G.ball(8, 6), '#fff1a8', { p: [7.3 * s, 3.5, z], s: [0.7, 0.75, 0.7] }));
    }
  }
  for (let z = 10; z > -100; z -= 5) P.push(part(G.box(), '#f6f1ff', { p: [0, 0.02, z], s: [0.26, 0.06, 2], noInk: true }));
  for (let i = 0; i < 26; i++) {              // patched-up tarmac
    const c = new THREE.Color(theme.road).multiplyScalar(i % 2 ? 0.9 : 1.08);
    P.push(part(G.box(), c, { p: [(i * 7.3 % 11) - 5.5, 0.012, 9 - i * 2.7], s: [1 + i % 3 * 0.7, 0.03, 0.8 + i % 4 * 0.4], noInk: true }));
  }
  for (let z = 5; z > -100; z -= 26) for (const s of [-1, 1])
    P.push(part(G.tube(0.85, 8), '#a392ae', { p: [5 * s, -5, z], s: [2.2, 7, 2.2] }));
  // islands, palms and clouds
  const isle = (x, z, k) => {
    P.push(part(G.ball(12, 7), '#ffe2a0', { p: [x, -4.4, z], s: [15 * k, 2.4, 10 * k] }));
    P.push(part(G.ball(12, 8), theme.hill, { p: [x - k, -4, z - 1], s: [10 * k, 9 * k, 7 * k] }));
    P.push(part(G.ball(12, 8), theme.hill, { p: [x + 3.4 * k, -4, z], s: [6 * k, 5 * k, 5 * k] }));
    P.push(part(G.tube(0.7, 6), '#a8683a', { p: [x + 5 * k, -1.6, z + 2], s: [0.5, 4, 0.5], r: [0, 0, -0.2] }));
    for (let i = 0; i < 6; i++) P.push(part(G.ball(6, 4), '#3fb45a', { p: [x + 5.4 * k + Math.cos(i * 1.05) * 1.1, 0.4, z + 2 + Math.sin(i * 1.05) * 1.1], s: [2, 0.35, 0.8], r: [0, -i * 1.05, 0] }));
  };
  isle(-20, -38, 0.9); isle(22, -52, 1.1); isle(-34, -82, 1.7); isle(38, -95, 2);
  for (const [x, y, z, k] of [[-16, 9, -75, 1], [17, 12, -85, 1.3], [-34, 15, -98, 1.6], [3, 17, -108, 1.2]])
    for (const [a, b, r] of [[-2.4, 0, 3], [0, 0.8, 4.2], [2.6, 0, 3.2]])
      P.push(part(G.ball(10, 7), '#ffffff', { p: [x + a * k, y + b * k, z], s: [r * k, r * 0.75 * k, r * 0.7 * k] }));
  return P;
}

function crateModel() {               // the barricade in front of each side lane
  const P = [];
  for (const [x, y, z, r] of [[-0.62, 0.55, 0, 0.08], [0.62, 0.55, 0.05, -0.06], [0.02, 1.6, 0, 0.15]]) {
    P.push(part(G.box(), '#d9924c', { p: [x, y, z], s: [1.08, 1.05, 1], r: [0, r, 0] }));
    P.push(part(G.box(), '#9b5a2c', { p: [x, y, z + 0.5], s: [0.2, 1.25, 0.08], r: [0, r, 0.75], noInk: true }));
    P.push(part(G.box(), '#9b5a2c', { p: [x, y, z + 0.5], s: [0.2, 1.25, 0.08], r: [0, r, -0.75], noInk: true }));
  }
  return P;
}

function seaMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uT: { value: 0 }, uSea: { value: new THREE.Color() }, uFoam: { value: new THREE.Color() } },
    vertexShader: 'varying vec3 w; varying float d; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; p=viewMatrix*p; d=-p.z; gl_Position=projectionMatrix*p; }',
    fragmentShader: `varying vec3 w; varying float d; uniform float uT; uniform vec3 uSea,uFoam,uFog;
      void main(){
        vec2 p=w.xz*.42; p+=vec2(sin(p.y*1.3+uT*.6),cos(p.x*1.1-uT*.5))*.55;
        float a=sin(p.x*1.7+uT*.4)+sin(p.y*2.1-uT*.7)+sin((p.x+p.y)*1.3);
        vec3 c=uSea; if(a>1.0)c=mix(uSea,uFoam,.3); if(abs(a-1.75)<.13)c=uFoam;
        if(a<-1.4)c=uSea*.88;
        gl_FragColor=vec4(mix(c,uFog,smoothstep(50.,150.,d)),1.); }`,
  });
}
