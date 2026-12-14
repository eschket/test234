import * as THREE from 'three';
import { G } from './ocean.js';
import { rampHeight } from './world.js';

export function buildJetskiModel(colors) {
  const root = new THREE.Group();
  const hullMat = new THREE.MeshPhysicalMaterial({ color: colors.hull, roughness: 0.25, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.15 });
  const accentMat = new THREE.MeshStandardMaterial({ color: colors.accent, roughness: 0.4 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#15171a', roughness: 0.6 });
  const suitMat = new THREE.MeshStandardMaterial({ color: colors.suit, roughness: 0.7 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#e0b090', roughness: 0.8 });

  // Rumpf: Draufsicht-Umriss, extrudiert (Laenge entlang +x = vorne)
  const s = new THREE.Shape();
  s.moveTo(-1.5, -0.55);
  s.lineTo(0.6, -0.6);
  s.quadraticCurveTo(1.5, -0.45, 1.75, 0);
  s.quadraticCurveTo(1.5, 0.45, 0.6, 0.6);
  s.lineTo(-1.5, 0.55);
  s.quadraticCurveTo(-1.62, 0, -1.5, -0.55);
  const hullGeo = new THREE.ExtrudeGeometry(s, { depth: 0.45, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 3, curveSegments: 10 });
  hullGeo.rotateX(Math.PI / 2);
  hullGeo.translate(0, 0.2, 0);
  // Bug anheben (V-Form)
  const hp = hullGeo.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    const x = hp.getX(i), y = hp.getY(i);
    if (y < 0) hp.setY(i, y + Math.max(0, x - 0.4) * 0.22 - Math.abs(hp.getZ(i)) * -0.15);
  }
  hullGeo.computeVertexNormals();
  const hull = new THREE.Mesh(hullGeo, hullMat);
  root.add(hull);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 1.28), accentMat);
  stripe.position.set(-0.15, 0.02, 0);
  root.add(stripe);

  // Haube / Nase
  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), hullMat);
  hood.scale.set(1.5, 0.7, 0.95);
  hood.position.set(0.75, 0.32, 0);
  root.add(hood);
  const shield = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: '#223344', roughness: 0.05, transmission: 0.3, transparent: true, opacity: 0.7 }));
  shield.scale.set(0.8, 0.9, 1.1);
  shield.position.set(0.35, 0.5, 0);
  shield.rotation.z = -0.5;
  root.add(shield);

  // Sitz
  const seat = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.0, 4, 10), darkMat);
  seat.rotation.z = Math.PI / 2;
  seat.position.set(-0.65, 0.42, 0);
  seat.scale.set(1, 1, 1.05);
  root.add(seat);

  // Lenker
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.0, 8), darkMat);
  bar.rotation.x = Math.PI / 2;
  bar.position.set(0.15, 0.85, 0);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.5, 8), darkMat);
  stem.position.set(0.25, 0.62, 0);
  stem.rotation.z = 0.4;
  root.add(bar, stem);

  // Fahrer
  const rider = new THREE.Group();
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.55, 4, 10), suitMat);
  torso.position.set(-0.35, 1.12, 0);
  torso.rotation.z = -0.55;
  const vest = new THREE.Mesh(new THREE.CapsuleGeometry(0.27, 0.3, 4, 10), new THREE.MeshStandardMaterial({ color: colors.hull, roughness: 0.6 }));
  vest.position.copy(torso.position);
  vest.rotation.copy(torso.rotation);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), skinMat);
  head.position.set(-0.05, 1.62, 0);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.235, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), new THREE.MeshPhysicalMaterial({ color: colors.accent, roughness: 0.2, clearcoat: 1 }));
  helmet.position.copy(head.position);
  helmet.rotation.z = -0.4;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.3), darkMat);
  visor.position.set(0.15, 1.63, 0);
  rider.add(torso, vest, head, helmet, visor);
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.5, 3, 6), suitMat);
    arm.position.set(-0.02, 1.1, side * 0.32);
    arm.rotation.set(side * 0.25, 0, -1.2);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.6, 3, 6), suitMat);
    leg.position.set(-0.45, 0.72, side * 0.3);
    leg.rotation.set(0, 0, -1.1);
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.45, 3, 6), suitMat);
    shin.position.set(-0.2, 0.5, side * 0.36);
    shin.rotation.set(0, 0, 0.3);
    rider.add(arm, leg, shin);
  }
  root.add(rider);
  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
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
    const m = buildJetskiModel(colors);
    this.object = new THREE.Group();
    this.body = m.root;
    this.rider = m.rider;
    this.object.add(this.body);
    // Blob-Schatten auf dem Wasser
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(1.4, 20), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.3, depthWrite: false }));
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
    this.rider.position.y = this.wipeout > 0 ? -0.3 : Math.sin(time * 7 + this.index) * 0.02;
    const wh = ocean.height(this.pos.x, this.pos.z);
    this.shadow.position.set(this.pos.x, wh + 0.08, this.pos.z);
    this.shadow.rotation.z = -this.yaw;
    const h = Math.max(0, this.pos.y - wh);
    this.shadow.material.opacity = 0.18 * Math.max(0, 1 - h / 12);
    this.shadow.visible = h > 0.8;
    this.shadow.scale.set(1.6 + h * 0.05, 0.8 + h * 0.03, 1);
  }
}

const _tmpF = new THREE.Vector3();
const _tmpR = new THREE.Vector3();
const _rampDir = new THREE.Vector3();

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}
