import * as THREE from 'three';

// Kielwasser: zwei Baender (Schaum-Kern + breite Aufweitung) hinter jedem Jetski.
// Die Baender liegen auf der Wasseroberflaeche, folgen den Wellen und verblassen mit dem Alter.
const N = 110;        // gespeicherte Punkte pro Fahrer
const STEP = 0.08;    // Sekunden zwischen zwei Punkten
const LIFE = 8.5;     // Lebensdauer der Spur in Sekunden
const P = N + 1;      // + "lebender" Punkt am Heck

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function foamTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d');
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const blob = (px, py, r, a) => {
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      const g = x.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, r);
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(0.55, `rgba(255,255,255,${a * 0.45})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g;
      x.fillRect(px + ox - r, py + oy - r, r * 2, r * 2);
    }
  };
  for (let i = 0; i < 70; i++) blob(rnd() * S, rnd() * S, 18 + rnd() * 26, 0.16);      // weiche Schaumwolken
  for (let i = 0; i < 900; i++) blob(rnd() * S, rnd() * S, 1.2 + rnd() * rnd() * 7, 0.3 + rnd() * 0.6); // Blasen
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

// weiches Querprofil (Glockenkurve) fuer die Baender
function bellTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 2;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 128, 0);
  for (let i = 0; i <= 16; i++) {
    const u = i / 16, v = Math.pow(Math.max(0, Math.cos((u - 0.5) * Math.PI)), 1.6);
    const b = Math.round(v * 255);
    g.addColorStop(u, `rgb(${b},${b},${b})`);
  }
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 2);
  const t = new THREE.CanvasTexture(c);
  t.channel = 1;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

class Layer {
  constructor(scene, R, color, map, bell, order) {
    const V = R * P * 3;
    this.pos = new Float32Array(V * 3);
    this.col = new Float32Array(V * 4);
    this.uv = new Float32Array(V * 2);
    this.uv1 = new Float32Array(V * 2);
    for (let i = 0; i < V; i++) { this.uv1[i * 2] = (i % 3) / 2; this.uv1[i * 2 + 1] = 0.5; }
    for (let i = 0; i < V; i++) { this.col[i * 4] = color.r; this.col[i * 4 + 1] = color.g; this.col[i * 4 + 2] = color.b; }
    const idx = [];
    for (let r = 0; r < R; r++) {
      for (let k = 0; k < P - 1; k++) {
        const a = (r * P + k) * 3, b = a + 3;
        idx.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv1', new THREE.BufferAttribute(this.uv1, 2));
    geo.setIndex(new THREE.BufferAttribute(new Uint16Array(idx), 1));
    this.geo = geo;
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      map, alphaMap: bell, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    scene.add(this.mesh);
  }
}

export class Wakes {
  constructor(scene, racers, tint, bright = 1) {
    this.racers = racers;
    this.R = racers.length;
    this.buf = racers.map(() => this.newBuf());
    const base = new THREE.Color(tint).multiplyScalar(bright);
    const bell = bellTexture();
    this.core = new Layer(scene, this.R, base, foamTexture(), bell, 2);
    this.wide = new Layer(scene, this.R, base.clone().multiplyScalar(0.8), null, bell, 1);
    this.t = { x: new Float32Array(P), z: new Float32Array(P), age: new Float32Array(P), s: new Float32Array(P), w: new Float32Array(P), d: new Float32Array(P), tx: new Float32Array(P), tz: new Float32Array(P) };
  }

  newBuf() {
    return { x: new Float32Array(N), z: new Float32Array(N), t: new Float32Array(N), s: new Float32Array(N), w: new Float32Array(N), d: new Float32Array(N), head: 0, count: 0, acc: 0, dist: 0, lx: 0, lz: 0 };
  }

  clear() {
    this.buf.forEach((b) => { b.count = 0; b.head = 0; b.dist = 0; b.acc = 0; });
  }

  update(dt, ocean, time) {
    const T = this.t;
    for (let ri = 0; ri < this.R; ri++) {
      const r = this.racers[ri], b = this.buf[ri];
      const fx = Math.cos(r.yaw), fz = Math.sin(r.yaw);
      const sx = r.pos.x - fx * 1.7, sz = r.pos.z - fz * 1.7;
      const sp = r.speed;
      const active = !r.airborne && !r.onRamp && sp > 2.5;
      const s = active ? smooth(2.5, 14, sp) * (r.boosting || r.turbo > 0 ? 1.35 : 1) : 0;
      const w0 = 0.55 + Math.min(sp, 32) * 0.013;
      // Teleport (Neustart/Respawn): Spur verwerfen
      if (b.count > 0 && Math.hypot(sx - b.lx, sz - b.lz) > 15) { b.count = 0; b.dist = 0; }
      b.acc += dt;
      if (b.acc >= STEP) {
        b.acc = 0;
        if (b.count > 0) b.dist += Math.hypot(sx - b.lx, sz - b.lz);
        const i = b.head;
        b.x[i] = sx; b.z[i] = sz; b.t[i] = time; b.s[i] = s; b.w[i] = w0; b.d[i] = b.dist;
        b.head = (b.head + 1) % N;
        b.count = Math.min(N, b.count + 1);
        b.lx = sx; b.lz = sz;
      }
      // alte Punkte entfernen
      while (b.count > 0 && time - b.t[(b.head - b.count + N) % N] > LIFE) b.count--;

      // Punktliste: lebender Punkt + gespeicherte (neu -> alt)
      let n = 0;
      T.x[0] = sx; T.z[0] = sz; T.age[0] = 0; T.s[0] = s; T.w[0] = w0;
      T.d[0] = b.dist + (b.count > 0 ? Math.hypot(sx - b.lx, sz - b.lz) : 0);
      n = 1;
      for (let k = 0; k < b.count; k++) {
        const i = (b.head - 1 - k + N) % N;
        T.x[n] = b.x[i]; T.z[n] = b.z[i]; T.age[n] = time - b.t[i]; T.s[n] = b.s[i]; T.w[n] = b.w[i]; T.d[n] = b.d[i];
        n++;
      }
      // Tangenten
      for (let k = 0; k < n; k++) {
        const a = Math.max(0, k - 1), c = Math.min(n - 1, k + 1);
        let tx = T.x[a] - T.x[c], tz = T.z[a] - T.z[c];
        const l = Math.hypot(tx, tz);
        if (l < 1e-4) { tx = fx; tz = fz; } else { tx /= l; tz /= l; }
        T.tx[k] = tx; T.tz[k] = tz;
      }
      this.fill(this.core, ri, n, ocean, (k) => {
        const age = T.age[k];
        const a = T.s[k] * Math.exp(-age * 0.42) * (1 - smooth(LIFE - 2.5, LIFE, age));
        return { hw: T.w[k] + age * 0.3, a: Math.min(1, a) };
      });
      this.fill(this.wide, ri, n, ocean, (k) => {
        const age = T.age[k];
        const a = T.s[k] * 0.3 * Math.exp(-age * 0.26) * (1 - smooth(LIFE - 2.5, LIFE, age));
        return { hw: Math.min(14, T.w[k] * 1.4 + age * 1.0), a };
      });
    }
    for (const L of [this.core, this.wide]) {
      L.geo.attributes.position.needsUpdate = true;
      L.geo.attributes.color.needsUpdate = true;
      L.geo.attributes.uv.needsUpdate = true;
    }
  }

  fill(L, ri, n, ocean, prof) {
    const T = this.t;
    for (let k = 0; k < P; k++) {
      const kk = Math.min(k, n - 1);
      const alive = k < n;
      const { hw, a } = prof(kk);
      const nx = -T.tz[kk], nz = T.tx[kk];
      const cx = T.x[kk], cz = T.z[kk];
      const vi = (ri * P + k) * 3;
      for (let j = 0; j < 3; j++) {
        const off = (j - 1) * hw;
        const x = cx + nx * off, z = cz + nz * off;
        const o = (vi + j) * 3;
        L.pos[o] = x;
        L.pos[o + 1] = ocean.height(x, z) + 0.14;
        L.pos[o + 2] = z;
        L.col[(vi + j) * 4 + 3] = alive ? a : 0;
        L.uv[(vi + j) * 2] = T.d[kk] * 0.2;
        L.uv[(vi + j) * 2 + 1] = (j - 1) * hw * 0.2;
      }
    }
  }
}
