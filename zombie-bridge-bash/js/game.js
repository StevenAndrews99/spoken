{
const $ = id => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;

// ---------- saved progress ----------
const KEY = 'zombie-bridge-bash-v1';
const save = { level: 1, stars: {}, coins: 0, dmg: 0, rate: 0, crew: 0, mute: false };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* private mode */ }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* private mode */ } };
Sound.muted = save.mute;

const WARES = [
  { id: 'dmg', name: 'Zappier zappers', text: () => `Shots hit ${25 * save.dmg}% harder`, base: 50 },
  { id: 'rate', name: 'Twitchy fingers', text: () => `Squad fires ${12 * save.rate}% faster`, base: 60 },
  { id: 'crew', name: 'More mates', text: () => `Start with ${1 + save.crew} in the squad`, base: 40 },
];
const price = w => Math.round(w.base * Math.pow(1.45, save[w.id]));

// ---------- scene ----------
const stage = $('stage'), canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let ratio = Math.min(devicePixelRatio || 1, 2);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 0.5, 0.5, 260);
const PACK = 0.39;                 // how tightly the squad stands
const MAX_ZOMBIES = 640, MAX_SHOTS = 320, MAX_BITS = 420, MAX_HEROES = 70;

const crowds = {
  hero: new Crowd(scene, heroModel(), MAX_HEROES),
  shambler: new Crowd(scene, zombieModel({ skin: '#8fdc4b', dark: '#4c9a35', pants: '#4a4f8f', hat: 'tuft' }), MAX_ZOMBIES),
  sprinter: new Crowd(scene, zombieModel({ skin: '#5fe0c0', dark: '#2a9c8a', pants: '#e8447a', hat: 'mohawk', wide: 0.8 }), 160),
  chonk: new Crowd(scene, zombieModel({ skin: '#b98cf0', dark: '#7a4fc0', pants: '#3b3560', hat: 'pot', wide: 1.5 }), 40),
  boss: new Crowd(scene, bossModel(), 4, 0.025),
  shot: new Crowd(scene, buildModel([part(G.ball(6, 5), '#5fe9ff', { s: [0.26, 0.26, 0.85] })]), MAX_SHOTS, 0.05),
  bit: new Crowd(scene, buildModel([part(G.ball(6, 4), '#fff', { tint: true })]), MAX_BITS, 0),
};
const SHIRTS = ['#ff5252', '#ff8a3d', '#e83e8c', '#d63a3a', '#ff6f91'].map(c => new THREE.Color(c));
const COL = {}; for (const [k, v] of Object.entries({ goo: '#9cf04a', teal: '#5fe0c0', violet: '#b98cf0', ice: '#bff6ff', white: '#ffffff', gold: '#ffd23f', wood: '#d9924c', dust: '#d8cde0', red: '#ff5252', blue: '#2f7df6' })) COL[k] = new THREE.Color(v);
const GOO = { shambler: COL.goo, sprinter: COL.teal, chonk: COL.violet, boss: COL.gold };

// flat discs: shadows under everyone, glowing rings under the squad
class Discs {
  constructor(geo, color, opacity, max, y) {
    geo.rotateX(-Math.PI / 2);
    this.y = y; this.max = max;
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }), max);
    this.mesh.frustumCulled = false; scene.add(this.mesh);
    this.mesh.instanceMatrix.array.fill(0);
    for (let i = 0; i < max; i++) this.mesh.instanceMatrix.array[i * 16 + 15] = 1;
  }
  begin() { this.n = 0; }
  add(x, z, r) {
    if (this.n >= this.max) return;
    const m = this.mesh.instanceMatrix.array, o = this.n++ * 16;
    m[o] = m[o + 5] = m[o + 10] = r; m[o + 12] = x; m[o + 13] = this.y; m[o + 14] = z;
  }
  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; }
}
const shadows = new Discs(new THREE.CircleGeometry(1, 12), '#1d1230', 0.28, 800, 0.05);
const rings = new Discs(new THREE.RingGeometry(0.78, 1, 18), '#9dff3d', 0.9, MAX_HEROES, 0.06);
const danger = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff2e3f', transparent: true, opacity: 0.4, depthWrite: false }));
danger.position.y = 0.08; danger.visible = false; scene.add(danger);

const sea = new THREE.Mesh(new THREE.PlaneGeometry(420, 420).rotateX(-Math.PI / 2), seaMaterial());
sea.position.set(0, -4.6, -90); scene.add(sea);

// signs on the side lanes
function signTexture(text, a, b) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 176;
  const g = c.getContext('2d'), grad = g.createLinearGradient(0, 0, 0, 176);
  grad.addColorStop(0, a); grad.addColorStop(1, b);
  g.fillStyle = '#1d1230'; g.fillRect(0, 0, 256, 176);
  g.fillStyle = grad; g.fillRect(9, 9, 238, 158);
  g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(18, 17, 220, 22);
  g.font = `${text.length > 3 ? 96 : 118}px "Lilita One","Arial Rounded MT Bold",sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.lineWidth = 24; g.strokeStyle = '#1d1230'; g.strokeText(text, 128, 98);
  g.fillStyle = '#fff'; g.fillText(text, 128, 98);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}
class Signs {
  constructor(a, b) {
    this.colors = [a, b];
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.3, 1.55), new THREE.MeshBasicMaterial(), 44);
    this.mesh.frustumCulled = false; scene.add(this.mesh);
    this.posts = new Crowd(scene, buildModel([-1, 1].map(s => part(G.box(), '#94572b', { p: [1.2 * s, 0.85, 0], s: [0.16, 1.8, 0.16] }))), 44);
  }
  label(text) { if (this.mesh.material.map) this.mesh.material.map.dispose(); this.mesh.material.map = signTexture(text, ...this.colors); this.mesh.material.needsUpdate = true; }
  draw(list, x) {
    const m = new THREE.Matrix4(); let i = 0; this.posts.begin();
    for (const s of list) { if (s.z < -100 || i >= 44) break; m.makeRotationX(-0.25); m.setPosition(x, 0.98, s.z); this.mesh.setMatrixAt(i++, m); this.posts.add(x, 0, s.z, 1, 1, 0, 0, 0, 0, 0); }
    this.mesh.count = i; this.mesh.visible = i > 0; this.mesh.instanceMatrix.needsUpdate = true; this.posts.end();
  }
}
const signs = { left: new Signs('#4cc3ff', '#1c6df0'), right: new Signs('#ffe44d', '#ffab00') };
const crates = { left: staticModel(crateModel()), right: staticModel(crateModel()) };
scene.add(crates.left, crates.right);
const LANE_X = { left: -5.4, right: 5.4 };

let world, themeName;
function setTheme(t) {
  if (themeName === t.name) return;
  themeName = t.name;
  if (world) { scene.remove(world); world.children[0].geometry.dispose(); }
  world = staticModel(worldModel(t), 0.06); scene.add(world);
  uniforms.uLight.value.set(t.light); uniforms.uFog.value.set(t.sky);
  sea.material.uniforms.uSea.value.set(t.sea); sea.material.uniforms.uFoam.value.set(t.foam);
  const c = document.createElement('canvas'); c.width = 4; c.height = 256;
  const g = c.getContext('2d'), k = g.createLinearGradient(0, 0, 0, 40);
  k.addColorStop(0, t.skyTop); k.addColorStop(1, t.sky); g.fillStyle = k; g.fillRect(0, 0, 4, 256);
  if (scene.background) scene.background.dispose();
  scene.background = new THREE.CanvasTexture(c);
}

// ---------- game state ----------
let S = null;                        // the level being played
let mode = 'demo';                   // demo (behind the title) | play | paused | over
let time = 0, shake = 0;

function startLevel(n, demo) {
  const L = getLevel(n);
  setTheme(L.theme);
  S = {
    L, demo, x: 0, goal: 0, count: 0, heroes: [], zombies: [], shots: [], bits: [], bosses: [], ghosts: [],
    wave: -1, waveT: 0, waveSize: [], coins: 0, joined: 0, lost: 0, kills: 0, t: 0, endT: 0, result: null,
    lanes: {},
    power: 1 + 0.25 * (demo ? 2 : save.dmg), rate: 2.4 * (1 + 0.12 * (demo ? 2 : save.rate)),
  };
  for (const side of ['left', 'right']) {
    const c = L[side], list = [];
    for (let i = 0; i < Math.min(c.stock, 36); i++) list.push({ z: LANE_Z - 1.8 - i * c.spacing });
    S.lanes[side] = { c, hp: c.hp, open: false, list, left: c.stock - list.length, hit: 0 };
    signs[side].label('+' + c.value);
    crates[side].visible = true;
  }
  join(demo ? 14 : 1 + save.crew, true);
  mode = demo ? 'demo' : 'play';
  clearLabels();
  if (!demo) {
    $('levelName').textContent = `${n}. ${L.name}`;
    $('waves').innerHTML = L.waves.map(w => `<span${w.boss ? ' class="boss"' : ''}><i></i></span>`).join('');
    $('hint').hidden = n > 1;
    $('hint').textContent = 'Drag to move your squad';
  }
  nextWave();
}

function join(k, quiet) {
  S.count += k;
  if (!quiet) S.joined += k;
  while (S.heroes.length < Math.min(S.count, MAX_HEROES)) {
    const i = S.heroes.length, a = i * 2.39996, r = PACK * Math.sqrt(i);
    S.heroes.push({ hx: Math.cos(a) * r, hz: Math.sin(a) * r, x: S.x + Math.cos(a) * r, z: Math.sin(a) * r, pop: 0, cool: Math.random() / S.rate });
    if (!quiet) burst(S.x + Math.cos(a) * r, 0.6, Math.sin(a) * r, COL.gold, 4, 3);
  }
}

function lose(k) {
  if (S.demo) return;
  k = Math.min(k, S.count);
  S.count -= k; S.lost += k;
  let shown = 0;
  while (S.heroes.length > S.count) {
    const h = S.heroes.pop();
    if (shown++ < 24) S.ghosts.push({ kind: 'hero', x: h.x, y: 0, z: h.z, vx: rand(-4, 4), vy: rand(6, 11), vz: rand(1, 6), spin: rand(-9, 9), rot: 0, size: 1.1, t: 0 });
  }
  if (S.count <= 0 && !S.result) finish(false);
}

function nextWave() {
  S.wave++; S.waveT = 0;
  const w = S.L.waves[S.wave], first = S.wave === 0;
  const start = first ? -24 : -40;
  let row = 0, col = 0, size = 0;
  const put = (type, z, x) => {
    const Z = ZOMBIES[type];
    S.zombies.push({ type, x, z, hp: Z.hp * S.L.zombieHp * (1 + S.L.waveGrowth * S.wave * S.wave), speed: Z.speed * rand(0.94, 1.06), phase: rand(0, 6), flash: 0, wave: S.wave, tint: SHIRTS[Math.floor(rand(0, 5))], rot: 0 });
    size++;
  };
  for (let i = 0; i < w.sprinter; i++) put('sprinter', start - 4 - Math.floor(i / 7) * 1.1 + rand(-0.3, 0.3), -3.3 + (i % 7) * 1.1 + rand(-0.2, 0.2));
  for (let i = 0; i < w.shambler; i++) {
    put('shambler', start - row * 0.82 + rand(-0.22, 0.22), clamp(-3.5 + col * 0.78 + (row % 2) * 0.35 + rand(-0.15, 0.15), -3.6, 3.6));
    if (++col > 9) { col = 0; row++; }
  }
  for (let i = 0; i < w.chonk; i++) put('chonk', start - 3 - i * 2.4, rand(-2.6, 2.6));
  for (let i = 0; i < w.boss; i++) {
    const hp = S.L.bossHp * (w.boss > 1 ? 0.65 : 1);
    S.bosses.push({ x: i * 3 - (w.boss - 1) * 1.5, z: start - 6 - i * 9, hp, max: hp, flash: 0, phase: 0, state: 'walk', t: 0, slam: 0, run: 1, rot: 0 });
    size += 10;
  }
  S.waveSize[S.wave] = size;
  if (!S.demo) {
    Sound.play('wave');
    banner(w.boss ? (w.boss > 1 ? 'Boss twins!' : 'Boss wave!') : S.wave === 0 ? 'Here they come!' : `Wave ${S.wave + 1}`, !!w.boss);
  }
}

function finish(won) { $('hint').hidden = true; S.result = won ? 'win' : 'lose'; S.endT = 0; if (!S.demo) Sound.play(S.result); }

// ---------- effects ----------
function burst(x, y, z, color, n, speed, size = 0.24) {
  for (let i = 0; i < n && S.bits.length < MAX_BITS; i++) {
    const a = rand(0, 6.28), v = speed * rand(0.4, 1);
    S.bits.push({ x, y, z, vx: Math.cos(a) * v, vy: rand(1, 1.6) * speed, vz: Math.sin(a) * v, color, size: size * rand(0.6, 1.4), t: rand(0.35, 0.6), life: 0.6 });
  }
}
function kill(z) {
  z.dead = true; S.kills++; S.coins += ZOMBIES[z.type].coins;
  burst(z.x, 0.8, z.z, GOO[z.type], 3, 4, z.type === 'chonk' ? 0.5 : 0.28);
  burst(z.x, 0.8, z.z, COL.ice, 2, 3, 0.4);
  if (S.ghosts.length < 70) S.ghosts.push({ kind: z.type, x: z.x, y: 0, z: z.z, vx: rand(-3, 3), vy: rand(5, 9), vz: rand(-9, -4), spin: rand(-10, 10), rot: 0, size: ZOMBIES[z.type].size, t: 0, tint: z.tint });
  Sound.play('pop');
  if (Math.random() < 0.05) pow(z.x, 1.8, z.z, ['Bonk!', 'Splat!', 'Pop!', 'Zap!'][Math.floor(rand(0, 4))]);
}

// ---------- one tick of the game ----------
function step(dt) {
  S.t += dt; time += dt;
  if (S.demo) autopilot();
  const lim = 5.5;
  S.goal = clamp(S.goal, -lim, lim);
  S.x += clamp(S.goal - S.x, -16 * dt, 16 * dt);

  // squad: hold formation and fire
  const share = S.count / Math.max(1, S.heroes.length);
  for (const h of S.heroes) {
    const tx = clamp(S.x + h.hx, -6.3, 6.3);
    h.move = Math.abs(tx - h.x);
    h.x += (tx - h.x) * Math.min(1, 16 * dt); h.z += (h.hz - h.z) * Math.min(1, 9 * dt);
    h.pop = Math.min(1, h.pop + dt * 5);
    h.cool -= dt;
    if (h.cool <= 0 && !S.result) {
      h.cool += 1 / S.rate; h.kick = 1;
      if (S.shots.length < MAX_SHOTS) S.shots.push({ x: h.x + 0.13, z: h.z - 0.9, vx: rand(-0.5, 0.5), dmg: S.power * share });
      if (!S.demo) Sound.play('shoot');
    }
    h.kick = Math.max(0, (h.kick || 0) - dt * 9);
  }

  // side lanes
  for (const side of ['left', 'right']) {
    const lane = S.lanes[side], c = lane.c;
    lane.hit = Math.max(0, lane.hit - dt * 6);
    if (!lane.open || S.result) continue;
    for (const s of lane.list) {
      s.z += c.speed * dt;
      if (!s.done && s.z > -0.4 && s.z < 1.6) {
        const reach = 1.2 + PACK * Math.sqrt(S.heroes.length) * 0.5;
        if (Math.abs(S.x - LANE_X[side]) < reach) {
          s.done = true; join(c.value);
          burst(LANE_X[side], 1, s.z, side === 'left' ? COL.ice : COL.gold, side === 'left' ? 5 : 26, 5);
          if (!S.demo) Sound.play(side === 'left' ? 'join' : 'jackpot');
          if (side === 'right') pow(LANE_X[side], 2.4, 0, `+${c.value}!`);
        }
      }
    }
    lane.list = lane.list.filter(s => !s.done && s.z < 9);
    while (lane.left > 0 && lane.list.length < 36) {
      const last = lane.list[lane.list.length - 1];
      lane.list.push({ z: (last ? last.z : -90) - c.spacing }); lane.left--;
    }
  }

  // zombies, sorted into a grid so shots only check their neighbours
  const grid = new Map(), front = -(PACK * Math.sqrt(S.heroes.length)) - 0.1;
  const reachX = 0.45 + PACK * Math.sqrt(S.heroes.length);
  for (const z of S.zombies) {
    const Z = ZOMBIES[z.type];
    z.flash = Math.max(0, z.flash - dt * 7);
    z.phase += dt * z.speed * 3.4;
    if (S.result === 'lose' || z.z < -11) z.z += z.speed * dt;
    else {                            // out in the open: chase the squad
      const dx = S.x - z.x, dz = 0 - z.z, d = Math.hypot(dx, dz) || 1;
      const k = z.speed * 1.15 * dt;
      z.x += dx / d * k; z.z += dz / d * k;
      z.rot = Math.atan2(dx, dz) * 0.8;
      if (!S.result && Math.abs(dx) < reachX && z.z > front - Z.r && z.z < 2.5) {
        z.dead = true; burst(z.x, 0.8, z.z, COL.red, 4, 4); S.kills++;
        lose(Z.bite); Sound.play('bite'); if (!S.demo) shake = Math.max(shake, 0.16);
        continue;
      }
    }
    const key = Math.floor(z.z) * 64 + Math.floor(z.x);
    const cell = grid.get(key);
    if (cell) {                       // shuffle apart so the crowd stays a crowd
      const o = cell[cell.length - 1], push = z.x >= o.x ? 0.9 : -0.9;
      if (Math.abs(o.x - z.x) < 0.5 && Math.abs(o.z - z.z) < 0.5) { z.x += push * dt; o.x -= push * dt; }
      cell.push(z);
    } else grid.set(key, [z]);
    if (z.z < -12) z.x = clamp(z.x, -3.6, 3.6); else z.x = clamp(z.x, -6.2, 6.2);
  }

  // bosses: walk up, wind up over a red circle, slam
  danger.visible = false;
  for (const b of S.bosses) {
    b.flash = Math.max(0, b.flash - dt * 9); b.t += dt; b.phase += dt * 5 * b.run;
    if (S.result) { b.run = 0; continue; }
    if (b.state === 'walk') {
      b.run = 1; b.slam *= 0.9;
      if (b.z < -4.6) b.z += (b.z < -20 ? 2.6 : 1.35) * dt;
      if (b.z > -12) b.x += clamp(S.x - b.x, -1.7 * dt, 1.7 * dt);
      if (b.z >= -4.6 && b.t > 1.3) { b.state = 'wind'; b.t = 0; b.aim = S.x; if (mode === 'play' && S.L.n < 4) { $('hint').textContent = 'Dodge the red circle!'; $('hint').hidden = false; S.hintT = S.t + 3; } }
    } else if (b.state === 'wind') {
      b.run = 0; b.slam = Math.min(2.9, b.t * 4);
      danger.visible = true; danger.position.x = b.aim; danger.position.z = 0;
      const r = 2.7 * Math.min(1, b.t * 2); danger.scale.set(r, 1, r);
      if (b.t > 1.15) {
        b.state = 'walk'; b.t = 0; b.slam = 1.1; shake = 0.7;
        burst(b.aim, 0.3, 0, COL.dust, 26, 7, 0.6); burst(b.aim, 0.3, 0, COL.gold, 12, 9);
        pow(b.aim, 2.5, -1, 'WHAM!'); if (!S.demo) Sound.play('slam');
        const near = Math.abs(S.x - b.aim);
        if (near < 2.7) lose(Math.ceil(S.count * 0.45 * (near < 1.6 ? 1 : 0.5)) + 3);
      }
    }
    b.rot = clamp((S.x - b.x) * 0.12, -0.5, 0.5);
  }

  // shots
  for (const s of S.shots) {
    const from = s.z;
    s.z -= 34 * dt; s.x += s.vx * dt;
    if (s.z < -27) { s.dead = true; continue; }
    for (const side of ['left', 'right']) {
      const lane = S.lanes[side];
      if (!lane.open && from > LANE_Z && s.z <= LANE_Z + 0.6 && Math.abs(s.x - LANE_X[side]) < 1.35) {
        s.dead = true; lane.hp -= s.dmg; lane.hit = 1;
        burst(s.x, rand(0.6, 1.6), LANE_Z + 0.7, COL.ice, 1, 3, 0.3);
        if (!S.demo) Sound.play('knock');
        if (lane.hp <= 0) {
          lane.open = true; crates[side].visible = false; shake = Math.max(shake, 0.3);
          burst(LANE_X[side], 1, LANE_Z, COL.wood, 34, 7, 0.5); burst(LANE_X[side], 1, LANE_Z, COL.gold, 14, 6, 0.4);
          pow(LANE_X[side], 2.6, LANE_Z, 'Smash!'); if (!S.demo) Sound.play('crash');
        }
        break;
      }
    }
    if (s.dead) continue;
    for (const b of S.bosses) if (b.hp > 0 && Math.abs(s.x - b.x) < 1.9 && s.z < b.z + 0.8 && from > b.z - 1.2) {
      s.dead = true; b.hp -= s.dmg; b.flash = 0.45;
      if (Math.random() < 0.3) burst(s.x, 2, b.z + 1.2, COL.ice, 1, 3, 0.45);
      if (b.hp <= 0) {
        S.kills += 10; S.coins += 25; shake = 0.6;
        burst(b.x, 2, b.z, COL.gold, 50, 10, 0.5); burst(b.x, 2, b.z, COL.ice, 30, 8, 0.7);
        S.ghosts.push({ kind: 'boss', x: b.x, y: 0, z: b.z, vx: rand(-3, 3), vy: 12, vz: -9, spin: 6, rot: 0, size: 2, t: -0.5 });
        pow(b.x, 4, b.z, 'KABOOM!'); if (!S.demo) Sound.play('crash');
      }
      break;
    }
    if (s.dead) continue;
    const cx = Math.floor(s.x), cz = Math.floor(s.z);
    let best = null;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const cell = grid.get((cz + j) * 64 + cx + i); if (!cell) continue;
      for (const z of cell) {
        const r = ZOMBIES[z.type].r;
        if (!z.dead && Math.abs(z.x - s.x) < r && z.z > s.z - r && z.z < from + r && (!best || z.z > best.z)) best = z;
      }
    }
    if (best) {                       // strong shots punch through to the next zombie
      const take = Math.min(best.hp, s.dmg);
      best.hp -= take; s.dmg -= take; best.flash = 1;
      if (best.type !== 'chonk') best.z -= 0.05;
      if (best.hp <= 0.001) kill(best);
      if (s.dmg < 0.05) s.dead = true;
    }
  }
  S.shots = S.shots.filter(s => !s.dead);
  S.zombies = S.zombies.filter(z => !z.dead);
  S.bosses = S.bosses.filter(b => b.hp > 0);

  for (const b of S.bits) { b.t -= dt; b.vy -= 18 * dt; b.x += b.vx * dt; b.y = Math.max(0.1, b.y + b.vy * dt); b.z += b.vz * dt; }
  S.bits = S.bits.filter(b => b.t > 0);
  for (const g of S.ghosts) { g.t += dt; g.vy -= 22 * dt; g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt; g.rot += g.spin * dt; }
  S.ghosts = S.ghosts.filter(g => g.t < 0.7);

  // waves and endings
  if (S.result) {
    S.endT += dt;
    if (S.endT > (S.result === 'win' ? 1.6 : 1.4) && mode === 'play') showEnd();
    return;
  }
  S.waveT += dt;
  if (S.t > (S.hintT || 9)) $('hint').hidden = true;
  const left = S.zombies.length + S.bosses.length * 10, more = S.wave < S.L.waves.length - 1;
  if (more && ((left < S.waveSize[S.wave] * 0.12 && S.waveT > 9) || S.waveT > S.L.waveGap) && S.zombies.length < MAX_ZOMBIES - 360) nextWave();
  else if (!more && left === 0) { if (S.demo) startLevel(S.L.n, true); else { finish(true); banner('You did it!'); } }
}

// Plays the game behind the title screen; also used to check that levels can be beaten.
function autopilot() {
  const L = S.lanes.left, R = S.lanes.right;
  const wind = S.bosses.find(b => b.state === 'wind');
  let near = null, crowd = 0;
  for (const z of S.zombies) { if (z.z > -11) crowd++; if (!near || z.z > near.z) near = z; }
  const boss = S.bosses[0], gold = R.open && R.list.find(s => s.z > -7 && s.z < 1);
  if (wind) S.goal = wind.aim + (wind.aim > 0 ? -3.6 : 3.6);
  else if (gold) S.goal = 5;
  else if (near && near.z > -8 && crowd > S.count * 0.12) S.goal = near.x;
  else if (!L.open) S.goal = -5.2;
  else if (boss && boss.z > -16 && S.count > 15) S.goal = clamp(boss.x, -5, 5);
  else if (!R.open && S.count > 14 && (!near || near.z < -13)) S.goal = 4.9;
  else S.goal = -4.4;
}

// ---------- drawing ----------
const eye = new THREE.Vector3();
function draw(dt) {
  for (const k in crowds) crowds[k].begin();
  shadows.begin(); rings.begin();
  for (const h of S.heroes) {
    const s = 1.1 * (h.pop < 1 ? h.pop * (1.6 - 0.6 * h.pop) : 1), sy = s * (1 - 0.08 * (h.kick || 0));
    const cheer = S.result === 'win' ? Math.abs(Math.sin(time * 9 + h.hx * 5)) * 0.7 : 0;
    crowds.hero.add(h.x, cheer, h.z + (h.kick || 0) * 0.06, s, sy, S.result === 'win' ? Math.PI : clamp((h.x - S.x - h.hx) * 0.5, -0.4, 0.4), time * 16, h.pop < 1 ? 1 - h.pop : 0, clamp(h.move * 3, 0, 1), 0);
    shadows.add(h.x, h.z, 0.42 * s); rings.add(h.x, h.z, 0.42 * s);
  }
  for (const z of S.zombies) {
    const s = ZOMBIES[z.type].size, hop = Math.abs(Math.sin(z.phase)) * 0.09;
    crowds[z.type].add(z.x, hop, z.z, s * (1 + z.flash * 0.12), s * (1 - z.flash * 0.15 + hop * 0.4), z.rot + Math.sin(z.phase) * 0.12, z.phase, z.flash * 0.8, 1, 0, z.tint);
    if (z.z > -50) shadows.add(z.x, z.z, 0.4 * s);
  }
  for (const b of S.bosses) {
    crowds.boss.add(b.x, 0, b.z, 2.1 * (1 + b.flash * 0.04), 2.1 * (1 + Math.sin(b.phase * 2) * 0.02), b.rot, b.phase, b.flash, b.run, b.slam);
    shadows.add(b.x, b.z, 2.1);
  }
  for (const g of S.ghosts) {
    const s = g.size * (g.t < 0 ? 1 : 1 - g.t / 0.75);
    crowds[g.kind].add(g.x, Math.max(0, g.y), g.z, s, s, g.rot, g.t * 40, g.kind === 'hero' ? 0.2 : 0.5 * (1 - g.t), 1, 0, g.tint);
  }
  for (const s of S.shots) crowds.shot.add(s.x, 0.8, s.z, 1, 1, 0, 0, 0, 0, 0);
  for (const b of S.bits) { const s = b.size * Math.min(1, b.t / 0.25); crowds.bit.add(b.x, b.y, b.z, s, s, 0, 0, 0, 0, 0, b.color); }
  for (const k in crowds) crowds[k].end();
  shadows.end(); rings.end();
  for (const side of ['left', 'right']) {
    const lane = S.lanes[side], c = crates[side];
    signs[side].draw(lane.list, LANE_X[side]);
    c.position.set(LANE_X[side] + Math.sin(time * 70) * 0.06 * lane.hit, 0, LANE_Z);
    c.scale.set(1 + lane.hit * 0.03, 1 - lane.hit * 0.04, 1);
  }
  sea.material.uniforms.uT.value = time;

  shake = Math.max(0, shake - dt * 1.6);
  const k = calm ? 0 : shake * 0.6;
  eye.x += (S.x * 0.5 - eye.x) * Math.min(1, dt * 7);
  camera.position.set(eye.x + rand(-k, k), 14 + rand(-k, k), 15);
  camera.lookAt(eye.x * 0.8 + rand(-k, k) * 0.5, 0, -14);
  renderer.render(scene, camera);
  drawLabels();
}

// ---------- lettering pinned to things in the scene ----------
const tags = {}, spot = new THREE.Vector3(); let W = 1, H = 1;
function place(el, x, y, z, extra = '') {
  spot.set(x, y, z).project(camera);
  el.style.transform = `translate(${clamp((spot.x + 1) * W / 2, 34, W - 34).toFixed(1)}px,${((1 - spot.y) * H / 2).toFixed(1)}px) translate(-50%,-50%) ${extra}`;
}
function tag(id, cls) {
  if (!tags[id]) { tags[id] = document.createElement('div'); tags[id].className = cls; if (cls === 'hp') tags[id].innerHTML = '<b></b>'; $('labels').append(tags[id]); }
  tags[id].hidden = false; return tags[id];
}
function clearLabels() { $('labels').replaceChildren(); for (const k in tags) delete tags[k]; $('banner').replaceChildren(); }
function text(el, t) { if (el.textContent !== t) el.textContent = t; }
function drawLabels() {
  for (const k in tags) tags[k].hidden = true;
  if (S.demo) return;
  for (const side of ['left', 'right']) {
    const lane = S.lanes[side]; if (lane.open) continue;
    const el = tag(side, 'tag'); text(el, String(Math.ceil(lane.hp))); el.classList.toggle('hit', lane.hit > 0.3);
    place(el, LANE_X[side], 1.2, LANE_Z + 1, `scale(${1 + lane.hit * 0.15})`);
  }
  if (S.count > 0) { const el = tag('squad', 'tag squad'); text(el, String(S.count)); place(el, S.x, 0, 1.0 + PACK * Math.sqrt(S.heroes.length)); }
  S.bosses.forEach((b, i) => {
    if (b.z < -34) return;
    const el = tag('boss' + i, 'hp'); el.firstChild.style.width = 100 * b.hp / b.max + '%'; place(el, b.x, 5.6, b.z);
  });
  text($('hudCoins'), String(Math.floor(S.coins)));
  const bars = $('waves').children, alive = S.L.waves.map(() => 0);
  for (const z of S.zombies) alive[z.wave]++;
  alive[alive.length - 1] += S.bosses.reduce((a, b) => a + 10 * b.hp / b.max, 0);
  for (let i = 0; i < bars.length; i++) bars[i].firstChild.style.width = i > S.wave ? '0' : 100 * (1 - alive[i] / S.waveSize[i]) + '%';
}
function pow(x, y, z, words) {
  if (S.demo || $('labels').childElementCount > 14) return;
  const el = document.createElement('div'), i = document.createElement('i');
  el.className = 'pow'; i.textContent = words; el.append(i);
  spot.set(x, y, z).project(camera);
  el.style.left = clamp((spot.x + 1) * W / 2, 60, W - 60) + 'px'; el.style.top = (1 - spot.y) * H / 2 + 'px';
  el.style.color = ['#ffe14d', '#ff8a5e', '#7df0ff'][Math.floor(rand(0, 3))];
  $('labels').append(el); el.addEventListener('animationend', () => el.remove());
}
function banner(words, bad) {
  const s = document.createElement('span'); s.textContent = words;
  $('banner').className = bad ? 'bad' : ''; $('banner').replaceChildren(s);
}

// ---------- screens ----------
function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
  $('hud').hidden = !(mode === 'play' || mode === 'paused');
  $('playBtn').textContent = `Play level ${save.level}`;
}
const starRow = n => [1, 2, 3].map(i => `<i class="star${i <= n ? ' on' : ''}"></i>`).join('');
let cameFrom = 'title';

function play(n) { Sound.unlock(); startLevel(n); show(null); last = 0; }
function home() { startLevel(Math.max(5, save.level), true); $('hint').hidden = true; show('title'); }
function openMap() {
  const top = Math.max(20, Math.ceil((save.level + 1) / 20) * 20);
  $('grid').innerHTML = Array.from({ length: top }, (_, i) => i + 1).map(n =>
    `<button data-n="${n}" class="${n === save.level ? 'now' : ''}" ${n > save.level ? 'disabled' : ''} aria-label="Level ${n}: ${getLevel(n).name}">${n}<small>${n > save.level ? '' : starRow(save.stars[n] || 0)}</small></button>`).join('');
  show('map'); $('grid').querySelector('.now').scrollIntoView({ block: 'center' });
}
function openShop(from) {
  if (from) cameFrom = from;
  $('shopCoins').textContent = save.coins;
  $('wares').innerHTML = WARES.map(w => `<div class="ware"><div><b>${w.name}</b><span>${w.text()}</span></div><button data-id="${w.id}" ${save.coins < price(w) ? 'disabled' : ''} aria-label="Buy ${w.name} for ${price(w)} coins">${price(w)}</button></div>`).join('');
  show('shop');
}
function showEnd() {
  mode = 'over';
  S.coins = Math.floor(S.coins);
  const n = S.L.n, won = S.result === 'win', bonus = won ? S.L.reward : 0;
  save.coins += S.coins + bonus;
  $('endTitle').textContent = won ? 'Bridge cleared!' : 'Brains eaten!';
  $('stars').hidden = !won;
  if (won) {
    const kept = S.count / Math.max(1, S.count + S.lost), stars = kept > 0.8 ? 3 : kept > 0.45 ? 2 : 1;
    save.stars[n] = Math.max(save.stars[n] || 0, stars); save.level = Math.max(save.level, n + 1);
    $('stars').innerHTML = starRow(stars); $('stars').setAttribute('aria-label', stars + ' of 3 stars');
  }
  $('endText').textContent = won
    ? `${S.count} of your squad made it. You earned ${S.coins + bonus} coins.`
    : `You reached wave ${S.wave + 1} of ${S.L.waves.length} and earned ${S.coins} coins. Spend them on upgrades and go again.`;
  $('nextBtn').textContent = won ? `Play level ${n + 1}` : 'Try again';
  $('nextBtn').onclick = () => play(won ? n + 1 : n);
  store(); $('banner').replaceChildren(); show('end');
}
function pause() { if (mode === 'play') { mode = 'paused'; show('pause'); } }

$('playBtn').onclick = () => play(save.level);
$('mapBtn').onclick = openMap;
$('grid').onclick = e => { const b = e.target.closest('button'); if (b) play(+b.dataset.n); };
$('shopBtn').onclick = () => openShop('title');
$('endShop').onclick = () => openShop('end');
$('wares').onclick = e => {
  const b = e.target.closest('button'), w = b && WARES.find(w => w.id === b.dataset.id);
  if (!w || save.coins < price(w)) return;
  save.coins -= price(w); save[w.id]++; store(); Sound.unlock(); Sound.play('buy'); openShop();
};
document.querySelectorAll('.back').forEach(b => { b.onclick = () => show(b.closest('#shop') ? cameFrom : 'title'); });
$('pauseBtn').onclick = pause;
$('resumeBtn').onclick = () => { Sound.unlock(); mode = 'play'; last = 0; show(null); };
$('restartBtn').onclick = () => play(S.L.n);
$('quitBtn').onclick = $('endHome').onclick = home;
const muteText = () => { $('muteBtn').textContent = `Sound: ${save.mute ? 'off' : 'on'}`; };
$('muteBtn').onclick = () => { Sound.muted = save.mute = !save.mute; store(); muteText(); };
muteText();
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

// ---------- controls: drag anywhere, or arrow keys / A and D ----------
let grab = null; const keys = {};
canvas.addEventListener('pointerdown', e => {
  if (mode !== 'play') return;
  Sound.unlock(); grab = { id: e.pointerId, x: e.clientX, from: S.goal };
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
  if (S.L.n === 1) $('hint').hidden = true;
});
canvas.addEventListener('pointermove', e => {
  if (!grab || e.pointerId !== grab.id || mode !== 'play') return;
  const want = grab.from + (e.clientX - grab.x) / W * 13;
  S.goal = clamp(want, -5.5, 5.5);
  if (want !== S.goal) { grab.x = e.clientX; grab.from = S.goal; }   // no dead zone when turning back at the edge
});
for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, e => { if (grab && grab.id === e.pointerId) grab = null; });
const dir = { ArrowLeft: -1, a: -1, A: -1, ArrowRight: 1, d: 1, D: 1 };
addEventListener('keydown', e => {
  if (dir[e.key] && mode === 'play') { keys[e.key] = dir[e.key]; $('hint').hidden = true; e.preventDefault(); }
  if (e.key === 'Escape') mode === 'play' ? pause() : mode === 'paused' && $('resumeBtn').click();
});
addEventListener('keyup', e => { delete keys[e.key]; });
addEventListener('blur', () => { for (const k in keys) delete keys[k]; });

// ---------- loop ----------
function resize() {
  W = stage.clientWidth || 1; H = stage.clientHeight || 1;
  renderer.setPixelRatio(ratio); renderer.setSize(W, H, false);
  camera.aspect = W / H; camera.updateProjectionMatrix();
}
const sizer = new ResizeObserver(resize); sizer.observe(stage);

let last = 0, slow = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const real = last ? (now - last) / 1000 : 0.016; last = now;
  const dt = Math.min(real, 0.04);
  slow = real > 0.026 && real < 0.2 ? slow + 1 : Math.max(0, slow - 2);
  if (slow > 90 && ratio > 1) { ratio = Math.max(1, ratio - 0.35); slow = 0; resize(); }   // keep weaker phones smooth
  if (mode !== 'paused') {
    if (mode === 'play') for (const k in keys) S.goal += keys[k] * 13 * dt;
    step(dt);
  }
  draw(dt);
}
resize(); home(); requestAnimationFrame(frame);
// redraw the signs once the lettering font has arrived
if (document.fonts) document.fonts.load('40px "Lilita One"').then(() => { for (const s of ['left', 'right']) signs[s].label('+' + S.L[s].value); }).catch(() => {});

// Lets a test drive the game quickly without drawing.
window.bridgeBash = {
  state: () => S, save, play, pause, mode: () => mode, draw: () => draw(0.016),
  simulate(n, upgrades = {}, seconds = 400, sloppy = false) {
    const keep = { ...save }; Object.assign(save, upgrades); startLevel(n); mode = 'sim';
    let t = 0, peak = 0, next = 0, held = 0; const dt = 1 / 40;
    while (!S.result && t < seconds) {
      // a sloppy player reacts late and misjudges where to stand
      if (!sloppy) autopilot(); else { if (t >= next) { autopilot(); held = S.goal + rand(-1.3, 1.3); next = t + rand(0.4, 0.9); } S.goal = held; }
      step(dt); t += dt; peak = Math.max(peak, S.count);
    }
    const r = { n, result: S.result, t: Math.round(t), wave: S.wave + 1, of: S.L.waves.length, count: S.count, peak, lost: S.lost, right: S.lanes.right.open, coins: S.coins + (S.result === 'win' ? S.L.reward : 0) };
    Object.assign(save, keep); return r;
  },
};
}
