// Camara compartida por toda la app: un solo <video>, un solo bucle de fotogramas.
const video = () => document.getElementById('video');
const oyentes = new Set();
let stream = null;
let archivoUrl = null;
let activo = false;
let ultimoT = -1;
let facing = 'user';

export const esArchivo = () => Boolean(archivoUrl);
export const hayCamara = () => Boolean(stream || archivoUrl);
export const espejo = () => Boolean(stream) && facing === 'user';
export const flujo = () => stream;

// fn(video, ahoraMs) en cada fotograma nuevo. Devuelve la funcion para quitarlo.
export function alFotograma(fn) {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}

function bucle() {
  if (!activo) return;
  const v = video();
  if (v.readyState >= 2 && v.currentTime !== ultimoT) {
    ultimoT = v.currentTime;
    const ahora = performance.now();
    for (const fn of oyentes) fn(v, ahora);
  }
  requestAnimationFrame(bucle);
}

function arrancarBucle() {
  if (activo) return;
  activo = true;
  requestAnimationFrame(bucle);
}

export async function abrirCamara(lado = facing) {
  cerrar();
  facing = lado;
  stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false,
  });
  const v = video();
  v.srcObject = stream;
  v.classList.toggle('espejo', facing === 'user');
  await v.play();
  arrancarBucle();
}

export const girarCamara = () => abrirCamara(facing === 'user' ? 'environment' : 'user');

export async function abrirArchivo(archivo) {
  cerrar();
  archivoUrl = URL.createObjectURL(archivo);
  const v = video();
  v.srcObject = null;
  v.src = archivoUrl;
  v.classList.remove('espejo');
  await v.play();
  arrancarBucle();
}

export function cerrar() {
  activo = false;
  ultimoT = -1;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  const v = video();
  if (archivoUrl) { URL.revokeObjectURL(archivoUrl); archivoUrl = null; v.removeAttribute('src'); }
  v.srcObject = null;
}

// Graba la camara (sin el esqueleto) para la repeticion del resumen.
export function grabar() {
  if (!stream || typeof MediaRecorder === 'undefined') return null;
  const tipo = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
  const partes = [];
  let rec;
  try { rec = new MediaRecorder(stream, tipo ? { mimeType: tipo, videoBitsPerSecond: 1_500_000 } : undefined); } catch { return null; }
  rec.ondataavailable = (e) => { if (e.data.size) partes.push(e.data); };
  rec.start(1000);
  return {
    parar: () => new Promise((ok) => {
      if (rec.state === 'inactive') { ok(null); return; }
      rec.onstop = () => ok(partes.length ? new Blob(partes, { type: rec.mimeType }) : null);
      rec.stop();
    }),
  };
}
