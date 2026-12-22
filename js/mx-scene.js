/* MachXel: ambient WebGL background (soft colour glow + floating dust).
   ES module; needs the three.js import map in the page <head>. */
import * as THREE from 'three';

const html = document.documentElement;
const canvas = document.getElementById('webgl');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const gsap = window.gsap;
const ST = window.ScrollTrigger;
const isCompact = () => innerWidth < 1024; // phones + tablets get the corner layout
const lowPower = innerWidth < 768 || (matchMedia('(pointer: coarse)').matches && innerWidth < 1100);
const themeNow = () => (html.getAttribute('data-theme') === 'light' ? 'light' : 'dark');

/* ---------- Renderer ---------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'low-power' });
} catch (err) {
  html.classList.add('no-webgl');
  throw err;
}
const DPR_MAX = lowPower ? 1.5 : 2;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, DPR_MAX));
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.1, 100);
camera.position.set(0, 0, 8);
scene.add(camera);

/* ---------- Colour glow (two soft radial sprites) ---------- */
const glowTexture = () => {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.45, 'rgba(255,255,255,.3)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
};
const gTex = glowTexture();
const makeGlow = () =>
  new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: gTex, transparent: true, depthWrite: false, toneMapped: false }),
  );
const glowMain = makeGlow(),
  glowSecond = makeGlow();
const GLOW_Z = -4;
glowMain.position.z = glowSecond.position.z = GLOW_Z;
scene.add(glowMain, glowSecond);

/* ---------- Dust field ---------- */
const N = lowPower ? 220 : 650;
const dustPos = new Float32Array(N * 3);
for (let i = 0; i < N; i++) {
  dustPos[i * 3] = (Math.random() - 0.5) * 26;
  dustPos[i * 3 + 1] = (Math.random() - 0.5) * 18;
  dustPos[i * 3 + 2] = -10 + Math.random() * 11;
}
const dustGeo = new THREE.BufferGeometry();
dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
const dustMat = new THREE.PointsMaterial({ size: 0.022, sizeAttenuation: true, transparent: true, depthWrite: false });
const dust = new THREE.Points(dustGeo, dustMat);
scene.add(dust);

/* ---------- Theme palettes ---------- */
const PALETTE = {
  dark: {
    clear: '#07070A',
    glowMainOp: 0.48,
    glowSecondOp: 0.3,
    glowBlend: THREE.AdditiveBlending,
    dust: '#E2D1C3',
    dustOp: 0.5,
    dustBlend: THREE.AdditiveBlending,
  },
  light: {
    clear: '#F8F7F4',
    glowMainOp: 0.13,
    glowSecondOp: 0.09,
    glowBlend: THREE.NormalBlending,
    dust: '#6A5A55',
    dustOp: 0.35,
    dustBlend: THREE.NormalBlending,
  },
};
const applyPalette = (t) => {
  const P = PALETTE[t];
  renderer.setClearColor(P.clear, 1);
  [
    [glowMain, P.glowMainOp],
    [glowSecond, P.glowSecondOp],
  ].forEach(([m, o]) => {
    m.material.opacity = o;
    m.material.blending = P.glowBlend;
    m.material.needsUpdate = true;
  });
  dustMat.color.set(P.dust);
  dustMat.opacity = P.dustOp;
  dustMat.blending = P.dustBlend;
  dustMat.needsUpdate = true;
};
applyPalette(themeNow());
addEventListener('themechange', (e) => applyPalette(e.detail === 'light' ? 'light' : 'dark'));

/* ---------- Scroll-bound glow positions ----------
   Every section that moves the glow carries data-scene="<pose name>".
   x / y are in half-viewport units (−1 … 1) so positions hold on any screen size. */
const POSES = {
  //          desktop                                       compact (phones + tablets)
  hero: [{ x: 0.5, y: 0.02, s: 1, cz: 8 }, { x: 0.62, y: 0.6, s: 0.58, cz: 8.5 }],
  pagehero: [{ x: 0.68, y: 0.04, s: 0.78, cz: 8.4 }, { x: 0.66, y: 0.62, s: 0.5, cz: 8.5 }],
  cards: [{ x: 0.48, y: -0.04, s: 0.92, cz: 9 }, { x: 0.72, y: 0.7, s: 0.44, cz: 9 }],
  top: [{ x: 0.74, y: 0.62, s: 0.42, cz: 10 }, { x: 0.68, y: 0.72, s: 0.4, cz: 10 }],
  right: [{ x: 0.8, y: 0.04, s: 0.62, cz: 8.5 }, { x: 0.74, y: 0.7, s: 0.44, cz: 9 }],
  left: [{ x: -0.6, y: -0.3, s: 0.66, cz: 9.5 }, { x: -0.7, y: 0.72, s: 0.44, cz: 9.5 }],
  edgeR: [{ x: 1.04, y: 0.3, s: 0.5, cz: 9 }, { x: 0.8, y: 0.74, s: 0.4, cz: 9.5 }],
  edgeL: [{ x: -1.04, y: -0.3, s: 0.5, cz: 9 }, { x: -0.8, y: 0.74, s: 0.4, cz: 9.5 }],
  center: [{ x: 0, y: -0.42, s: 0.8, cz: 8.6 }, { x: 0.5, y: 0.66, s: 0.48, cz: 9 }],
  cta: [{ x: 0.56, y: 0.04, s: 1.02, cz: 7.6 }, { x: 0.62, y: 0.66, s: 0.5, cz: 8.5 }],
};
const sceneEls = [...document.querySelectorAll('[data-scene]')];
const buildList = (compact) =>
  (sceneEls.length ? sceneEls.map((el) => el.dataset.scene) : ['center']).map(
    (name) => (POSES[name] || POSES.center)[compact ? 1 : 0],
  );
const LISTS = { desktop: buildList(false), compact: buildList(true) };
const prog = (sceneEls.length ? sceneEls : [null]).map(() => ({ p: 0 }));

// One scrubbed tween per section transition. Composed in order,
// so jumping anywhere on the page always lands on the right position.
if (gsap && ST && !reduce) {
  sceneEls.forEach((el, i) => {
    if (i === 0) return;
    gsap.to(prog[i], {
      p: 1,
      ease: 'none',
      scrollTrigger: { trigger: el, start: 'top bottom', end: 'top 25%', scrub: 1.2 },
    });
  });
  ST.refresh();
}

const KEYS = ['x', 'y', 's', 'cz'];
const pose = {};
const composePose = () => {
  const list = isCompact() ? LISTS.compact : LISTS.desktop;
  KEYS.forEach((k) => (pose[k] = list[0][k]));
  for (let i = 1; i < list.length; i++) {
    const p = prog[i].p;
    if (p > 0) KEYS.forEach((k) => (pose[k] += (list[i][k] - pose[k]) * p));
  }
};

/* ---------- Section colours (match the CSS palette) ---------- */
const HUEHEX = {
  dark: { rose: '#FF4F8B', coral: '#FF7A59', amber: '#FFB547', teal: '#2EE6C5', cyan: '#46C8FF', violet: '#A88BFF' },
  light: { rose: '#E0216B', coral: '#EA5A2E', amber: '#D48A00', teal: '#0FA48E', cyan: '#0A8BD1', violet: '#7445E8' },
};
const PAIR = { rose: 'coral', coral: 'amber', amber: 'rose', teal: 'cyan', cyan: 'violet', violet: 'rose' };
let heroHue = (sceneEls[0] && sceneEls[0].dataset.hue) || 'rose';
const hueOf = (el, i) => (i === 0 && el.dataset.scene === 'hero' ? heroHue : el.dataset.hue || 'rose');
const tmpA = new THREE.Color(),
  tmpB = new THREE.Color(),
  tgtA = new THREE.Color(),
  tgtB = new THREE.Color();
const curA = new THREE.Color('#FF4F8B'),
  curB = new THREE.Color('#FF7A59');
const composeHue = () => {
  const tab = HUEHEX[themeNow()];
  const names = sceneEls.length ? sceneEls.map(hueOf) : ['rose'];
  tgtA.set(tab[names[0]] || tab.rose);
  tgtB.set(tab[PAIR[names[0]] || 'coral']);
  for (let i = 1; i < names.length; i++) {
    const p = prog[i] ? prog[i].p : 0;
    if (p <= 0) continue;
    tgtA.lerp(tmpA.set(tab[names[i]] || tab.rose), p);
    tgtB.lerp(tmpB.set(tab[PAIR[names[i]] || 'coral']), p);
  }
};
addEventListener('heroslide', (e) => {
  const slide = document.querySelectorAll('.hero-slide')[e.detail];
  if (slide && slide.dataset.hue) heroHue = slide.dataset.hue;
});

/* ---------- Cursor (glow drifts slightly toward the pointer) ---------- */
const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
addEventListener(
  'pointermove',
  (e) => {
    mouse.tx = (e.clientX / innerWidth) * 2 - 1;
    mouse.ty = (e.clientY / innerHeight) * 2 - 1;
  },
  { passive: true },
);

/* ---------- Resize ---------- */
let rz;
addEventListener('resize', () => {
  clearTimeout(rz);
  rz = setTimeout(() => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, DPR_MAX));
    renderer.setSize(innerWidth, innerHeight, false);
  }, 80);
});

/* ---------- Loop ---------- */
const clock = new THREE.Clock();
let t = 0,
  first = true;
const smooth = {};
composePose();
Object.assign(smooth, pose);

const render = () => {
  const dt = Math.min(clock.getDelta(), 0.05);
  t += dt * (reduce ? 0.25 : 1);

  composePose();
  const k = 1 - Math.exp(-dt * 6);
  KEYS.forEach((name) => (smooth[name] += (pose[name] - smooth[name]) * k));
  mouse.x += (mouse.tx - mouse.x) * 0.05;
  mouse.y += (mouse.ty - mouse.y) * 0.05;

  camera.position.z = smooth.cz;
  const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * smooth.cz;
  const halfW = halfH * camera.aspect;
  const cx = smooth.x * halfW + mouse.x * 0.18;
  const cy = smooth.y * halfH - mouse.y * 0.12 + Math.sin(t * 0.8) * 0.07;

  dust.rotation.y = t * 0.01 + mouse.x * 0.04;
  dust.position.y = -smooth.y * 0.6;

  // colours ease toward the current section / slide hue
  composeHue();
  const ck = 1 - Math.exp(-dt * 2.5);
  curA.lerp(tgtA, ck);
  curB.lerp(tgtB, ck);
  glowMain.material.color.copy(curA);
  glowSecond.material.color.copy(curB);

  // glow sits behind the content, projected so it stays where the pose puts it on screen
  const gk = (smooth.cz - GLOW_Z) / smooth.cz;
  glowMain.position.x = cx * gk;
  glowMain.position.y = cy * gk;
  glowMain.scale.setScalar((isCompact() ? 5.5 : 7.5) * smooth.s * gk);
  glowSecond.position.x = glowMain.position.x - 1.1 * gk + Math.sin(t * 0.2) * 0.3;
  glowSecond.position.y = glowMain.position.y - 0.8 * gk + Math.cos(t * 0.17) * 0.25;
  glowSecond.scale.setScalar(5 * smooth.s * gk);

  renderer.render(scene, camera);
  if (first) {
    first = false;
    html.classList.add('webgl-ready');
  }
  requestAnimationFrame(render);
};
requestAnimationFrame(render);
