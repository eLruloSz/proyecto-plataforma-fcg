/** Variables que se pueden usar en asunto y cuerpo de los correos. */
export const VARIABLES = {
  nombre: 'Nombre del destinatario (contraparte, director/a o estudiante)',
  estimado: '«Estimada» o «Estimado» según el género indicado de la contraparte, director/a o directivo («Estimado/a» si no se indicó)',
  cargo: 'Cargo del destinatario (solo liceos)',
  liceo: 'Nombre del liceo',
  anio: 'Año del proceso',
  firma: 'Tu firma (se configura en tu perfil)',
  codigo: 'Id del estudiante, ej. 01.006a (solo estudiantes)',
  curso: 'Curso del estudiante (solo estudiantes)',
  documentos_pendientes: 'Lo que le falta entregar al estudiante en su etapa actual, uno por línea (solo estudiantes)',
  estudiantes: 'Lista de los estudiantes del liceo con su curso, si continúan o no y lo que les falta (solo correos a liceos)',
  horarios: 'Estudiantes del colegio con su día y hora de entrevista, uno por línea (solo al enviar desde el calendario de entrevistas)',
  fecha_entrevista: 'Día de la entrevista del estudiante, ej. «lunes 14 de diciembre» (solo al enviar desde el calendario de entrevistas)',
  hora_entrevista: 'Hora de la entrevista del estudiante, ej. «10:00» (solo al enviar desde el calendario de entrevistas)',
  fecha_encuentro: 'Día del encuentro online en que quedó inscrito el estudiante, ej. «martes 16 de junio» (solo estudiantes)',
  hora_encuentro: 'Hora de su encuentro online, ej. «18:00» (solo estudiantes)',
  enlace_encuentro: 'Enlace de Teams de su fecha del encuentro online, si se agregó al crear la fecha (solo estudiantes)',
  faltan_encuentro: 'Estudiantes del liceo que aún no eligen fecha del encuentro online, uno por línea; los liceos sin pendientes no reciben el correo (solo correos a liceos)',
  lista_estudiantes: 'Solo los nombres de los estudiantes invitados del liceo, uno por línea, sin Id ni etapa; ej. para la invitación con el formulario (solo correos a liceos)',
} as const;

const PATRON = /\{\{\s*([a-zA-Z_]+)\s*\}\}/g;

/** «atento/a» (o «atenta/o»). */
const ATENTO_A = /\b(a)tent[oa]\s*\/\s*[oa]\b/gi;

/** «Estimado/a» (o «Estimada/o») escrito en el texto del correo. */
const ESTIMADO_A = /\b(e)stimad[oa]\s*\/\s*[oa]\b/gi;

/** Saludo según el género: F → Estimada, M → Estimado, sin indicar → Estimado/a. */
export const saludo = (genero: string | null | undefined) => (genero === 'F' ? 'Estimada' : genero === 'M' ? 'Estimado' : 'Estimado/a');

/**
 * Con el género conocido, cambia «Estimado/a» del texto por «Estimada» o «Estimado»
 * (respeta la mayúscula inicial). Sin género, el texto queda igual.
 */
export function ajustarSaludo(texto: string, genero: string | null | undefined): string {
  if (genero !== 'F' && genero !== 'M') return texto;
  return texto
    .replace(ESTIMADO_A, (_m, e: string) => (e === 'E' ? 'E' : 'e') + (genero === 'F' ? 'stimada' : 'stimado'))
    .replace(ATENTO_A, (_m, a: string) => (a === 'A' ? 'A' : 'a') + (genero === 'F' ? 'tenta' : 'tento'));
}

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
