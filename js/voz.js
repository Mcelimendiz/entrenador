// Voz del entrenador (speechSynthesis). En iPhone hay que activarla desde un toque.
const PAUSA_MISMO_AVISO = 6000;
const CLAVE_MUTE = 'voz_silencio';

let voz = null;
let silencio = leerSilencio();
const ultimos = new Map();

function leerSilencio() {
  try { return localStorage.getItem(CLAVE_MUTE) === '1'; } catch { return false; }
}

function elegirVoz() {
  const voces = speechSynthesis.getVoices();
  voz = voces.find((v) => v.lang === 'es-ES') || voces.find((v) => v.lang.startsWith('es')) || null;
}

export function prepararVoz() {
  if (!('speechSynthesis' in window)) return;
  elegirVoz();
  speechSynthesis.onvoiceschanged = elegirVoz;
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  speechSynthesis.speak(u);
}

export function alternarSilencio() {
  silencio = !silencio;
  try { localStorage.setItem(CLAVE_MUTE, silencio ? '1' : '0'); } catch { /* sin almacenamiento */ }
  if (silencio && 'speechSynthesis' in window) speechSynthesis.cancel();
  return silencio;
}

export const estaEnSilencio = () => silencio;

// urgente: corta lo que se este diciendo. clave: evita repetir el mismo aviso seguido.
export function hablar(texto, { urgente = false, clave = texto, cada = PAUSA_MISMO_AVISO } = {}) {
  if (silencio || !('speechSynthesis' in window)) return;
  const ahora = Date.now();
  if (ahora - (ultimos.get(clave) || 0) < cada) return;
  if (speechSynthesis.speaking && !urgente) return;
  ultimos.set(clave, ahora);
  if (urgente) speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(texto);
  u.lang = 'es-ES';
  if (voz) u.voice = voz;
  u.rate = 1.08;
  speechSynthesis.speak(u);
}

const NUMEROS = ['cero', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez',
  'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte'];
export const enLetra = (n) => NUMEROS[n] ?? String(n);
