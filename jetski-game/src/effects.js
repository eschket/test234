import * as THREE from 'three';

// Partikelsystem fuer Gischt, Spritzer und Kielwasser (ein Draw-Call)
export class Particles {
  constructor(scene, max = 2200) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.kind = new Uint8Array(max); // 0 = Spray (fliegt), 1 = Schaum (liegt auf Wasser)
    this.grow = new Float32Array(max);
    this.cursor = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const ctx = cv.getContext('2d');
    // wolkiger Wassernebel aus vielen kleinen Tropfen-Flecken
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2, d = Math.pow(Math.random(), 0.7) * 22;
      const x = 32 + Math.cos(a) * d, y = 32 + Math.sin(a) * d, r = 2 + Math.random() * 7;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const al = 0.35 * (1 - d / 26);
      g.addColorStop(0, `rgba(255,255,255,${al})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const tex = new THREE.CanvasTexture(cv);
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTex: { value: tex }, uScale: { value: 400 }, uTint: { value: new THREE.Color('#ffffff') } },
      vertexShader: `
        attribute float aSize; attribute float aAlpha; varying float vA;
        uniform float uScale;
        void main(){ vA = aAlpha; vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_PointSize = aSize * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `
        uniform sampler2D uTex; uniform vec3 uTint; varying float vA;
        void main(){ vec4 t = texture2D(uTex, gl_PointCoord); gl_FragColor = vec4(uTint, t.a * vA);
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  emit(x, y, z, vx, vy, vz, life, size, kind = 0, grow = 0) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life; this.maxLife[i] = life; this.size[i] = size; this.kind[i] = kind; this.grow[i] = grow;
  }

  update(dt, ocean) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const k = i * 3;
      if (this.kind[i] === 0) {
        this.vel[k + 1] -= 9.81 * dt;
        this.vel[k] *= 1 - 1.2 * dt;
        this.vel[k + 2] *= 1 - 1.2 * dt;
        this.pos[k] += this.vel[k] * dt;
        this.pos[k + 1] += this.vel[k + 1] * dt;
        this.pos[k + 2] += this.vel[k + 2] * dt;
        const wh = ocean.height(this.pos[k], this.pos[k + 2]);
        if (this.pos[k + 1] < wh) this.life[i] = Math.min(this.life[i], 0.1);
      } else {
        this.pos[k] += this.vel[k] * dt;
        this.pos[k + 2] += this.vel[k + 2] * dt;
        this.pos[k + 1] = ocean.height(this.pos[k], this.pos[k + 2]) + 0.12;
      }
      this.size[i] += this.grow[i] * dt;
      const f = this.life[i] / this.maxLife[i];
      this.alpha[i] = this.kind[i] === 0 ? Math.min(1, f * 2) * 0.42 : f * 0.28;
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.aSize.needsUpdate = true;
    g.attributes.aAlpha.needsUpdate = true;
  }
}

export class Rain {
  constructor(scene, count = 1400) {
    this.count = count;
    const pos = new Float32Array(count * 6);
    this.offsets = [];
    for (let i = 0; i < count; i++) this.offsets.push([(Math.random() - 0.5) * 120, Math.random() * 60, (Math.random() - 0.5) * 120]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#cfd8e0', transparent: true, opacity: 0.45 }));
    this.lines.frustumCulled = false;
    scene.add(this.lines);
  }
  update(dt, cam) {
    const p = this.lines.geometry.attributes.position.array;
    for (let i = 0; i < this.count; i++) {
      const o = this.offsets[i];
      o[1] -= dt * 38;
      if (o[1] < -2) o[1] += 60;
      const x = cam.x + o[0], y = o[1], z = cam.z + o[2];
      p.set([x, y, z, x + 0.25, y + 1.6, z + 0.15], i * 6);
    }
    this.lines.geometry.attributes.position.needsUpdate = true;
  }
}

export class Shockwaves {
  constructor(scene) {
    this.scene = scene;
    this.list = [];
    this.geo = new THREE.TorusGeometry(1, 0.25, 8, 48);
    this.geo.rotateX(Math.PI / 2);
  }
  spawn(pos, color = '#5ac8fa') {
    const m = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.position.copy(pos);
    this.scene.add(m);
    this.list.push({ m, t: 0 });
  }
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i];
      s.t += dt;
      const r = 1 + s.t * 60;
      s.m.scale.set(r, 1 + s.t * 4, r);
      s.m.material.opacity = Math.max(0, 0.9 - s.t * 1.4);
      if (s.t > 0.7) {
        this.scene.remove(s.m);
        s.m.material.dispose();
        this.list.splice(i, 1);
      }
    }
  }
}
