import * as ExcelJS from 'exceljs';
import { normalizar, valorCelda } from '../nominas/parser';
import { detectarColumnas, Mapeo } from './respuestas-formulario';

/**
 * Lectura de los dos archivos del encuentro online:
 *
 *  1. El Excel de respuestas del formulario de Microsoft Forms donde cada
 *     estudiante elige su horario ("Martes 16 de junio, 18:00 hrs").
 *  2. El informe de asistencia que descarga Microsoft Teams al terminar la
 *     reunión (CSV en UTF-16, separado por tabulaciones, con las secciones
 *     "1. Resumen", "2. Participantes" y "3. Actividades de la reunión").
 */

export const ZONA = 'America/Santiago';

// ---------------------------------------------------------------------------
// Horarios escritos ("Martes 16 de junio, 18:00 hrs")
// ---------------------------------------------------------------------------

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** Minutos que Santiago está desfasado de UTC en ese instante (ej. -240 en invierno). */
function desfaseSantiago(utc: Date): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: ZONA, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(utc).map((x) => [x.type, x.value]));
  const local = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return Math.round((local - utc.getTime()) / 60000);
}

/** Día y hora de Santiago → instante UTC (respeta el horario de verano de Chile). */
export function fechaSantiago(anio: number, mes: number, dia: number, hora: number, minuto: number): Date {
  const comoUtc = Date.UTC(anio, mes - 1, dia, hora, minuto);
  let d = new Date(comoUtc - desfaseSantiago(new Date(comoUtc)) * 60000);
  d = new Date(comoUtc - desfaseSantiago(d) * 60000); // segunda pasada por si cae en el cambio de hora
  return d;
}

/** "2026-06-16 18:00" en hora de Santiago: para comparar una fecha guardada con un horario escrito. */
export function claveSantiago(d: Date): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: ZONA, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

/**
 * "Martes 16 de junio, 18:00 hrs" → 16/06/{anio} 18:00 en Santiago.
 * También "16/06 18:30", "16 de junio 6:30 pm". null si no se entiende.
 */
export function interpretarHorario(texto: string, anio: number): Date | null {
  const t = normalizar(texto);
  let dia: number | null = null;
  let mes: number | null = null;
  const conMes = t.match(/(\d{1,2})\s*(?:de\s+)?(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)/);
  if (conMes) {
    dia = +conMes[1];
    mes = conMes[2] === 'setiembre' ? 9 : MESES.indexOf(conMes[2]) + 1;
  } else {
    const num = t.match(/\b(\d{1,2})[/-](\d{1,2})\b/);
    if (num) { dia = +num[1]; mes = +num[2]; }
  }
  const h = t.match(/(\d{1,2})\s*[:.h]\s*(\d{2})\s*(am|pm|a\.m\.|p\.m\.)?/) ?? t.match(/(\d{1,2})\s*()(am|pm)\b/);
  if (!dia || !mes || !h || mes > 12 || dia > 31) return null;
  let hora = +h[1];
  const minuto = h[2] ? +h[2] : 0;
  if (h[3]?.startsWith('p') && hora < 12) hora += 12;
  if (h[3]?.startsWith('a') && hora === 12) hora = 0;
  if (hora > 23 || minuto > 59) return null;
  return fechaSantiago(anio, mes, dia, hora, minuto);
}

// ---------------------------------------------------------------------------
// 1. Excel del formulario de horarios
// ---------------------------------------------------------------------------

export type CampoInscripcion = 'nombre' | 'apellido1' | 'apellido2' | 'rut' | 'liceo' | 'horario';
export const CAMPOS_INSCRIPCION: CampoInscripcion[] = ['nombre', 'apellido1', 'apellido2', 'rut', 'liceo', 'horario'];
export type MapeoInscripcion = Partial<Record<CampoInscripcion, number | null>>;

export interface RespuestaHorario {
  fila: number;
  nombre: string | null;
  rut: string | null;
  liceo: string | null;
  horario: string | null;
  /** "Hora de finalización" de Forms: para saber cuál respuesta es la última. */
  respondidoEn: Date | null;
}

export async function leerFormularioHorarios(buffer: Buffer, mapeo?: MapeoInscripcion) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as any);
  const ws = wb.worksheets.find((w) => w.actualRowCount > 1) ?? wb.worksheets[0];
  if (!ws) return { hoja: '', columnas: [], mapeo: {} as MapeoInscripcion, respuestas: [] as RespuestaHorario[] };

  const texto = (c: ExcelJS.Cell | undefined) => {
    const v = valorCelda(c);
    if (v === null) return null;
    const t = String(v).replace(/\s+/g, ' ').trim();
    return t === '' ? null : t;
  };
  const columnas: { indice: number; titulo: string; ejemplo: string | null }[] = [];
  ws.getRow(1).eachCell({ includeEmpty: false }, (cell, col) => {
    const titulo = texto(cell);
    if (!titulo) return;
    let ejemplo: string | null = null;
    for (let r = 2; r <= Math.min(ws.rowCount, 30) && !ejemplo; r++) ejemplo = texto(ws.getRow(r).getCell(col));
    columnas.push({ indice: col, titulo, ejemplo });
  });
  const valores = new Map<number, string[]>();
  for (const c of columnas) {
    const vs: string[] = [];
    for (let r = 2; r <= ws.rowCount; r++) { const t = texto(ws.getRow(r).getCell(c.indice)); if (t) vs.push(t); }
    valores.set(c.indice, vs);
  }

  let m: MapeoInscripcion;
  if (mapeo) m = mapeo;
  else {
    const base: Mapeo = detectarColumnas(columnas, valores);
    m = { nombre: base.nombre, apellido1: base.apellido1, apellido2: base.apellido2, rut: base.rut, liceo: base.liceo, horario: null };
    // Horario: la pregunta con "horario", "fecha" o "encuentro" cuyas respuestas se entienden como día y hora.
    const usadas = new Set(Object.values(m).filter((x): x is number => !!x));
    let mejor = 0;
    for (const c of columnas) {
      if (usadas.has(c.indice)) continue;
      const t = normalizar(c.titulo);
      if (['hora de inicio', 'hora de finalizacion', 'hora de la ultima modificacion', 'start time', 'completion time'].includes(t)) continue;
      const vs = valores.get(c.indice) ?? [];
      const entendidos = vs.length ? vs.filter((v) => interpretarHorario(v, 2000)).length / vs.length : 0;
      const p = (/(horario|fecha|encuentro|conectar|dia)/.test(t) ? 2 : 0) + 3 * entendidos;
      if (entendidos >= 0.5 && p > mejor) { mejor = p; m.horario = c.indice; }
    }
  }
  const colFin = columnas.find((c) => ['hora de finalizacion', 'completion time'].includes(normalizar(c.titulo)))?.indice;

  const respuestas: RespuestaHorario[] = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const leer = (campo: CampoInscripcion) => (m[campo] ? texto(row.getCell(m[campo]!)) : null);
    const partes = [leer('nombre'), leer('apellido1'), leer('apellido2')].filter(Boolean);
    const fin = colFin ? row.getCell(colFin).value : null;
    const fila: RespuestaHorario = {
      fila: r,
      nombre: partes.length ? partes.join(' ') : null,
      rut: leer('rut'),
      liceo: leer('liceo'),
      horario: leer('horario'),
      respondidoEn: fin instanceof Date ? fin : null,
    };
    if (fila.nombre || fila.horario) respuestas.push(fila);
  }
  return { hoja: ws.name, columnas, mapeo: m, respuestas };
}

// ---------------------------------------------------------------------------
// 2. Informe de asistencia de Microsoft Teams
// ---------------------------------------------------------------------------

export interface ParticipanteTeams {
  /** Nombre tal como aparece en Teams, sin "(No comprobado)". */
  nombre: string;
  email: string | null;
  rol: string | null;
  minutos: number;
  primeraEntrada: string | null;
}

export interface InformeTeams {
  titulo: string | null;
  /** Texto de "Hora de inicio" del resumen, tal cual (ej. "8/07/26, 5:52:13 PM"). */
  inicio: string | null;
  /** Fechas posibles de la reunión (el formato d/m o m/d depende del idioma de Teams). */
  fechasPosibles: { anio: number; mes: number; dia: number }[];
  duracionMinutos: number | null;
  participantes: ParticipanteTeams[];
}

/** UTF-16 (como lo descarga Teams) o UTF-8, con o sin BOM. */
function decodificar(buffer: Buffer): string {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return buffer.subarray(2).toString('utf16le');
  if (buffer[0] === 0xfe && buffer[1] === 0xff) {
    const b = Buffer.from(buffer.subarray(2));
    for (let i = 0; i + 1 < b.length; i += 2) { const x = b[i]; b[i] = b[i + 1]; b[i + 1] = x; }
    return b.toString('utf16le');
  }
  // UTF-16 sin BOM: muchos bytes 0 en posiciones impares.
  const muestra = buffer.subarray(0, 200);
  let ceros = 0;
  for (let i = 1; i < muestra.length; i += 2) if (muestra[i] === 0) ceros++;
  if (muestra.length > 10 && ceros > muestra.length / 4) return buffer.toString('utf16le');
  const t = buffer.toString('utf8');
  return t.charCodeAt(0) === 0xfeff ? t.slice(1) : t;
}

/** Separa una línea por tabulación; si no hay, como CSV con comas y comillas. */
function celdas(linea: string): string[] {
  if (linea.includes('\t')) return linea.split('\t').map((x) => x.trim().replace(/^"(.*)"$/, '$1'));
  const out: string[] = [];
  let actual = '';
  let comillas = false;
  for (let i = 0; i < linea.length; i++) {
    const ch = linea[i];
    if (ch === '"') { if (comillas && linea[i + 1] === '"') { actual += '"'; i++; } else comillas = !comillas; }
    else if (ch === ',' && !comillas) { out.push(actual.trim()); actual = ''; }
    else actual += ch;
  }
  out.push(actual.trim());
  return out;
}

/** "52 min 17 s", "1 h 3 min", "1h 2m 3s", "00:52:17" → minutos. */
export function minutosDe(texto: string | null | undefined): number {
  if (!texto) return 0;
  const t = texto.toLowerCase();
  const reloj = t.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (reloj) return reloj[3] !== undefined ? +reloj[1] * 60 + +reloj[2] + +reloj[3] / 60 : +reloj[1] + +reloj[2] / 60;
  const h = t.match(/(\d+)\s*h/);
  const m = t.match(/(\d+)\s*m(?:in)?\b/);
  const s = t.match(/(\d+)\s*s(?:eg)?\b/);
  return (h ? +h[1] * 60 : 0) + (m ? +m[1] : 0) + (s ? +s[1] / 60 : 0);
}

const SUFIJOS_TEAMS = /\s*\((no comprobado|sin comprobar|unverified|invitado|guest|externo|external|invitada)\)\s*/gi;

export function leerInformeTeams(buffer: Buffer): InformeTeams {
  const lineas = decodificar(buffer).split(/\r?\n/);
  const filas = lineas.map(celdas);
  const clave = (s: string | undefined) => normalizar(s ?? '');

  // Resumen: "Título de la reunión", "Hora de inicio", "Duración de la reunión" (o en inglés).
  let titulo: string | null = null;
  let inicio: string | null = null;
  let duracion: number | null = null;
  for (const f of filas) {
    const k = clave(f[0]);
    if (!f[1]) continue;
    if (!titulo && (k === 'titulo de la reunion' || k === 'meeting title')) titulo = f[1];
    if (!inicio && (k === 'hora de inicio' || k === 'start time' || k === 'meeting start time')) inicio = f[1];
    if (duracion === null && (k === 'duracion de la reunion' || k === 'meeting duration')) duracion = Math.round(minutosDe(f[1]));
  }

  // Participantes: la primera tabla con "Nombre" y una columna de duración.
  const esEncabezado = (f: string[]) => {
    const ks = f.map(clave);
    return (ks.includes('nombre') || ks.includes('name') || ks.includes('full name'))
      && ks.some((k) => k.startsWith('duracion') || k.includes('duration'));
  };
  const ini = filas.findIndex(esEncabezado);
  const participantes: ParticipanteTeams[] = [];
  if (ini >= 0) {
    const ks = filas[ini].map(clave);
    const col = (...nombres: string[]) => ks.findIndex((k) => nombres.some((n) => k === n || k.startsWith(n)));
    const cNombre = col('nombre', 'name', 'full name');
    const cDur = col('duracion de la reunion', 'duracion', 'in-meeting duration', 'duration');
    const cEmail = col('correo electronico', 'email');
    const cRol = col('rol', 'role');
    const cEntrada = col('primera entrada', 'hora de entrada', 'first join', 'join time');
    for (let i = ini + 1; i < filas.length; i++) {
      const f = filas[i];
      if (!f.some((x) => x)) break; // línea en blanco: termina la sección
      if (/^\d+\.\s/.test(f[0] ?? '') && f.filter((x) => x).length === 1) break; // "3. Actividades…"
      const nombre = (f[cNombre] ?? '').replace(SUFIJOS_TEAMS, ' ').replace(/\s+/g, ' ').trim();
      if (!nombre) continue;
      participantes.push({
        nombre,
        email: cEmail >= 0 && f[cEmail] ? f[cEmail].toLowerCase() : null,
        rol: cRol >= 0 ? f[cRol] || null : null,
        minutos: Math.round(minutosDe(f[cDur])),
        primeraEntrada: cEntrada >= 0 ? f[cEntrada] || null : null,
      });
    }
  }

  // "8/07/26, 5:52:13 PM": puede ser 8 de julio (es-CL) o 7 de agosto (en-US).
  const fechasPosibles: InformeTeams['fechasPosibles'] = [];
  const fm = inicio?.match(/(\d{1,4})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (fm) {
    let [a, b, c] = [+fm[1], +fm[2], +fm[3]];
    if (fm[1].length === 4) fechasPosibles.push({ anio: a, mes: b, dia: c });
    else {
      if (c < 100) c += 2000;
      if (b <= 12 && a <= 31) fechasPosibles.push({ anio: c, mes: b, dia: a });
      if (a <= 12 && b <= 31 && a !== b) fechasPosibles.push({ anio: c, mes: a, dia: b });
    }
  }
  return { titulo, inicio, fechasPosibles, duracionMinutos: duracion, participantes };
}
