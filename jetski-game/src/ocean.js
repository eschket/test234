import * as THREE from 'three';

// Tiefwasser-Wellen: Dispersionsrelation omega = sqrt(g * k)
// Dieselbe Funktion wird im Shader (Optik) und in JS (Physik) benutzt.
export const G = 9.81;
const MAX_WAVES = 5;
const MAX_ISLANDS = 24;

// Himmelsbild = obere Haelfte eines Equirect-Panoramas (Poly Haven HDRI)
const SKY_GLSL = /* glsl */ `
  uniform sampler2D uSky;
  uniform float uSkyScale;
  vec3 skyColor(vec3 d) {
    float u = atan(d.z, d.x) * 0.15915494 + 0.5;
    float v = asin(clamp(d.y, 0.0, 1.0)) * 0.63661977;
    return texture2D(uSky, vec2(u, max(v, 0.002))).rgb * uSkyScale;
  }
`;

export class Ocean {
  constructor(level, assets) {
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
    const islands = [];
    for (let i = 0; i < MAX_ISLANDS; i++) islands.push(new THREE.Vector3(1e5, 1e5, 0));

    const uniforms = {
      uTime: { value: 0 },
      uWaves: { value: this.waves.map((w) => new THREE.Vector4(w.dx, w.dz, w.amp, w.k)) },
      uDeep: { value: new THREE.Color(level.water.deep) },
      uScatter: { value: new THREE.Color(level.water.scatter) },
      uSunDir: { value: new THREE.Vector3(...level.sun.dir).normalize() },
      uSunColor: { value: new THREE.Color(level.sun.color).multiplyScalar(level.sun.intensity) },
      uFogColor: { value: assets.horizon.clone() },
      uFogDensity: { value: level.fog },
      uFoam: { value: level.water.foam },
      uAmpSum: { value: this.ampSum },
      uSky: { value: assets.sky },
      uSkyScale: { value: assets.skyScale },
      uNormalMap: { value: assets.waterNormal },
      uFoamMap: { value: assets.foam },
      uIslands: { value: islands },
      uRough: { value: level.water.rough ?? 0.6 },
    };
    this.uniforms = uniforms;

    const geo = new THREE.PlaneGeometry(900, 900, 240, 240);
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
        uniform vec3 uDeep, uScatter, uSunColor, uFogColor, uSunDir;
        uniform float uFogDensity, uFoam, uAmpSum, uRough;
        uniform sampler2D uNormalMap, uFoamMap;
        uniform vec3 uIslands[${MAX_ISLANDS}];
        varying vec3 vWorld;
        varying float vH;
        ${SKY_GLSL}

        vec3 nmap(vec2 uv) { return texture2D(uNormalMap, uv).xyz * 2.0 - 1.0; }

        void main() {
          vec2 p = vWorld.xz;
          vec3 toCam = cameraPosition - vWorld;
          float d = length(toCam);
          vec3 V = toCam / d;
          float fade = 1.0 - smoothstep(250.0, 440.0, length(p - cameraPosition.xz));
          // grosse Wellen: analytische Ableitung
          vec2 grad = vec2(0.0);
          for (int i = 0; i < ${MAX_WAVES}; i++) {
            vec4 w = uWaves[i];
            float ph = w.w * dot(w.xy, p) - sqrt(9.81 * w.w) * uTime + float(i) * 1.7;
            grad += w.z * w.w * cos(ph) * w.xy;
          }
          grad *= fade;
          // kleine Wellen: FFT-Ozean-Normalmap, zwei Lagen, gegeneinander laufend
          vec3 n1 = nmap(p / 48.0 + vec2(0.012, 0.008) * uTime);
          vec3 n2 = nmap(p / 17.0 * mat2(0.8, -0.6, 0.6, 0.8) - vec2(0.02, -0.013) * uTime);
          vec3 n3 = nmap(p / 6.3 + vec2(-0.03, 0.05) * uTime);
          float detail = mix(1.0, 0.25, smoothstep(40.0, 260.0, d));
          vec2 small = (n1.xy * 0.55 + n2.xy * 0.4 + n3.xy * 0.25 * (1.0 - smoothstep(10.0, 60.0, d))) * uRough * detail;
          vec3 N = normalize(vec3(-grad.x + small.x, 1.0, -grad.y + small.y));

          float ndv = max(dot(N, V), 0.0);
          float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
          vec3 R = reflect(-V, N);
          R.y = max(R.y, 0.02);
          vec3 refl = skyColor(normalize(R));

          // Wasserkoerper: Absorption + Streuung (Licht durch Wellenkaemme)
          float crest = clamp(vH / uAmpSum * 0.5 + 0.5, 0.0, 1.0);
          float sunUp = clamp(uSunDir.y * 2.0 + 0.2, 0.0, 1.0);
          vec3 body = uDeep * (0.6 + 0.4 * sunUp);
          float sss = pow(max(dot(V, -vec3(uSunDir.x, 0.0, uSunDir.z)), 0.0), 4.0) * (0.3 + crest) ;
          body += uScatter * (0.25 * crest + sss * 0.6) * (0.4 + 0.6 * sunUp);
          body += uScatter * 0.15 * max(dot(N, uSunDir), 0.0);

          vec3 col = mix(body, refl, fres);
          // Sonnenglanz (Blinn-Phong mit Glanzstreifen)
          vec3 H = normalize(uSunDir + V);
          float nh = max(dot(N, H), 0.0);
          col += uSunColor * (pow(nh, 1200.0) * 5.0 + pow(nh, 120.0) * 0.12) * (0.3 + fres) * 1.6;

          // Schaum: Wellenkaemme + Kuestenlinie
          float foamTex = texture2D(uFoamMap, p / 14.0 + vec2(0.01, 0.0) * uTime).r * 0.6
                        + texture2D(uFoamMap, p / 5.3 - vec2(0.0, 0.02) * uTime).r * 0.4;
          float crestFoam = smoothstep(0.86, 1.02, crest + small.x * 0.1) * uFoam;
          float shore = 0.0;
          for (int i = 0; i < ${MAX_ISLANDS}; i++) {
            vec3 is = uIslands[i];
            float e = length(p - is.xy) - is.z;
            shore = max(shore, 1.0 - smoothstep(0.0, 7.0 + 2.0 * sin(uTime * 0.8 + float(i)), e));
          }
          float foam = clamp(crestFoam * smoothstep(0.3, 0.8, foamTex) * 1.3 + shore * smoothstep(0.25, 0.7, foamTex + shore * 0.3), 0.0, 1.0);
          vec3 foamCol = skyColor(vec3(0.0, 1.0, 0.0)) * 0.5 + uSunColor * 0.25 * max(uSunDir.y, 0.1);
          col = mix(col, foamCol, foam * 0.85);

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

  setIslands(list) {
    const arr = this.uniforms.uIslands.value;
    list.slice(0, MAX_ISLANDS).forEach((c, i) => arr[i].set(c.x, c.z, c.shore ?? c.r));
  }

  update(dt, camPos) {
    this.time += dt;
    this.uniforms.uTime.value = this.time;
    const step = 900 / 240;
    this.mesh.position.x = Math.round(camPos.x / step) * step;
    this.mesh.position.z = Math.round(camPos.z / step) * step;
  }

  height(x, z) {
    let h = 0;
    const t = this.time;
    for (const w of this.waves) h += w.amp * Math.sin(w.k * (w.dx * x + w.dz * z) - w.omega * t + w.phase);
    return h;
  }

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

  surfaceVel(x, z) {
    let v = 0;
    const t = this.time;
    for (const w of this.waves) v += -w.amp * w.omega * Math.cos(w.k * (w.dx * x + w.dz * z) - w.omega * t + w.phase);
    return v;
  }
}

export function createSky(level, assets) {
  const geo = new THREE.SphereGeometry(1500, 48, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSky: { value: assets.sky },
      uSkyScale: { value: assets.skyScale },
      uHorizon: { value: assets.horizon.clone() },
      uSunDir: { value: new THREE.Vector3(...level.sun.dir).normalize() },
      uSunColor: { value: new THREE.Color(level.sun.color).multiplyScalar(level.sun.intensity) },
      uSunSize: { value: level.sun.disk ?? 1 },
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
      uniform vec3 uHorizon, uSunDir, uSunColor;
      uniform float uFlash, uSunSize;
      varying vec3 vDir;
      ${SKY_GLSL}
      void main() {
        vec3 d = normalize(vDir);
        vec3 col = skyColor(d);
        // Sonne/Mond: helle Scheibe fuer Bloom
        float s = max(dot(d, uSunDir), 0.0);
        col += uSunColor * smoothstep(0.99985 - 0.0002 * uSunSize, 0.99995 - 0.0001 * uSunSize, s) * 12.0 * uSunSize;
        col += uSunColor * pow(s, 400.0) * 0.6;
        col = mix(col, uHorizon, smoothstep(0.03, -0.02, d.y));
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
