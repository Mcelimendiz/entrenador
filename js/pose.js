// MediaPipe: pose (33 puntos) y mano (21 puntos), y el dibujo del esqueleto.
const VERSION = '1.2.3';
const BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`;
const MODELOS = 'https://storage.googleapis.com/mediapipe-models';
const MODELO_POSE = `${MODELOS}/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task`;
const MODELO_MANO = `${MODELOS}/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`;

let vision = null;
const cache = {};

function base() {
  vision ??= (async () => {
    const mod = await import(`${BASE}/vision_bundle.mjs`);
    const fs = await mod.FilesetResolver.forVisionTasks(`${BASE}/wasm`);
    return { mod, fs };
  })();
  vision.catch(() => { vision = null; });
  return vision;
}

async function crear(Clase, fs, opciones) {
  try {
    return await Clase.createFromOptions(fs, { ...opciones, baseOptions: { ...opciones.baseOptions, delegate: 'GPU' } });
  } catch (e) {
    console.warn('GPU no disponible, uso CPU', e);
    return Clase.createFromOptions(fs, { ...opciones, baseOptions: { ...opciones.baseOptions, delegate: 'CPU' } });
  }
}

function cargar(clave, fabrica) {
  cache[clave] ??= fabrica();
  cache[clave].catch(() => { delete cache[clave]; });
  return cache[clave];
}

export const cargarPose = () => cargar('pose', async () => {
  const { mod, fs } = await base();
  const detector = await crear(mod.PoseLandmarker, fs, {
    baseOptions: { modelAssetPath: MODELO_POSE }, runningMode: 'VIDEO', numPoses: 1,
  });
  return { detector, conexiones: mod.PoseLandmarker.POSE_CONNECTIONS };
});

export const cargarManos = () => cargar('mano', async () => {
  const { mod, fs } = await base();
  return crear(mod.HandLandmarker, fs, {
    baseOptions: { modelAssetPath: MODELO_MANO }, runningMode: 'VIDEO', numHands: 1,
    minHandDetectionConfidence: 0.6, minTrackingConfidence: 0.5,
  });
});

const AZUL = '#0a84ff';

// opciones: espejo, resaltar (indices), etiquetas [{i, texto}]
export function dibujar(ctx, lm, conexiones, { espejo = false, resaltar = [], etiquetas = [] } = {}) {
  const { width: W, height: H } = ctx.canvas;
  ctx.clearRect(0, 0, W, H);
  if (!lm) return;
  const X = (p) => (espejo ? 1 - p.x : p.x) * W;
  const Y = (p) => p.y * H;
  const visible = (p) => (p.visibility ?? 1) >= 0.45;
  const g = Math.max(2, W / 260);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = AZUL;
  ctx.shadowBlur = g * 6;
  ctx.strokeStyle = 'rgba(120, 190, 255, .95)';
  ctx.lineWidth = g;
  ctx.beginPath();
  for (const { start, end } of conexiones) {
    if (start < 11 || end < 11 || start > 28 || end > 28) continue;
    const a = lm[start], b = lm[end];
    if (!visible(a) || !visible(b)) continue;
    ctx.moveTo(X(a), Y(a));
    ctx.lineTo(X(b), Y(b));
  }
  ctx.stroke();
  ctx.shadowBlur = g * 3;
  for (let i = 11; i <= 28; i++) {
    const p = lm[i];
    if (!visible(p) || (i >= 17 && i <= 22)) continue;
    const clave = resaltar.includes(i);
    ctx.fillStyle = clave ? '#fff' : 'rgba(200, 228, 255, .9)';
    ctx.beginPath();
    ctx.arc(X(p), Y(p), clave ? g * 2.4 : g * 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const fuente = Math.round(Math.max(13, W / 38));
  ctx.font = `600 ${fuente}px -apple-system, "SF Pro Text", Geist, system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  for (const { i, texto } of etiquetas) {
    const p = lm[i];
    if (!p || !visible(p)) continue;
    const w = ctx.measureText(texto).width + fuente;
    const h = fuente * 1.7;
    const x = X(p) + (X(p) < W / 2 ? -w - g * 4 : g * 4);
    const y = Y(p) - h / 2;
    ctx.fillStyle = 'rgba(10, 14, 22, .72)';
    ctx.strokeStyle = 'rgba(255, 255, 255, .22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, h / 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.fillText(texto, x + fuente / 2, Y(p));
  }
}

export const IDX = {
  L: { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27 },
  R: { shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28 },
};
export const indicesDe = (nombres = [], lado = 'L') => nombres.map((n) => IDX[lado][n]);
