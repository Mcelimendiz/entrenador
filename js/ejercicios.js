// Biblioteca de ejercicios.
// angulo: articulaciones [a, vertice, c] del lado mas visible.
// inicio -> fin: recorrido de la "ida". ida: 'concentrica' | 'excentrica'.
// bajadaMin: segundos minimos de la fase excentrica (null = sin control de tempo).
// checks: fallos de postura evaluados en cada fotograma durante la repeticion.
// musculos: principales trabajados (para contar series semanales por musculo).
import { inclinacion, offsetLinea, dist } from './geo.js';

const tronco = (p) => inclinacion(p.hip, p.shoulder);
const largoTronco = (p) => dist(p.hip, p.shoulder);

const balanceo = (msg, grados = 12) => ({
  id: 'balanceo', msg,
  malo: (p, base) => Math.abs(tronco(p) - base.tronco) > grados,
});

const cadera = {
  id: 'cadera',
  malo: (p) => {
    const o = offsetLinea(p.shoulder, p.ankle, p.hip) / dist(p.shoulder, p.ankle);
    if (o > 0.07) return 'Sube la cadera, aprieta el abdomen';
    if (o < -0.09) return 'Baja la cadera, cuerpo en línea';
    return false;
  },
};

export const EJERCICIOS = [
  // Brazos
  { id: 'curl', musculos: ['biceps'], nombre: 'Curl de bíceps', grupo: 'Brazos', vista: 'De lado',
    angulo: ['shoulder', 'elbow', 'wrist'], inicio: 140, fin: 65, ida: 'concentrica',
    bajadaMin: 1.5, msgRango: 'Sube del todo',
    checks: [
      { id: 'codo', msg: 'Pega el codo al cuerpo',
        malo: (p, base) => Math.abs(p.elbow.x - p.shoulder.x - base.codoX) > 0.3 * largoTronco(p) },
      balanceo('No balancees el tronco'),
    ] },
  { id: 'martillo', musculos: ['biceps', 'antebrazo'], nombre: 'Curl martillo', grupo: 'Brazos', vista: 'De lado',
    angulo: ['shoulder', 'elbow', 'wrist'], inicio: 140, fin: 70, ida: 'concentrica',
    bajadaMin: 1.5, msgRango: 'Sube del todo',
    checks: [balanceo('No balancees el tronco')] },
  { id: 'triceps_polea', musculos: ['triceps'], nombre: 'Extensión de tríceps en polea', grupo: 'Brazos', vista: 'De lado',
    angulo: ['shoulder', 'elbow', 'wrist'], inicio: 100, fin: 155, ida: 'concentrica',
    bajadaMin: 1.2, msgRango: 'Estira el brazo del todo',
    checks: [{ id: 'codo', msg: 'Codos quietos y pegados',
      malo: (p, base) => Math.abs(p.elbow.x - p.shoulder.x - base.codoX) > 0.25 * largoTronco(p) }] },
  { id: 'triceps_frances', musculos: ['triceps'], nombre: 'Extensión de tríceps sobre la cabeza', grupo: 'Brazos', vista: 'De lado',
    angulo: ['shoulder', 'elbow', 'wrist'], inicio: 145, fin: 75, ida: 'excentrica',
    bajadaMin: 1.5, msgRango: 'Baja más el peso detrás de la cabeza', checks: [] },
  { id: 'fondos', musculos: ['triceps', 'pecho'], nombre: 'Fondos', grupo: 'Brazos', vista: 'De lado',
    angulo: ['shoulder', 'elbow', 'wrist'], inicio: 150, fin: 95, ida: 'excentrica',
    bajadaMin: 1.5, msgRango: 'Baja hasta 90 grados de codo', checks: [] },

  // Hombro
  { id: 'press_hombro', musculos: ['deltoide anterior', 'triceps'], nombre: 'Press de hombro', grupo: 'Hombro', vista: 'De lado',
    angulo: ['shoulder', 'elbow', 'wrist'], inicio: 95, fin: 155, ida: 'concentrica',
    bajadaMin: 1.5, msgRango: 'Extiende arriba del todo',
    checks: [balanceo('No arquees la espalda', 12)] },
  { id: 'elevacion_lateral', musculos: ['deltoide lateral'], nombre: 'Elevación lateral', grupo: 'Hombro', vista: 'De frente',
    angulo: ['hip', 'shoulder', 'wrist'], inicio: 30, fin: 75, ida: 'concentrica',
    bajadaMin: 1.5, msgRango: 'Sube hasta la altura del hombro',
    checks: [
      { id: 'alto', msg: 'No subas por encima del hombro',
        malo: (p) => p.wrist.y < p.shoulder.y - 0.25 * largoTronco(p) },
      balanceo('Sin impulso del tronco', 10),
    ] },

  // Espalda
  { id: 'dominadas', musculos: ['dorsal', 'biceps'], nombre: 'Dominadas', grupo: 'Espalda', vista: 'De lado o de frente',
    angulo: ['shoulder', 'elbow', 'wrist'], inicio: 145, fin: 75, ida: 'concentrica',
    bajadaMin: 1.5, msgRango: 'Barbilla por encima de la barra',
    checks: [balanceo('Sin balanceo, cuerpo quieto', 15)] },
  { id: 'jalon', musculos: ['dorsal', 'biceps'], nombre: 'Jalón al pecho', grupo: 'Espalda', vista: 'De lado',
    angulo: ['shoulder', 'elbow', 'wrist'], inicio: 145, fin: 80, ida: 'concentrica',
    bajadaMin: 1.5, msgRango: 'Lleva la barra al pecho',
    checks: [balanceo('No te eches hacia atrás', 15)] },
  { id: 'remo_mancuerna', musculos: ['dorsal', 'espalda alta'], nombre: 'Remo con mancuerna', grupo: 'Espalda', vista: 'De lado',
    angulo: ['shoulder', 'elbow', 'wrist'], inicio: 145, fin: 85, ida: 'concentrica',
    bajadaMin: 1.5, msgRango: 'Lleva la mancuerna a la cadera',
    checks: [balanceo('Mantén el tronco quieto', 12)] },
  { id: 'remo_barra', musculos: ['espalda alta', 'dorsal'], nombre: 'Remo con barra', grupo: 'Espalda', vista: 'De lado',
    angulo: ['shoulder', 'elbow', 'wrist'], inicio: 145, fin: 85, ida: 'concentrica',
    bajadaMin: 1.5, msgRango: 'Lleva la barra al abdomen',
    checks: [balanceo('No levantes el tronco al tirar', 12)] },
  { id: 'peso_muerto_rumano', musculos: ['isquios', 'gluteo'], nombre: 'Peso muerto rumano', grupo: 'Espalda', vista: 'De lado',
    angulo: ['shoulder', 'hip', 'knee'], inicio: 160, fin: 110, ida: 'excentrica',
    bajadaMin: 1.5, msgRango: 'Lleva la cadera más atrás',
    checks: [{ id: 'barra', msg: 'Pega el peso a las piernas',
      malo: (p) => Math.abs(p.wrist.x - p.knee.x) > 0.35 * largoTronco(p) }] },
  { id: 'peso_muerto', musculos: ['gluteo', 'isquios', 'lumbar'], nombre: 'Peso muerto', grupo: 'Espalda', vista: 'De lado',
    angulo: ['shoulder', 'hip', 'knee'], inicio: 160, fin: 100, ida: 'excentrica',
    bajadaMin: 1.0, msgRango: 'Baja la barra hasta el suelo',
    checks: [{ id: 'barra', msg: 'Barra pegada a las piernas',
      malo: (p) => Math.abs(p.wrist.x - p.knee.x) > 0.35 * largoTronco(p) }] },

  // Pecho
  { id: 'flexiones', musculos: ['pecho', 'triceps'], nombre: 'Flexiones', grupo: 'Pecho', vista: 'De lado',
    angulo: ['shoulder', 'elbow', 'wrist'], inicio: 145, fin: 95, ida: 'excentrica',
    bajadaMin: 1.2, msgRango: 'Baja el pecho más cerca del suelo',
    checks: [cadera] },
  { id: 'press_banca', musculos: ['pecho', 'triceps'], nombre: 'Press de banca', grupo: 'Pecho', vista: 'De lado',
    angulo: ['shoulder', 'elbow', 'wrist'], inicio: 145, fin: 95, ida: 'excentrica',
    bajadaMin: 1.5, msgRango: 'Baja la barra hasta el pecho', checks: [] },
  { id: 'press_inclinado', musculos: ['pecho', 'deltoide anterior'], nombre: 'Press inclinado', grupo: 'Pecho', vista: 'De lado',
    angulo: ['shoulder', 'elbow', 'wrist'], inicio: 145, fin: 95, ida: 'excentrica',
    bajadaMin: 1.5, msgRango: 'Baja hasta el pecho', checks: [] },

  // Pierna
  { id: 'sentadilla', musculos: ['cuadriceps', 'gluteo'], nombre: 'Sentadilla', grupo: 'Pierna', vista: 'De lado',
    angulo: ['hip', 'knee', 'ankle'], inicio: 150, fin: 100, ida: 'excentrica',
    bajadaMin: 1.5, msgRango: 'Baja más, cadera a la altura de la rodilla',
    checks: [
      { id: 'tronco', msg: 'Pecho arriba', malo: (p) => tronco(p) > 55 },
      { id: 'talones', msg: 'Apoya bien los talones',
        malo: (p, base) => base.talonY - p.heel.y > 0.12 * largoTronco(p) },
    ] },
  { id: 'sentadilla_goblet', musculos: ['cuadriceps', 'gluteo'], nombre: 'Sentadilla goblet', grupo: 'Pierna', vista: 'De lado',
    angulo: ['hip', 'knee', 'ankle'], inicio: 150, fin: 100, ida: 'excentrica',
    bajadaMin: 1.5, msgRango: 'Baja más',
    checks: [{ id: 'tronco', msg: 'Pecho arriba', malo: (p) => tronco(p) > 45 }] },
  { id: 'zancada', musculos: ['cuadriceps', 'gluteo'], nombre: 'Zancada', grupo: 'Pierna', vista: 'De lado',
    angulo: ['hip', 'knee', 'ankle'], inicio: 150, fin: 105, ida: 'excentrica',
    bajadaMin: 1.2, msgRango: 'Baja hasta que la rodilla casi toque el suelo',
    checks: [{ id: 'tronco', msg: 'Tronco recto', malo: (p) => tronco(p) > 25 }] },
  { id: 'bulgara', musculos: ['cuadriceps', 'gluteo'], nombre: 'Sentadilla búlgara', grupo: 'Pierna', vista: 'De lado',
    angulo: ['hip', 'knee', 'ankle'], inicio: 150, fin: 105, ida: 'excentrica',
    bajadaMin: 1.5, msgRango: 'Baja más', checks: [] },
  { id: 'hip_thrust', musculos: ['gluteo'], nombre: 'Hip thrust', grupo: 'Pierna', vista: 'De lado',
    angulo: ['shoulder', 'hip', 'knee'], inicio: 135, fin: 165, ida: 'concentrica',
    bajadaMin: 1.2, msgRango: 'Sube la cadera hasta alinear', checks: [] },
  { id: 'puente_gluteo', musculos: ['gluteo'], nombre: 'Puente de glúteo', grupo: 'Pierna', vista: 'De lado',
    angulo: ['shoulder', 'hip', 'knee'], inicio: 135, fin: 165, ida: 'concentrica',
    bajadaMin: 1.0, msgRango: 'Sube la cadera del todo', checks: [] },

  // Core y cardio
  { id: 'abdominales', musculos: ['abdomen'], nombre: 'Abdominales (sit-up)', grupo: 'Core', vista: 'De lado',
    angulo: ['shoulder', 'hip', 'knee'], inicio: 120, fin: 75, ida: 'concentrica',
    bajadaMin: 1.0, msgRango: 'Sube más el tronco', checks: [] },
  { id: 'plancha', musculos: ['abdomen'], nombre: 'Plancha', grupo: 'Core', vista: 'De lado', tipo: 'iso',
    enPosicion: (p) => Math.abs(inclinacion(p.ankle, p.shoulder) - 90) < 35,
    checks: [cadera] },
  { id: 'sentadilla_pared', musculos: ['cuadriceps'], nombre: 'Sentadilla en pared', grupo: 'Pierna', vista: 'De lado', tipo: 'iso',
    enPosicion: (p, ang) => ang(['hip', 'knee', 'ankle']) < 130,
    checks: [{ id: 'alto', msg: 'Baja más, rodillas a 90 grados',
      malo: (p, base, ang) => ang(['hip', 'knee', 'ankle']) > 110 }] },
  { id: 'jumping_jacks', musculos: ['cardio'], nombre: 'Jumping jacks', grupo: 'Cardio', vista: 'De frente',
    angulo: ['hip', 'shoulder', 'wrist'], inicio: 45, fin: 120, ida: 'concentrica',
    bajadaMin: null, msgRango: 'Brazos arriba del todo', checks: [] },
];

export const porId = (id) => EJERCICIOS.find((e) => e.id === id);
