// Muñeco articulado visto de lado que repite un movimiento en bucle (SVG). Sin dependencias.
// Cada fotograma es una pose en grados; entre fotogramas se interpola. El suelo se calcula solo:
// el punto de contacto mas bajo siempre apoya, asi que un talon que sube levanta el cuerpo.
//
// Pose (todos opcionales, 0 por defecto salvo lo indicado):
//   tr  tronco desde la vertical, + hacia delante (-90 = tumbado boca arriba con la cabeza a la izquierda)
//   mu  muslo desde "abajo", + hacia delante      ro  flexion de rodilla (la pierna se dobla hacia atras)
//   p   pie: 0 plano, + puntas abajo (talon arriba), - puntas arriba
//   mu2 ro2 p2  pierna lejana (por defecto igual que la cercana)
//   br  brazo desde "abajo", + hacia delante      co  flexion de codo      br2 co2  brazo lejano
//   aire  [0|1] piernas que no tocan el suelo en este fotograma
// Anim: { fotogramas, ancla: 'cadera'|'pie', espalda?, t?, pausa?, x?, atrezzo?: [{ t: 'pared'|'esterilla', x? }] }

export const POSES = ['tr', 'mu', 'ro', 'p', 'mu2', 'ro2', 'p2', 'br', 'co', 'br2', 'co2', 'aire'];
export const ATREZZO = ['pared', 'esterilla'];
export const ANCLAS = ['cadera', 'pie'];

const L = { tronco: 3, muslo: 2.2, pierna: 2.1, pie: 0.9, brazo: 1.6, antebrazo: 1.5, cabeza: 0.55 };
const ESCALA = 13;
const ANCHO = 240;
const ALTO = 150;
const SUELO_Y = 130;
const TRANSICION_S = 1.6;
const PAUSA_S = 0.6;
const TOBILLO_ALTO = 0.25;   // el talon queda un poco por debajo del tobillo
const ESPESOR = 0.45;        // grosor de la espalda al tumbarse

const rad = (d) => (d * Math.PI) / 180;
const desdeAbajo = (a) => [Math.sin(rad(a)), Math.cos(rad(a))];
const mover = (p, d, l) => [p[0] + d[0] * l, p[1] + d[1] * l];

export function completa(f) {
  const base = { tr: 0, mu: 0, ro: 0, p: 0, br: 0, co: 0, aire: [], ...f };
  return {
    ...base,
    mu2: f.mu2 ?? base.mu, ro2: f.ro2 ?? base.ro, p2: f.p2 ?? base.p,
    br2: f.br2 ?? base.br, co2: f.co2 ?? base.co,
  };
}

export function esqueleto(f) {
  const cadera = [0, 0];
  const arriba = [Math.sin(rad(f.tr)), -Math.cos(rad(f.tr))];
  const hombro = mover(cadera, arriba, L.tronco);
  const cabeza = mover(hombro, arriba, 0.95);
  const pierna = (mu, ro, p) => {
    const rodilla = mover(cadera, desdeAbajo(mu), L.muslo);
    const tobillo = mover(rodilla, desdeAbajo(mu - ro), L.pierna);
    return { rodilla, tobillo, punta: [tobillo[0] + L.pie * Math.cos(rad(p)), tobillo[1] + L.pie * Math.sin(rad(p))] };
  };
  const brazo = (br, co) => {
    const codo = mover(hombro, desdeAbajo(br), L.brazo);
    return { codo, muneca: mover(codo, desdeAbajo(br + co), L.antebrazo) };
  };
  return {
    cadera, hombro, cabeza,
    piernas: [pierna(f.mu, f.ro, f.p), pierna(f.mu2, f.ro2, f.p2)],
    brazos: [brazo(f.br, f.co), brazo(f.br2, f.co2)],
  };
}

// Alturas (y hacia abajo) de los puntos que deberian tocar el suelo.
export function contactos(e, f, espalda = false) {
  const pies = e.piernas.map((l, i) => (f.aire.includes(i) ? [] : [l.tobillo[1] + TOBILLO_ALTO, l.punta[1]]));
  const torso = espalda ? [e.cadera[1] + ESPESOR, e.hombro[1] + ESPESOR, e.cabeza[1] + L.cabeza] : [];
  return { pies, torso };
}

const suelo = (c) => Math.max(...c.pies.flat(), ...c.torso);

const lerp = (a, b, t) => a + (b - a) * t;
const suave = (t) => t * t * (3 - 2 * t);

function mezcla(a, b, t) {
  const r = {};
  for (const k of POSES.filter((x) => x !== 'aire')) r[k] = lerp(a[k], b[k], t);
  r.aire = t < 0.5 ? a.aire : b.aire;
  return r;
}

// Tramos del ciclo: pausa en cada fotograma y transicion al siguiente (el ultimo vuelve al primero).
function tramos(n, t, pausa) {
  const lista = [];
  for (let i = 0; i < n; i += 1) {
    lista.push({ de: i, a: i, dur: pausa });
    lista.push({ de: i, a: (i + 1) % n, dur: t });
  }
  return lista;
}

export function poseEn(frames, seg, { t = TRANSICION_S, pausa = PAUSA_S } = {}) {
  const lista = tramos(frames.length, t, pausa);
  const total = lista.reduce((s, x) => s + x.dur, 0);
  const pos = ((seg % total) + total) % total;
  let resto = pos;
  for (const x of lista) {
    if (resto <= x.dur) return { pose: x.de === x.a ? frames[x.de] : mezcla(frames[x.de], frames[x.a], suave(resto / x.dur)), fraccion: pos / total };
    resto -= x.dur;
  }
  return { pose: frames[0], fraccion: 0 };
}

const pt = (p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
const linea = (clase, ...puntos) => `<polyline class="${clase}" points="${puntos.map(pt).join(' ')}"/>`;

export function dibujar(anim, pose) {
  const e = esqueleto(pose);
  const ty = SUELO_Y / ESCALA - suelo(contactos(e, pose, anim.espalda));
  const x0 = (anim.x ?? 110) / ESCALA;
  const tx = anim.ancla === 'pie' ? x0 - e.piernas[0].tobillo[0] : x0;
  const P = (p) => [(p[0] + tx) * ESCALA, (p[1] + ty) * ESCALA];
  const q = {
    cadera: P(e.cadera), hombro: P(e.hombro), cabeza: P(e.cabeza),
    piernas: e.piernas.map((l) => ({ rodilla: P(l.rodilla), tobillo: P(l.tobillo), punta: P(l.punta) })),
    brazos: e.brazos.map((b) => ({ codo: P(b.codo), muneca: P(b.muneca) })),
  };
  const props = (anim.atrezzo ?? []).map((a) => {
    if (a.t === 'pared') {
      const x = (x0 + (a.x ?? -0.6)) * ESCALA;
      return `<line class="fig-prop" x1="${x}" y1="8" x2="${x}" y2="${SUELO_Y}"/>`;
    }
    return `<rect class="fig-prop" x="14" y="${SUELO_Y}" width="${ANCHO - 28}" height="4" rx="2"/>`;
  }).join('');
  const lejos = (l, b) => linea('fig-lejos', q.cadera, l.rodilla, l.tobillo, l.punta) + linea('fig-lejos', q.hombro, b.codo, b.muneca);
  const cerca = (l, b) => linea('fig-cuerpo', q.cadera, l.rodilla, l.tobillo, l.punta) + linea('fig-cuerpo', q.hombro, b.codo, b.muneca);
  return `<svg viewBox="0 0 ${ANCHO} ${ALTO}" role="img" aria-label="Movimiento del ejercicio">
    <line class="fig-prop" x1="8" y1="${SUELO_Y + 1}" x2="${ANCHO - 8}" y2="${SUELO_Y + 1}"/>${props}
    ${lejos(q.piernas[1], q.brazos[1])}
    ${linea('fig-cuerpo', q.cadera, q.hombro)}
    <circle class="fig-cabeza" cx="${q.cabeza[0].toFixed(1)}" cy="${q.cabeza[1].toFixed(1)}" r="${(L.cabeza * ESCALA).toFixed(1)}"/>
    ${cerca(q.piernas[0], q.brazos[0])}
  </svg>`;
}

// Anima dentro de `el`. alFraccion(0..1) avisa de en que punto del ciclo va (para iluminar el paso).
// Devuelve la funcion que lo para.
export function animar(el, anim, { alFraccion } = {}) {
  const frames = anim.fotogramas.map(completa);
  const opciones = { t: anim.t ?? TRANSICION_S, pausa: anim.pausa ?? PAUSA_S };
  const t0 = performance.now();
  let raf = 0;
  const cuadro = (ahora) => {
    const { pose, fraccion } = poseEn(frames, (ahora - t0) / 1000, opciones);
    el.innerHTML = dibujar(anim, pose);
    alFraccion?.(fraccion);
    raf = requestAnimationFrame(cuadro);
  };
  raf = requestAnimationFrame(cuadro);
  return () => cancelAnimationFrame(raf);
}
