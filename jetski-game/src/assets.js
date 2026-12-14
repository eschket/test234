import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

// Laedt und cached Texturen, HDR-Umgebungen und 3D-Modelle (Poly Haven, CC0)
const texLoader = new THREE.TextureLoader();
const gltfLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const hdrLoader = new HDRLoader();
const cache = new Map();

function once(key, fn) {
  if (!cache.has(key)) cache.set(key, fn());
  return cache.get(key);
}

export function loadTexture(url, { srgb = false, repeat = true } = {}) {
  return once('t:' + url, () => new Promise((res, rej) => texLoader.load(url, (t) => {
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    res(t);
  }, undefined, rej)));
}

export function loadModel(name) {
  return once('m:' + name, () => new Promise((res, rej) => gltfLoader.load(`models/${name}.glb`, (g) => {
    g.scene.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        const m = o.material;
        if (m && m.alphaTest === 0 && m.transparent) { m.alphaTest = 0.5; m.transparent = false; }
      }
    });
    res(g.scene);
  }, undefined, rej)));
}

export function loadHDR(url) {
  return once('h:' + url, () => new Promise((res, rej) => hdrLoader.load(url, (t) => {
    t.mapping = THREE.EquirectangularReflectionMapping;
    res(t);
  }, undefined, rej)));
}

// Horizontfarbe aus dem Himmelsbild (fuer Nebel und Meer am Horizont)
export function horizonColor(tex, scale) {
  const img = tex.image;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 16;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, 64, 16);
  const d = ctx.getImageData(0, 13, 64, 3).data;
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
  const n = d.length / 4;
  const col = new THREE.Color().setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace);
  col.multiplyScalar(scale);
  return col;
}

// Ein glTF-Modell viele Male als InstancedMesh zeichnen
export function instanceModel(model, transforms, opts = {}) {
  const group = new THREE.Group();
  if (!transforms.length) return group;
  model.updateMatrixWorld(true);
  const m = new THREE.Matrix4();
  model.traverse((o) => {
    if (!o.isMesh) return;
    const im = new THREE.InstancedMesh(o.geometry, o.material, transforms.length);
    transforms.forEach((t, i) => {
      m.multiplyMatrices(t, o.matrixWorld);
      im.setMatrixAt(i, m);
    });
    im.castShadow = opts.castShadow ?? true;
    im.receiveShadow = opts.receiveShadow ?? true;
    im.computeBoundingSphere();
    group.add(im);
  });
  return group;
}

export function modelSize(model) {
  return new THREE.Box3().setFromObject(model);
}
