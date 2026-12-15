// Carga MediaPipe Pose (33 puntos) y dibuja el esqueleto.
const VERSION = '1.2.3';
const BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`;
const MODELO = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

let cargado = null;

export function cargarPose() {
  if (cargado) return cargado;
  cargado = (async () => {
    const { FilesetResolver, PoseLandmarker } = await import(`${BASE}/vision_bundle.mjs`);
    const fs = await FilesetResolver.forVisionTasks(`${BASE}/wasm`);
    const opciones = (delegate) => ({
      baseOptions: { modelAssetPath: MODELO, delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
    });
    let detector;
    try {
      detector = await PoseLandmarker.createFromOptions(fs, opciones('GPU'));
    } catch (e) {
      console.warn('GPU no disponible, uso CPU', e);
      detector = await PoseLandmarker.createFromOptions(fs, opciones('CPU'));
    }
    return { detector, conexiones: PoseLandmarker.POSE_CONNECTIONS };
  })();
  cargado.catch(() => { cargado = null; });
  return cargado;
}

const LADO_IZQ = new Set([11, 13, 15, 23, 25, 27, 29, 31]);
const LADO_DER = new Set([12, 14, 16, 24, 26, 28, 30, 32]);

// resaltar: indices de las articulaciones que mide el ejercicio
export function dibujar(ctx, lm, conexiones, resaltar = [], lado = 'L') {
  const { width: W, height: H } = ctx.canvas;
  ctx.clearRect(0, 0, W, H);
  if (!lm) return;
  const fuera = lado === 'L' ? LADO_DER : LADO_IZQ;
  const grosor = Math.max(2, W / 220);
  ctx.lineCap = 'round';
  for (const { start, end } of conexiones) {
    if (start < 11 || end < 11) continue;
    const a = lm[start], b = lm[end];
    if ((a.visibility ?? 1) < 0.4 || (b.visibility ?? 1) < 0.4) continue;
    const atenuado = fuera.has(start) || fuera.has(end);
    ctx.strokeStyle = atenuado ? 'rgba(255,255,255,.35)' : 'rgba(198,255,61,.95)';
    ctx.lineWidth = atenuado ? grosor * 0.6 : grosor;
    ctx.beginPath();
    ctx.moveTo(a.x * W, a.y * H);
    ctx.lineTo(b.x * W, b.y * H);
    ctx.stroke();
  }
  for (let i = 11; i < 33; i++) {
    const p = lm[i];
    if ((p.visibility ?? 1) < 0.4) continue;
    const clave = resaltar.includes(i);
    ctx.fillStyle = clave ? '#ff3b5c' : '#fff';
    ctx.beginPath();
    ctx.arc(p.x * W, p.y * H, clave ? grosor * 2.6 : grosor * 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
}

const IDX = {
  L: { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27 },
  R: { shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28 },
};
export const indicesDe = (nombres = [], lado = 'L') => nombres.map((n) => IDX[lado][n]);
