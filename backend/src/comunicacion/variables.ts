/** Variables que se pueden usar en asunto y cuerpo de los correos. */
export const VARIABLES = {
  nombre: 'Nombre del destinatario (contraparte, director/a o estudiante)',
  cargo: 'Cargo del destinatario (solo liceos)',
  liceo: 'Nombre del liceo',
  anio: 'Año del proceso',
  firma: 'Tu firma (se configura en tu perfil)',
  codigo: 'Id del estudiante, ej. 01.006a (solo estudiantes)',
  curso: 'Curso del estudiante (solo estudiantes)',
  documentos_pendientes: 'Lo que le falta entregar al estudiante en su etapa actual, uno por línea (solo estudiantes)',
  estudiantes: 'Lista de los estudiantes del liceo con su curso, si continúan o no y lo que les falta (solo correos a liceos)',
  lista_estudiantes: 'Solo los nombres de los estudiantes invitados del liceo, uno por línea, sin Id ni etapa; ej. para la invitación con el formulario (solo correos a liceos)',
} as const;

const PATRON = /\{\{\s*([a-zA-Z_]+)\s*\}\}/g;

/** Reemplaza {{variable}}. Las variables sin valor quedan vacías; las desconocidas, tal cual. */
export function reemplazarVariables(texto: string, valores: Record<string, string | null | undefined>): string {
  return texto.replace(PATRON, (completo, nombre: string) => {
    const k = nombre.toLowerCase();
    if (!(k in VARIABLES)) return completo;
    return valores[k] ?? '';
  });
}

/**
 * Asunto para mostrar en listas (un envío tiene un asunto por destinatario):
 * reemplaza el año y deja las variables por destinatario como «liceo».
 */
export function asuntoVisible(asunto: string, anio: number | string): string {
  return asunto.replace(PATRON, (completo, nombre: string) => {
    const k = nombre.toLowerCase();
    if (k === 'anio') return String(anio);
    return k in VARIABLES ? `«${k}»` : completo;
  });
}

export function variablesDesconocidas(texto: string): string[] {
  const out = new Set<string>();
  for (const m of texto.matchAll(PATRON)) {
    if (!(m[1].toLowerCase() in VARIABLES)) out.add(m[1]);
  }
  return [...out];
}
