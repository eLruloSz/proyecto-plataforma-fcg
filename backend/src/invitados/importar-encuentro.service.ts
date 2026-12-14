import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ProcesoActualService } from '../common/proceso-actual.service';
import { AuditoriaService } from '../common/auditoria.service';
import { normalizarRut } from '../common/rut';
import { filas as filasDe } from '../common/sql';
import { InvitadosService } from './invitados.service';
import { mismaPalabra, palabrasNombre, puntajeNombre, reconocerLiceo } from './respuestas-formulario';
import {
  CAMPOS_INSCRIPCION, claveSantiago, interpretarHorario, leerFormularioHorarios, leerInformeTeams, MapeoInscripcion,
} from './encuentro-archivos';

interface Estudiante {
  id: string; codigo: string; nombres: string; apellido_paterno: string; apellido_materno: string | null;
  liceo_id: string; liceo_codigo: string; liceo: string; rut: string | null; estado: string;
  en_encuentro: boolean; encuentro_evento_id: string | null; asistio_encuentro: boolean | null;
}
interface Evento { id: string; fecha: Date; enlace: string | null }

const FUERA = ['NO_CONTINUA', 'DESISTIO'];

/** Asignación de un estudiante a una fecha: una que ya existe o una nueva (se crea al guardar). */
export interface AsignacionEncuentro { postulacionId: string; eventoId?: string; nuevaFecha?: string }

/**
 * Encuentro online a partir de los archivos del cliente:
 *
 *  - Inscripciones: el Excel del formulario de Microsoft Forms donde cada estudiante
 *    elige su horario. Se calza cada respuesta con un estudiante (RUT, o liceo + nombre)
 *    y cada horario con una fecha del encuentro (o se propone crearla).
 *  - Asistencia: el informe que descarga Microsoft Teams de cada sesión. En Teams cada
 *    uno escribe su nombre como quiere ("Tiare", "anahis cid"), así que se sugiere a
 *    quién corresponde cada nombre y la fundación lo confirma antes de guardar.
 *
 * En los dos casos, previsualizar no guarda nada.
 */
@Injectable()
export class ImportarEncuentroService {
  constructor(
    private readonly ds: DataSource,
    private readonly proceso: ProcesoActualService,
    private readonly auditoria: AuditoriaService,
    private readonly invitados: InvitadosService,
  ) {}

  private async estudiantes(procesoId: string): Promise<Estudiante[]> {
    return this.ds.query(
      `SELECT p.id, p.codigo, pe.nombres, pe.apellido_paterno, pe.apellido_materno, pe.rut, p.estado,
              l.id AS liceo_id, l.codigo AS liceo_codigo, l.nombre AS liceo,
              COALESCE(et.clave = 'ENCUENTRO', FALSE) AS en_encuentro, p.encuentro_evento_id, p.asistio_encuentro
         FROM postulaciones p
         JOIN personas pe ON pe.id = p.persona_id
         JOIN liceos l ON l.id = p.liceo_id
         LEFT JOIN etapas et ON et.id = p.etapa_id
        WHERE p.proceso_id = $1
        ORDER BY p.correlativo`, [procesoId]);
  }

  private async eventos(procesoId: string): Promise<Evento[]> {
    return this.ds.query(
      `SELECT id, fecha, enlace FROM eventos WHERE proceso_id = $1 AND tipo = 'ENCUENTRO_ONLINE' ORDER BY fecha`, [procesoId]);
  }

  private async etapaHabilitada(procesoId: string) {
    const [{ habilitado }] = await this.ds.query(
      `SELECT EXISTS (SELECT 1 FROM etapas WHERE proceso_id = $1 AND clave = 'ENCUENTRO' AND estado <> 'PENDIENTE') AS habilitado`,
      [procesoId]);
    if (!habilitado) throw new BadRequestException('El encuentro online se habilita cuando se activa su etapa.');
  }

  private resumen(e: Estudiante) {
    return {
      id: e.id, codigo: e.codigo,
      nombre: [e.nombres, e.apellido_paterno, e.apellido_materno].filter(Boolean).join(' '),
      liceo: `${e.liceo_codigo}. ${e.liceo}`,
      encuentroEventoId: e.encuentro_evento_id,
    };
  }

  // =========================================================================
  // 1. Inscripciones desde el formulario de horarios
  // =========================================================================

  async previsualizarInscripciones(file: Express.Multer.File, mapeoTexto?: string) {
    if (!file) throw new BadRequestException('Adjunta el Excel con las respuestas del formulario.');
    if (!/\.xlsx$/i.test(file.originalname)) {
      throw new BadRequestException('El archivo debe ser .xlsx (en Microsoft Forms: "Abrir resultados en Excel" y descargar una copia).');
    }
    let mapeo: MapeoInscripcion | undefined;
    if (mapeoTexto) {
      try {
        const m = JSON.parse(mapeoTexto);
        mapeo = Object.fromEntries(CAMPOS_INSCRIPCION.map((c) => [c, Number.isInteger(m?.[c]) && m[c] > 0 ? m[c] : null]));
      } catch { throw new BadRequestException('Las columnas elegidas no son válidas.'); }
    }
    let lectura;
    try { lectura = await leerFormularioHorarios(file.buffer, mapeo); }
    catch { throw new BadRequestException('No se pudo leer el archivo. ¿Es el Excel descargado desde Microsoft Forms?'); }

    const p = await this.proceso.obtener();
    const todos = await this.estudiantes(p.id);
    const eventos = await this.eventos(p.id);
    const liceos = [...new Map(todos.map((e) => [e.liceo_id, { id: e.liceo_id, codigo: e.liceo_codigo, nombre: e.liceo }])).values()];
    const porRut = new Map(todos.filter((e) => e.rut).map((e) => [e.rut!, e]));
    const eventoPorClave = new Map(eventos.map((e) => [claveSantiago(new Date(e.fecha)), e]));

    // Horarios distintos que aparecen en el archivo, con la fecha que les corresponde.
    const horarios = new Map<string, { texto: string; fecha: string | null; eventoId: string | null; respuestas: number }>();
    for (const r of lectura.respuestas) {
      if (!r.horario) continue;
      const h = horarios.get(r.horario);
      if (h) { h.respuestas++; continue; }
      const f = interpretarHorario(r.horario, p.anio);
      horarios.set(r.horario, {
        texto: r.horario, fecha: f ? f.toISOString() : null,
        eventoId: f ? eventoPorClave.get(claveSantiago(f))?.id ?? null : null, respuestas: 1,
      });
    }

    const filas = lectura.respuestas.map((r) => {
      const avisos: string[] = [];
      // El número del formulario ("1. Colegio …") puede no ser el código del liceo en el sistema:
      // primero se busca por el nombre y solo si no se reconoce, por el número.
      const sinNumero = r.liceo?.replace(/^\s*\d{1,3}\s*[.)-]?\s*/, '') ?? null;
      const liceo = reconocerLiceo(sinNumero, liceos) ?? reconocerLiceo(r.liceo, liceos);
      if (r.liceo && !liceo) avisos.push(`No se reconoció el colegio "${r.liceo}"; se buscó en todos.`);
      if (!r.horario) avisos.push('No eligió horario.');
      else if (!horarios.get(r.horario)?.fecha) avisos.push(`No se entendió el horario "${r.horario}".`);

      const palabras = palabrasNombre(r.nombre);
      const rut = r.rut ? normalizarRut(r.rut) : null;
      const delRut = rut ? porRut.get(rut) ?? null : null;
      let calce: 'CALZA' | 'AMBIGUO' | 'SIN_CALCE' = 'SIN_CALCE';
      let elegido: Estudiante | null = null;
      let candidatos: Estudiante[] = [];
      if (delRut && (!palabras.length || puntajeNombre(palabras, delRut) > 0)) { elegido = delRut; calce = 'CALZA'; }
      else {
        const buscar = (lista: Estudiante[]) => {
          const pj = lista.map((i) => ({ i, p: puntajeNombre(palabras, i) })).filter((x) => x.p > 0);
          const max = Math.max(0, ...pj.map((x) => x.p));
          return pj.filter((x) => x.p === max).map((x) => x.i);
        };
        candidatos = liceo ? buscar(todos.filter((i) => i.liceo_id === liceo.id)) : [];
        if (!candidatos.length) {
          candidatos = buscar(todos);
          if (candidatos.length && liceo) avisos.push(`El nombre calza con un estudiante de otro colegio (${candidatos[0].liceo_codigo}. ${candidatos[0].liceo}).`);
        }
        // Entre varios iguales, preferir a los que siguen en el proceso.
        if (candidatos.length > 1) {
          const vivos = candidatos.filter((c) => !FUERA.includes(c.estado));
          if (vivos.length === 1) candidatos = vivos;
        }
        if (candidatos.length === 1) { elegido = candidatos[0]; calce = 'CALZA'; candidatos = []; }
        else if (candidatos.length > 1) calce = 'AMBIGUO';
      }
      if (elegido && FUERA.includes(elegido.estado)) avisos.push('Este estudiante ya no sigue en el proceso.');
      else if (elegido && !elegido.en_encuentro) avisos.push('Este estudiante no está en la etapa del encuentro online.');

      return {
        fila: r.fila,
        respuesta: { nombre: r.nombre, liceo: r.liceo, horario: r.horario, rut: r.rut },
        respondidoEn: r.respondidoEn ? r.respondidoEn.toISOString() : null,
        liceo: liceo ? `${liceo.codigo}. ${liceo.nombre}` : null,
        calce,
        invitado: elegido ? this.resumen(elegido) : null,
        candidatos: candidatos.map((c) => this.resumen(c)),
        avisos,
        repetida: false,
      };
    });

    // Si alguien respondió dos veces, vale la última respuesta (por hora de envío; si no hay, la fila más abajo).
    const momento = (f: (typeof filas)[number]) => (f.respondidoEn ? Date.parse(f.respondidoEn) : 0) * 1e5 + f.fila;
    const ultima = new Map<string, (typeof filas)[number]>();
    for (const f of filas) if (f.invitado && (!ultima.get(f.invitado.id) || momento(f) > momento(ultima.get(f.invitado.id)!))) ultima.set(f.invitado.id, f);
    for (const f of filas) {
      const u = f.invitado ? ultima.get(f.invitado.id) : undefined;
      if (u && u !== f) {
        f.repetida = true;
        f.avisos.push(`Respondió más de una vez: se usa su respuesta de la fila ${u.fila}${u.respuesta.horario !== f.respuesta.horario ? ` (${u.respuesta.horario})` : ''}.`);
      }
    }

    // Los que siguen en la etapa del encuentro y no respondieron el formulario.
    const respondieron = new Set(filas.filter((f) => f.invitado).map((f) => f.invitado!.id));
    const sinResponder = todos.filter((e) => e.en_encuentro && !FUERA.includes(e.estado) && !respondieron.has(e.id)).map((e) => this.resumen(e));

    const cuenta = (c: string) => filas.filter((f) => f.calce === c && !f.repetida).length;
    return {
      hoja: lectura.hoja,
      columnas: lectura.columnas,
      mapeo: lectura.mapeo,
      horarios: [...horarios.values()],
      fechas: eventos.map((e) => ({ id: e.id, fecha: new Date(e.fecha).toISOString() })),
      resumen: {
        respuestas: filas.length, calzan: cuenta('CALZA'), ambiguas: cuenta('AMBIGUO'),
        sinCalce: cuenta('SIN_CALCE'), repetidas: filas.filter((f) => f.repetida).length,
      },
      filas,
      sinResponder,
    };
  }

  /** Inscribe a cada estudiante en su fecha. Las fechas nuevas se crean primero (una por horario). */
  async confirmarInscripciones(asignaciones: AsignacionEncuentro[], usuarioId: string) {
    const procesoId = await this.proceso.id();
    await this.etapaHabilitada(procesoId);
    const ids = asignaciones.map((a) => a.postulacionId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('Hay un estudiante elegido en más de una fila.');
    for (const a of asignaciones) {
      if (!a.eventoId === !a.nuevaFecha) throw new BadRequestException('Cada estudiante necesita una fecha.');
      if (a.nuevaFecha && Number.isNaN(Date.parse(a.nuevaFecha))) throw new BadRequestException('Una de las fechas nuevas no es válida.');
    }
    const eventos = await this.eventos(procesoId);
    const validos = new Set(eventos.map((e) => e.id));
    if (asignaciones.some((a) => a.eventoId && !validos.has(a.eventoId))) throw new NotFoundException('Una de las fechas del encuentro ya no existe.');
    const [{ n }] = await this.ds.query(
      `SELECT COUNT(*)::int AS n FROM postulaciones WHERE id = ANY($1::uuid[]) AND proceso_id = $2`, [ids, procesoId]);
    if (n !== ids.length) throw new BadRequestException('Uno de los estudiantes ya no existe.');

    let creadas = 0;
    let movidos = 0;
    await this.ds.transaction(async (em) => {
      // Fechas nuevas: una por instante (si ya existe una a esa hora, se usa esa).
      const porInstante = new Map(eventos.map((e) => [new Date(e.fecha).getTime(), e.id]));
      for (const a of asignaciones.filter((x) => x.nuevaFecha)) {
        const t = Date.parse(a.nuevaFecha!);
        if (!porInstante.has(t)) {
          const [ev] = await em.query(
            `INSERT INTO eventos (proceso_id, tipo, fecha) VALUES ($1, 'ENCUENTRO_ONLINE', $2) RETURNING id`, [procesoId, new Date(t).toISOString()]);
          porInstante.set(t, ev.id);
          creadas++;
        }
        a.eventoId = porInstante.get(t);
      }
      for (const a of asignaciones) {
        // Si cambia de fecha, la asistencia que tenía era de la otra fecha: se borra.
        const r = await em.query(
          `UPDATE postulaciones SET encuentro_evento_id = $2,
                  asistio_encuentro = CASE WHEN encuentro_evento_id = $2 THEN asistio_encuentro ELSE NULL END
            WHERE id = $1 AND proceso_id = $3 AND encuentro_evento_id IS DISTINCT FROM $2
           RETURNING id`, [a.postulacionId, a.eventoId, procesoId]);
        if (filasDe(r).length) movidos++;
      }
      await this.auditoria.registrar(usuarioId, 'IMPORTAR_INSCRIPCIONES_ENCUENTRO', 'eventos', null,
        { estudiantes: asignaciones.length, cambiados: movidos, fechasCreadas: creadas }, em);
    });
    return { inscritos: asignaciones.length, cambiados: movidos, fechasCreadas: creadas, encuentros: await this.invitados.encuentros() };
  }

  /** Cambia el enlace de Teams (y opcionalmente el día y hora) de una fecha ya creada. */
  async editarFecha(eventoId: string, cambios: { enlace?: string | null; fecha?: string }, usuarioId: string) {
    const procesoId = await this.proceso.id();
    const r = await this.ds.query(
      `UPDATE eventos SET enlace = CASE WHEN $3::boolean THEN $4 ELSE enlace END,
                          fecha  = COALESCE($5::timestamptz, fecha)
        WHERE id = $1 AND proceso_id = $2 AND tipo = 'ENCUENTRO_ONLINE' RETURNING id`,
      [eventoId, procesoId, cambios.enlace !== undefined, cambios.enlace?.trim() || null, cambios.fecha ?? null]);
    if (!filasDe(r).length) throw new NotFoundException('La fecha del encuentro no existe.');
    await this.auditoria.registrar(usuarioId, 'EDITAR_ENCUENTRO', 'eventos', eventoId, cambios);
    return this.invitados.encuentros();
  }

  // =========================================================================
  // 2. Asistencia desde el informe de Teams
  // =========================================================================

  async previsualizarTeams(eventoId: string, file: Express.Multer.File) {
    if (!file) throw new BadRequestException('Adjunta el informe de asistencia de Teams.');
    if (!/\.(csv|txt)$/i.test(file.originalname)) {
      throw new BadRequestException('El archivo debe ser el .csv que descarga Teams (Asistencia → Descargar).');
    }
    const p = await this.proceso.obtener();
    const eventos = await this.eventos(p.id);
    const evento = eventos.find((e) => e.id === eventoId);
    if (!evento) throw new NotFoundException('La fecha del encuentro no existe.');
    const informe = leerInformeTeams(file.buffer);
    if (!informe.participantes.length) {
      throw new BadRequestException('No se encontró la lista de participantes. ¿Es el informe de asistencia descargado desde Teams?');
    }

    // Otra fecha del encuentro que coincide con el día del informe (por si se eligió la fecha equivocada).
    const dia = (d: Date) => claveSantiago(d).slice(0, 10);
    const diasInforme = informe.fechasPosibles.map((f) => `${f.anio}-${String(f.mes).padStart(2, '0')}-${String(f.dia).padStart(2, '0')}`);
    const coincide = diasInforme.includes(dia(new Date(evento.fecha)));
    const otra = !coincide ? eventos.find((e) => diasInforme.includes(dia(new Date(e.fecha)))) ?? null : null;

    const todos = (await this.estudiantes(p.id)).filter((e) => !FUERA.includes(e.estado));
    const inscritos = todos.filter((e) => e.encuentro_evento_id === eventoId);
    const equipo: { email: string }[] = await this.ds.query(`SELECT lower(email) AS email FROM usuarios WHERE email IS NOT NULL`);
    const correosEquipo = new Set(equipo.map((u) => u.email));
    const dominioFundacion = informe.participantes.find((x) => /organiza/i.test(x.rol ?? ''))?.email?.split('@')[1] ?? null;

    /** Parecido entre el nombre de Teams y un estudiante: palabras que coinciden (los apellidos pesan más). */
    const parecido = (palabras: string[], e: Estudiante) => {
      const fuerte = puntajeNombre(palabras, e);
      if (fuerte) return 10 + fuerte;
      const esta = (w: string) => palabras.some((r) => mismaPalabra(r, w));
      const nombres = palabrasNombre(e.nombres).filter(esta).length;
      const apellidos = [...palabrasNombre(e.apellido_paterno), ...palabrasNombre(e.apellido_materno)].filter(esta).length;
      return apellidos * 2 + nombres;
    };
    const mejores = (palabras: string[], lista: Estudiante[]) => {
      const pj = lista.map((e) => ({ e, p: parecido(palabras, e) })).filter((x) => x.p > 0);
      const max = Math.max(0, ...pj.map((x) => x.p));
      return { max, lista: pj.filter((x) => x.p === max).map((x) => x.e) };
    };

    const filas = informe.participantes.map((pt, i) => {
      const avisos: string[] = [];
      const esEquipo = /organiza/i.test(pt.rol ?? '') || (!!pt.email && (correosEquipo.has(pt.email)
        || (!!dominioFundacion && pt.email.endsWith(`@${dominioFundacion}`))));
      const palabras = palabrasNombre(pt.nombre);
      let calce: 'CALZA' | 'SUGERENCIA' | 'AMBIGUO' | 'SIN_CALCE' | 'EQUIPO' = 'SIN_CALCE';
      let elegido: Estudiante | null = null;
      let candidatos: Estudiante[] = [];
      if (esEquipo) calce = 'EQUIPO';
      else if (palabras.length) {
        // Primero entre los inscritos en esta fecha; si no aparece, entre todos.
        const deFecha = mejores(palabras, inscritos);
        const deTodos = mejores(palabras, todos);
        const usar = deFecha.lista.length && deFecha.max >= deTodos.max ? deFecha : deTodos;
        if (usar.lista.length === 1) {
          elegido = usar.lista[0];
          calce = usar.max >= 10 ? 'CALZA' : 'SUGERENCIA';
          if (calce === 'SUGERENCIA') avisos.push('En Teams solo aparece parte del nombre: confirma que sea este estudiante.');
        } else if (usar.lista.length > 1) { calce = 'AMBIGUO'; candidatos = usar.lista.slice(0, 15); }
      }
      if (elegido && elegido.encuentro_evento_id !== eventoId) {
        avisos.push(elegido.encuentro_evento_id ? 'Estaba inscrito en otra fecha: al guardar queda en esta.' : 'No estaba inscrito: al guardar queda inscrito en esta fecha.');
      }
      return {
        fila: i + 1,
        teams: { nombre: pt.nombre, email: pt.email, rol: pt.rol, minutos: pt.minutos, entrada: pt.primeraEntrada },
        calce,
        invitado: elegido ? this.resumen(elegido) : null,
        candidatos: candidatos.map((c) => this.resumen(c)),
        avisos,
      };
    });

    return {
      reunion: { titulo: informe.titulo, inicio: informe.inicio, duracionMinutos: informe.duracionMinutos },
      fecha: { id: evento.id, fecha: new Date(evento.fecha).toISOString(), coincide, otra: otra ? { id: otra.id, fecha: new Date(otra.fecha).toISOString() } : null },
      inscritos: inscritos.map((e) => this.resumen(e)),
      filas,
    };
  }

  /**
   * Guarda la asistencia de una fecha:
   *  - `presentes` quedan "asistió" (si no estaban inscritos en esta fecha, se inscriben en ella);
   *  - con `marcarAusentes`, los inscritos de la fecha que no están en la lista quedan "no asistió".
   */
  async confirmarTeams(eventoId: string, presentes: string[], marcarAusentes: boolean, usuarioId: string) {
    const procesoId = await this.proceso.id();
    await this.etapaHabilitada(procesoId);
    const [ev] = await this.ds.query(
      `SELECT 1 FROM eventos WHERE id = $1 AND proceso_id = $2 AND tipo = 'ENCUENTRO_ONLINE'`, [eventoId, procesoId]);
    if (!ev) throw new NotFoundException('La fecha del encuentro no existe.');
    const unicos = [...new Set(presentes)];
    let asistieron = 0;
    let ausentes = 0;
    let inscritosNuevos = 0;
    await this.ds.transaction(async (em) => {
      const nuevos = await em.query(
        `UPDATE postulaciones SET encuentro_evento_id = $1
          WHERE id = ANY($2::uuid[]) AND proceso_id = $3 AND encuentro_evento_id IS DISTINCT FROM $1 RETURNING id`,
        [eventoId, unicos, procesoId]);
      inscritosNuevos = filasDe(nuevos).length;
      const a = await em.query(
        `UPDATE postulaciones SET asistio_encuentro = TRUE
          WHERE id = ANY($2::uuid[]) AND encuentro_evento_id = $1 AND proceso_id = $3 RETURNING id`,
        [eventoId, unicos, procesoId]);
      asistieron = filasDe(a).length;
      if (marcarAusentes) {
        const n = await em.query(
          `UPDATE postulaciones SET asistio_encuentro = FALSE
            WHERE encuentro_evento_id = $1 AND proceso_id = $3 AND NOT (id = ANY($2::uuid[]))
              AND estado NOT IN ('NO_CONTINUA', 'DESISTIO') RETURNING id`,
          [eventoId, unicos, procesoId]);
        ausentes = filasDe(n).length;
      }
      await this.auditoria.registrar(usuarioId, 'ASISTENCIA_ENCUENTRO_TEAMS', 'eventos', eventoId,
        { asistieron, ausentes, inscritosNuevos }, em);
    });
    return { asistieron, ausentes, inscritosNuevos, encuentros: await this.invitados.encuentros() };
  }
}
