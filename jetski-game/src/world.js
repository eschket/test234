import * as THREE from 'three';
import { instanceModel } from './assets.js';

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

function vnoise(x, z, seed) {
  const h = (a, b) => {
    const v = Math.sin(a * 127.1 + b * 311.7 + seed * 74.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  return (h(xi, zi) * (1 - u) + h(xi + 1, zi) * u) * (1 - v) + (h(xi, zi + 1) * (1 - u) + h(xi + 1, zi + 1) * u) * v;
}
function fbm(x, z, seed) {
  return vnoise(x, z, seed) * 0.55 + vnoise(x * 2.1, z * 2.1, seed + 1) * 0.28 + vnoise(x * 4.3, z * 4.3, seed + 2) * 0.17;
}

// ---------- Strecke ----------
export class Track {
  constructor(level) {
    const sc = level.scale ?? 0.78;
    const pts = level.track.map(([x, z]) => new THREE.Vector3(x * sc, 0, z * sc));
    this.curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
    this.N = 800;
    this.width = level.width;
    this.points = [];
    this.tangents = [];
    for (let i = 0; i < this.N; i++) {
      const t = i / this.N;
      this.points.push(this.curve.getPointAt(t));
      this.tangents.push(this.curve.getTangentAt(t).setY(0).normalize());
    }
    this.length = this.curve.getLength();
    this.segLen = this.length / this.N;
  }
  nearest(x, z, hint = -1, window = 40) {
    let best = -1, bestD = Infinity;
    if (hint < 0) {
      for (let i = 0; i < this.N; i += 2) {
        const p = this.points[i];
        const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < bestD) { bestD = d; best = i; }
      }
      hint = best;
    }
    for (let o = -window; o <= window; o++) {
      const i = (hint + o + this.N) % this.N;
      const p = this.points[i];
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    }
    return { index: best, dist: Math.sqrt(bestD) };
  }
  normal(i) {
    const t = this.tangents[i % this.N];
    return new THREE.Vector3(-t.z, 0, t.x);
  }
  minDistTo(x, z) {
    let m = Infinity;
    for (let i = 0; i < this.N; i += 4) {
      const p = this.points[i];
      m = Math.min(m, Math.hypot(p.x - x, p.z - z));
    }
    return m;
  }
  curvature(i) {
    const a = this.tangents[(i - 8 + this.N) % this.N], b = this.tangents[(i + 8) % this.N];
    return a.x * b.z - a.z * b.x;
  }
}

// ---------- Gelaende-Material: Sand / Gras / Fels nach Hoehe und Steigung ----------
function terrainMaterial(assets, style) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  const grassTint = { tropic: '#ffffff', rock: '#d9c08a', cliff: '#9fae94', harbor: '#7f9a78' }[style];
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tSand = { value: assets.sand };
    sh.uniforms.tGrass = { value: assets.grass };
    sh.uniforms.tRock = { value: assets.rock };
    sh.uniforms.uGrassTint = { value: new THREE.Color(grassTint) };
    sh.uniforms.uRockLevel = { value: style === 'cliff' ? 0.22 : 0.4 };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWP; varying vec3 vWN;
        uniform sampler2D tSand, tGrass, tRock; uniform vec3 uGrassTint; uniform float uRockLevel;
        float hsh(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
        float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(hsh(i),hsh(i+vec2(1,0)),f.x), mix(hsh(i+vec2(0,1)),hsh(i+vec2(1,1)),f.x), f.y); }`)
      .replace('#include <map_fragment>', `
        vec3 wn = normalize(vWN);
        vec3 bw = pow(abs(wn), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
        vec3 rock = texture2D(tRock, vWP.zy / 9.0).rgb * bw.x + texture2D(tRock, vWP.xz / 9.0).rgb * bw.y + texture2D(tRock, vWP.xy / 9.0).rgb * bw.z;
        vec3 sand = texture2D(tSand, vWP.xz / 5.0).rgb;
        vec3 grass = texture2D(tGrass, vWP.xz / 11.0).rgb * uGrassTint;
        float n = vn(vWP.xz * 0.15) * 0.6 + vn(vWP.xz * 0.6) * 0.4;
        float slope = 1.0 - wn.y;
        float wSand = 1.0 - smoothstep(1.0, 2.4, vWP.y + n * 1.2);
        float wRock = smoothstep(uRockLevel, uRockLevel + 0.18, slope + (n - 0.5) * 0.15);
        vec3 c = mix(grass, sand, wSand);
        c = mix(c, rock, wRock);
        c *= mix(0.55, 1.0, smoothstep(-0.3, 0.7, vWP.y));   // nasser Sand
        diffuseColor.rgb *= c;
      `);
  };
  return mat;
}

function islandGeometry(radius, height, seed, style) {
  const seg = 72;
  const geo = new THREE.PlaneGeometry(radius * 2.7, radius * 2.7, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const r = Math.hypot(x, z) / radius;
    const ang = Math.atan2(z, x);
    const wob = 1 + 0.28 * (fbm(Math.cos(ang) * 1.5 + 5, Math.sin(ang) * 1.5 + 5, seed) - 0.5) * 2;
    const rr = r / wob;
    let h = Math.max(0, 1 - rr * rr);
    h = style === 'cliff' ? Math.pow(h, 0.35) : style === 'tropic' ? Math.pow(h, 1.6) : Math.pow(h, 1.1);
    h *= height * (0.7 + 0.6 * fbm(x * 0.05, z * 0.05, seed));
    h += (fbm(x * 0.18, z * 0.18, seed + 3) - 0.5) * 2.2 * Math.min(1, h / 3);
    const beach = style === 'cliff' ? 0 : 1.2 * Math.max(0, 1 - Math.abs(rr - 0.92) * 6);
    const y = h + beach - 2.2 * Math.min(1, rr * 0.95) + (rr > 1 ? -4 * (rr - 1) : 0);
    pos.setY(i, y);
  }
  geo.computeVertexNormals();
  return geo;
}

function mat4(x, y, z, ry, s, rx = 0, rz = 0) {
  const m = new THREE.Matrix4();
  m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), typeof s === 'number' ? new THREE.Vector3(s, s, s) : s);
  return m;
}

export function buildWorld(scene, level, track, assets) {
  const R = rng(level.seed);
  const group = new THREE.Group();
  scene.add(group);
  const colliders = [];
  const style = level.islands.style;
  const terrain = terrainMaterial(assets, style);

  // ---------- Inseln ausserhalb der Strecke ----------
  const ctr = new THREE.Vector3();
  track.points.forEach((p) => ctr.add(p));
  ctr.multiplyScalar(1 / track.N);
  const placed = [];
  let attempts = 0;
  while (placed.length < level.islands.count && attempts < 800) {
    attempts++;
    const big = placed.length < 4;
    const r = big ? 32 + R() * 36 : 11 + R() * 22;
    const ang = R() * Math.PI * 2;
    const dist = big ? 330 + R() * 180 : R() * 360;
    const cx = ctr.x + Math.cos(ang) * dist, cz = ctr.z + Math.sin(ang) * dist;
    if (track.minDistTo(cx, cz) < r * 1.25 + track.width * 0.8 + 8) continue;
    if (placed.some((p) => Math.hypot(p.x - cx, p.z - cz) < p.r + r + 12)) continue;
    placed.push({ x: cx, z: cz, r });
  }
  const trees = [];
  const rocks = [];
  for (const p of placed) {
    const h = style === 'cliff' ? p.r * 0.85 : style === 'tropic' ? p.r * 0.32 : p.r * 0.5;
    const seed = R() * 100;
    const geo = islandGeometry(p.r, h, seed, style);
    const m = new THREE.Mesh(geo, terrain);
    m.position.set(p.x, 0, p.z);
    m.receiveShadow = true;
    group.add(m);
    colliders.push({ x: p.x, z: p.z, r: p.r * 0.92, shore: p.r * 0.95 });
    // Baeume auf flachen, hohen Stellen
    const nTrees = Math.min(70 - trees.length, style === 'tropic' ? Math.floor(p.r / 4) : style === 'rock' ? Math.floor(p.r / 8) : style === 'harbor' ? Math.floor(p.r / 9) : Math.floor(p.r / 15));
    for (let i = 0; i < nTrees; i++) {
      const a = R() * 6.28, d = Math.sqrt(R()) * p.r * 0.72;
      const lx = Math.cos(a) * d, lz = Math.sin(a) * d;
      const y = sampleHeight(geo, lx, lz, p.r);
      if (y < 1.8) continue;
      trees.push({ x: p.x + lx, y: y - 0.3, z: p.z + lz, s: 1.4 + R() * 1.1, rot: R() * 6.28, kind: Math.floor(R() * 3) });
    }
    // Felsformationen
    const nRocks = style === 'cliff' ? 5 : 2 + Math.floor(R() * 3);
    for (let i = 0; i < nRocks; i++) {
      const a = R() * 6.28;
      const d = p.r * (0.75 + R() * 0.35);
      const s = style === 'cliff' ? 1.2 + R() * 1.6 : 0.4 + R() * 0.7;
      rocks.push(mat4(p.x + Math.cos(a) * d, -1.5 - R() * 1.5, p.z + Math.sin(a) * d, R() * 6.28, s * (p.r / 25)));
    }
  }
  // Felsnadeln im Meer (Sturmkueste) und einzelne Felsen nahe der Strecke
  const stacks = style === 'cliff' ? 10 : style === 'rock' ? 6 : 3;
  for (let i = 0, tries = 0; i < stacks && tries < 200; tries++) {
    const idx = Math.floor(R() * track.N);
    const p = track.points[idx], n = track.normal(idx);
    const side = R() < 0.5 ? -1 : 1;
    const off = track.width * 0.5 + 18 + R() * 40;
    const x = p.x + n.x * side * off, z = p.z + n.z * side * off;
    if (track.minDistTo(x, z) < track.width * 0.5 + 14) continue;
    const s = style === 'cliff' ? 1.4 + R() * 1.8 : 0.6 + R() * 0.8;
    rocks.push(mat4(x, -2.5, z, R() * 6.28, new THREE.Vector3(s, s * (1.2 + R() * 0.8), s)));
    colliders.push({ x, z, r: s * 4.2, shore: s * 4.6 });
    i++;
  }
  if (assets.models.mountainside) group.add(instanceModel(assets.models.mountainside, rocks));
  const treeKinds = ['island_tree_01', 'island_tree_02', 'island_tree_03'];
  treeKinds.forEach((k, ki) => {
    const list = trees.filter((t) => t.kind === ki).map((t) => mat4(t.x, t.y, t.z, t.rot, t.s));
    if (assets.models[k] && list.length) group.add(instanceModel(assets.models[k], list, { receiveShadow: false, castShadow: false }));
  });

  // ---------- Leuchtturm (Nacht) ----------
  let lighthouse = null;
  if (level.neon && placed.length) {
    const p = placed.reduce((a, b) => (b.r > a.r ? b : a));
    lighthouse = buildLighthouse();
    lighthouse.position.set(p.x, sampleHeightWorld(group, p.x, p.z, p.r * 0.5), p.z);
    group.add(lighthouse);
  }

  // ---------- Schiffe vor Anker ----------
  const ships = [];
  if (assets.models.dutch_ship_medium && (style === 'harbor' || style === 'rock')) {
    for (let i = 0, tries = 0; i < 2 && tries < 100; tries++) {
      const idx = Math.floor(R() * track.N);
      const p = track.points[idx], n = track.normal(idx);
      const off = track.width * 0.5 + 45 + R() * 30;
      const side = R() < 0.5 ? -1 : 1;
      const x = p.x + n.x * side * off, z = p.z + n.z * side * off;
      if (track.minDistTo(x, z) < track.width * 0.5 + 35) continue;
      if (colliders.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 20)) continue;
      const ship = assets.models.dutch_ship_medium.clone();
      ship.scale.setScalar(1.4);
      ship.position.set(x, -0.6, z);
      ship.rotation.y = R() * 6.28;
      group.add(ship);
      ships.push({ obj: ship, x, z, rot: ship.rotation.y });
      colliders.push({ x, z, r: 14, shore: 0.1 });
      i++;
    }
  }

  // ---------- Renn-Bojen (aufblasbar, glaenzender Kunststoff) ----------
  const neon = !!level.neon;
  const buoys = [];
  const spacing = 24;
  const count = Math.floor(track.length / spacing);
  for (let i = 0; i < count; i++) {
    const idx = Math.floor((i / count) * track.N);
    const p = track.points[idx], n = track.normal(idx);
    for (const side of [-1, 1]) {
      buoys.push({ x: p.x + n.x * side * track.width * 0.5, z: p.z + n.z * side * track.width * 0.5, c: (i + (side > 0 ? 1 : 0)) % 2 });
    }
  }
  const prof = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const y = -0.6 + t * 2.4;
    const r = 0.62 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5) * (1 - Math.pow(Math.max(0, t - 0.75) / 0.25, 2) * 0.85) + 0.02;
    prof.push(new THREE.Vector2(r, y));
  }
  const buoyGeo = new THREE.LatheGeometry(prof, 20);
  const cols = neon ? ['#ff2bd6', '#23f0ff'] : ['#ff5a14', '#ffd21a'];
  const buoyMeshes = cols.map((c) => {
    const mat = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.2, emissive: neon ? c : '#000000', emissiveIntensity: neon ? 1.6 : 0 });
    const list = buoys.filter((b) => b.c === cols.indexOf(c));
    const im = new THREE.InstancedMesh(buoyGeo, mat, list.length);
    im.castShadow = true;
    im.frustumCulled = false;
    list.forEach((b, i) => { b.mesh = im; b.i = i; });
    group.add(im);
    return im;
  });

  // ---------- Seezeichen an den Kurven ----------
  const markers = [];
  if (assets.models.lateral_sea_marker) {
    for (let i = 0; i < track.N; i += 100) {
      let best = i, bc = 0;
      for (let j = i; j < i + 100; j += 5) { const c = Math.abs(track.curvature(j % track.N)); if (c > bc) { bc = c; best = j % track.N; } }
      if (bc < 0.15) continue;
      const p = track.points[best], n = track.normal(best);
      const side = track.curvature(best) > 0 ? -1 : 1;   // Aussenseite der Kurve
      const x = p.x + n.x * side * (track.width * 0.5 + 7), z = p.z + n.z * side * (track.width * 0.5 + 7);
      const obj = assets.models.lateral_sea_marker.clone();
      obj.scale.setScalar(1.3);
      group.add(obj);
      markers.push({ obj, x, z });
      colliders.push({ x, z, r: 2.2, shore: 2.4 });
    }
  }

  // ---------- Rampen ----------
  const ramps = [];
  const rampMat = new THREE.MeshPhysicalMaterial({ color: '#f4f4f4', roughness: 0.35, clearcoat: 0.6 });
  const stripeMat = new THREE.MeshPhysicalMaterial({ color: neon ? '#23f0ff' : '#e8202a', roughness: 0.3, clearcoat: 0.6, emissive: neon ? '#23f0ff' : '#000000', emissiveIntensity: neon ? 1.2 : 0 });
  const floatMat = new THREE.MeshStandardMaterial({ color: '#1a1d22', roughness: 0.7 });
  const big = level.id === 'sturm';
  for (const t of level.ramps) {
    const idx = Math.floor(t * track.N);
    const p = track.points[idx], tg = track.tangents[idx];
    const L = big ? 16 : 14, W = 9, H = big ? 3.4 : 3.0;
    const ramp = { x: p.x, z: p.z, dx: tg.x, dz: tg.z, L, W, H, base: -0.4 };
    ramps.push(ramp);
    const shape = new THREE.Shape();
    shape.moveTo(0, -1.5);
    for (let s = 0; s <= 16; s++) { const u = s / 16; shape.lineTo(u * L, rampProfile(u) * H); }
    shape.lineTo(L, -1.5);
    shape.lineTo(0, -1.5);
    const g = new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: true, bevelSize: 0.15, bevelThickness: 0.15, bevelSegments: 2 });
    g.translate(0, 0, -W / 2);
    const m = new THREE.Mesh(g, rampMat);
    m.castShadow = m.receiveShadow = true;
    const holder = new THREE.Group();
    holder.add(m);
    for (const sx of [-1, 1]) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(L * 1.02, 0.5, 0.5), stripeMat);
      st.position.set(L / 2, H * 0.45, sx * (W / 2 + 0.2));
      st.rotation.z = Math.atan2(H, L) * 0.95;
      const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, L + 2, 16), floatMat);
      fl.rotation.z = Math.PI / 2;
      fl.position.set(L / 2, -0.4, sx * (W / 2 + 0.6));
      holder.add(st, fl);
    }
    holder.position.set(p.x - tg.x * L * 0.5, ramp.base, p.z - tg.z * L * 0.5);
    holder.rotation.y = -Math.atan2(tg.z, tg.x);
    ramp.x = holder.position.x;
    ramp.z = holder.position.z;
    group.add(holder);
  }

  group.add(buildGate(track, neon));

  return { group, colliders, buoys, buoyMeshes, ramps, lighthouse, markers, ships };
}

function sampleHeight(geo, lx, lz, r) {
  // naechster Vertex der Inselgeometrie (lokale Koordinaten)
  const pos = geo.attributes.position;
  const seg = 72, size = r * 2.7;
  const ix = Math.round(((lx + size / 2) / size) * seg), iz = Math.round(((lz + size / 2) / size) * seg);
  const i = Math.max(0, Math.min(seg, iz)) * (seg + 1) + Math.max(0, Math.min(seg, ix));
  return pos.getY(i);
}
function sampleHeightWorld(group, x, z) {
  const rc = new THREE.Raycaster(new THREE.Vector3(x, 200, z), new THREE.Vector3(0, -1, 0));
  const hit = rc.intersectObjects(group.children, false)[0];
  return hit ? hit.point.y : 0;
}

export function rampProfile(u) {
  return Math.pow(u, 1.6);
}
export function rampHeight(ramp, x, z) {
  const rx = x - ramp.x, rz = z - ramp.z;
  const u = rx * ramp.dx + rz * ramp.dz;
  const v = -rx * ramp.dz + rz * ramp.dx;
  if (u < 0 || u > ramp.L || Math.abs(v) > ramp.W / 2) return null;
  const s = u / ramp.L;
  const h = ramp.base + rampProfile(s) * ramp.H;
  const slope = (1.6 * Math.pow(Math.max(s, 1e-4), 0.6) * ramp.H) / ramp.L;
  return { h, slope, u };
}

function buildGate(track, neon) {
  const g = new THREE.Group();
  const p = track.points[0], n = track.normal(0);
  const w = track.width * 0.6;
  const poleMat = new THREE.MeshPhysicalMaterial({ color: '#d8dde2', roughness: 0.25, metalness: 1 });
  const floatMat = new THREE.MeshPhysicalMaterial({ color: '#e8202a', roughness: 0.3, clearcoat: 1 });
  for (const s of [-1, 1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 14, 20), poleMat);
    pole.position.set(p.x + n.x * s * w, 5, p.z + n.z * s * w);
    pole.castShadow = true;
    g.add(pole);
    const float = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.6, 16, 32), floatMat);
    float.rotation.x = Math.PI / 2;
    float.position.set(pole.position.x, 0, pole.position.z);
    g.add(float);
  }
  const cv = document.createElement('canvas');
  cv.width = 2048; cv.height = 256;
  const ctx = cv.getContext('2d');
  for (let i = 0; i < 64; i++) for (let j = 0; j < 8; j++) {
    ctx.fillStyle = (i + j) % 2 ? '#111' : '#f4f4f4';
    ctx.fillRect(i * 32, j * 32, 32, 32);
  }
  ctx.fillStyle = neon ? 'rgba(20,10,40,0.9)' : 'rgba(200,20,30,0.95)';
  ctx.fillRect(520, 20, 1008, 216);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 150px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('START · ZIEL', 1024, 136);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const banner = new THREE.Mesh(new THREE.BoxGeometry(w * 2, 3.2, 0.3), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, emissive: neon ? '#ffffff' : '#000000', emissiveMap: neon ? tex : null, emissiveIntensity: 0.8 }));
  banner.position.set(p.x, 11, p.z);
  banner.rotation.y = -Math.atan2(n.z, n.x);
  banner.castShadow = true;
  g.add(banner);
  return g;
}

function buildLighthouse() {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: '#e8e8e8', roughness: 0.7 });
  const red = new THREE.MeshStandardMaterial({ color: '#b01820', roughness: 0.6 });
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.4, 22, 24), white);
  tower.position.y = 11;
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 2.95, 4, 24), red);
  stripe.position.y = 9;
  const top = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 3, 16), new THREE.MeshStandardMaterial({ color: '#fff7c0', emissive: '#fff2a0', emissiveIntensity: 8 }));
  top.position.y = 23.5;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3, 3, 16), red);
  roof.position.y = 26.5;
  const beamGeo = new THREE.ConeGeometry(10, 120, 24, 1, true);
  beamGeo.translate(0, -60, 0);
  beamGeo.rotateZ(Math.PI / 2);
  const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: '#fff4c0', transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 23.5;
  beam.name = 'beam';
  const light = new THREE.PointLight('#fff0b0', 800, 160, 1.6);
  light.position.y = 24;
  g.add(tower, stripe, top, roof, beam, light);
  return g;
}

export function createPowerupBoxes(scene, level, track) {
  const items = [];
  const geo = new THREE.BoxGeometry(2.2, 2.2, 2.2, 1, 1, 1);
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const ctx = cv.getContext('2d');
  const grd = ctx.createLinearGradient(0, 0, 256, 256);
  grd.addColorStop(0, '#ffb340');
  grd.addColorStop(1, '#ff2d55');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 16;
  ctx.strokeRect(8, 8, 240, 240);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 180px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 128, 140);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshPhysicalMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.9, roughness: 0.15, clearcoat: 1, transparent: true, opacity: 0.92 });
  for (const t of level.powerups) {
    const idx = Math.floor(t * track.N);
    const p = track.points[idx], n = track.normal(idx);
    for (const off of [-0.25, 0, 0.25]) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(p.x + n.x * off * track.width, 1.6, p.z + n.z * off * track.width);
      scene.add(m);
      items.push({ mesh: m, active: true, timer: 0, base: m.position.clone() });
    }
  }
  return items;
}
