import * as THREE from 'three';

// Tiefwasser-Wellen: Dispersionsrelation omega = sqrt(g * k)
// Dieselbe Funktion wird im Shader (Optik) und in JS (Physik) benutzt.
export const G = 9.81;
const MAX_WAVES = 5;

export class Ocean {
  constructor(level) {
    this.waves = [];
    for (let i = 0; i < MAX_WAVES; i++) {
      const w = level.waves[i];
      if (w) {
        const a = (w[0] * Math.PI) / 180;
        const k = (2 * Math.PI) / w[2];
        this.waves.push({ dx: Math.cos(a), dz: Math.sin(a), amp: w[1], k, omega: Math.sqrt(G * k), phase: i * 1.7 });
      } else {
        this.waves.push({ dx: 1, dz: 0, amp: 0, k: 1, omega: 1, phase: i * 1.7 });
      }
    }
    this.time = 0;
    this.ampSum = this.waves.reduce((s, w) => s + w.amp, 0) || 1;

    const uniforms = {
      uTime: { value: 0 },
      uWaves: { value: this.waves.map((w) => new THREE.Vector4(w.dx, w.dz, w.amp, w.k)) },
      uDeep: { value: new THREE.Color(level.water.deep) },
      uShallow: { value: new THREE.Color(level.water.shallow) },
      uHorizon: { value: new THREE.Color(level.sky.horizon) },
      uZenith: { value: new THREE.Color(level.sky.zenith) },
      uSunDir: { value: new THREE.Vector3(...level.sun.dir).normalize() },
      uSunColor: { value: new THREE.Color(level.sun.color) },
      uFogColor: { value: new THREE.Color(level.sky.horizon) },
      uFogDensity: { value: level.fog },
      uFoam: { value: level.water.foam },
      uAmpSum: { value: this.ampSum },
    };
    this.uniforms = uniforms;

    const geo = new THREE.PlaneGeometry(900, 900, 220, 220);
    geo.rotateX(-Math.PI / 2);
    this.material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform vec4 uWaves[${MAX_WAVES}];
        varying vec3 vWorld;
        varying float vH;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float h = 0.0;
          for (int i = 0; i < ${MAX_WAVES}; i++) {
            vec4 w = uWaves[i];
            float ph = w.w * dot(w.xy, wp.xz) - sqrt(9.81 * w.w) * uTime + float(i) * 1.7;
            h += w.z * sin(ph);
          }
          // weiche Abnahme zum Horizont, damit der Rand ruhig bleibt
          float d = length(wp.xz - cameraPosition.xz);
          h *= 1.0 - smoothstep(250.0, 440.0, d);
          wp.y += h;
          vH = h;
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime;
        uniform vec4 uWaves[${MAX_WAVES}];
        uniform vec3 uDeep, uShallow, uHorizon, uZenith, uSunColor, uFogColor, uSunDir;
        uniform float uFogDensity, uFoam, uAmpSum;
        varying vec3 vWorld;
        varying float vH;

        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
        }

        void main() {
          vec2 p = vWorld.xz;
          float d = length(vWorld - cameraPosition);
          float fade = 1.0 - smoothstep(250.0, 440.0, length(p - cameraPosition.xz));
          vec2 grad = vec2(0.0);
          for (int i = 0; i < ${MAX_WAVES}; i++) {
            vec4 w = uWaves[i];
            float ph = w.w * dot(w.xy, p) - sqrt(9.81 * w.w) * uTime + float(i) * 1.7;
            grad += w.z * w.w * cos(ph) * w.xy;
          }
          grad *= fade;
          // feine Kraeuselwellen (nur Optik)
          float rf = 1.0 - smoothstep(30.0, 160.0, d);
          vec2 r1 = vec2(0.8, 0.6), r2 = vec2(-0.5, 0.86), r3 = vec2(0.1, -1.0);
          grad += rf * 0.06 * (r1 * cos(dot(r1, p) * 1.9 - uTime * 4.3) + r2 * cos(dot(r2, p) * 2.7 - uTime * 5.1) + r3 * cos(dot(r3, p) * 3.9 - uTime * 6.2));
          vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));
          vec3 V = normalize(cameraPosition - vWorld);
          float ndv = max(dot(N, V), 0.0);
          float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
          vec3 R = reflect(-V, N);
          R.y = abs(R.y);
          vec3 sky = mix(uHorizon, uZenith, pow(clamp(R.y, 0.0, 1.0), 0.5));
          float crest = clamp(vH / uAmpSum * 0.5 + 0.5, 0.0, 1.0);
          vec3 water = mix(uDeep, uShallow, crest * 0.7);
          // Lichtstreuung im Wellenkamm (Subsurface)
          float sss = pow(max(dot(V, -uSunDir), 0.0), 3.0) * crest;
          water += uShallow * sss * 0.6;
          vec3 col = mix(water, sky, fres * 0.85);
          float spec = pow(max(dot(R, uSunDir), 0.0), 220.0) * 3.5 + pow(max(dot(R, uSunDir), 0.0), 18.0) * 0.12;
          col += uSunColor * spec;
          // Schaum auf den Kaemmen
          float n = noise(p * 0.35 + uTime * 0.2) * 0.6 + noise(p * 1.3 - uTime * 0.3) * 0.4;
          float foam = smoothstep(0.82, 1.05, crest + n * 0.18) * uFoam * smoothstep(-0.2, 0.6, n);
          col = mix(col, vec3(0.92, 0.95, 1.0) * (0.45 + 0.4 * uSunColor), foam * 0.6);
          float fog = 1.0 - exp(-uFogDensity * uFogDensity * d * d);
          col = mix(col, uFogColor, clamp(fog, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
  }

  update(dt, camPos) {
    this.time += dt;
    this.uniforms.uTime.value = this.time;
    // Gitter mitfuehren, auf Rasterweite einrasten (kein "Schwimmen")
    const step = 900 / 220;
    this.mesh.position.x = Math.round(camPos.x / step) * step;
    this.mesh.position.z = Math.round(camPos.z / step) * step;
  }

  height(x, z) {
    let h = 0;
    const t = this.time;
    for (const w of this.waves) h += w.amp * Math.sin(w.k * (w.dx * x + w.dz * z) - w.omega * t + w.phase);
    return h;
  }

  // Gradient (dh/dx, dh/dz)
  gradient(x, z, out) {
    let gx = 0, gz = 0;
    const t = this.time;
    for (const w of this.waves) {
      const c = w.amp * w.k * Math.cos(w.k * (w.dx * x + w.dz * z) - w.omega * t + w.phase);
      gx += c * w.dx;
      gz += c * w.dz;
    }
    out.x = gx;
    out.y = gz;
    return out;
  }

  // vertikale Geschwindigkeit der Oberflaeche
  surfaceVel(x, z) {
    let v = 0;
    const t = this.time;
    for (const w of this.waves) v += -w.amp * w.omega * Math.cos(w.k * (w.dx * x + w.dz * z) - w.omega * t + w.phase);
    return v;
  }
}

export function createSky(level) {
  const geo = new THREE.SphereGeometry(1500, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uHorizon: { value: new THREE.Color(level.sky.horizon) },
      uZenith: { value: new THREE.Color(level.sky.zenith) },
      uSunDir: { value: new THREE.Vector3(...level.sun.dir).normalize() },
      uSunColor: { value: new THREE.Color(level.sun.color) },
      uSunSize: { value: level.sun.size ?? 1 },
      uClouds: { value: level.sky.clouds },
      uCloudColor: { value: new THREE.Color(level.sky.cloudColor ?? '#ffffff') },
      uStars: { value: level.sky.stars ? 1 : 0 },
      uTime: { value: 0 },
      uFlash: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uHorizon, uZenith, uSunDir, uSunColor, uCloudColor;
      uniform float uClouds, uStars, uTime, uFlash, uSunSize;
      varying vec3 vDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
      void main() {
        vec3 d = normalize(vDir);
        float y = max(d.y, 0.0);
        vec3 col = mix(uHorizon, uZenith, pow(y, 0.45));
        float s = max(dot(d, uSunDir), 0.0);
        col += uSunColor * (pow(s, 8.0) * 0.25 + pow(s, 64.0) * 0.5);
        col += uSunColor * smoothstep(0.9993 - 0.0006 * uSunSize, 0.9996 - 0.0004 * uSunSize, s) * 4.0;
        if (uStars > 0.5) {
          vec2 sp = d.xz / (d.y + 0.15) * 180.0;
          float st = step(0.996, hash(floor(sp)));
          col += vec3(st) * smoothstep(0.05, 0.4, d.y) * (0.6 + 0.4 * sin(uTime * 3.0 + hash(floor(sp)) * 40.0));
        }
        if (uClouds > 0.0 && d.y > 0.0) {
          vec2 cp = d.xz / (d.y + 0.08) * 1.6 + vec2(uTime * 0.01, 0.0);
          float c = fbm(cp);
          float cov = smoothstep(1.0 - uClouds, 1.0 - uClouds + 0.35, c);
          vec3 cc = uCloudColor * (0.75 + 0.5 * fbm(cp * 2.0 + 3.0)) + uSunColor * pow(s, 6.0) * 0.4;
          col = mix(col, cc, cov * smoothstep(0.0, 0.12, d.y) * 0.9);
        }
        col = mix(col, uHorizon, smoothstep(0.08, 0.0, d.y));
        col += vec3(0.6, 0.65, 0.8) * uFlash;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}
