import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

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
  // naechster Index in der Naehe eines Startindex (lokale Suche)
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
}

// ---------- Inseln ----------
function islandGeometry(radius, height, seed, style) {
  const seg = 36;
  const geo = new THREE.PlaneGeometry(radius * 2.6, radius * 2.6, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = [];
  const c = new THREE.Color();
  const pal = {
    tropic: ['#e9d9a6', '#7bc043', '#3f8f2f', '#8a7f6a'],
    rock: ['#d9b48a', '#8a6a4f', '#6b4c3a', '#4a3a33'],
    cliff: ['#8e9296', '#5a6b5a', '#47544a', '#3a3f44'],
    harbor: ['#a89f8a', '#3c5a3a', '#2a3f2c', '#4a4a50'],
  }[style];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const r = Math.hypot(x, z) / radius;
    const ang = Math.atan2(z, x);
    const wob = 1 + 0.25 * (vnoise(Math.cos(ang) * 2 + 5, Math.sin(ang) * 2 + 5, seed) - 0.5) * 2;
    const rr = r / wob;
    let h = Math.max(0, 1 - rr * rr);
    h = style === 'cliff' ? Math.pow(h, 0.45) : Math.pow(h, 1.4);
    h *= height * (0.75 + 0.5 * vnoise(x * 0.08, z * 0.08, seed));
    h += (vnoise(x * 0.3, z * 0.3, seed + 3) - 0.5) * 1.2 * Math.min(1, h);
    const y = h - 2.5 * Math.min(1, rr * 0.9) + (rr > 1 ? -3 * (rr - 1) : 0);
    pos.setY(i, y);
    const rel = y / height;
    if (y < 1.4 && style !== 'cliff') c.set(pal[0]);
    else if (rel < 0.45) c.set(pal[1]);
    else if (rel < 0.8) c.set(pal[2]);
    else c.set(pal[3]);
    const shade = 0.88 + 0.24 * vnoise(x * 0.5, z * 0.5, seed + 9);
    colors.push(c.r * shade, c.g * shade, c.b * shade);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const ng = geo.toNonIndexed();
  ng.computeVertexNormals();
  return ng;
}

function palmGeometries() {
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.4, 3.5, 0), new THREE.Vector3(1.6, 6.5, 0));
  const trunk = new THREE.TubeGeometry(curve, 8, 0.22, 6, false);
  const leaves = [];
  const top = new THREE.Vector3(1.6, 6.5, 0);
  for (let i = 0; i < 7; i++) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.quadraticCurveTo(1.6, 0.55, 3.4, 0);
    shape.quadraticCurveTo(1.6, -0.55, 0, 0);
    const g = new THREE.ShapeGeometry(shape, 6);
    const p = g.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const x = p.getX(j);
      p.setZ(j, -0.12 * x * x); // nach unten haengend
    }
    g.rotateX(-Math.PI / 2 + 0.15);
    g.rotateY((i / 7) * Math.PI * 2);
    g.translate(top.x, top.y, top.z);
    leaves.push(g);
  }
  const leaf = mergeGeometries(leaves);
  leaf.computeVertexNormals();
  return { trunk, leaf };
}

export function buildWorld(scene, level, track) {
  const R = rng(level.seed);
  const group = new THREE.Group();
  scene.add(group);
  const colliders = [];
  const style = level.islands.style;
  const islandMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });

  // Inseln ausserhalb der Strecke platzieren
  const placed = [];
  const ctr = new THREE.Vector3();
  track.points.forEach((p) => ctr.add(p));
  ctr.multiplyScalar(1 / track.N);
  let attempts = 0;
  while (placed.length < level.islands.count && attempts < 600) {
    attempts++;
    const big = placed.length < 4;
    const r = big ? 30 + R() * 35 : 10 + R() * 20;
    const ang = R() * Math.PI * 2;
    const dist = big ? 330 + R() * 180 : R() * 360;
    const cx = ctr.x + Math.cos(ang) * dist, cz = ctr.z + Math.sin(ang) * dist;
    if (track.minDistTo(cx, cz) < r * 1.25 + track.width * 0.8 + 6) continue;
    if (placed.some((p) => Math.hypot(p.x - cx, p.z - cz) < p.r + r + 10)) continue;
    placed.push({ x: cx, z: cz, r });
  }
  // eine Insel im Inneren der Strecke, wenn Platz
  const palms = [];
  const rocks = [];
  for (const p of placed) {
    const h = style === 'cliff' ? p.r * 0.9 : style === 'tropic' ? p.r * 0.35 : p.r * 0.55;
    const geo = islandGeometry(p.r, h, R() * 100, style);
    const m = new THREE.Mesh(geo, islandMat);
    m.position.set(p.x, 0, p.z);
    m.rotation.y = R() * 6.28;
    group.add(m);
    colliders.push({ x: p.x, z: p.z, r: p.r * 0.92 });
    const nPalms = style === 'tropic' ? Math.floor(p.r / 3) : style === 'harbor' ? 2 : style === 'rock' ? Math.floor(p.r / 7) : 0;
    for (let i = 0; i < nPalms; i++) {
      const a = R() * 6.28, d = R() * p.r * 0.6;
      const lx = Math.cos(a) * d, lz = Math.sin(a) * d;
      const rel = 1 - (d / p.r) ** 2;
      const y = Math.max(0.8, (style === 'tropic' ? Math.pow(rel, 1.4) : rel) * h * 0.85 - 2.5 * (d / p.r) * 0.9);
      palms.push({ x: p.x + lx, y: y - 0.4, z: p.z + lz, s: 0.8 + R() * 0.7, rot: R() * 6.28 });
    }
    const nRocks = 3 + Math.floor(R() * 4);
    for (let i = 0; i < nRocks; i++) {
      const a = R() * 6.28;
      rocks.push({ x: p.x + Math.cos(a) * p.r * (1.0 + R() * 0.25), z: p.z + Math.sin(a) * p.r * (1.0 + R() * 0.25), s: 1 + R() * 2.5, rot: R() * 6.28 });
    }
  }

  const dummy = new THREE.Object3D();
  if (palms.length) {
    const { trunk, leaf } = palmGeometries();
    const tMesh = new THREE.InstancedMesh(trunk, new THREE.MeshStandardMaterial({ color: '#7a5a3a', roughness: 1, flatShading: true }), palms.length);
    const lMesh = new THREE.InstancedMesh(leaf, new THREE.MeshStandardMaterial({ color: style === 'harbor' ? '#1f4a2a' : '#2f9a3a', roughness: 0.8, side: THREE.DoubleSide, flatShading: true }), palms.length);
    palms.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.rot, 0);
      dummy.scale.setScalar(p.s);
      dummy.updateMatrix();
      tMesh.setMatrixAt(i, dummy.matrix);
      lMesh.setMatrixAt(i, dummy.matrix);
    });
    group.add(tMesh, lMesh);
  }
  if (rocks.length) {
    const rg = new THREE.DodecahedronGeometry(1, 0);
    const rMesh = new THREE.InstancedMesh(rg, new THREE.MeshStandardMaterial({ color: style === 'tropic' ? '#9a9080' : '#5a5550', flatShading: true, roughness: 1 }), rocks.length);
    rocks.forEach((r, i) => {
      dummy.position.set(r.x, -0.3, r.z);
      dummy.rotation.set(r.rot, r.rot * 2, 0);
      dummy.scale.set(r.s * 1.3, r.s, r.s * 1.1);
      dummy.updateMatrix();
      rMesh.setMatrixAt(i, dummy.matrix);
    });
    group.add(rMesh);
  }

  // Leuchtturm (Nacht) bzw. Haus auf der groessten Insel
  let lighthouse = null;
  if (level.neon && placed.length) {
    const p = placed.reduce((a, b) => (b.r > a.r ? b : a));
    lighthouse = buildLighthouse();
    lighthouse.position.set(p.x, p.r * 0.45, p.z);
    group.add(lighthouse);
  }

  // ---------- Bojen ----------
  const buoys = [];
  const spacing = 22;
  const count = Math.floor(track.length / spacing);
  for (let i = 0; i < count; i++) {
    const idx = Math.floor((i / count) * track.N);
    const p = track.points[idx], n = track.normal(idx);
    for (const side of [-1, 1]) {
      buoys.push({ x: p.x + n.x * side * track.width * 0.5, z: p.z + n.z * side * track.width * 0.5, c: (i + (side > 0 ? 1 : 0)) % 2 });
    }
  }
  const buoyGeo = mergeGeometries([
    new THREE.CylinderGeometry(0.45, 0.6, 1.3, 10).translate(0, 0.5, 0),
    new THREE.ConeGeometry(0.45, 0.7, 10).translate(0, 1.5, 0),
  ]);
  const neon = !!level.neon;
  // Nachts: unbeleuchtetes Material = selbstleuchtende Neon-Bojen
  const buoyMat = neon ? new THREE.MeshBasicMaterial({ color: '#ffffff' }) : new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
  const buoyMesh = new THREE.InstancedMesh(buoyGeo, buoyMat, buoys.length);
  const ca = new THREE.Color(neon ? '#ff2bd6' : '#ff5a1f'), cb = new THREE.Color(neon ? '#23f0ff' : '#ffe14d');
  buoys.forEach((b, i) => buoyMesh.setColorAt(i, b.c ? ca : cb));
  buoyMesh.frustumCulled = false;
  group.add(buoyMesh);

  // ---------- Rampen ----------
  const ramps = [];
  const rampMat = new THREE.MeshStandardMaterial({ color: '#f2f2f2', roughness: 0.5 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: neon ? '#23f0ff' : '#ff3b30', roughness: 0.5, emissive: neon ? '#23f0ff' : '#000000', emissiveIntensity: neon ? 0.8 : 0 });
  const big = level.id === 'sturm';
  for (const t of level.ramps) {
    const idx = Math.floor(t * track.N);
    const p = track.points[idx], tg = track.tangents[idx];
    const L = big ? 16 : 14, W = 9, H = big ? 3.4 : 3.0;
    const ramp = { x: p.x, z: p.z, dx: tg.x, dz: tg.z, L, W, H, base: -0.4 };
    ramps.push(ramp);
    const shape = new THREE.Shape();
    shape.moveTo(0, -1.5);
    const steps = 12;
    for (let s = 0; s <= steps; s++) {
      const u = s / steps;
      shape.lineTo(u * L, rampProfile(u) * H);
    }
    shape.lineTo(L, -1.5);
    shape.lineTo(0, -1.5);
    const g = new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: false });
    g.translate(0, 0, -W / 2);
    const m = new THREE.Mesh(g, rampMat);
    const stripes = new THREE.Group();
    for (const sx of [-1, 1]) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(L * 1.02, 0.5, 0.6), stripeMat);
      st.position.set(L / 2, H * 0.45, sx * (W / 2 + 0.2));
      st.rotation.z = Math.atan2(H, L) * 0.95;
      stripes.add(st);
    }
    const holder = new THREE.Group();
    holder.add(m, stripes);
    // lokales +x = Fahrtrichtung
    holder.position.set(p.x - tg.x * L * 0.5, ramp.base, p.z - tg.z * L * 0.5);
    holder.rotation.y = -Math.atan2(tg.z, tg.x);
    ramp.x = holder.position.x;
    ramp.z = holder.position.z;
    group.add(holder);
  }

  // ---------- Start-/Zieltor ----------
  const gate = buildGate(track, neon);
  group.add(gate);

  return { group, colliders, buoys, buoyMesh, ramps, lighthouse };
}

export function rampProfile(u) {
  return Math.pow(u, 1.6);
}
// Hoehe der Rampenoberflaeche an (x,z) oder null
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
  const p = track.points[0], n = track.normal(0), t = track.tangents[0];
  const w = track.width * 0.6;
  const poleMat = new THREE.MeshStandardMaterial({ color: '#222222', roughness: 0.4, metalness: 0.6 });
  for (const s of [-1, 1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.8, 14, 12), poleMat);
    pole.position.set(p.x + n.x * s * w, 5, p.z + n.z * s * w);
    g.add(pole);
    const float = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 1.2, 16), new THREE.MeshStandardMaterial({ color: '#ff3b30' }));
    float.position.set(pole.position.x, -0.1, pole.position.z);
    g.add(float);
  }
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 128;
  const ctx = cv.getContext('2d');
  for (let i = 0; i < 64; i++) for (let j = 0; j < 8; j++) {
    ctx.fillStyle = (i + j) % 2 ? '#111' : '#fff';
    ctx.fillRect(i * 16, j * 16, 16, 16);
  }
  ctx.fillStyle = neon ? 'rgba(20,10,40,0.85)' : 'rgba(255,59,48,0.92)';
  ctx.fillRect(260, 10, 504, 108);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 84px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('START  ·  ZIEL', 512, 68);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const banner = new THREE.Mesh(new THREE.BoxGeometry(w * 2, 3.2, 0.3), new THREE.MeshStandardMaterial({ map: tex, emissive: neon ? '#ffffff' : '#000000', emissiveMap: neon ? tex : null, emissiveIntensity: 0.6 }));
  banner.position.set(p.x, 11, p.z);
  banner.rotation.y = -Math.atan2(n.z, n.x);
  g.add(banner);
  void t;
  return g;
}

function buildLighthouse() {
  const g = new THREE.Group();
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.4, 22, 16), new THREE.MeshStandardMaterial({ color: '#e8e8e8', roughness: 0.6 }));
  tower.position.y = 11;
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 2.95, 4, 16), new THREE.MeshStandardMaterial({ color: '#d0202a' }));
  stripe.position.y = 9;
  const top = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 3, 12), new THREE.MeshStandardMaterial({ color: '#fff7c0', emissive: '#fff2a0', emissiveIntensity: 3 }));
  top.position.y = 23.5;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3, 3, 12), new THREE.MeshStandardMaterial({ color: '#d0202a' }));
  roof.position.y = 26.5;
  const beamGeo = new THREE.ConeGeometry(10, 120, 24, 1, true);
  beamGeo.translate(0, -60, 0);
  beamGeo.rotateZ(Math.PI / 2);
  const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: '#fff4c0', transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 23.5;
  beam.name = 'beam';
  const light = new THREE.PointLight('#fff0b0', 400, 140, 1.6);
  light.position.y = 24;
  g.add(tower, stripe, top, roof, beam, light);
  return g;
}

export function createPowerupBoxes(scene, level, track) {
  const items = [];
  const geo = new THREE.BoxGeometry(2.2, 2.2, 2.2);
  const types = ['turbo', 'schild', 'welle', 'sprung'];
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const ctx = cv.getContext('2d');
  const grd = ctx.createLinearGradient(0, 0, 128, 128);
  grd.addColorStop(0, '#ff9f0a');
  grd.addColorStop(1, '#ff2d55');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 118, 118);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 90px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 64, 70);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.55, transparent: true, opacity: 0.95 });
  for (const t of level.powerups) {
    const idx = Math.floor(t * track.N);
    const p = track.points[idx], n = track.normal(idx);
    for (const off of [-0.25, 0, 0.25]) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(p.x + n.x * off * track.width, 1.6, p.z + n.z * off * track.width);
      scene.add(m);
      items.push({ mesh: m, active: true, timer: 0, base: m.position.clone(), types });
    }
  }
  return items;
}
