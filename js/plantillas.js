// Entrenamientos para probar: plantillas genericas para el entreno libre (sin peso: lo pones tu en la serie).
// La rutina del dia la sigue creando el entrenador con tus datos.
export const FILTROS = [
  { id: 'todos', t: 'Todos' },
  { id: 'corto', t: '20 min o menos' },
  { id: 'cuerpo', t: 'Cuerpo completo' },
  { id: 'torso', t: 'Torso' },
  { id: 'pierna', t: 'Pierna' },
  { id: 'hyrox', t: 'Hyrox' },
];

const e = (id, series, reps, descanso, extra = {}) => ({ id, series, reps, descanso, ...extra });
const iso = (id, series, segundos, descanso) => ({ id, series, segundos, descanso });

export const PLANTILLAS = [
  { id: 'expres', nombre: 'Cuerpo completo exprés', nivel: 'Mancuernas', tags: ['cuerpo', 'corto'],
    ejercicios: [e('sentadilla_goblet', 3, 10, 45), e('flexiones', 3, 10, 45), e('remo_mancuerna', 3, 10, 45), iso('plancha', 2, 30, 30)] },
  { id: 'empuje', nombre: 'Día de empuje', nivel: 'Gimnasio', tags: ['torso'],
    ejercicios: [e('press_banca', 4, 8, 120), e('press_inclinado', 3, 10, 90), e('press_hombro', 3, 10, 90), e('elevacion_lateral', 3, 12, 60), e('triceps_polea', 3, 12, 60)] },
  { id: 'tiron', nombre: 'Día de tirón', nivel: 'Gimnasio', tags: ['torso'],
    ejercicios: [e('dominadas', 4, 6, 120), e('remo_barra', 4, 8, 90), e('jalon', 3, 10, 90), e('curl', 3, 10, 60), e('martillo', 3, 12, 60)] },
  { id: 'pierna', nombre: 'Pierna fuerte', nivel: 'Gimnasio', tags: ['pierna'],
    ejercicios: [e('sentadilla', 4, 6, 150), e('peso_muerto_rumano', 3, 8, 120), e('bulgara', 3, 8, 90), e('hip_thrust', 3, 10, 90)] },
  { id: 'hyrox', nombre: 'Motor Hyrox', nivel: 'Peso corporal', tags: ['hyrox', 'cuerpo'],
    ejercicios: [e('jumping_jacks', 4, 40, 30), e('zancada', 4, 12, 45), e('flexiones', 4, 12, 45), iso('sentadilla_pared', 3, 45, 45)] },
  { id: 'core', nombre: 'Core exprés', nivel: 'Peso corporal', tags: ['corto', 'cuerpo'],
    ejercicios: [iso('plancha', 3, 40, 40), e('abdominales', 3, 15, 40), e('puente_gluteo', 3, 15, 40)] },
];

const SEG_POR_REP = 3.5;

// Minutos aproximados: trabajo + descansos entre series.
export function minutos(ejercicios) {
  const seg = ejercicios.reduce((t, x) => {
    const reps = x.reps ?? x.rango?.[1] ?? 10;
    const trabajo = x.segundos ?? reps * SEG_POR_REP;
    return t + x.series * trabajo + Math.max(0, x.series - 1) * (x.descanso ?? 90);
  }, 0);
  return Math.max(5, Math.round(seg / 60 / 5) * 5);
}

export const totalSeries = (ejercicios) => ejercicios.reduce((t, x) => t + (x.series ?? 3), 0);
