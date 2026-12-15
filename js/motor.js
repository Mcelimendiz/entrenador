// Motor de repeticiones: recibe la pose de cada fotograma y devuelve reps, fases, nota y fallos.
import { angulo, puntos, inclinacion } from './geo.js';

const FRAMES_FALLO = 5;      // fotogramas seguidos para dar un fallo por bueno
const BANDA_EXTREMO = 6;     // grados alrededor del punto final para medir la pausa
const REP_MAX_S = 15;        // una rep mas larga se descarta
const SUAVIZADO = 0.5;
const VIS_MIN = 0.5;
const QUIETO = 0.4;          // grados por fotograma por debajo de los cuales no hay movimiento
const HISTORIA = 90;         // fotogramas guardados mientras se espera la siguiente rep
const PENAL = { rango: 25, tempo: 20, postura: 15 };

const CLAVE_ISO = ['shoulder', 'hip', 'knee', 'ankle'];

export function crearMotor(ej, { onRep = () => {}, onFallo = () => {} } = {}) {
  const clave = ej.tipo === 'iso' ? CLAVE_ISO : [...new Set([...ej.angulo, 'shoulder', 'hip'])];
  const sube = ej.tipo !== 'iso' && ej.fin > ej.inicio;
  const mitad = (ej.inicio + ej.fin) / 2;

  let fase = 'espera';
  let suave = null;
  let base = null;
  let historia = [];
  let rep = null;
  let contadores = {};
  let tUltimo = null;
  let segundos = 0;
  const reps = [];

  const enInicio = (a) => (sube ? a <= ej.inicio : a >= ej.inicio);
  const angDe = (p) => (n) => angulo(p[n[0]], p[n[1]], p[n[2]]);

  function capturarBase(p) {
    base = { tronco: inclinacion(p.hip, p.shoulder), codoX: p.elbow.x - p.shoulder.x, talonY: p.heel.y };
  }

  function revisarPostura(p, fallos) {
    for (const c of ej.checks) {
      const r = c.malo(p, base, angDe(p));
      contadores[c.id] = r ? (contadores[c.id] || 0) + 1 : 0;
      if (contadores[c.id] === FRAMES_FALLO && !fallos.has(c.id)) {
        const msg = typeof r === 'string' ? r : c.msg;
        fallos.set(c.id, msg);
        onFallo({ id: c.id, msg });
      }
    }
  }

  function cerrarRep(tFin) {
    const m = rep.muestras;
    const extremo = m.reduce((e, s) => (sube ? Math.max(e, s.a) : Math.min(e, s.a)), m[0].a);
    const cerca = m.filter((s) => Math.abs(s.a - extremo) <= BANDA_EXTREMO);
    const tLlega = cerca[0].t, tSale = cerca[cerca.length - 1].t;
    const ida = tLlega - rep.t0, pausa = tSale - tLlega, vuelta = tFin - tSale;
    const conc = ej.ida === 'concentrica' ? ida : vuelta;
    const exc = ej.ida === 'concentrica' ? vuelta : ida;

    const fallos = rep.fallos;
    if (sube ? extremo < ej.fin : extremo > ej.fin) fallos.set('rango', ej.msgRango);
    if (ej.bajadaMin && exc < ej.bajadaMin) {
      fallos.set('tempo', `Baja más lento: ${exc.toFixed(1)} s, apunta a ${ej.bajadaMin} s`);
    }
    const penal = [...fallos.keys()].reduce((s, id) => s + (PENAL[id] ?? PENAL.postura), 0);
    const r = {
      n: reps.length + 1,
      nota: Math.max(0, 100 - penal),
      conc: +conc.toFixed(2), exc: +exc.toFixed(2), pausa: +pausa.toFixed(2),
      extremo: Math.round(extremo),
      recorrido: Math.round(Math.abs(extremo - m[0].a)),
      fallos: Object.fromEntries(fallos),
    };
    reps.push(r);
    onRep(r);
  }

  // avance del angulo en el sentido de la ida (positivo = se aleja del inicio)
  const avance = (de, a) => (sube ? a - de : de - a);

  // El movimiento empezo en el ultimo punto quieto antes de salir de la zona de inicio.
  function inicioMovimiento() {
    let i = historia.length - 1;
    while (i > 0 && avance(historia[i - 1].a, historia[i].a) > QUIETO) i--;
    return historia[i].t;
  }

  function volverAEspera(p, t, a) {
    fase = 'espera';
    rep = null;
    historia = [{ t, a }];
    capturarBase(p);
  }

  function procesarReps(p, t) {
    const a0 = angDe(p)(ej.angulo);
    suave = suave === null ? a0 : suave + SUAVIZADO * (a0 - suave);
    const a = suave;

    if (fase === 'espera') {
      historia = [...historia.slice(-HISTORIA), { t, a }];
      if (enInicio(a)) { capturarBase(p); return a; }
      if (!base) return a;
      fase = 'rep';
      rep = { t0: inicioMovimiento(), muestras: [], fallos: new Map() };
      contadores = {};
    }

    const previa = rep.muestras[rep.muestras.length - 1];
    if (fase === 'cierre') {
      // la vuelta sigue hasta que el angulo deja de moverse hacia el inicio
      const parado = !previa || avance(a, previa.a) < QUIETO || t - rep.tCierre > 1;
      if (parado) { cerrarRep(previa ? previa.t : t); volverAEspera(p, t, a); return a; }
    }
    rep.muestras.push({ t, a });
    revisarPostura(p, rep.fallos);

    if (t - rep.t0 > REP_MAX_S) { volverAEspera(p, t, a); return a; }
    if (fase === 'rep' && enInicio(a)) {
      const extremo = rep.muestras.reduce((e, s) => (sube ? Math.max(e, s.a) : Math.min(e, s.a)), a);
      if (sube ? extremo >= mitad : extremo <= mitad) { fase = 'cierre'; rep.tCierre = t; }
      else volverAEspera(p, t, a);
    }
    return a;
  }

  function procesarIso(p, t) {
    const dt = tUltimo === null ? 0 : Math.min(0.2, t - tUltimo);
    tUltimo = t;
    if (!ej.enPosicion(p, angDe(p))) { fase = 'espera'; return null; }
    if (fase === 'espera') { capturarBase(p); fase = 'rep'; contadores = {}; rep = { fallos: new Map() }; }
    segundos += dt;
    revisarPostura(p, rep.fallos);
    // en iso el aviso se repite: se limpia para volver a avisar si sigue mal
    for (const id of rep.fallos.keys()) if (!contadores[id]) rep.fallos.delete(id);
    return null;
  }

  // lm: landmarks normalizados de MediaPipe. t en segundos.
  function procesar(lm, t, W, H) {
    const p = puntos(lm, W, H, clave);
    if (!p) return { visible: false, motivo: 'nadie' };
    if (p.visible < VIS_MIN) return { visible: false, motivo: 'mal_visto' };
    const a = ej.tipo === 'iso' ? procesarIso(p, t) : procesarReps(p, t);
    return { visible: true, angulo: a, fase, reps: reps.length, segundos, lado: p.lado };
  }

  return {
    procesar,
    get reps() { return reps; },
    get segundos() { return segundos; },
  };
}

// Resumen de una serie para guardar.
export function resumirSerie(reps) {
  const fallos = {};
  const msgs = {};
  for (const r of reps) {
    for (const [id, msg] of Object.entries(r.fallos)) {
      fallos[id] = (fallos[id] || 0) + 1;
      msgs[id] = msg;
    }
  }
  const top = Object.entries(fallos).sort((a, b) => b[1] - a[1])[0];
  const principal = top ? { id: top[0], msg: msgs[top[0]], veces: top[1] } : null;
  const media = (k) => (reps.length ? +(reps.reduce((s, r) => s + r[k], 0) / reps.length).toFixed(2) : null);
  return { reps: reps.length, nota: reps.length ? Math.round(media('nota')) : null, conc: media('conc'), exc: media('exc'), fallos, principal };
}
