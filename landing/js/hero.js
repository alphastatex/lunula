// LUNULA — hero: процедурная 3D-типса (Three.js, self-host).
// Без модели/Blender: форма строится кодом, дизайны — canvas-текстуры.
// Смена дизайна происходит на «ребре» оборота, поэтому переход незаметен.

import * as THREE from "../vendor/three.module.js";

const DESIGN_NAMES = [
  "Лиловый френч",
  "Тонкий френч",
  "V-френч",
  "Кэт-ай",
  "Синий цветок",
  "Лиловый глянец",
];

const LENGTH = 3.8;
const HALF_WIDTH = 0.66;
const DOME = 0.36;

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

const WIDTH_KEYS = [
  [0, 0.78],
  [0.1, 0.86],
  [0.32, 0.92],
  [0.6, 0.96],
  [0.82, 0.98],
  [0.94, 0.96],
  [1, 0.9],
];

function widthAt(u) {
  const n = WIDTH_KEYS.length;
  let i = 0;
  while (i < n - 2 && u > WIDTH_KEYS[i + 1][0]) i += 1;

  const p0 = WIDTH_KEYS[Math.max(0, i - 1)][1];
  const p1 = WIDTH_KEYS[i][1];
  const p2 = WIDTH_KEYS[Math.min(n - 1, i + 1)][1];
  const p3 = WIDTH_KEYS[Math.min(n - 1, i + 2)][1];

  const u0 = WIDTH_KEYS[i][0];
  const u1 = WIDTH_KEYS[Math.min(n - 1, i + 1)][0];
  const t = u1 > u0 ? Math.min(1, Math.max(0, (u - u0) / (u1 - u0))) : 0;
  const t2 = t * t;
  const t3 = t2 * t;

  // Catmull-Rom: гладкий контур без «ступенек» на стыках.
  const value =
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  return Math.max(0.03, value);
}

function thicknessAt(u, v) {
  const base = 0.24 * (0.6 + 0.4 * Math.sin(Math.PI * Math.min(1, u * 1.05)));
  const edge = smoothstep(0, 0.08, 1 - Math.abs(v));
  // Свободный край и кутикула остаются толстыми: не «бумажные» торцы.
  const tip = 1 - 0.25 * smoothstep(0.92, 1, u);
  const cuticle = 0.7 + 0.3 * smoothstep(0, 0.08, u);
  return base * edge * tip * cuticle;
}

function surfacePoint(u, v, out = {}) {
  const half = HALF_WIDTH * widthAt(u);
  const x = half * v;
  // Линия кутикулы мягко поднимается к краям (как у настоящего ногтя).
  const cuticleLift = 0.1 * (1 - smoothstep(0, 0.2, u)) * v * v;
  const y = (u - 0.5) * LENGTH + cuticleLift;
  // C-изгиб поперёк + мягкий подъём к свободному краю.
  const cCurve = DOME * (1 - v * v) * (0.7 + 0.3 * Math.sin(Math.PI * u));
  const alongCurve = 0.14 * Math.sin(Math.PI * u) - 0.05 + 0.12 * u * u * u;
  const zTop = cCurve + alongCurve;
  out.x = x;
  out.y = y;
  out.z = zTop;
  out.zBottom = zTop - thicknessAt(u, v);
  return out;
}

function buildNailGeometry() {
  const nu = 120;
  const nv = 64;
  const positions = [];
  const uvs = [];
  const indicesTop = [];
  const indicesOther = [];

  const topIndex = [];
  const bottomIndex = [];

  const at = (i, j) => i * nv + j;

  for (let i = 0; i < nu; i += 1) {
    const u = i / (nu - 1);
    for (let j = 0; j < nv; j += 1) {
      const v = -1 + (2 * j) / (nv - 1);
      const p = surfacePoint(u, v);
      positions.push(p.x, p.y, p.z);
      uvs.push((v + 1) / 2, u);
      topIndex.push(at(i, j));
    }
  }

  const bottomOffset = positions.length / 3;
  for (let i = 0; i < nu; i += 1) {
    const u = i / (nu - 1);
    for (let j = 0; j < nv; j += 1) {
      const v = -1 + (2 * j) / (nv - 1);
      const p = surfacePoint(u, v);
      positions.push(p.x, p.y, p.zBottom);
      uvs.push((v + 1) / 2, u);
      bottomIndex.push(bottomOffset + at(i, j));
    }
  }

  for (let i = 0; i < nu - 1; i += 1) {
    for (let j = 0; j < nv - 1; j += 1) {
      const a = topIndex[at(i, j)];
      const b = topIndex[at(i, j + 1)];
      const c = topIndex[at(i + 1, j)];
      const d = topIndex[at(i + 1, j + 1)];
      indicesTop.push(a, b, c, b, d, c);
    }
  }

  for (let i = 0; i < nu - 1; i += 1) {
    for (let j = 0; j < nv - 1; j += 1) {
      const a = bottomIndex[at(i, j)];
      const b = bottomIndex[at(i, j + 1)];
      const c = bottomIndex[at(i + 1, j)];
      const d = bottomIndex[at(i + 1, j + 1)];
      indicesOther.push(a, c, b, b, c, d);
    }
  }

  // Торец кутикулы: верх и низ соединяются по дуге, база не становится тонкой.
  const baseRow = 0;
  for (let j = 0; j < nv - 1; j += 1) {
    const aTop = topIndex[at(baseRow, j)];
    const bTop = topIndex[at(baseRow, j + 1)];
    const aBottom = bottomIndex[at(baseRow, j)];
    const bBottom = bottomIndex[at(baseRow, j + 1)];
    indicesOther.push(aTop, aBottom, bTop, bTop, aBottom, bBottom);
  }

  // Плоский торец свободного края: узкая полоска между верхом и низом.
  const tipRow = nu - 1;
  for (let j = 0; j < nv - 1; j += 1) {
    const aTop = topIndex[at(tipRow, j)];
    const bTop = topIndex[at(tipRow, j + 1)];
    const aBottom = bottomIndex[at(tipRow, j)];
    const bBottom = bottomIndex[at(tipRow, j + 1)];
    indicesOther.push(aTop, bTop, aBottom, bTop, bBottom, aBottom);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex([...indicesTop, ...indicesOther]);
  geometry.addGroup(0, indicesTop.length, 0);
  geometry.addGroup(indicesTop.length, indicesOther.length, 1);
  geometry.computeVertexNormals();
  return geometry;
}

/* ---------- Дизайны (canvas-текстуры) ---------- */

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 1024;
  return canvas;
}

function paintBase(ctx, w, h, top, bottom) {
  const gradient = ctx.createLinearGradient(0, 0, 0, h);
  gradient.addColorStop(0, top);
  gradient.addColorStop(1, bottom);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);

  const cuticle = ctx.createLinearGradient(0, h * 0.86, 0, h);
  cuticle.addColorStop(0, "rgba(60,25,20,0)");
  cuticle.addColorStop(1, "rgba(60,25,20,0.16)");
  ctx.fillStyle = cuticle;
  ctx.fillRect(0, h * 0.86, w, h * 0.14);
}

function addGloss(ctx, w, h, opacity = 0.32) {
  const gloss = ctx.createLinearGradient(w * 0.32, 0, w * 0.5, h);
  gloss.addColorStop(0, `rgba(255,255,255,${opacity})`);
  gloss.addColorStop(0.45, "rgba(255,255,255,0)");
  ctx.fillStyle = gloss;
  ctx.fillRect(w * 0.3, 0, w * 0.16, h);
}

function drawLilacFrench(ctx, w, h) {
  paintBase(ctx, w, h, "#C2A6D8", "#9C7BB8");
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w, h * 0.18);
  ctx.bezierCurveTo(w * 0.72, h * 0.3, w * 0.28, h * 0.3, 0, h * 0.18);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "rgba(205,205,215,0.45)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.18);
  ctx.bezierCurveTo(w * 0.28, h * 0.3, w * 0.72, h * 0.3, w, h * 0.18);
  ctx.stroke();

  // Стразы у кутикулы (низ текстуры = база ногтя).
  const rnd = mulberry32(11);
  for (let i = 0; i < 16; i += 1) {
    const x = w * (0.22 + rnd() * 0.56);
    const y = h * (0.78 + rnd() * 0.14);
    const r = 1.6 + rnd() * 3.2;
    ctx.fillStyle = i % 3 ? "rgba(255,255,255,0.9)" : "rgba(226,226,236,0.95)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  addGloss(ctx, w, h, 0.24);
}

function drawThinFrench(ctx, w, h) {
  paintBase(ctx, w, h, "#E6D0C5", "#D8B7A8");
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w, h * 0.1);
  ctx.bezierCurveTo(w * 0.7, h * 0.16, w * 0.3, h * 0.16, 0, h * 0.1);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "rgba(255,255,255,0.8)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w * 0.06, h * 0.17);
  ctx.bezierCurveTo(w * 0.3, h * 0.23, w * 0.7, h * 0.23, w * 0.94, h * 0.17);
  ctx.stroke();

  const rnd = mulberry32(23);
  for (let i = 0; i < 130; i += 1) {
    const x = rnd() * w;
    const y = rnd() * h * 0.72;
    ctx.fillStyle = `rgba(255,255,255,${0.12 + rnd() * 0.3})`;
    ctx.fillRect(x, y, 1.2, 1.2);
  }
  addGloss(ctx, w, h, 0.2);
}

function drawVFrench(ctx, w, h) {
  paintBase(ctx, w, h, "#DCC0B2", "#CBA595");
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w, h * 0.16);
  ctx.lineTo(w * 0.5, h * 0.36);
  ctx.lineTo(0, h * 0.16);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "rgba(190,190,200,0.55)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.16);
  ctx.lineTo(w * 0.5, h * 0.36);
  ctx.lineTo(w, h * 0.16);
  ctx.stroke();
  addGloss(ctx, w, h, 0.24);
}

function drawCatEye(ctx, w, h) {
  const gradient = ctx.createLinearGradient(0, 0, w, h);
  gradient.addColorStop(0, "#06232B");
  gradient.addColorStop(0.45, "#0F4A57");
  gradient.addColorStop(0.55, "#2F97A8");
  gradient.addColorStop(0.65, "#0F4A57");
  gradient.addColorStop(1, "#061A20");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-0.5);
  const band = ctx.createLinearGradient(-w * 0.5, 0, w * 0.5, 0);
  band.addColorStop(0, "rgba(120,230,240,0)");
  band.addColorStop(0.5, "rgba(175,245,255,0.55)");
  band.addColorStop(1, "rgba(120,230,240,0)");
  ctx.fillStyle = band;
  ctx.fillRect(-w, -h * 0.09, w * 2, h * 0.18);
  ctx.restore();

  const rnd = mulberry32(29);
  for (let i = 0; i < 180; i += 1) {
    const x = rnd() * w;
    const y = rnd() * h;
    ctx.fillStyle = `rgba(160,240,250,${0.05 + rnd() * 0.18})`;
    ctx.fillRect(x, y, 0.8, 0.8);
  }
  addGloss(ctx, w, h, 0.3);
}

function drawBlueFloral(ctx, w, h) {
  paintBase(ctx, w, h, "#F2E8DC", "#EADBCA");

  const flower = (cx, cy, size, rot) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    for (let i = 0; i < 5; i += 1) {
      ctx.save();
      ctx.rotate((i / 5) * Math.PI * 2);
      const petal = ctx.createLinearGradient(0, -size, 0, 0);
      petal.addColorStop(0, "#B7CDEA");
      petal.addColorStop(1, "#24528C");
      ctx.fillStyle = petal;
      ctx.beginPath();
      ctx.ellipse(0, -size * 0.6, size * 0.32, size * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(180,190,200,0.8)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = "#D9DEE6";
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.beginPath();
    ctx.arc(-size * 0.04, -size * 0.04, size * 0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  ctx.strokeStyle = "rgba(175,180,190,0.7)";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(w * 0.18, h * 0.95);
  ctx.bezierCurveTo(w * 0.3, h * 0.7, w * 0.6, h * 0.6, w * 0.82, h * 0.2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h * 0.9);
  ctx.bezierCurveTo(w * 0.45, h * 0.65, w * 0.3, h * 0.45, w * 0.2, h * 0.3);
  ctx.stroke();

  const leaf = (x, y, rot) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = "rgba(70,120,180,0.75)";
    ctx.beginPath();
    ctx.ellipse(0, 0, 10, 24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(190,200,210,0.6)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  };
  leaf(w * 0.35, h * 0.7, -0.6);
  leaf(w * 0.7, h * 0.45, 0.7);
  leaf(w * 0.25, h * 0.45, -1.2);

  flower(w * 0.3, h * 0.32, 82, 0.2);
  flower(w * 0.68, h * 0.62, 70, -0.4);
  addGloss(ctx, w, h, 0.18);
}

function drawLilacGloss(ctx, w, h) {
  const gradient = ctx.createLinearGradient(0, 0, 0, h);
  gradient.addColorStop(0, "#A986C6");
  gradient.addColorStop(0.5, "#926FB0");
  gradient.addColorStop(1, "#BCA0D4");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);

  const rnd = mulberry32(37);
  for (let i = 0; i < 160; i += 1) {
    const x = rnd() * w;
    const y = rnd() * h;
    ctx.fillStyle = `rgba(255,255,255,${0.05 + rnd() * 0.25})`;
    ctx.beginPath();
    ctx.arc(x, y, 0.8 + rnd() * 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
  addGloss(ctx, w, h, 0.34);
}

function makeTexture(draw, anisotropy) {
  const canvas = createCanvas();
  const ctx = canvas.getContext("2d");
  draw(ctx, canvas.width, canvas.height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

function buildDesigns(anisotropy) {
  return [
    { name: DESIGN_NAMES[0], texture: makeTexture(drawLilacFrench, anisotropy), gems: true },
    { name: DESIGN_NAMES[1], texture: makeTexture(drawThinFrench, anisotropy) },
    { name: DESIGN_NAMES[2], texture: makeTexture(drawVFrench, anisotropy) },
    {
      name: DESIGN_NAMES[3],
      texture: makeTexture(drawCatEye, anisotropy),
      metalness: 0.5,
      roughness: 0.2,
    },
    { name: DESIGN_NAMES[4], texture: makeTexture(drawBlueFloral, anisotropy) },
    { name: DESIGN_NAMES[5], texture: makeTexture(drawLilacGloss, anisotropy) },
  ];
}

/* ---------- Сцена ---------- */

function createEnvironment(renderer) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x6b5a52);

  const panel = (r, g, b, w, h, x, y, z, rx = 0, ry = 0) => {
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    material.color.setRGB(r, g, b);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, 0);
    envScene.add(mesh);
  };

  panel(9.0, 8.4, 7.6, 8, 4, -2.5, 4.5, 3.5, -0.6, 0.35);
  panel(6.0, 5.6, 5.0, 6, 3, 3.5, 2.5, 4, 0, -0.6);
  panel(0.7, 2.6, 2.3, 3.5, 6, -4.5, 0.5, 1.5, 0, 1.2);
  panel(3.0, 2.8, 2.6, 5, 3, 2.5, -3.2, 2, 0.25, -0.3);
  panel(1.8, 1.7, 1.6, 6, 6, 0, 0, -6);
  panel(7.0, 6.6, 6.0, 2.2, 7, 0.4, 0, 5, 0, 0);
  panel(2.6, 2.4, 2.2, 7, 7, 0, 0, 6, 0, 0);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(envScene, 0.03);
  pmrem.dispose();
  envScene.traverse((child) => {
    if (child.isMesh) {
      child.geometry.dispose();
      child.material.dispose();
    }
  });
  return target.texture;
}

function createGems(anisotropy) {
  const group = new THREE.Group();
  group.visible = false;
  const geometry = new THREE.OctahedronGeometry(0.055, 0);
  const material = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0.05,
    roughness: 0.02,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    envMapIntensity: 2.4,
    iridescence: 0.5,
    iridescenceIOR: 1.7,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.06,
  });

  const spots = [
    [0.12, -0.4],
    [0.16, 0.15],
    [0.2, -0.1],
    [0.24, 0.45],
    [0.28, -0.5],
    [0.32, 0.05],
    [0.36, -0.25],
    [0.4, 0.35],
  ];

  for (const [u, v] of spots) {
    const p = surfacePoint(u, v);
    const gem = new THREE.Mesh(geometry, material);
    gem.position.set(p.x, p.y, p.z + 0.045);
    gem.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
    const scale = 0.7 + Math.random() * 0.6;
    gem.scale.setScalar(scale);
    group.add(gem);
  }

  return group;
}

export async function initNailScene({ canvas, stage, reducedMotion = false }) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
    // Только для headless-скриншотов: иначе буфер может попасть в кадр пустым.
    preserveDrawingBuffer: Boolean(window.__LUNULA_SHOT__),
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.84;

  const anisotropy = renderer.capabilities.getMaxAnisotropy();
  const scene = new THREE.Scene();
  // Ортокамера: масштаб не «дышит» при вращении, без эффекта наезда.
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  // Лёгкий 3/4-ракурс: типса не становится точно ребром, но читается фронтально.
  camera.position.set(1.4, 0.7, 7.4);
  camera.lookAt(0, 0, 0);

  scene.environment = createEnvironment(renderer);

  const hemi = new THREE.HemisphereLight(0xfff1e0, 0x33231e, 0.95);
  const key = new THREE.DirectionalLight(0xfff1e0, 2.4);
  key.position.set(2.6, 3.4, 4.2);
  const rim = new THREE.DirectionalLight(0x1d5a55, 1.2);
  rim.position.set(-3.2, 1.2, -2.2);
  const fill = new THREE.DirectionalLight(0xffffff, 0.9);
  fill.position.set(-2.4, -2.4, 3.2);
  scene.add(hemi, key, rim, fill);

  const designs = buildDesigns(anisotropy);

  const designMaterial = new THREE.MeshPhysicalMaterial({
    map: designs[0].texture,
    color: 0xffffff,
    roughness: 0.22,
    metalness: 0,
    clearcoat: 0.6,
    clearcoatRoughness: 0.08,
    specularIntensity: 1,
    ior: 1.5,
    sheen: 0.2,
    sheenRoughness: 0.7,
    sheenColor: new THREE.Color("#f5dabf"),
    envMapIntensity: 1.0,
    side: THREE.DoubleSide,
  });

  // Дизайн на обе стороны: при вращении всегда виден рисунок, а не «пустая» изнанка.
  const nail = new THREE.Mesh(buildNailGeometry(), designMaterial);
  nail.position.z = 0;

  const gems = createGems(anisotropy);

  const spin = new THREE.Group();
  spin.add(nail, gems);

  const tilt = new THREE.Group();
  tilt.add(spin);
  scene.add(tilt);

  const caption = stage?.querySelector("[data-caption]");
  const captionNum = stage?.querySelector("[data-design-num]");
  const captionName = stage?.querySelector("[data-design-name]");

  let designIndex = 0;
  let swapTimer = 0;

  function setCaption(index) {
    if (!caption || !captionNum || !captionName) return;
    caption.classList.add("is-swapping");
    window.clearTimeout(swapTimer);
    swapTimer = window.setTimeout(() => {
      captionNum.textContent = String(index + 1).padStart(2, "0");
      captionName.textContent = designs[index].name;
      caption.classList.remove("is-swapping");
    }, 160);
  }

  function setDesign(index) {
    designIndex = index;
    const design = designs[index];
    designMaterial.map = design.texture;
    designMaterial.color.set(0xffffff);
    designMaterial.metalness = design.metalness ?? 0;
    designMaterial.roughness = design.roughness ?? 0.22;
    designMaterial.needsUpdate = true;
    gems.visible = Boolean(design.gems);
    setCaption(index);
  }

  let lastWidth = 0;
  let lastHeight = 0;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));

    // Защита от feedback-петли: не трогаем буфер, если размер не изменился.
    if (width === lastWidth && height === lastHeight) {
      renderer.render(scene, camera);
      return;
    }
    lastWidth = width;
    lastHeight = height;

    renderer.setSize(width, height, false);
    const aspect = width / height;
    const halfHeight = 2.2;
    const halfWidth = halfHeight * aspect;
    camera.left = -halfWidth;
    camera.right = halfWidth;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();

    // Любой resize очищает буфер — сразу возвращаем кадр.
    renderer.render(scene, camera);
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  resize();

  let angle = -0.55;
  spin.rotation.y = angle;

  // Превью дизайна: ?design=1..6 (&angle=радианы) — для сверки без ожидания оборота.
  const preview = new URLSearchParams(window.location.search);
  const previewDesign = Number(preview.get("design"));
  if (Number.isInteger(previewDesign) && previewDesign > 0 && previewDesign < designs.length) {
    setDesign(previewDesign);
  }
  const angleParam = preview.get("angle");
  const previewAngle = angleParam ? Number(angleParam) : NaN;
  if (Number.isFinite(previewAngle)) {
    angle = previewAngle;
    spin.rotation.y = angle;
  }

  let raf = 0;
  const clock = new THREE.Clock();

  function stop() {
    if (!raf) return;
    cancelAnimationFrame(raf);
    raf = 0;
  }

  function start() {
    if (raf || reducedMotion) return;
    clock.getDelta();
    raf = requestAnimationFrame(frame);
  }

  function frame() {
    try {
      const dt = Math.min(clock.getDelta(), 0.05);
      angle += dt * 0.74;
      spin.rotation.y = angle;

      const phase = angle + Math.PI / 2;
      const turn = Math.floor(phase / (Math.PI * 2));
      const normalized = ((turn % designs.length) + designs.length) % designs.length;
      if (normalized !== designIndex) setDesign(normalized);

      renderer.render(scene, camera);
    } catch (error) {
      console.warn("[lunula] 3D hero stopped:", error);
      stop();
      stage.classList.remove("is-3d-ready");
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  function onContextLost(event) {
    event.preventDefault();
    stop();
    stage.classList.remove("is-3d-ready");
  }

  function onContextRestored() {
    stage.classList.add("is-3d-ready");
    start();
  }

  function onVisibility() {
    if (document.hidden) stop();
    else start();
  }

  canvas.addEventListener("webglcontextlost", onContextLost, false);
  canvas.addEventListener("webglcontextrestored", onContextRestored, false);
  document.addEventListener("visibilitychange", onVisibility);

  // Первый кадр до запуска цикла: гарантирует загрузку текстур/окружения.
  renderer.render(scene, camera);
  if (!reducedMotion) start();

  // На случай, если размеры изменились до готовности шрифтов/раскладки.
  if (document.fonts?.ready) {
    document.fonts.ready.then(resize).catch(() => {});
  }

  return function dispose() {
    stop();
    resizeObserver.disconnect();
    canvas.removeEventListener("webglcontextlost", onContextLost);
    canvas.removeEventListener("webglcontextrestored", onContextRestored);
    document.removeEventListener("visibilitychange", onVisibility);
    geometryDispose(nail.geometry);
    for (const design of designs) design.texture.dispose?.();
    designMaterial.dispose();
    gems.traverse((child) => {
      if (child.isMesh) child.material.dispose?.();
    });
    renderer.dispose();
  };
}

function geometryDispose(geometry) {
  geometry?.dispose?.();
}
