export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Angulo en el vertice b, en grados (0-180).
export function angulo(a, b, c) {
  const v1x = a.x - b.x, v1y = a.y - b.y, v2x = c.x - b.x, v2y = c.y - b.y;
  const n = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
  if (!n) return 0;
  const cos = Math.min(1, Math.max(-1, (v1x * v2x + v1y * v2y) / n));
  return (Math.acos(cos) * 180) / Math.PI;
}

// Grados respecto a la vertical del vector abajo -> arriba (0 = de pie, 90 = horizontal).
export const inclinacion = (abajo, arriba) =>
  (Math.atan2(Math.abs(arriba.x - abajo.x), abajo.y - arriba.y) * 180) / Math.PI;

// Distancia vertical de p a la recta a-b. Positivo = p por debajo de la recta.
export function offsetLinea(a, b, p) {
  if (Math.abs(b.x - a.x) < 1) return 0;
  const yRecta = a.y + ((b.y - a.y) * (p.x - a.x)) / (b.x - a.x);
  return p.y - yRecta;
}

const LADOS = {
  L: { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27, heel: 29, toe: 31 },
  R: { shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28, heel: 30, toe: 32 },
};

// Puntos del lado mas visible, en pixeles. clave: articulaciones que importan.
export function puntos(lm, W, H, clave) {
  if (!lm || lm.length < 33) return null;
  const vis = (lado) => clave.reduce((s, k) => s + (lm[LADOS[lado][k]].visibility ?? 0), 0) / clave.length;
  const vL = vis('L'), vR = vis('R');
  const lado = vL >= vR ? 'L' : 'R';
  const p = { lado, visible: Math.max(vL, vR) };
  for (const [k, i] of Object.entries(LADOS[lado])) {
    p[k] = { x: lm[i].x * W, y: lm[i].y * H, v: lm[i].visibility ?? 0 };
  }
  return p;
}
