import * as THREE from 'three';
import { LEVELS, RACER_COLORS } from './levels.js';
import { Ocean, createSky } from './ocean.js';
import { Track, buildWorld, createPowerupBoxes } from './world.js';
import { Jetski, TRICKS } from './jetski.js';
import { Particles, Rain, Shockwaves } from './effects.js';
import { Sound } from './audio.js';
import { loadTexture, loadModel, loadHDR, horizonColor } from './assets.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { Wakes } from './wake.js';

// Radiale Bewegungsunschaerfe + leichte Farbsaeume + Vignette, nur am Bildrand
const SpeedShader = {
  uniforms: { tDiffuse: { value: null }, uStrength: { value: 0 }, uAberr: { value: 0 }, uVig: { value: 0 }, uCenter: { value: new THREE.Vector2(0.5, 0.42) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uStrength, uAberr, uVig; uniform vec2 uCenter; varying vec2 vUv;
    void main() {
      vec2 d = vUv - uCenter;
      float m = smoothstep(0.16, 0.9, length(d * vec2(1.5, 1.0)));
      vec2 dir = d * uStrength * m;
      vec3 c = vec3(0.0);
      for (int i = 0; i < 6; i++) {
        vec2 o = dir * (float(i) / 5.0);
        c.r += texture2D(tDiffuse, vUv - o * (1.0 + uAberr * m)).r;
        c.g += texture2D(tDiffuse, vUv - o).g;
        c.b += texture2D(tDiffuse, vUv - o * (1.0 - uAberr * m)).b;
      }
      c /= 6.0;
      c *= 1.0 - uVig * m;
      gl_FragColor = vec4(c, 1.0);
    }`,
};
let speedPass = null;

const $ = (id) => document.getElementById(id);
const POWERUPS = {
  turbo: { icon: '🚀', name: 'TURBO' },
  schild: { icon: '🛡️', name: 'SCHILD' },
  welle: { icon: '🌊', name: 'SCHOCKWELLE' },
  sprung: { icon: '⤴️', name: 'MEGA-SPRUNG' },
};
const POS_POINTS = [2500, 1600, 1000, 500, 200];

// ---------- Speicherstand ----------
const save = (() => {
  let d = { unlocked: 1, best: {}, stars: {}, ctrl: 'buttons', gfx: 'high', sound: true };
  try { d = Object.assign(d, JSON.parse(localStorage.getItem('jetski-racer') || '{}')); } catch (e) { /* ignore */ }
  return d;
})();
const persist = () => { try { localStorage.setItem('jetski-racer', JSON.stringify(save)); } catch (e) { /* ignore */ } };

// ---------- Renderer ----------
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const pmrem = new THREE.PMREMGenerator(renderer);
let composer = null, renderPass = null, bloomPass = null;
function applyGfx() {
  const high = save.gfx === 'high';
  const ext = renderer.extensions;
  S.canPost = renderer.capabilities.isWebGL2 && (ext.has('EXT_color_buffer_half_float') || ext.has('EXT_color_buffer_float'));
  renderer.setPixelRatio(high ? Math.min(window.devicePixelRatio, 1.75) : Math.min(window.devicePixelRatio, 1));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = high;
  if (high && S.canPost) {
    if (!composer) {
      const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
      composer = new EffectComposer(renderer, rt);
      renderPass = new RenderPass(new THREE.Scene(), camera);
      bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.35, 2.2);
      composer.addPass(renderPass);
      composer.addPass(bloomPass);
      speedPass = new ShaderPass(SpeedShader);
      speedPass.enabled = false;
      composer.addPass(speedPass);
      composer.addPass(new OutputPass());
    }
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(window.innerWidth, window.innerHeight);
    bloomPass.resolution.set(window.innerWidth / 2, window.innerHeight / 2);
  }
  if (S.scene) S.scene.traverse((o) => { if (o.material && o.material.needsUpdate !== undefined) o.material.needsUpdate = true; });
}
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.3, 3000);
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  applyGfx();
});

const sound = new Sound();
sound.setMuted(!save.sound);

// ---------- Spielzustand ----------
const S = {
  mode: 'loading', // menu | countdown | race | paused | finished
  levelIndex: 0,
  level: null,
  scene: null,
  ocean: null,
  sky: null,
  track: null,
  world: null,
  boxes: [],
  racers: [],
  player: null,
  particles: null,
  rain: null,
  shock: null,
  time: 0,
  raceTime: 0,
  countdown: 0,
  finishOrder: [],
  camYaw: 0,
  camPos: new THREE.Vector3(),
  shake: 0,
  flash: 0,
  nextLightning: 5,
  menuAngle: 0,
  toastT: 0,
  resultTimer: -1,
  sunLight: null,
  hemi: null,
};
window.__game = S;
S.renderer = renderer;

// geteilte (gecachte) Ressourcen nicht freigeben
const keep = new Set();
function protect(obj) {
  if (!obj) return;
  if (obj.isTexture) { keep.add(obj); return; }
  obj.traverse((o) => {
    if (o.geometry) keep.add(o.geometry);
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    mats.forEach((m) => { keep.add(m); for (const k in m) if (m[k] && m[k].isTexture) keep.add(m[k]); });
  });
}
function disposeScene(scene) {
  scene.traverse((o) => {
    if (o.geometry && !keep.has(o.geometry)) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => {
        if (keep.has(m)) return;
        for (const k in m) if (m[k] && m[k].isTexture && !keep.has(m[k])) m[k].dispose();
        if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k].value; if (v && v.isTexture && !keep.has(v)) v.dispose(); }
        m.dispose();
      });
    }
  });
}

const MODELS = ['island_tree_01', 'island_tree_02', 'island_tree_03', 'mountainside', 'lateral_sea_marker', 'dutch_ship_medium'];
const envCache = {};
async function loadAssets(level) {
  const [sky, envHdr, waterNormal, foam, sand, grass, rock, ...models] = await Promise.all([
    loadTexture(`sky/${level.skyKey}.jpg`, { srgb: true, repeat: false }),
    loadHDR(`sky/${level.skyKey}_env.hdr`),
    loadTexture('tex/water_normal.png'),
    loadTexture('tex/foam.jpg'),
    loadTexture('tex/sand_diff.jpg', { srgb: true }),
    loadTexture('tex/grass_diff.jpg', { srgb: true }),
    loadTexture('tex/rock_diff.jpg', { srgb: true }),
    ...MODELS.map((m) => loadModel(m).catch(() => null)),
  ]);
  sky.generateMipmaps = false;
  sky.minFilter = THREE.LinearFilter;
  sky.wrapS = THREE.RepeatWrapping;
  if (!envCache[level.skyKey]) {
    envCache[level.skyKey] = pmrem.fromEquirectangular(envHdr).texture;
    keep.add(envCache[level.skyKey]);
  }
  [sky, waterNormal, foam, sand, grass, rock].forEach(protect);
  const m = {};
  MODELS.forEach((n, i) => { if (models[i]) { m[n] = models[i]; protect(models[i]); } });
  return { sky, skyScale: level.skyScale, horizon: horizonColor(sky, level.skyScale), env: envCache[level.skyKey], waterNormal, foam, sand, grass, rock, models: m };
}

async function loadLevel(i) {
  const level = LEVELS[i];
  $('loading').classList.remove('hidden');
  const assets = await loadAssets(level);
  if (S.scene) disposeScene(S.scene);
  S.levelIndex = i;
  S.level = level;
  S.assets = assets;
  const scene = new THREE.Scene();
  S.scene = scene;
  scene.fog = new THREE.FogExp2(assets.horizon, level.fog);
  scene.background = assets.horizon.clone();
  scene.environment = assets.env;
  scene.environmentIntensity = level.envIntensity ?? 1;
  renderer.toneMappingExposure = level.exposure ?? 1;
  if (renderPass) renderPass.scene = scene;

  S.sky = createSky(level, assets);
  scene.add(S.sky);
  S.ocean = new Ocean(level, assets);
  scene.add(S.ocean.mesh);

  // Blitz-Aufhellung (normal aus)
  const hemi = new THREE.HemisphereLight('#c8d4ff', '#203040', 0);
  scene.add(hemi);
  S.hemi = hemi;
  const sun = new THREE.DirectionalLight(level.sun.color, level.sun.intensity);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -70; sc.right = sc.top = 70; sc.near = 1; sc.far = 400;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);
  S.sunLight = sun;
  S.sunDir = new THREE.Vector3(...level.sun.dir).normalize();

  S.track = new Track(level);
  S.world = buildWorld(scene, level, S.track, assets);
  S.ocean.setIslands(S.world.colliders);
  S.boxes = createPowerupBoxes(scene, level, S.track);
  S.particles = new Particles(scene);
  S.particles.material.uniforms.uTint.value.set(level.spray || '#ffffff');
  S.rain = level.rain ? new Rain(scene) : null;
  S.shock = new Shockwaves(scene);

  // Fahrer
  S.racers = [];
  for (let k = 0; k < 5; k++) {
    const r = new Jetski(k, RACER_COLORS[k], k === 0);
    r.baseSkill = k > 0 ? level.bots.skill * (0.97 + 0.03 * ((k * 37) % 5) / 4) : 0.95;
    r.skill = r.baseSkill;
    scene.add(r.object, r.shadow);
    S.racers.push(r);
  }
  S.player = S.racers[0];
  S.wakes = new Wakes(scene, S.racers, level.spray || '#ffffff', level.wakeBright ?? 1);
  resetRace();
  $('loading').classList.add('hidden');
}

function resetRace() {
  const t = S.track;
  // Startaufstellung hinter der Linie, versetzt
  const order = [4, 3, 2, 1, 0];
  order.forEach((ri, slot) => {
    const r = S.racers[ri];
    const back = 8 + slot * 7;
    const idx = (t.N - Math.round(back / t.segLen)) % t.N;
    const p = t.points[idx].clone();
    const n = t.normal(idx);
    const side = (slot % 2 ? 1 : -1) * t.width * 0.2;
    p.addScaledVector(n, side);
    const tg = t.tangents[idx];
    r.place(p, Math.atan2(tg.z, tg.x));
    r.pos.y = S.ocean.height(p.x, p.z);
    r.trackIndex = idx;
    r.prevIndex = idx;
    r.lap = 0;
    r.halfway = false;
    r.finished = false;
    r.finishTime = 0;
    r.score = 0;
    r.trickPts = 0;
    r.boostMeter = 0.3;
    r.powerup = null;
    r.turbo = r.shield = r.wipeout = 0;
    r.events.length = 0;
    r.offTrack = 0;
    r.lane = (Math.random() - 0.5) * 0.5;
    r.aiItemDelay = 0;
  });
  S.boxes.forEach((b) => { b.active = true; b.mesh.visible = true; });
  if (S.wakes) S.wakes.clear();
  S.raceTime = 0;
  S.finishOrder = [];
  S.resultTimer = -1;
  const p = S.player;
  S.camYaw = p.yaw;
  S.camPos.copy(p.pos).add(new THREE.Vector3(-Math.cos(p.yaw) * 9, 4, -Math.sin(p.yaw) * 9));
}

// ---------- Eingabe ----------
const keys = {};
const touch = { left: false, right: false, boost: false, brake: false };
let tiltSteer = 0;
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (S.mode === 'race') {
    if (e.code === 'Digit1' || e.code === 'KeyJ') trick('flip');
    if (e.code === 'Digit2' || e.code === 'KeyK') trick('spin');
    if (e.code === 'Digit3' || e.code === 'KeyL') trick('roll');
    if (e.code === 'KeyE' || e.code === 'ShiftLeft') useItem(S.player);
  }
  if (e.code === 'Escape' || e.code === 'KeyP') togglePause();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
window.addEventListener('deviceorientation', (e) => {
  if (e.beta == null) return;
  // Querformat: beta = seitliche Neigung
  const angle = (screen.orientation && screen.orientation.angle) || window.orientation || 90;
  const v = angle === 270 || angle === -90 ? -e.beta : e.beta;
  tiltSteer = Math.max(-1, Math.min(1, v / 22));
});

function bindHold(id, prop) {
  const el = $(id);
  const on = (e) => { e.preventDefault(); touch[prop] = true; el.classList.add('on'); sound.init(); };
  const off = (e) => { e.preventDefault(); touch[prop] = false; el.classList.remove('on'); };
  el.addEventListener('touchstart', on, { passive: false });
  el.addEventListener('touchend', off, { passive: false });
  el.addEventListener('touchcancel', off, { passive: false });
  el.addEventListener('mousedown', on);
  el.addEventListener('mouseup', off);
  el.addEventListener('mouseleave', off);
}
function bindTap(id, fn) {
  const el = $(id);
  const h = (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add('on'); setTimeout(() => el.classList.remove('on'), 120); fn(); };
  el.addEventListener('touchstart', h, { passive: false });
  el.addEventListener('mousedown', h);
}
bindHold('bLeft', 'left');
bindHold('bRight', 'right');
bindHold('bBoost', 'boost');
bindHold('bBrake', 'brake');
bindTap('bFlip', () => trick('flip'));
bindTap('bSpin', () => trick('spin'));
bindTap('bRoll', () => trick('roll'));
bindTap('bItem', () => useItem(S.player));
bindTap('bPause', () => togglePause());

function playerInput() {
  let steer = 0;
  if (keys.ArrowLeft || keys.KeyA || touch.left) steer -= 1;
  if (keys.ArrowRight || keys.KeyD || touch.right) steer += 1;
  if (save.ctrl === 'tilt') steer = Math.abs(tiltSteer) > 0.06 ? tiltSteer : steer;
  const brake = keys.ArrowDown || keys.KeyS || touch.brake;
  return { steer, throttle: brake ? -1 : 1, boost: !!(keys.Space || keys.ArrowUp || keys.KeyW || touch.boost) };
}

function trick(type) {
  if (S.mode !== 'race') return;
  if (S.player.requestTrick(type)) sound.beep(740, 0.06, 'triangle', 0.12);
}

// ---------- Power-ups ----------
function useItem(r) {
  if (!r.powerup || r.wipeout > 0 || r.finished) return;
  const type = r.powerup;
  r.powerup = null;
  if (type === 'turbo') r.turbo = 3;
  if (type === 'schild') r.shield = 7;
  if (type === 'sprung') {
    if (!r.airborne) { r.vel.y = 13; r.pos.y += 0.6; r.airborne = true; }
  }
  if (type === 'welle') {
    S.shock.spawn(r.pos, '#5ac8fa');
    for (const o of S.racers) {
      if (o === r || o.finished) continue;
      if (o.pos.distanceTo(r.pos) < 28) {
        if (o.shield > 0) continue;
        o.crash();
        o.vel.y = Math.max(o.vel.y, 5);
        if (o.isPlayer) toast('Getroffen!', 'Schockwelle von ' + r.name);
      }
    }
  }
  if (r.isPlayer) {
    sound.beep(300, 0.35, 'sawtooth', 0.15, 600);
    toast(POWERUPS[type].name + '!');
  }
}

// ---------- KI ----------
const _v = new THREE.Vector3();
function aiInput(r) {
  const t = S.track;
  const speed = r.speed;
  const ahead = Math.round((12 + speed * 0.85) / t.segLen);
  const idx = (r.trackIndex + ahead) % t.N;
  const p = t.points[idx];
  const n = t.normal(idx);
  // Spurwahl: leicht pendeln, Rampen anpeilen
  let lane = r.lane + Math.sin(S.time * 0.25 + r.index * 1.9) * 0.18;
  for (const rp of S.world.ramps) {
    const d = Math.hypot(rp.x - r.pos.x, rp.z - r.pos.z);
    if (d < 90) lane *= 0.15;
  }
  _v.set(p.x + n.x * lane * t.width, 0, p.z + n.z * lane * t.width);
  const desired = Math.atan2(_v.z - r.pos.z, _v.x - r.pos.x);
  let diff = desired - r.yaw;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  const steer = Math.max(-1, Math.min(1, diff * 2.6));
  let throttle = Math.abs(diff) > 0.7 ? 0.55 : 1;
  // Gummiband: Abstand zum Spieler beeinflusst Leistung leicht
  const gap = (progressOf(S.player) - progressOf(r)) * t.segLen;
  r.skillAdj = Math.max(0.93, Math.min(1.07, 1 + gap * 0.0005));
  const boost = r.boostMeter > 0.45 && Math.abs(diff) < 0.2;
  // Items
  if (r.powerup) {
    r.aiItemDelay -= 1 / 60;
    if (r.aiItemDelay <= 0) {
      if (r.powerup === 'welle') {
        if (S.racers.some((o) => o !== r && o.pos.distanceTo(r.pos) < 18) && Math.random() < 0.02) useItem(r);
      } else if (r.powerup === 'sprung') {
        if (Math.abs(diff) < 0.1 && speed > 18) useItem(r);
      } else useItem(r);
    }
  }
  // Tricks
  if (r.airborne && !r.trick && r.wipeout <= 0) {
    const tl = r.timeToLand(S.ocean);
    const types = ['flip', 'spin', 'roll'];
    const pick = types[(r.index + Math.floor(S.time)) % 3];
    if (tl > TRICKS[pick].dur + 0.25 && Math.random() < 0.04 * r.skill) r.requestTrick(pick);
  }
  return { steer, throttle, boost };
}

function progressOf(r) {
  const N = S.track.N;
  let idx = r.trackIndex;
  if (!r.halfway && idx > N * 0.5 && r.lap === 0) idx -= N;
  return r.lap * N + idx;
}

// ---------- Hilfen ----------
let toastTimeout = 0;
function toast(text, sub = '') {
  $('toast').innerHTML = text + (sub ? '<small>' + sub + '</small>' : '');
  $('toast').style.opacity = 1;
  toastTimeout = 1.8;
}
function fmtTime(t) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
}

// ---------- Race-Update ----------
function updateRacers(dt) {
  const t = S.track;
  const racing = S.mode === 'race' || S.mode === 'menu' || S.mode === 'finished';
  for (const r of S.racers) {
    let input;
    if (S.mode === 'countdown') input = { steer: 0, throttle: 0, boost: false };
    else if (r.isPlayer && S.mode === 'race' && !r.finished && !S.autopilot) input = playerInput();
    else input = aiInput(r);
    r.skill = r.isPlayer && S.mode === 'race' && !r.finished ? 1 : r.baseSkill * (r.skillAdj || 1);
    // ausserhalb der Fahrrinne: starker Wasserwiderstand (kein Abkuerzen)
    const edge = t.width * 0.5 + 3;
    input.offCourse = Math.max(0, Math.min(1, ((r.trackDist ?? 0) - edge) / 6));
    r.update(dt, S.ocean, S.world.ramps, input);

    // Inseln
    for (const c of S.world.colliders) {
      const dx = r.pos.x - c.x, dz = r.pos.z - c.z;
      const d = Math.hypot(dx, dz);
      if (d < c.r) {
        const nx = dx / d, nz = dz / d;
        r.pos.x = c.x + nx * c.r;
        r.pos.z = c.z + nz * c.r;
        const vn = r.vel.x * nx + r.vel.z * nz;
        if (vn < 0) {
          r.vel.x -= 1.6 * vn * nx;
          r.vel.z -= 1.6 * vn * nz;
          r.vel.multiplyScalar(0.5);
          if (-vn > 14) { r.crash(); if (r.isPlayer) sound.crash(); }
        }
      }
    }
    // Fortschritt
    const near = t.nearest(r.pos.x, r.pos.z, r.trackIndex, 30);
    r.trackDist = near.dist;
    const prev = r.trackIndex;
    r.trackIndex = near.index;
    if (near.index > t.N * 0.4 && near.index < t.N * 0.6) r.halfway = true;
    if (prev > t.N * 0.8 && near.index < t.N * 0.2 && r.halfway) {
      r.lap++;
      r.halfway = false;
      if (r.lap >= S.level.laps && !r.finished && racing && S.mode !== 'menu') finishRacer(r);
      else if (r.isPlayer && S.mode === 'race') {
        toast(r.lap === S.level.laps - 1 ? 'LETZTE RUNDE!' : 'Runde ' + (r.lap + 1));
        sound.beep(880, 0.2, 'triangle', 0.2);
      }
    }
    // Abseits der Strecke -> zurücksetzen
    if (near.dist > t.width * 1.6) r.offTrack += dt; else r.offTrack = 0;
    if (r.offTrack > (r.isPlayer ? 4 : 2.5)) respawn(r);
    if (r.isPlayer) $('warn').classList.toggle('hidden', !(near.dist > t.width * 0.5 + 3 && S.mode === 'race'));
    // Kisten
    for (const b of S.boxes) {
      if (!b.active) continue;
      if (Math.abs(b.mesh.position.x - r.pos.x) < 2.6 && Math.abs(b.mesh.position.z - r.pos.z) < 2.6 && Math.abs(b.mesh.position.y - r.pos.y) < 3.5) {
        b.active = false;
        b.mesh.visible = false;
        b.timer = 5;
        if (!r.finished) r.score += 50;
        if (!r.powerup) {
          const opts = Object.keys(POWERUPS);
          // hinten liegende bekommen eher Turbo
          r.powerup = opts[Math.floor(Math.random() * opts.length)];
          r.aiItemDelay = 0.5 + Math.random() * 2;
        }
        if (r.isPlayer) { sound.pickup(); toast(POWERUPS[r.powerup].icon + ' ' + POWERUPS[r.powerup].name, 'aufgesammelt'); }
        for (let k = 0; k < 20; k++) S.particles.emit(b.mesh.position.x, b.mesh.position.y, b.mesh.position.z, (Math.random() - 0.5) * 10, Math.random() * 8, (Math.random() - 0.5) * 10, 0.8, 0.8);
      }
    }
    // Ereignisse
    for (const e of r.events) {
      if (e.type === 'trick') {
        r.trickPts = (r.trickPts || 0) + e.pts;
        if (r.isPlayer) { toast(e.names.join(' + '), (e.combo > 1 ? e.combo + 'x KOMBO  ' : '') + '+' + e.pts); sound.trick(); }
      } else if (e.type === 'air' && r.isPlayer) {
        r.trickPts = (r.trickPts || 0) + e.pts;
        toast('Big Air', '+' + e.pts);
      } else if (e.type === 'crash') {
        if (r.isPlayer) { toast('Sturz!', 'Trick nicht beendet'); sound.crash(); S.shake = 0.6; }
        splash(r, 1.2);
      } else if (e.type === 'splash') {
        splash(r, e.strength);
        if (r.isPlayer) { sound.splash(e.strength); S.shake = Math.max(S.shake, e.strength * 0.4); }
      }
    }
    r.events.length = 0;
    emitSpray(r, dt);
  }
  // Kollisionen zwischen Fahrern
  for (let i = 0; i < S.racers.length; i++) {
    for (let j = i + 1; j < S.racers.length; j++) {
      const a = S.racers[i], b = S.racers[j];
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, dy = b.pos.y - a.pos.y;
      const d = Math.hypot(dx, dz);
      if (d < 2.6 && Math.abs(dy) < 1.5 && d > 0.001) {
        const nx = dx / d, nz = dz / d;
        const push = (2.6 - d) / 2;
        a.pos.x -= nx * push; a.pos.z -= nz * push;
        b.pos.x += nx * push; b.pos.z += nz * push;
        const rel = (b.vel.x - a.vel.x) * nx + (b.vel.z - a.vel.z) * nz;
        if (rel < 0) {
          const imp = -rel * 0.8;
          a.vel.x -= nx * imp * 0.5; a.vel.z -= nz * imp * 0.5;
          b.vel.x += nx * imp * 0.5; b.vel.z += nz * imp * 0.5;
        }
        if (a.shield > 0 && b.shield <= 0) b.crash();
        if (b.shield > 0 && a.shield <= 0) a.crash();
      }
    }
  }
}

function respawn(r) {
  const t = S.track;
  const p = t.points[r.trackIndex];
  const tg = t.tangents[r.trackIndex];
  r.place(new THREE.Vector3(p.x, S.ocean.height(p.x, p.z) + 0.5, p.z), Math.atan2(tg.z, tg.x));
  r.offTrack = 0;
  r.wipeout = 0.8;
  if (r.isPlayer) toast('Zurückgesetzt');
}

function finishRacer(r) {
  r.finished = true;
  r.finishTime = S.raceTime;
  S.finishOrder.push(r);
  const place = S.finishOrder.length;
  r.score += POS_POINTS[place - 1] || 0;
  if (r.isPlayer) {
    toast(place === 1 ? 'SIEG!' : place + '. Platz', 'Ziel erreicht');
    sound.beep(523, 0.15, 'square', 0.2);
    setTimeout(() => sound.beep(659, 0.15, 'square', 0.2), 150);
    setTimeout(() => sound.beep(784, 0.4, 'square', 0.2), 300);
    S.mode = 'finished';
    S.resultTimer = 3;
    $('controls').classList.add('hidden');
  }
}

const _f = new THREE.Vector3();
function emitSpray(r, dt) {
  if (r.airborne || r.onRamp) return;
  const sp = r.speed;
  if (sp < 3) return;
  const dist = r.pos.distanceTo(camera.position);
  if (dist > 160) return;
  _f.set(Math.cos(r.yaw), 0, Math.sin(r.yaw));
  const rate = Math.min(1, sp / 30) * (dist > 60 ? 0.4 : 1);
  const n = Math.floor(rate * (r.isPlayer ? 6 : 4) + Math.random());
  for (let k = 0; k < n; k++) {
    // Heckfontaene (Jet-Strahl)
    S.particles.emit(r.pos.x - _f.x * 1.8 + (Math.random() - 0.5) * 0.4, r.pos.y + 0.1, r.pos.z - _f.z * 1.8 + (Math.random() - 0.5) * 0.4,
      -_f.x * sp * 0.25 + (Math.random() - 0.5) * 1.5, 2.5 + sp * 0.15 + Math.random() * 1.5, -_f.z * sp * 0.25 + (Math.random() - 0.5) * 1.5, 0.6, 0.3 + Math.random() * 0.25, 0, 0.9);
  }
  // Bugspritzer seitlich
  if (Math.random() < rate) {
    for (const s of [-1, 1]) {
      S.particles.emit(r.pos.x + _f.x * 1.2 - _f.z * s * 0.6, r.pos.y + 0.1, r.pos.z + _f.z * 1.2 + _f.x * s * 0.6,
        -_f.z * s * 4 + r.vel.x * 0.5, 2 + Math.random() * 1.5, _f.x * s * 4 + r.vel.z * 0.5, 0.5, 0.35, 0, 0.8);
    }
  }
  // Kielwasser (Schaum)
  if (Math.random() < rate * 0.3 * 60 * dt) {
    S.particles.emit(r.pos.x - _f.x * 1.6, 0, r.pos.z - _f.z * 1.6, -_f.z * (Math.random() - 0.5) * 2, 0, _f.x * (Math.random() - 0.5) * 2, 3, 0.8, 1, 0.9);
  }
}

function splash(r, s) {
  const n = Math.floor(10 + s * 30);
  for (let k = 0; k < n; k++) {
    const a = Math.random() * Math.PI * 2, v = 2 + Math.random() * 6 * s;
    S.particles.emit(r.pos.x, r.pos.y, r.pos.z, Math.cos(a) * v, 3 + Math.random() * 7 * s, Math.sin(a) * v, 1.0, 0.6 + Math.random() * 0.6, 0, 1.2);
  }
}

// ---------- Kamera ----------
const _look = new THREE.Vector3();
const _desired = new THREE.Vector3();
function updateCamera(dt) {
  if (S.mode === 'menu') {
    // Vorschau-Kamera folgt einem Fahrer im Orbit
    const r = S.racers[S.menuFollow ?? 1];
    S.menuAngle += dt * 0.18;
    const a = r.yaw + Math.PI * 0.75 + Math.sin(S.menuAngle) * 0.9;
    _desired.set(r.pos.x + Math.cos(a) * 13, r.pos.y + 4.5 + Math.sin(S.menuAngle * 0.7) * 1.5, r.pos.z + Math.sin(a) * 13);
    camera.position.lerp(_desired, Math.min(1, dt * 2));
    camera.lookAt(r.pos.x, r.pos.y + 1, r.pos.z);
    camera.fov = 55;
    camera.updateProjectionMatrix();
    return;
  }
  const p = S.player;
  let dy = p.yaw - S.camYaw;
  dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  S.camYaw += dy * Math.min(1, dt * (p.airborne ? 2 : 4.5));
  const sp = p.speed;
  const boost = p.boosting || p.turbo > 0;
  if (boost && !S.wasBoost) { S.kick = 1; S.shake = Math.max(S.shake, 0.1); }
  S.wasBoost = boost;
  S.kick = Math.max(0, (S.kick || 0) - dt * 2.2);
  const back = 7.5 + sp * 0.07 + (boost ? 1.4 : 0);
  const wh = S.ocean.height(p.pos.x, p.pos.z);
  const baseY = Math.max(p.pos.y, wh) + 2.8 + sp * 0.015;
  _desired.set(p.pos.x - Math.cos(S.camYaw) * back, baseY, p.pos.z - Math.sin(S.camYaw) * back);
  // nicht unter Wasser
  _desired.y = Math.max(_desired.y, S.ocean.height(_desired.x, _desired.z) + 1.2);
  S.camPos.lerp(_desired, Math.min(1, dt * 6));
  camera.position.copy(S.camPos);
  if (S.shake > 0) {
    camera.position.x += (Math.random() - 0.5) * S.shake;
    camera.position.y += (Math.random() - 0.5) * S.shake;
    S.shake = Math.max(0, S.shake - dt * 1.5);
  }
  // feines Vibrieren, wird mit dem Tempo staerker
  const sk = Math.min(1, sp / 35) * (S.fxK > 0.4 ? 1.4 : 1);
  camera.position.y += Math.sin(S.time * 41) * 0.012 * sk + Math.sin(S.time * 23.7) * 0.01 * sk;
  camera.position.x += Math.sin(S.time * 31.3) * 0.008 * sk;
  _look.set(p.pos.x + Math.cos(S.camYaw) * 6, p.pos.y + 1.2, p.pos.z + Math.sin(S.camYaw) * 6);
  camera.lookAt(_look);
  // Kurvenlage: Kamera neigt sich in die Kurve
  const rollT = -p.steer * 0.055 * Math.min(1, sp / 25);
  S.camRoll = (S.camRoll || 0) + (rollT - (S.camRoll || 0)) * Math.min(1, dt * 4);
  camera.rotateZ(S.camRoll);
  const fov = 60 + Math.min(16, sp * 0.34) + (boost ? 7 : 0) + S.kick * 11;
  camera.fov += (fov - camera.fov) * Math.min(1, dt * 3);
  camera.updateProjectionMatrix();
}

// ---------- Geschwindigkeits-Effekte ----------
const fxCanvas = $('speedfx');
const fxCtx = fxCanvas.getContext('2d');
function sizeFx() { fxCanvas.width = Math.max(2, Math.round(window.innerWidth / 2)); fxCanvas.height = Math.max(2, Math.round(window.innerHeight / 2)); }
sizeFx();
window.addEventListener('resize', sizeFx);
const mkStreak = (init) => ({ a: Math.random() * Math.PI * 2, r: init ? Math.random() : 0.15 + Math.random() * 0.15, len: 0.1 + Math.random() * 0.2, spd: 0.8 + Math.random() * 1.1, w: 0.7 + Math.random() * 1.7, al: 0.4 + Math.random() * 0.6 });
const streaks = Array.from({ length: 48 }, () => mkStreak(true));
function updateSpeedFx(dt) {
  const p = S.player;
  const racing = S.mode === 'race' || S.mode === 'finished';
  const boost = p.boosting || p.turbo > 0;
  if (S.noFx) S.fxK = 0;
  const target = S.noFx ? 0 : racing && !p.airborne ? Math.min(1, Math.max(0, (p.speed - 15) / 22) * 0.85 + (boost ? 0.45 : 0)) : racing ? S.fxK * 0.97 : 0;
  S.fxK = (S.fxK || 0) + (target - (S.fxK || 0)) * Math.min(1, dt * 3);
  const k = S.fxK;
  if (speedPass) {
    speedPass.enabled = k > 0.02;
    speedPass.uniforms.uStrength.value = k * 0.16;
    speedPass.uniforms.uAberr.value = k * 0.05 + S.kick * 0.04;
    speedPass.uniforms.uVig.value = k * 0.28;
  }
  const W = fxCanvas.width, H = fxCanvas.height;
  fxCtx.clearRect(0, 0, W, H);
  if (k < 0.04) return;
  const cx = W * 0.5, cy = H * 0.44, R = Math.hypot(W, H) * 0.5;
  fxCtx.lineCap = 'round';
  for (const s of streaks) {
    s.r += dt * s.spd * (0.5 + k * 1.7);
    if (s.r > 1.1) Object.assign(s, mkStreak(false));
    const fade = Math.min(1, Math.max(0, (s.r - 0.28) / 0.3));
    if (fade <= 0) continue;
    const r0 = s.r * R, r1 = (s.r + s.len * (0.4 + k)) * R;
    fxCtx.strokeStyle = 'rgba(255,255,255,' + (k * 0.4 * s.al * fade).toFixed(3) + ')';
    fxCtx.lineWidth = s.w * (W / 800);
    fxCtx.beginPath();
    fxCtx.moveTo(cx + Math.cos(s.a) * r0, cy + Math.sin(s.a) * r0 * 0.85);
    fxCtx.lineTo(cx + Math.cos(s.a) * r1, cy + Math.sin(s.a) * r1 * 0.85);
    fxCtx.stroke();
  }
}

// ---------- HUD ----------
const mm = $('minimap');
const mctx = mm.getContext('2d');
let mmBounds = null;
function computeMinimap() {
  const pts = S.track.points;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of pts) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
  const size = Math.max(maxX - minX, maxZ - minZ);
  mmBounds = { minX, minZ, size, ox: (size - (maxX - minX)) / 2, oz: (size - (maxZ - minZ)) / 2 };
}
function mmXY(x, z) {
  const b = mmBounds;
  return [24 + ((x - b.minX + b.ox) / b.size) * 252, 24 + ((z - b.minZ + b.oz) / b.size) * 252];
}
function drawMinimap() {
  mctx.clearRect(0, 0, 300, 300);
  mctx.lineWidth = 14;
  mctx.strokeStyle = 'rgba(255,255,255,0.25)';
  mctx.lineJoin = 'round';
  mctx.beginPath();
  S.track.points.forEach((p, i) => { const [x, y] = mmXY(p.x, p.z); i ? mctx.lineTo(x, y) : mctx.moveTo(x, y); });
  mctx.closePath();
  mctx.stroke();
  const [sx, sy] = mmXY(S.track.points[0].x, S.track.points[0].z);
  mctx.fillStyle = '#fff';
  mctx.fillRect(sx - 8, sy - 8, 16, 16);
  for (const r of [...S.racers].reverse()) {
    const [x, y] = mmXY(r.pos.x, r.pos.z);
    mctx.fillStyle = r.colors.hull;
    mctx.beginPath();
    mctx.arc(x, y, r.isPlayer ? 13 : 9, 0, Math.PI * 2);
    mctx.fill();
    if (r.isPlayer) { mctx.lineWidth = 4; mctx.strokeStyle = '#fff'; mctx.stroke(); }
  }
}
function standings() {
  return [...S.racers].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return progressOf(b) - progressOf(a);
  });
}
let hudT = 0;
function updateHud(dt) {
  const p = S.player;
  $('spd').textContent = Math.round(p.speed * 3.6);
  $('boostBar').style.width = Math.round(p.boostMeter * 100) + '%';
  $('hScore').innerHTML = p.score.toLocaleString('de-DE') + ' <small>PUNKTE</small>';
  $('hItem').textContent = p.powerup ? POWERUPS[p.powerup].icon : '';
  $('bItem').classList.toggle('ready', !!p.powerup);
  const air = p.airborne && p.wipeout <= 0;
  ['bFlip', 'bSpin', 'bRoll'].forEach((id) => $(id).classList.toggle('ready', air));
  $('bBoost').classList.toggle('ready', p.boostMeter > 0.2);
  hudT -= dt;
  if (hudT <= 0) {
    hudT = 0.15;
    const st = standings();
    $('hPos').innerHTML = st.indexOf(p) + 1 + '<small>/' + st.length + '</small>';
    $('hLap').textContent = 'Runde ' + Math.min(S.level.laps, p.lap + 1) + '/' + S.level.laps;
    $('hTime').textContent = fmtTime(S.raceTime);
    drawMinimap();
  }
  if (toastTimeout > 0) {
    toastTimeout -= dt;
    if (toastTimeout <= 0) $('toast').style.opacity = 0;
  }
}

// ---------- Menü ----------
function buildMenu() {
  const wrap = $('levels');
  wrap.innerHTML = '';
  LEVELS.forEach((lv, i) => {
    const locked = i >= save.unlocked;
    const stars = save.stars[lv.id] || 0;
    const best = save.best[lv.id];
    const c = document.createElement('div');
    c.className = 'card' + (i === S.levelIndex ? ' sel' : '');
    c.innerHTML = `
      <div class="thumb" style="background-image:url(thumbs/${lv.id}.jpg), linear-gradient(180deg, ${lv.sky.zenith}, ${lv.sky.horizon} 55%, ${lv.water.shallow} 56%, ${lv.water.deep})"></div>
      <div class="info"><h3>${i + 1}. ${lv.name}</h3><p>${lv.desc}</p>
      <div class="meta"><span class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</span><span>${best ? 'Best: ' + best.toLocaleString('de-DE') : 'Schwierigkeit ' + '●'.repeat(lv.difficulty)}</span></div></div>
      ${locked ? '<div class="lock"><b>🔒</b>Platz 1–3 im vorherigen Level</div>' : ''}`;
    c.addEventListener('click', () => {
      if (locked) return;
      sound.init();
      if (S.levelIndex !== i) { S.levelIndex = i; buildMenu(); loadLevel(i).then(() => { computeMinimap(); resetRace(); }); return; }
      buildMenu();
    });
    wrap.appendChild(c);
  });
  $('tCtrl').textContent = 'Steuerung: ' + (save.ctrl === 'tilt' ? 'Neigen' : 'Tasten');
  $('tGfx').textContent = 'Grafik: ' + (save.gfx === 'high' ? 'Hoch' : 'Schnell');
  $('tSnd').textContent = 'Ton: ' + (save.sound ? 'An' : 'Aus');
  document.body.classList.toggle('tilt', save.ctrl === 'tilt');
}
$('tCtrl').onclick = () => { save.ctrl = save.ctrl === 'tilt' ? 'buttons' : 'tilt'; persist(); buildMenu(); };
$('tGfx').onclick = () => { save.gfx = save.gfx === 'high' ? 'fast' : 'high'; persist(); applyGfx(); buildMenu(); };
$('tSnd').onclick = () => { save.sound = !save.sound; sound.init(); sound.setMuted(!save.sound); persist(); buildMenu(); };

function showMenu() {
  S.mode = 'menu';
  sound.stopEngine();
  sound.wind(0);
  $('menu').classList.remove('hidden');
  $('hud').classList.add('hidden');
  $('controls').classList.add('hidden');
  $('results').classList.add('hidden');
  $('pause').classList.add('hidden');
  resetRace();
  buildMenu();
}

function startRace() {
  sound.init();
  if (window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission && save.ctrl === 'tilt') DeviceOrientationEvent.requestPermission().catch(() => {});
  resetRace();
  computeMinimap();
  S.mode = 'countdown';
  S.countdown = 3.99;
  S.lastCount = 4;
  $('menu').classList.add('hidden');
  $('results').classList.add('hidden');
  $('pause').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('controls').classList.remove('hidden');
  $('toast').style.opacity = 0;
}
$('startBtn').onclick = startRace;

function togglePause() {
  if (S.mode === 'race' || S.mode === 'countdown') {
    S.pausedFrom = S.mode;
    S.mode = 'paused';
    sound.stopEngine();
    $('pause').classList.remove('hidden');
  } else if (S.mode === 'paused') {
    S.mode = S.pausedFrom;
    $('pause').classList.add('hidden');
  }
}
$('resumeBtn').onclick = togglePause;
$('restartBtn').onclick = startRace;
$('quitBtn').onclick = showMenu;
window.onAppPause = () => { if (S.mode === 'race' || S.mode === 'countdown') togglePause(); };
window.onBackButton = () => {
  if (S.mode === 'menu') return false;
  if (S.mode === 'paused' || S.mode === 'finished' || $('results').offsetParent) showMenu();
  else togglePause();
  return true;
};

function showResults() {
  // nicht angekommene Fahrer nach Fortschritt einsortieren
  const st = standings();
  st.forEach((r) => {
    if (!r.finished) {
      const remaining = (S.level.laps * S.track.N - progressOf(r)) * S.track.segLen;
      r.finishTime = S.raceTime + remaining / Math.max(15, r.speed || 20);
      r.finished = true;
      S.finishOrder.push(r);
      r.score += POS_POINTS[S.finishOrder.length - 1] || 0;
    }
  });
  const order = S.finishOrder;
  const p = S.player;
  const place = order.indexOf(p) + 1;
  const lv = S.level;
  const stars = place === 1 ? 3 : place === 2 ? 2 : place === 3 ? 1 : 0;
  save.stars[lv.id] = Math.max(save.stars[lv.id] || 0, stars);
  save.best[lv.id] = Math.max(save.best[lv.id] || 0, p.score);
  if (place <= 3) save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length, S.levelIndex + 2));
  persist();
  $('resTitle').textContent = place === 1 ? '🏆 Sieg!' : place + '. Platz';
  $('resTable').innerHTML = order.map((r, i) => `<tr class="${r.isPlayer ? 'me' : ''}"><td>${i + 1}.</td><td><span class="dot" style="background:${r.colors.hull}"></span>${r.name}</td><td>${fmtTime(r.finishTime)}</td><td style="text-align:right">${r.score.toLocaleString('de-DE')} P</td></tr>`).join('');
  $('resBreak').innerHTML = `<div><b>${(POS_POINTS[place - 1] || 0).toLocaleString('de-DE')}</b>Platzierung</div><div><b>${(p.trickPts || 0).toLocaleString('de-DE')}</b>Tricks</div><div><b>${p.score.toLocaleString('de-DE')}</b>Gesamt</div><div><b class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</b>Sterne</div>`;
  const hasNext = S.levelIndex + 1 < LEVELS.length && S.levelIndex + 1 < save.unlocked;
  $('nextBtn').classList.toggle('hidden', !hasNext);
  $('results').classList.remove('hidden');
  $('hud').classList.add('hidden');
  sound.stopEngine();
}
$('againBtn').onclick = startRace;
$('menuBtn').onclick = showMenu;
$('nextBtn').onclick = async () => { $('results').classList.add('hidden'); await loadLevel(S.levelIndex + 1); computeMinimap(); startRace(); };

// ---------- Hauptschleife ----------
const clock = new THREE.Clock();
let acc = 0;
const STEP = 1 / 60;
function frame() {
  requestAnimationFrame(frame);
  const rawDt = clock.getDelta();
  let dt = Math.min(0.1, rawDt);
  if (S.mode === 'race' && save.gfx === 'high' && !save.autoGfx && !window.__noAutoGfx) {
    S.perfT = (S.perfT || 0) + rawDt;
    S.perfN = (S.perfN || 0) + 1;
    if (S.perfT > 5) {
      if (S.perfT / S.perfN > 0.042) {
        save.gfx = 'fast';
        save.autoGfx = true;
        persist();
        applyGfx();
        toast('Grafik: Schnell', 'automatisch für flüssiges Spiel');
      }
      S.perfT = S.perfN = 0;
      save.autoGfx = true;
      persist();
    }
  }
  if (S.mode === 'loading' || !S.scene) return;
  const paused = S.mode === 'paused';
  if (!paused) {
    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < 5) {
      step(STEP);
      acc -= STEP;
      steps++;
    }
    if (steps === 5) acc = 0;
    stepVisual(dt);
  }
  if (composer && save.gfx === 'high' && S.canPost) composer.render();
  else renderer.render(S.scene, camera);
}

function step(dt) {
  S.time += dt;
  S.ocean.update(dt, camera.position);
  if (S.mode === 'countdown') {
    S.countdown -= dt;
    const c = Math.ceil(S.countdown);
    if (c !== S.lastCount) {
      S.lastCount = c;
      $('countdown').textContent = c > 0 ? c : 'LOS!';
      sound.count(c <= 0);
    }
    if (S.countdown <= 0) {
      S.mode = 'race';
      // Start-Boost für alle
      setTimeout(() => { if (S.mode === 'race') $('countdown').textContent = ''; }, 700);
    }
  }
  if (S.mode === 'race' || S.mode === 'finished') S.raceTime += dt;
  updateRacers(dt);
  if (S.mode === 'finished' && S.resultTimer > 0) {
    S.resultTimer -= dt;
    // alle Bots fertig oder Zeit abgelaufen
    if (S.resultTimer <= 0) showResults();
  }
  for (const b of S.boxes) {
    if (!b.active) {
      b.timer -= dt;
      if (b.timer <= 0) { b.active = true; b.mesh.visible = true; }
    }
  }
  S.particles.update(dt, S.ocean);
  S.shock.update(dt);
  S.wakes.update(dt, S.ocean, S.time);
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3(1, 1, 1);
const _p = new THREE.Vector3();
function stepVisual(dt) {
  for (const r of S.racers) r.syncVisual(S.ocean, S.time);
  updateCamera(dt);
  updateSpeedFx(dt);
  S.sky.position.copy(camera.position);
  // Bojen schaukeln
  S.world.buoys.forEach((b, i) => {
    const h = S.ocean.height(b.x, b.z);
    _q.setFromEuler(new THREE.Euler(Math.sin(S.time * 1.3 + i) * 0.12, 0, Math.cos(S.time * 1.1 + i) * 0.12));
    _p.set(b.x, h - 0.15, b.z);
    _m.compose(_p, _q, _s);
    b.mesh.setMatrixAt(b.i, _m);
  });
  S.world.buoyMeshes.forEach((m) => (m.instanceMatrix.needsUpdate = true));
  for (const mk of S.world.markers) {
    mk.obj.position.set(mk.x, S.ocean.height(mk.x, mk.z) - 1.2, mk.z);
    mk.obj.rotation.set(Math.sin(S.time * 0.9 + mk.x) * 0.08, mk.x, Math.cos(S.time * 0.7 + mk.z) * 0.08);
  }
  for (const sh of S.world.ships) {
    sh.obj.position.y = S.ocean.height(sh.x, sh.z) * 0.6 - 0.6;
    sh.obj.rotation.set(Math.sin(S.time * 0.5 + sh.x) * 0.03, sh.rot, Math.cos(S.time * 0.4) * 0.04);
  }
  // Schatten-Kamera folgt dem Geschehen
  const focus = S.mode === 'menu' ? S.racers[S.menuFollow ?? 1].pos : S.player.pos;
  S.sunLight.target.position.copy(focus);
  S.sunLight.position.copy(focus).addScaledVector(S.sunDir, 200);
  for (const b of S.boxes) {
    if (!b.active) continue;
    b.mesh.rotation.y += dt * 1.6;
    b.mesh.rotation.x = Math.sin(S.time * 2 + b.base.x) * 0.3;
    b.mesh.position.y = S.ocean.height(b.base.x, b.base.z) + 1.8 + Math.sin(S.time * 3 + b.base.z) * 0.3;
  }
  if (S.world.lighthouse) {
    const beam = S.world.lighthouse.getObjectByName('beam');
    beam.rotation.y = S.time * 0.8;
  }
  if (S.rain) S.rain.update(dt, camera.position);
  if (S.level.lightning) {
    S.nextLightning -= dt;
    if (S.nextLightning <= 0) {
      S.nextLightning = 6 + Math.random() * 9;
      S.flash = 1;
      if (S.mode !== 'menu') setTimeout(() => sound.thunder(), 400 + Math.random() * 900);
    }
    S.flash = Math.max(0, S.flash - dt * 2.5);
    const f = S.flash * (0.6 + 0.4 * Math.sin(S.time * 60));
    S.sky.material.uniforms.uFlash.value = f;
    S.hemi.intensity = f * 3;
  }
  if (S.mode === 'race' || S.mode === 'countdown' || S.mode === 'finished') {
    updateHud(dt);
    const p = S.player;
    sound.engine(p.speed, Math.max(0, p.throttle), p.airborne, p.boosting || p.turbo > 0);
    sound.wind((S.level.rain ? 0.08 : 0.0) + Math.min(0.22, p.speed * 0.0065));
  }
}

// ---------- Start ----------
async function boot() {
  applyGfx();
  try {
    await loadLevel(0);
  } catch (e) {
    $('loading').textContent = 'Fehler beim Laden: ' + (e && e.message ? e.message : e);
    return;
  }
  computeMinimap();
  showMenu();
  clock.getDelta();
  frame();
}
// Test-/Vorschau-Schnittstelle
window.__api = { camera, simulate: (sec) => { for (let i = 0; i < sec * 60; i++) step(STEP); stepVisual(STEP); }, unlockAll: () => { save.unlocked = LEVELS.length; buildMenu(); }, loadLevel: async (i) => { await loadLevel(i); computeMinimap(); buildMenu(); }, startRace, showMenu, trick, useItem, LEVELS };
boot();
