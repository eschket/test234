import * as THREE from 'three';
import { G } from './ocean.js';
import { rampHeight } from './world.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function hullShape(scale = 1) {
  const s = new THREE.Shape();
  const k = scale;
  s.moveTo(-1.55 * k, -0.56 * k);
  s.lineTo(0.5 * k, -0.62 * k);
  s.bezierCurveTo(1.25 * k, -0.6 * k, 1.75 * k, -0.3 * k, 1.9 * k, 0);
  s.bezierCurveTo(1.75 * k, 0.3 * k, 1.25 * k, 0.6 * k, 0.5 * k, 0.62 * k);
  s.lineTo(-1.55 * k, 0.56 * k);
  s.quadraticCurveTo(-1.68 * k, 0, -1.55 * k, -0.56 * k);
  return s;
}
function extrudeHull(scale, depth, bevel, y) {
  const g = new THREE.ExtrudeGeometry(hullShape(scale), { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 5, curveSegments: 24 });
  g.rotateX(Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}
function decalTexture(colors, num) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = colors.hull; x.fillRect(0, 0, 1024, 128);
  x.fillStyle = colors.accent;
  x.beginPath(); x.moveTo(0, 90); x.lineTo(700, 40); x.lineTo(1024, 30); x.lineTo(1024, 60); x.lineTo(720, 70); x.lineTo(0, 118); x.fill();
  x.fillStyle = 'rgba(0,0,0,0.35)';
  x.beginPath(); x.moveTo(0, 118); x.lineTo(720, 70); x.lineTo(1024, 60); x.lineTo(1024, 75); x.lineTo(740, 85); x.lineTo(0, 128); x.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Rumpf als Loft: Querschnitte entlang der Laenge (x = vorne)
function hullLoft() {
  const stations = 40, ring = 28;
  const x0 = -1.62, x1 = 1.95;
  const pos = [], uv = [], idx = [], lowerFlag = [];
  for (let i = 0; i <= stations; i++) {
    const t = i / stations;
    const x = x0 + (x1 - x0) * t;
    // Halbbreite: hinten fast voll, vorne spitz zulaufend
    const nose = Math.max(0, (t - 0.55) / 0.45);
    const w = 0.6 * Math.sqrt(Math.max(0, 1 - Math.pow(nose, 2.2))) * (t < 0.04 ? 0.92 + t * 2 : 1);
    const keel = -0.32 + nose * nose * 0.42;          // Bug steigt an
    const deck = 0.42 + Math.sin(Math.min(1, t * 1.3) * Math.PI) * 0.05 - nose * 0.08;
    const prof = [
      [0.0, keel], [0.35, keel + 0.1], [0.75, -0.05], [0.95, 0.08], [1.0, 0.18],
      [0.93, 0.32], [0.8, deck - 0.03], [0.5, deck + 0.02], [0.0, deck + 0.04],
    ];
    // Profil auf 'ring' Punkte (eine Seite) interpolieren, dann spiegeln
    const half = [];
    for (let k = 0; k <= ring / 2; k++) {
      const f = (k / (ring / 2)) * (prof.length - 1);
      const a = Math.floor(f), b = Math.min(prof.length - 1, a + 1), m = f - a;
      half.push([prof[a][0] * (1 - m) + prof[b][0] * m, prof[a][1] * (1 - m) + prof[b][1] * m, f]);
    }
    const pts = [];
    for (let k = 0; k < half.length; k++) pts.push([half[k][0] * w, half[k][1], half[k][2]]);
    for (let k = half.length - 2; k > 0; k--) pts.push([-half[k][0] * w, half[k][1], half[k][2]]);
    for (const [z, y, f] of pts) {
      pos.push(x, y, z);
      uv.push(t, (y + 0.32) / 0.8);
      lowerFlag.push(f < 3.4 ? 1 : 0);
    }
  }
  const n = ring;
  for (let i = 0; i < stations; i++) for (let k = 0; k < n; k++) {
    const a = i * n + k, b = i * n + ((k + 1) % n), c = (i + 1) * n + k, d = (i + 1) * n + ((k + 1) % n);
    idx.push(a, c, b, b, c, d);
  }
  const build = (lower) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const sel = [];
    // pro Viereck entscheiden (gerade Trennlinie zwischen Lack und Unterrumpf)
    for (let q = 0; q < idx.length; q += 6) {
      const isLower = lowerFlag[idx[q]] === 1 && lowerFlag[idx[q + 2]] === 1;
      if (isLower === lower) for (let j = 0; j < 6; j++) sel.push(idx[q + j]);
    }
    g.setIndex(sel);
    g.computeVertexNormals();
    return g;
  };
  // Heckspiegel (Rueckwand) schliessen
  const back = [];
  for (let k = 0; k < n; k++) back.push(new THREE.Vector2(pos[k * 3 + 2], pos[k * 3 + 1]));
  const shape = new THREE.Shape(back);
  const transom = new THREE.ShapeGeometry(shape);
  transom.rotateY(Math.PI / 2);
  transom.translate(x0, 0, 0);
  return { upper: build(false), lower: build(true), transom };
}

// Alle statischen Teile einer Gruppe je Material zu einem Mesh zusammenfassen (weniger Draw-Calls)
function mergeByMaterial(group, skip) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map();
  const remove = [];
  group.traverse((o) => {
    if (!o.isMesh) return;
    let p = o.parent; while (p && p !== group) { if (p === skip) return; p = p.parent; }
    if (o === skip) return;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    if (!buckets.has(o.material)) buckets.set(o.material, []);
    buckets.get(o.material).push(g);
    remove.push(o);
  });
  remove.forEach((o) => o.parent.remove(o));
  for (const [mat, list] of buckets) {
    const m = new THREE.Mesh(mergeGeometries(list), mat);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
}

export function buildJetskiModel(colors, num = 1) {
  const root = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color: '#ffffff', map: decalTexture(colors, num), roughness: 0.32, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.06 });
  const hullMat = new THREE.MeshPhysicalMaterial({ color: colors.hull, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.06 });
  const lowerMat = new THREE.MeshPhysicalMaterial({ color: '#17191c', roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#0c0d0f', roughness: 0.9 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#d9dde2', roughness: 0.12, metalness: 1 });
  const seatMat = new THREE.MeshPhysicalMaterial({ color: '#202226', roughness: 0.55, sheen: 0.5, sheenColor: new THREE.Color('#555') });
  const seatAccent = new THREE.MeshPhysicalMaterial({ color: colors.hull, roughness: 0.5 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#0b1418', roughness: 0.04, metalness: 0.2, clearcoat: 1 });

  // Rumpf: geschwungene Bootsform, unten dunkel, oben lackiert mit Dekor
  const hl = hullLoft();
  root.add(new THREE.Mesh(hl.lower, lowerMat), new THREE.Mesh(hl.upper, paint), new THREE.Mesh(hl.transom, lowerMat));
  // Haube vorn
  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.6, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), hullMat);
  hood.scale.set(1.45, 0.55, 0.78);
  hood.position.set(0.8, 0.4, 0);
  root.add(hood);
  const vent = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.5), rubber);
  vent.position.set(0.95, 0.72, 0);
  vent.rotation.z = -0.25;
  root.add(vent);
  // Windschild
  const shield = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), glass);
  shield.scale.set(0.55, 0.9, 1.15);
  shield.position.set(0.4, 0.66, 0);
  shield.rotation.z = -0.65;
  root.add(shield);

  // Lenksaeule + Lenker + Griffe + Spiegel
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.45, 12), lowerMat);
  stem.position.set(0.25, 0.76, 0);
  stem.rotation.z = 0.45;
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.95, 12), chrome);
  bar.rotation.x = Math.PI / 2;
  bar.position.set(0.15, 0.96, 0);
  root.add(stem, bar);
  for (const s of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 12), rubber);
    grip.rotation.x = Math.PI / 2;
    grip.position.set(0.15, 0.96, s * 0.5);
    const mirror = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), lowerMat);
    mirror.scale.set(0.35, 0.7, 1.2);
    mirror.position.set(0.35, 0.9, s * 0.42);
    root.add(grip, mirror);
  }

  // Sitzbank (zweifarbig) und Fussmulden
  const seatG = new THREE.CapsuleGeometry(0.3, 1.15, 8, 20);
  seatG.rotateZ(Math.PI / 2);
  const seat = new THREE.Mesh(seatG, seatMat);
  seat.scale.set(1, 0.75, 1.0);
  seat.position.set(-0.6, 0.62, 0);
  const seatStripe = new THREE.Mesh(seatG, seatAccent);
  seatStripe.scale.set(1.002, 0.2, 1.01);
  seatStripe.position.set(-0.6, 0.56, 0);
  root.add(seat, seatStripe);
  for (const s of [-1, 1]) {
    const well = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.04, 0.18), rubber);
    well.position.set(-0.55, 0.43, s * 0.33);
    root.add(well);
  }
  // Heckplattform, Duese, Haltegriff
  const deckRear = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.05, 0.7), rubber);
  deckRear.position.set(-1.33, 0.42, 0);
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.35, 16, 1, true), chrome);
  nozzle.rotation.z = Math.PI / 2;
  nozzle.position.set(-1.72, -0.1, 0);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.03, 8, 16, Math.PI), chrome);
  handle.position.set(-1.2, 0.8, 0);
  handle.rotation.y = Math.PI / 2;
  root.add(deckRear, nozzle, handle);

  // ---------- Fahrer ----------
  const rider = new THREE.Group();
  const suit = new THREE.MeshPhysicalMaterial({ color: colors.suit, roughness: 0.55, sheen: 0.6, sheenColor: new THREE.Color('#888') });
  const vestMat = new THREE.MeshPhysicalMaterial({ color: colors.hull, roughness: 0.5, sheen: 0.4 });
  const skin = new THREE.MeshStandardMaterial({ color: '#c99a7a', roughness: 0.7 });
  const helmetMat = new THREE.MeshPhysicalMaterial({ color: colors.accent, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 });
  const visorMat = new THREE.MeshPhysicalMaterial({ color: '#050608', roughness: 0.02, metalness: 0.6, clearcoat: 1 });
  const torsoProf = [[0, 0], [0.2, 0.02], [0.24, 0.2], [0.27, 0.45], [0.25, 0.62], [0.12, 0.72], [0, 0.73]].map(([r, y]) => new THREE.Vector2(r, y));
  const torso = new THREE.Mesh(new THREE.LatheGeometry(torsoProf, 20), suit);
  torso.scale.set(1, 1, 0.8);
  const vest = new THREE.Mesh(new THREE.LatheGeometry(torsoProf.map((v) => new THREE.Vector2(v.x * 1.12, v.y)).slice(1, 5), 20), vestMat);
  vest.scale.set(1, 1, 0.82);
  vest.position.y = 0.02;
  const upper = new THREE.Group();
  upper.add(torso, vest);
  upper.position.set(-0.45, 0.88, 0);
  upper.rotation.z = -0.45;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.12, 10), skin);
  neck.position.set(0, 0.78, 0);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 16), helmetMat);
  helmet.scale.set(1.1, 1.0, 0.95);
  helmet.position.set(0.02, 0.95, 0);
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 16), visorMat);
  visor.scale.set(0.55, 0.42, 0.82);
  visor.position.set(0.18, 0.94, 0);
  const chin = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 10), helmetMat);
  chin.scale.set(1, 0.7, 1.1);
  chin.position.set(0.12, 0.82, 0);
  upper.add(neck, helmet, visor, chin);
  rider.add(upper);
  // Arme zum Lenker (Ober- und Unterarm)
  for (const s of [-1, 1]) {
    const shoulder = new THREE.Vector3(-0.14, 1.42, s * 0.25);
    const hand = new THREE.Vector3(0.15, 1.1, s * 0.48);
    const elbow = new THREE.Vector3(-0.06, 1.16, s * 0.42);
    for (const [a, b, r] of [[shoulder, elbow, 0.095], [elbow, hand, 0.08]]) {
      const len = a.distanceTo(b);
      const seg = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), suit);
      seg.position.copy(a).add(b).multiplyScalar(0.5);
      seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      rider.add(seg);
    }
    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), rubber);
    glove.position.copy(hand);
    rider.add(glove);
    // Beine: Oberschenkel auf Sitz, Unterschenkel in Fussmulde
    const hip = new THREE.Vector3(-0.55, 0.95, s * 0.17);
    const knee = new THREE.Vector3(-0.05, 0.98, s * 0.33);
    const foot = new THREE.Vector3(-0.35, 0.62, s * 0.46);
    for (const [a, b, r] of [[hip, knee, 0.12], [knee, foot, 0.095]]) {
      const len = a.distanceTo(b);
      const seg = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), suit);
      seg.position.copy(a).add(b).multiplyScalar(0.5);
      seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      rider.add(seg);
    }
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.12), rubber);
    boot.position.set(-0.28, 0.62, s * 0.46);
    rider.add(boot);
  }
  rider.userData.base = -0.15;
  rider.position.y = -0.15;
  root.add(rider);
  mergeByMaterial(rider);
  mergeByMaterial(root, rider);
  return { root, rider, hullMat };
}

const TRICKS = {
  flip: { name: 'Backflip', axis: new THREE.Vector3(0, 0, 1), sign: 1, dur: 0.95, pts: 500 },
  spin: { name: '360 Spin', axis: new THREE.Vector3(0, 1, 0), sign: 1, dur: 0.8, pts: 400 },
  roll: { name: 'Barrel Roll', axis: new THREE.Vector3(1, 0, 0), sign: 1, dur: 0.85, pts: 450 },
};
export { TRICKS };

const _g = new THREE.Vector2();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YZX');

export class Jetski {
  constructor(index, colors, isPlayer) {
    this.index = index;
    this.colors = colors;
    this.name = colors.name;
    this.isPlayer = isPlayer;
    const m = buildJetskiModel(colors, index + 1);
    this.object = new THREE.Group();
    this.body = m.root;
    this.rider = m.rider;
    this.object.add(this.body);
    // Blob-Schatten auf dem Wasser
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(1.4, 24), new THREE.MeshBasicMaterial({ color: '#000000', map: blobTexture(), transparent: true, opacity: 0.3, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.scale.set(1.6, 0.8, 1);
    // Schild-Blase
    this.bubble = new THREE.Mesh(new THREE.SphereGeometry(2.4, 24, 16), new THREE.MeshBasicMaterial({ color: '#5ac8fa', transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.bubble.visible = false;
    this.object.add(this.bubble);

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.yawRate = 0;
    this.pitch = 0;
    this.roll = 0;
    this.steer = 0;
    this.throttle = 0;
    this.airborne = false;
    this.airTime = 0;
    this.onRamp = false;
    this.wipeout = 0;
    this.boostMeter = 0.3;
    this.boosting = false;
    this.turbo = 0;
    this.shield = 0;
    this.powerup = null;
    this.trick = null; // {type, t}
    this.trickQueue = [];
    this.comboTricks = [];
    this.trickQuat = new THREE.Quaternion();
    this.score = 0;
    this.trackIndex = 0;
    this.lap = 0;
    this.lapProgress = 0;
    this.halfway = false;
    this.finished = false;
    this.finishTime = 0;
    this.offTrack = 0;
    this.events = [];
    this.maxThrust = 14;
    this.skill = 1;
  }

  get speed() {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  forward() {
    return new THREE.Vector3(Math.cos(this.yaw), 0, Math.sin(this.yaw));
  }

  place(p, yaw) {
    this.pos.copy(p);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.yawRate = 0;
    this.pitch = this.roll = 0;
    this.airborne = false;
    this.trick = null;
    this.trickQueue.length = 0;
    this.trickQuat.identity();
  }

  requestTrick(type) {
    if (!this.airborne || this.wipeout > 0) return false;
    if (this.trickQueue.length >= 2) return false;
    if (!this.trick) this.trick = { type, t: 0 };
    else this.trickQueue.push(type);
    return true;
  }

  // Zeit bis zur Landung (grobe Schaetzung)
  timeToLand(ocean) {
    const h = this.pos.y - ocean.height(this.pos.x, this.pos.z);
    const vy = this.vel.y;
    const disc = vy * vy + 2 * G * Math.max(h, 0);
    return (vy + Math.sqrt(disc)) / G;
  }

  update(dt, ocean, ramps, input) {
    const fwd = _tmpF.set(Math.cos(this.yaw), 0, Math.sin(this.yaw));
    const right = _tmpR.set(-fwd.z, 0, fwd.x);
    if (this.wipeout > 0) this.wipeout -= dt;
    if (this.turbo > 0) this.turbo -= dt;
    if (this.shield > 0) this.shield -= dt;
    this.bubble.visible = this.shield > 0;

    const waterH = ocean.height(this.pos.x, this.pos.z);
    ocean.gradient(this.pos.x, this.pos.z, _g);
    let ground = waterH;
    let rampInfo = null;
    for (const r of ramps) {
      const ri = rampHeight(r, this.pos.x, this.pos.z);
      if (ri && ri.h > ground - 0.2 && this.pos.y < ri.h + 0.6) {
        rampInfo = ri;
        ground = ri.h;
        _rampDir.set(r.dx, 0, r.dz);
      }
    }

    const ctrl = this.wipeout > 0 ? 0 : 1;
    const throttle = input.throttle * ctrl;
    this.throttle = throttle;
    this.steer += (input.steer * ctrl - this.steer) * Math.min(1, dt * 8);

    const vF = this.vel.x * fwd.x + this.vel.z * fwd.z;
    const vR = this.vel.x * right.x + this.vel.z * right.z;
    const speed = Math.hypot(vF, vR);
    const height = this.pos.y - ground;
    const wasAir = this.airborne;

    if (rampInfo && height < 0.35) {
      // ---- auf der Rampe: Oberflaeche folgen, Geschwindigkeit bleibt erhalten ----
      this.onRamp = true;
      this.airborne = false;
      const along = this.vel.x * _rampDir.x + this.vel.z * _rampDir.z;
      this.pos.y = ground;
      this.vel.y = Math.max(0, along) * rampInfo.slope;
      // Reibung auf der Rampe
      this.vel.x *= 1 - 0.15 * dt;
      this.vel.z *= 1 - 0.15 * dt;
      this.pitch += (Math.atan(rampInfo.slope) - this.pitch) * Math.min(1, dt * 12);
      this.roll += (0 - this.roll) * Math.min(1, dt * 6);
    } else {
      this.onRamp = false;
      this.airborne = height > 0.55 || (wasAir && height > 0.05);
    }

    if (!this.onRamp) {
      if (!this.airborne) {
        // ---- Wasserphysik ----
        // Schub der Jetduese (nur im Wasser), Turbo/Boost multipliziert
        let thrust = this.maxThrust * this.skill * throttle;
        this.boosting = input.boost && this.boostMeter > 0 && throttle > 0;
        if (this.boosting) {
          thrust *= 1.55;
          this.boostMeter = Math.max(0, this.boostMeter - dt * 0.35);
        }
        if (this.turbo > 0) thrust *= 1.8;
        let aF = thrust;
        // Rueckwaerts / Bremsen
        if (input.throttle < 0) aF = 6 * input.throttle * ctrl;
        // Wasserwiderstand: linear + quadratisch (Gleitfahrt)
        aF -= Math.sign(vF) * (0.1 * Math.abs(vF) + 0.0122 * vF * vF);
        // ausserhalb der Fahrrinne: zusaetzlicher Widerstand (Seegras/Flachwasser)
        aF -= (input.offCourse || 0) * vF * 1.1;
        // Seitliche Fuehrung durch den Rumpf (Kiel) -> Carving
        const grip = this.wipeout > 0 ? 1.5 : 5.5;
        const newVR = vR * Math.exp(-grip * dt);
        // Hangabtrieb auf der Welle (Surfen)
        const slopeAx = -G * _g.x * 0.55;
        const slopeAz = -G * _g.y * 0.55;
        const nvF = vF + aF * dt;
        this.vel.x = fwd.x * nvF + right.x * newVR + slopeAx * dt;
        this.vel.z = fwd.z * nvF + right.z * newVR + slopeAz * dt;
        // Lenkung: Jetski lenkt nur mit Schub (Duese wird geschwenkt)
        const steerEff = Math.min(1, speed / 7) * (0.35 + 0.65 * Math.max(0, throttle)) * (1 - Math.min(0.35, speed / 110));
        const targetRate = this.steer * 1.75 * steerEff;
        this.yawRate += (targetRate - this.yawRate) * Math.min(1, dt * 6);
        // Auftrieb (Feder-Daempfer) + Schwerkraft
        const ride = 0.05 + Math.min(0.25, speed * 0.008);
        const sub = waterH + ride - this.pos.y;
        const surfV = ocean.surfaceVel(this.pos.x, this.pos.z);
        let ay = -G;
        if (sub > 0) ay += sub * 70 - (this.vel.y - surfV) * 7;
        this.vel.y += ay * dt;
        // Neigung an die Wasseroberflaeche anpassen
        const slopeF = _g.x * fwd.x + _g.y * fwd.z;
        const slopeR = _g.x * right.x + _g.y * right.z;
        const plane = Math.max(0, throttle) * Math.min(1, speed / 6) * 0.09 - Math.max(0, speed - 18) * 0.002;
        const targetPitch = Math.atan(slopeF) + plane;
        const targetRoll = -Math.atan(slopeR) + this.steer * Math.min(1, speed / 15) * 0.42;
        this.pitch += (targetPitch - this.pitch) * Math.min(1, dt * 7);
        this.roll += (targetRoll - this.roll) * Math.min(1, dt * 7);
      } else {
        // ---- Flugphase ----
        this.vel.y -= G * dt;
        this.vel.x *= 1 - 0.02 * dt;
        this.vel.z *= 1 - 0.02 * dt;
        // Nase folgt langsam der Flugbahn
        const flightPitch = Math.atan2(this.vel.y, Math.max(4, speed)) * 0.7;
        this.pitch += (flightPitch - this.pitch) * Math.min(1, dt * 1.6);
        this.roll += (this.steer * 0.25 - this.roll) * Math.min(1, dt * 2);
        this.yawRate += (this.steer * 0.6 - this.yawRate) * Math.min(1, dt * 3);
        this.airTime += dt;
        // Tricks animieren
        if (this.trick) {
          const T = TRICKS[this.trick.type];
          this.trick.t += dt / T.dur;
          if (this.trick.t >= 1) {
            this.comboTricks.push(this.trick.type);
            this.trick = this.trickQueue.length ? { type: this.trickQueue.shift(), t: 0 } : null;
          }
        }
      }
    }

    this.yaw += this.yawRate * dt;
    this.pos.x += this.vel.x * dt;
    this.pos.y += this.vel.y * dt;
    this.pos.z += this.vel.z * dt;

    // ---- Landung ----
    if (wasAir && !this.airborne && !this.onRamp) this.land(ocean);
    else if (wasAir && this.onRamp) this.land(ocean);
    if (!this.airborne && this.airTime > 0 && !wasAir) this.airTime = 0;

    // Trick-Rotation
    if (this.trick) {
      const T = TRICKS[this.trick.type];
      const e = easeInOut(Math.min(1, this.trick.t));
      this.trickQuat.setFromAxisAngle(T.axis, e * Math.PI * 2 * T.sign);
    } else this.trickQuat.identity();
  }

  land(ocean) {
    const air = this.airTime;
    this.airTime = 0;
    const done = this.comboTricks.slice();
    this.comboTricks.length = 0;
    if (this.trick) {
      // Trick nicht fertig -> Sturz
      this.trick = null;
      this.trickQueue.length = 0;
      this.crash();
      this.events.push({ type: 'crash' });
      return;
    }
    const impact = -this.vel.y;
    this.events.push({ type: 'splash', strength: Math.min(1, impact / 12) });
    if (impact > 5) this.vel.y *= 0.2;
    if (this.finished) return;
    if (done.length) {
      let pts = 0;
      done.forEach((t) => (pts += TRICKS[t].pts));
      const mult = done.length;
      pts = Math.round((pts * mult + air * 120) / 10) * 10;
      this.score += pts;
      this.boostMeter = Math.min(1, this.boostMeter + 0.3 * done.length);
      this.events.push({ type: 'trick', names: done.map((t) => TRICKS[t].name), pts, combo: mult });
    } else if (air > 1.2) {
      const pts = Math.round(air * 100 / 10) * 10;
      this.score += pts;
      this.boostMeter = Math.min(1, this.boostMeter + 0.1);
      this.events.push({ type: 'air', pts });
    }
    void ocean;
  }

  crash() {
    if (this.shield > 0) return;
    this.wipeout = 1.6;
    this.vel.multiplyScalar(0.25);
    this.yawRate = 0;
  }

  syncVisual(ocean, time) {
    this.object.position.copy(this.pos);
    _e.set(this.roll, this.yaw, this.pitch);
    // Rumpf-Modell zeigt +x nach vorne; yaw gegen Uhrzeigersinn um -y
    _q.setFromEuler(new THREE.Euler(0, -this.yaw, 0));
    _q2.setFromEuler(new THREE.Euler(this.roll, 0, this.pitch, 'XZY'));
    this.body.quaternion.copy(_q).multiply(_q2).multiply(this.trickQuat);
    // Fahrer-Animation
    const lean = this.wipeout > 0 ? Math.sin(time * 10) * 0.3 : this.steer * 0.3;
    this.rider.rotation.x = lean;
    this.rider.position.y = this.rider.userData.base + (this.wipeout > 0 ? -0.3 : Math.sin(time * 7 + this.index) * 0.02);
    const wh = ocean.height(this.pos.x, this.pos.z);
    this.shadow.position.set(this.pos.x, wh + 0.08, this.pos.z);
    this.shadow.rotation.z = -this.yaw;
    const h = Math.max(0, this.pos.y - wh);
    this.shadow.material.opacity = 0.18 * Math.max(0, 1 - h / 12);
    this.shadow.visible = h > 0.8;
    this.shadow.scale.set(1.6 + h * 0.05, 0.8 + h * 0.03, 1);
  }
}

let _blob = null;
function blobTexture() {
  if (_blob) return _blob;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  _blob = new THREE.CanvasTexture(c);
  return _blob;
}
const _tmpF = new THREE.Vector3();
const _tmpR = new THREE.Vector3();
const _rampDir = new THREE.Vector3();

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}
