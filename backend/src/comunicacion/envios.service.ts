import { BadRequestException, Injectable, Logger, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ProcesoActualService } from '../common/proceso-actual.service';
import { AuditoriaService } from '../common/auditoria.service';
import { ArchivosService } from '../common/archivos.service';
import { HitosService, HITO_RESPUESTA_POR_PROPOSITO, hitosDeEnvio } from '../hitos/hitos.service';
import { ErrorCorreo, MailerService, limpiarMessageId } from './mailer.service';
import { ajustarSaludo, asuntoVisible, reemplazarVariables, saludo, variablesDesconocidas } from './variables';
import { filas } from '../common/sql';

export type Grupo = 'CONTRAPARTES' | 'DIRECTORES' | 'LICEO' | 'POSTULANTES' | 'DIRECTIVOS';

export interface SolicitudEnvio {
  grupo: Grupo;
  proposito?: string;
  asunto: string;
  cuerpo: string;
  plantillaId?: string;
  adjuntoIds?: string[];
  /** LICEO: liceos elegidos. CONTRAPARTES/DIRECTORES: restringe a estos liceos (opcional). */
  liceoIds?: string[];
  /** POSTULANTES: estudiantes elegidos (si no viene, todos los invitados con email). */
  postulacionIds?: string[];
  /** DIRECTIVOS: correos escritos a mano, además de las cuentas de solo lectura de la plataforma. */
  correosExtra?: string[];
  /** Copia del envío (normalmente, los demás usuarios del equipo). */
  cc?: string[];
  /** Copia oculta (CCO) en cada correo: los destinatarios no ven estas direcciones. */
  cco?: string[];
  /** Reenviar solo a quienes no respondieron un envío anterior. */
  envioOrigenId?: string;
  /** Destinatarios que el usuario quitó de la lista antes de enviar (ids de liceo o postulación). */
  excluir?: string[];
  /**
   * POSTULANTES: elegir estudiantes según una etapa.
   *  EN_ETAPA: los que están ahora en la etapa
   *  FALTAN_REQUISITOS: los que están en la etapa y les falta algún requisito
   *  PASA / NO_PASA: los que tienen ese resultado CONFIRMADO en la etapa
   *  ENCUENTRO_SIN_FECHA: en la etapa y sin fecha del encuentro online (no se han inscrito)
   *  ENCUENTRO_FECHA: inscritos en la fecha `eventoId` del encuentro (confirmación / recordatorio con el enlace)
   *  ENCUENTRO_AUSENTES: inscritos que no se conectaron (en `eventoId`, o en cualquier fecha si no viene)
   * soloSinAviso: (PASA / NO_PASA) solo a quienes aún no se les avisó.
   */
  filtroEtapa?: FiltroEtapa;
  /**
   * Correo del calendario de entrevistas, siempre de un colegio (`liceoIds` con un solo liceo):
   *  COLEGIO: a la contraparte, con los estudiantes Agendados que aún no se le han enviado ({{horarios}}).
   *  ESTUDIANTE: a cada estudiante en «Colegio aceptó» al que aún no se le avisa.
   * Los estudiantes que quedan fuera se informan en la vista previa, con el motivo.
   */
  entrevista?: { etapaId: string; paso: 'COLEGIO' | 'ESTUDIANTE' };
}

export type TipoFiltroEtapa = 'EN_ETAPA' | 'FALTAN_REQUISITOS' | 'PASA' | 'NO_PASA'
  | 'ENCUENTRO_SIN_FECHA' | 'ENCUENTRO_FECHA' | 'ENCUENTRO_AUSENTES';

export interface FiltroEtapa {
  etapaId: string;
  tipo: TipoFiltroEtapa;
  /** Fecha del encuentro online (ENCUENTRO_FECHA / ENCUENTRO_AUSENTES). */
  eventoId?: string;
  soloSinAviso?: boolean;
}

const ESTADOS_FUERA = ['NO_CONTINUA', 'DESISTIO'];
const ZONA_ENTREVISTAS = 'America/Santiago';
const diaLargo = (d: Date) => new Intl.DateTimeFormat('es-CL', { timeZone: ZONA_ENTREVISTAS, weekday: 'long', day: 'numeric', month: 'long' }).format(d).replace(',', '');
const horaCorta = (d: Date) => new Intl.DateTimeFormat('es-CL', { timeZone: ZONA_ENTREVISTAS, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);

interface Destinatario {
  clave: string; // liceo_id o postulacion_id: identifica la fila en la lista
  /** F / M de la contraparte, director/a o directivo, para el saludo. A los estudiantes no se les aplica. */
  genero?: string | null;
  liceoId: string | null;
  postulacionId: string | null;
  nombre: string;
  cargo: string | null;
  email: string;
  liceo: string;
  codigo?: string;
  curso?: string;
  estudiantes?: string;
  /** {{lista_estudiantes}}: solo los nombres, sin Id ni etapa. */
  listaEstudiantes?: string;
  pendientes?: string;
  /** Entrevistas: {{horarios}} (a la contraparte) y {{fecha_entrevista}} / {{hora_entrevista}} (al estudiante). */
  horarios?: string;
  fechaEntrevista?: string;
  horaEntrevista?: string;
  /** Encuentro online: {{fecha_encuentro}}, {{hora_encuentro}}, {{enlace_encuentro}} (al estudiante) y {{faltan_encuentro}} (al liceo). */
  fechaEncuentro?: string;
  horaEncuentro?: string;
  enlaceEncuentro?: string;
  faltanEncuentro?: string;
}

interface Excluido {
  clave: string;
  nombre: string;
  liceo: string;
  motivo: string;
}

@Injectable()
export class EnviosService implements OnApplicationBootstrap {
  private readonly log = new Logger('Envios');

  constructor(
    private readonly ds: DataSource,
    private readonly proceso: ProcesoActualService,
    private readonly auditoria: AuditoriaService,
    private readonly archivos: ArchivosService,
    private readonly hitos: HitosService,
    private readonly mailer: MailerService,
  ) {}

  /**
   * Si el servidor se reinició a mitad de un envío (deploy, cPanel que apaga la app por
   * inactividad…), los correos que quedaron «en cola» se retoman al arrancar.
   */
  async onApplicationBootstrap() {
    try {
      const pendientes = await this.ds.query(
        `SELECT DISTINCT e.id, e.proceso_id, e.grupo, e.proposito, e.plantilla_id, e.envio_origen_id
           FROM envios e JOIN envio_destinatarios d ON d.envio_id = e.id
          WHERE d.entrega = 'PENDIENTE' ORDER BY e.id`);
      if (!pendientes.length) return;
      this.log.log(`Retomando ${pendientes.length} envío(s) que quedaron en cola.`);
      void (async () => {
        for (const e of pendientes) {
          const hitos = e.grupo !== 'POSTULANTES' || e.proposito === 'INVITACION_ESTUDIANTES'
            ? await hitosDeEnvio(this.ds, e.proposito, e.plantilla_id, e.envio_origen_id) : [];
          await this.procesarEnvio(e.id, e.proceso_id, hitos);
        }
      })();
    } catch (e) {
      this.log.error(`No se pudieron retomar los envíos en cola: ${(e as Error).message}`);
    }
  }

  // -------------------------------------------------------------------------
  // Destinatarios
  // -------------------------------------------------------------------------

  /**
   * A quién le llega. En los correos del calendario de entrevistas, además, quién queda fuera y por qué
   * (sin fecha, ya enviado, el colegio aún no acepta…), para que se sepa si falta alguien.
   */
  private async resolver(s: SolicitudEnvio, procesoId: string) {
    if (!s.entrevista || s.envioOrigenId) return this.resolverBase(s, procesoId);
    const o = await this.objetivoEntrevista(s, procesoId);
    const grupo: Grupo = s.entrevista.paso === 'ESTUDIANTE' ? 'POSTULANTES' : 'LICEO';
    if (!o.incluidos.length) return { grupo, destinatarios: [] as Destinatario[], excluidos: o.excluidos };
    const r = await this.resolverBase(
      s.entrevista.paso === 'ESTUDIANTE' ? { ...s, grupo, postulacionIds: o.incluidos.map((x) => x.id) } : { ...s, grupo }, procesoId);
    return { ...r, excluidos: [...r.excluidos, ...o.excluidos] };
  }

  /** Estudiantes de un colegio que entran (y los que no) en un correo del calendario de entrevistas. */
  private async objetivoEntrevista(s: SolicitudEnvio, procesoId: string) {
    const { etapaId, paso } = s.entrevista!;
    const [et] = await this.ds.query(
      `SELECT id FROM etapas WHERE id = $1 AND proceso_id = $2 AND clave IN ('ENTREVISTA', 'ENTREVISTA_COMITE')`, [etapaId, procesoId]);
    if (!et) throw new NotFoundException('Etapa de entrevistas no encontrada.');
    if (s.liceoIds?.length !== 1) throw new BadRequestException('Los correos de entrevistas se envían de a un colegio.');
    const filasE = await this.ds.query(
      `SELECT p.id, p.liceo_id, l.nombre AS liceo, pe.nombres, pe.apellido_paterno, pe.apellido_materno,
              en.estado, en.fecha_hora, en.enviado_colegio_en, en.enviado_estudiante_en
         FROM postulaciones p
         JOIN personas pe ON pe.id = p.persona_id
         JOIN liceos l ON l.id = p.liceo_id
         LEFT JOIN entrevistas en ON en.postulacion_id = p.id AND en.etapa_id = $1
        WHERE p.proceso_id = $2 AND p.liceo_id = $3 AND p.estado NOT IN ('NO_CONTINUA', 'DESISTIO')
          AND (p.etapa_id = $1 OR en.postulacion_id IS NOT NULL)
        ORDER BY en.fecha_hora NULLS LAST, p.correlativo`,
      [etapaId, procesoId, s.liceoIds[0]]);
    const incluidos: { id: string; liceoId: string; nombre: string; fecha: Date }[] = [];
    const excluidos: Excluido[] = [];
    for (const r of filasE) {
      const st: string = r.estado ?? 'POR_SOLICITAR';
      const base = { clave: r.id as string, nombre: `${r.nombres} ${r.apellido_paterno}`, liceo: r.liceo as string };
      const fuera = (motivo: string) => excluidos.push({ ...base, motivo });
      if (st === 'CONFIRMADA' || st === 'REALIZADA') continue; // ya terminaron este paso
      if (st === 'CANCELADA') { fuera('Cancelada'); continue; }
      if (!r.fecha_hora) { fuera('Sin fecha: falta agendarlo'); continue; }
      const nuevo = { id: r.id, liceoId: r.liceo_id, fecha: new Date(r.fecha_hora),
        nombre: [r.nombres, r.apellido_paterno, r.apellido_materno].filter(Boolean).join(' ') };
      if (paso === 'COLEGIO') {
        if (st === 'POR_SOLICITAR' && !r.enviado_colegio_en) incluidos.push(nuevo);
        else if (st === 'POR_SOLICITAR') fuera('Ya se envió al colegio');
        else fuera('El colegio ya aceptó');
      } else if (st === 'ACEPTADA_COLEGIO') {
        if (!r.enviado_estudiante_en) incluidos.push(nuevo); else fuera('Ya se le avisó');
      } else fuera('El colegio aún no acepta la fecha');
    }
    return { incluidos, excluidos };
  }

  /** Agrega {{horarios}} (al colegio) o {{fecha_entrevista}} y {{hora_entrevista}} (al estudiante). */
  private async completarEntrevista(s: SolicitudEnvio, destinatarios: Destinatario[], procesoId: string) {
    if (!s.entrevista || s.envioOrigenId) return;
    const { incluidos } = await this.objetivoEntrevista(s, procesoId);
    if (s.entrevista.paso === 'COLEGIO') {
      const lista = incluidos.map((x) => `• ${x.nombre} — ${diaLargo(x.fecha)}, ${horaCorta(x.fecha)} hrs`).join('\n');
      for (const d of destinatarios) d.horarios = lista;
    } else {
      const porId = new Map(incluidos.map((x) => [x.id, x.fecha] as const));
      for (const d of destinatarios) {
        const f = porId.get(d.postulacionId ?? '');
        if (f) { d.fechaEntrevista = diaLargo(f); d.horaEntrevista = horaCorta(f); }
      }
    }
  }

  private async resolverBase(s: SolicitudEnvio, procesoId: string) {
    let grupo = s.grupo;
    let liceoIds = s.liceoIds;
    let postulacionIds = s.postulacionIds;

    // "Reenviar a los que faltan": se toman los pendientes del envío original y se
    // vuelven a resolver con los datos de contacto ACTUALES (si se corrigió un
    // correo que rebotó, el reenvío usa el correo nuevo).
    if (s.envioOrigenId) {
      const [origen] = await this.ds.query(
        `SELECT grupo FROM envios WHERE id = $1 AND proceso_id = $2`, [s.envioOrigenId, procesoId]);
      if (!origen) throw new NotFoundException('Envío original no encontrado.');
      grupo = origen.grupo;
      const pendientes = await this.ds.query(
        `SELECT liceo_id, postulacion_id FROM envio_destinatarios WHERE envio_id = $1 AND respuesta = 'PENDIENTE'`,
        [s.envioOrigenId]);
      if (grupo === 'POSTULANTES') postulacionIds = pendientes.map((d: any) => d.postulacion_id).filter(Boolean);
      else liceoIds = pendientes.map((d: any) => d.liceo_id).filter(Boolean);
      if (!pendientes.length) return { grupo, destinatarios: [] as Destinatario[], excluidos: [] as Excluido[] };
    }

    const destinatarios: Destinatario[] = [];
    const excluidos: Excluido[] = [];
    const quitar = new Set(s.excluir ?? []);

    if (grupo === 'POSTULANTES' && s.filtroEtapa && !s.envioOrigenId) {
      postulacionIds = await this.idsPorEtapa(s.filtroEtapa, procesoId);
      if (s.postulacionIds) postulacionIds = postulacionIds.filter((id) => s.postulacionIds!.includes(id));
      if (!postulacionIds.length) return { grupo, destinatarios, excluidos };
    }

    if (grupo === 'POSTULANTES') {
      // Los que ya no siguen en el proceso solo reciben el aviso de que no pasaron.
      const permitirFuera = s.filtroEtapa?.tipo === 'NO_PASA';
      const filasP = await this.ds.query(
        `SELECT p.id, p.codigo, p.curso, p.estado, l.id AS liceo_id, l.nombre AS liceo,
                pe.nombres, pe.apellido_paterno, pe.email
           FROM postulaciones p JOIN personas pe ON pe.id = p.persona_id JOIN liceos l ON l.id = p.liceo_id
          WHERE p.proceso_id = $1 ${postulacionIds ? 'AND p.id = ANY($2::uuid[])' : ''}
          ORDER BY p.correlativo`,
        postulacionIds ? [procesoId, postulacionIds] : [procesoId],
      );
      for (const r of filasP) {
        const nombre = `${r.nombres} ${r.apellido_paterno}`;
        const base = { clave: r.id, nombre, liceo: r.liceo };
        if (r.estado === 'DESISTIO' && !permitirFuera) excluidos.push({ ...base, motivo: 'Rechazó la invitación' });
        else if (r.estado === 'NO_CONTINUA' && !permitirFuera) excluidos.push({ ...base, motivo: 'Ya no continúa en el proceso' });
        else if (!r.email) excluidos.push({ ...base, motivo: 'Sin email registrado' });
        else if (quitar.has(r.id)) excluidos.push({ ...base, motivo: 'Quitado de la lista' });
        else destinatarios.push({ ...base, liceoId: r.liceo_id, postulacionId: r.id, cargo: null, email: r.email, codigo: r.codigo, curso: r.curso });
      }
      return { grupo, destinatarios, excluidos };
    }

    if (grupo === 'DIRECTIVOS') return { grupo, ...(await this.resolverDirectivos(s, quitar)) };

    if (grupo === 'LICEO' && !liceoIds?.length) throw new BadRequestException('Elige al menos un liceo.');
    const tipo = grupo === 'DIRECTORES' ? 'DIRECTOR' : 'CONTRAPARTE';
    const filasL = await this.ds.query(
      `SELECT l.id, l.nombre AS liceo, c.nombre, c.cargo, c.email, c.genero, COALESCE(pl.estado, 'PENDIENTE') AS participacion
         FROM liceos l
         LEFT JOIN contactos_liceo c ON c.liceo_id = l.id AND c.tipo = $2
         LEFT JOIN participaciones_liceo pl ON pl.liceo_id = l.id AND pl.proceso_id = $1
        WHERE l.activo AND pl.incluido IS NOT FALSE ${liceoIds ? 'AND l.id = ANY($3::uuid[])' : ''}
        ORDER BY l.codigo`,
      liceoIds ? [procesoId, tipo, liceoIds] : [procesoId, tipo],
    );
    const etiqueta = tipo === 'DIRECTOR' ? 'director/a' : 'contraparte';
    for (const r of filasL) {
      const base = { clave: r.id, nombre: r.nombre ?? `(sin ${etiqueta})`, liceo: r.liceo };
      // Un liceo que dijo que no participa no recibe envíos grupales; a uno
      // puntual sí se le puede escribir (por ejemplo, para cerrar el contacto).
      if (r.participacion === 'NO_PARTICIPA' && grupo !== 'LICEO') excluidos.push({ ...base, motivo: 'No participa en el proceso' });
      else if (!r.nombre) excluidos.push({ ...base, motivo: `No tiene ${etiqueta} registrada` });
      else if (!r.email) excluidos.push({ ...base, motivo: `La ${etiqueta} no tiene email` });
      else if (quitar.has(r.id)) excluidos.push({ ...base, motivo: 'Quitado de la lista' });
      else destinatarios.push({ ...base, liceoId: r.id, postulacionId: null, cargo: r.cargo, email: r.email, genero: r.genero });
    }
    return { grupo, destinatarios, excluidos };
  }

  /** Directivos de la fundación: las cuentas de solo lectura activas y los correos escritos a mano. */
  private async resolverDirectivos(s: SolicitudEnvio, quitar: Set<string>) {
    if (s.envioOrigenId) throw new BadRequestException('Los correos a los directivos no se reenvían: crea uno nuevo.');
    const destinatarios: Destinatario[] = [];
    const excluidos: Excluido[] = [];
    const liceo = 'Directivos de la fundación';
    const vistos = new Set<string>();
    const cuentas = await this.ds.query(
      `SELECT id, nombre_completo, email, genero FROM usuarios WHERE rol = 'LECTOR' AND activo ORDER BY nombre_completo`);
    for (const u of cuentas) {
      const base = { clave: u.id as string, nombre: u.nombre_completo as string, liceo };
      if (!u.email) excluidos.push({ ...base, motivo: 'Sin email registrado' });
      else if (quitar.has(u.id)) excluidos.push({ ...base, motivo: 'Quitado de la lista' });
      else {
        vistos.add(String(u.email).toLowerCase());
        destinatarios.push({ ...base, liceoId: null, postulacionId: null, cargo: null, email: u.email, genero: u.genero });
      }
    }
    for (const correo of [...new Set((s.correosExtra ?? []).map((c) => c.trim().toLowerCase()).filter(Boolean))]) {
      if (vistos.has(correo)) continue;
      const base = { clave: `extra:${correo}`, nombre: 'directivo/a', liceo };
      if (quitar.has(base.clave)) excluidos.push({ ...base, nombre: correo, motivo: 'Quitado de la lista' });
      else destinatarios.push({ ...base, liceoId: null, postulacionId: null, cargo: null, email: correo });
    }
    return { destinatarios, excluidos };
  }

  private async idsPorEtapa(f: FiltroEtapa, procesoId: string): Promise<string[]> {
    const [e] = await this.ds.query(`SELECT 1 FROM etapas WHERE id = $1 AND proceso_id = $2`, [f.etapaId, procesoId]);
    if (!e) throw new NotFoundException('Etapa no encontrada.');
    let sql: string;
    if (f.tipo === 'ENCUENTRO_SIN_FECHA') {
      sql = `SELECT p.id FROM postulaciones p
              WHERE p.etapa_id = $1 AND p.estado NOT IN ('NO_CONTINUA', 'DESISTIO') AND p.encuentro_evento_id IS NULL`;
      return (await this.ds.query(sql, [f.etapaId])).map((r: any) => r.id);
    }
    if (f.tipo === 'ENCUENTRO_FECHA' || f.tipo === 'ENCUENTRO_AUSENTES') {
      if (f.eventoId) {
        const [ev] = await this.ds.query(
          `SELECT 1 FROM eventos WHERE id = $1 AND proceso_id = $2 AND tipo = 'ENCUENTRO_ONLINE'`, [f.eventoId, procesoId]);
        if (!ev) throw new NotFoundException('La fecha del encuentro no existe.');
      } else if (f.tipo === 'ENCUENTRO_FECHA') throw new BadRequestException('Indica la fecha del encuentro.');
      // Los que ya avanzaron desde la etapa igual reciben el recordatorio de su fecha; los que quedaron fuera, no.
      sql = `SELECT p.id FROM postulaciones p
              WHERE p.proceso_id = $1 AND p.estado NOT IN ('NO_CONTINUA', 'DESISTIO')
                AND ${f.eventoId ? 'p.encuentro_evento_id = $2' : 'p.encuentro_evento_id IS NOT NULL'}
                ${f.tipo === 'ENCUENTRO_AUSENTES' ? 'AND p.asistio_encuentro = FALSE' : ''}`;
      return (await this.ds.query(sql, f.eventoId ? [procesoId, f.eventoId] : [procesoId])).map((r: any) => r.id);
    }
    if (f.tipo === 'EN_ETAPA' || f.tipo === 'FALTAN_REQUISITOS') {
      sql = `SELECT p.id FROM postulaciones p
              WHERE p.etapa_id = $1 AND p.estado NOT IN ('NO_CONTINUA', 'DESISTIO')`;
      if (f.tipo === 'FALTAN_REQUISITOS') {
        sql += ` AND EXISTS (SELECT 1 FROM requisitos_etapa q WHERE q.etapa_id = $1 AND q.activo
                   AND NOT EXISTS (SELECT 1 FROM cumplimientos c WHERE c.requisito_id = q.id AND c.postulacion_id = p.id))`;
      }
      return (await this.ds.query(sql, [f.etapaId])).map((r: any) => r.id);
    }
    sql = `SELECT r.postulacion_id AS id FROM resultados_etapa r
            WHERE r.etapa_id = $1 AND r.confirmado AND r.resultado = $2 ${f.soloSinAviso ? 'AND r.avisado_en IS NULL' : ''}`;
    return (await this.ds.query(sql, [f.etapaId, f.tipo])).map((r: any) => r.id);
  }

  /**
   * Textos de los estudiantes de cada liceo:
   *  - detalle ({{estudiantes}}): una línea por estudiante con su curso, su situación y lo que le falta
   *    (sin Id ni nombre de etapa: son internos de la fundación).
   *    Es lo que la contraparte necesita para ayudar a los estudiantes a completar su postulación.
   *  - lista ({{lista_estudiantes}}): solo los nombres de los que siguen en el proceso, sin Id
   *    ni etapa. Es la que va en la invitación a postular (junto con el enlace al formulario).
   */
  private async estudiantesPorLiceo(liceoIds: string[], procesoId: string): Promise<{ detalle: Map<string, string>; lista: Map<string, string> }> {
    const filasE = await this.ds.query(
      `SELECT p.liceo_id, p.codigo, p.curso, p.estado, p.confirmacion, et.nombre AS etapa, et.orden,
              pe.nombres, pe.apellido_paterno, pe.apellido_materno,
              COALESCE((SELECT array_agg(q.nombre ORDER BY q.orden) FROM requisitos_etapa q
                         WHERE q.etapa_id = p.etapa_id AND q.activo
                           AND NOT EXISTS (SELECT 1 FROM cumplimientos c WHERE c.requisito_id = q.id AND c.postulacion_id = p.id)),
                       '{}'::varchar[]) AS faltan
         FROM postulaciones p
         JOIN personas pe ON pe.id = p.persona_id
         LEFT JOIN etapas et ON et.id = p.etapa_id
        WHERE p.proceso_id = $1 AND p.liceo_id = ANY($2::uuid[])
        ORDER BY p.correlativo`,
      [procesoId, liceoIds]);
    const porLiceo = new Map<string, string[]>();
    const nombresPorLiceo = new Map<string, { orden: string; linea: string }[]>();
    for (const r of filasE) {
      if (!ESTADOS_FUERA.includes(r.estado)) {
        const completo = [r.nombres, r.apellido_paterno, r.apellido_materno].filter(Boolean).join(' ');
        if (!nombresPorLiceo.has(r.liceo_id)) nombresPorLiceo.set(r.liceo_id, []);
        nombresPorLiceo.get(r.liceo_id)!.push({ orden: `${r.apellido_paterno} ${r.apellido_materno ?? ''} ${r.nombres}`, linea: `• ${completo}` });
      }
      const nombre = `${r.apellido_paterno}${r.apellido_materno ? ' ' + r.apellido_materno : ''}, ${r.nombres}`;
      let situacion: string;
      if (r.estado === 'DESISTIO') situacion = 'No aceptó la invitación.';
      // Hasta qué etapa llegó es información interna de la fundación: al liceo no se le dice.
      else if (r.estado === 'NO_CONTINUA') situacion = 'No continúa en el proceso.';
      else if (r.estado === 'BECARIO') situacion = 'Seleccionado/a como becario/a.';
      else {
        // Los nombres de las etapas y los Id son internos de la fundación: al liceo no se le muestran.
        situacion = 'Continúa en el proceso.';
        if (r.orden === 1 && r.confirmacion === 'PENDIENTE') situacion += ' Aún no confirma su interés en postular.';
        if (r.faltan.length) situacion += ` Le falta: ${r.faltan.join(', ')}.`;
      }
      const linea = `• ${nombre} (${r.curso}). ${situacion}`;
      if (!porLiceo.has(r.liceo_id)) porLiceo.set(r.liceo_id, []);
      porLiceo.get(r.liceo_id)!.push(linea);
    }
    const detalle = new Map<string, string>();
    const lista = new Map<string, string>();
    for (const id of liceoIds) {
      detalle.set(id, porLiceo.get(id)?.join('\n') ?? '(Este liceo aún no tiene estudiantes invitados.)');
      const nombres = (nombresPorLiceo.get(id) ?? []).sort((a, b) => a.orden.localeCompare(b.orden, 'es'));
      lista.set(id, nombres.length ? nombres.map((n) => n.linea).join('\n') : '(Este liceo aún no tiene estudiantes invitados.)');
    }
    return { detalle, lista };
  }

  /** Agrega {{estudiantes}} y {{lista_estudiantes}} a cada destinatario-liceo si la plantilla los usa. */
  private async completarEstudiantes(s: SolicitudEnvio, grupo: Grupo, destinatarios: Destinatario[], procesoId: string) {
    if (grupo === 'POSTULANTES' || grupo === 'DIRECTIVOS' || !/\{\{\s*(lista_)?estudiantes\s*\}\}/i.test(s.asunto + s.cuerpo)) return;
    const { detalle, lista } = await this.estudiantesPorLiceo(destinatarios.map((d) => d.liceoId!).filter(Boolean), procesoId);
    for (const d of destinatarios) {
      d.estudiantes = detalle.get(d.liceoId!) ?? '';
      d.listaEstudiantes = lista.get(d.liceoId!) ?? '';
    }
  }

  /** Agrega {{documentos_pendientes}} a cada estudiante si el correo lo usa. */
  private async completarPendientes(s: SolicitudEnvio, grupo: Grupo, destinatarios: Destinatario[]) {
    if (grupo !== 'POSTULANTES' || !/\{\{\s*documentos_pendientes\s*\}\}/i.test(s.asunto + s.cuerpo)) return;
    const ids = destinatarios.map((d) => d.postulacionId!).filter(Boolean);
    const filasP = await this.ds.query(
      `SELECT p.id, COALESCE((SELECT array_agg(q.nombre ORDER BY q.orden) FROM requisitos_etapa q
                               WHERE q.etapa_id = p.etapa_id AND q.activo
                                 AND NOT EXISTS (SELECT 1 FROM cumplimientos c WHERE c.requisito_id = q.id AND c.postulacion_id = p.id)),
                             '{}'::varchar[]) AS faltan
         FROM postulaciones p WHERE p.id = ANY($1::uuid[])`, [ids]);
    const mapa = new Map<string, string[]>(filasP.map((r: any) => [r.id, r.faltan]));
    for (const d of destinatarios) {
      const f = mapa.get(d.postulacionId!) ?? [];
      d.pendientes = f.length ? f.map((x) => `• ${x}`).join('\n') : '(No tienes documentos pendientes.)';
    }
  }

  /**
   * Encuentro online:
   *  - a cada estudiante, su fecha: {{fecha_encuentro}}, {{hora_encuentro}} y {{enlace_encuentro}};
   *  - a cada liceo, {{faltan_encuentro}}: sus estudiantes de la etapa del encuentro que aún no eligen fecha.
   *    Los liceos sin nadie pendiente quedan fuera del envío (se informa en la vista previa).
   */
  private async completarEncuentro(s: SolicitudEnvio, grupo: Grupo, destinatarios: Destinatario[], excluidos: Excluido[] | null, procesoId: string) {
    const texto = s.asunto + s.cuerpo;
    if (grupo === 'POSTULANTES' && /\{\{\s*(fecha|hora|enlace)_encuentro\s*\}\}/i.test(texto)) {
      const ids = destinatarios.map((d) => d.postulacionId!).filter(Boolean);
      const r = await this.ds.query(
        `SELECT p.id, e.fecha, e.enlace FROM postulaciones p JOIN eventos e ON e.id = p.encuentro_evento_id WHERE p.id = ANY($1::uuid[])`, [ids]);
      const mapa = new Map<string, { fecha: Date; enlace: string | null }>(r.map((x: any) => [x.id, { fecha: new Date(x.fecha), enlace: x.enlace }]));
      for (const d of destinatarios) {
        const e = mapa.get(d.postulacionId!);
        d.fechaEncuentro = e ? diaLargo(e.fecha) : '(aún no tienes fecha asignada)';
        d.horaEncuentro = e ? horaCorta(e.fecha) : '';
        d.enlaceEncuentro = e?.enlace ?? '';
      }
    }
    if (grupo !== 'POSTULANTES' && grupo !== 'DIRECTIVOS' && /\{\{\s*faltan_encuentro\s*\}\}/i.test(texto)) {
      const r = await this.ds.query(
        `SELECT p.liceo_id, pe.nombres, pe.apellido_paterno, pe.apellido_materno
           FROM postulaciones p JOIN personas pe ON pe.id = p.persona_id JOIN etapas et ON et.id = p.etapa_id
          WHERE p.proceso_id = $1 AND et.clave = 'ENCUENTRO' AND p.encuentro_evento_id IS NULL
            AND p.estado NOT IN ('NO_CONTINUA', 'DESISTIO') AND p.liceo_id = ANY($2::uuid[])
          ORDER BY pe.apellido_paterno, pe.apellido_materno, pe.nombres`,
        [procesoId, destinatarios.map((d) => d.liceoId!).filter(Boolean)]);
      const porLiceo = new Map<string, string[]>();
      for (const x of r) {
        if (!porLiceo.has(x.liceo_id)) porLiceo.set(x.liceo_id, []);
        porLiceo.get(x.liceo_id)!.push(`• ${[x.nombres, x.apellido_paterno, x.apellido_materno].filter(Boolean).join(' ')}`);
      }
      for (let i = destinatarios.length - 1; i >= 0; i--) {
        const d = destinatarios[i];
        const lista = porLiceo.get(d.liceoId!);
        if (lista?.length) d.faltanEncuentro = lista.join('\n');
        else {
          destinatarios.splice(i, 1);
          excluidos?.push({ clave: d.clave, nombre: d.nombre, liceo: d.liceo, motivo: 'Todos sus estudiantes ya eligieron fecha del encuentro' });
        }
      }
    }
  }

  private async valoresComunes(usuarioId: string) {
    const p = await this.proceso.obtener();
    const [u] = await this.ds.query(`SELECT email, nombre_completo, firma FROM usuarios WHERE id = $1`, [usuarioId]);
    return { proceso: p, usuario: u, comunes: { anio: String(p.anio), firma: u?.firma ?? u?.nombre_completo ?? '' } };
  }

  private renderizar(d: Destinatario, s: SolicitudEnvio, comunes: Record<string, string>) {
    const vars = {
      ...comunes, nombre: d.nombre, cargo: d.cargo ?? '', liceo: d.liceo, codigo: d.codigo ?? '', curso: d.curso ?? '',
      estudiantes: d.estudiantes ?? '', lista_estudiantes: d.listaEstudiantes ?? '', documentos_pendientes: d.pendientes ?? '',
      estimado: saludo(d.genero),
      horarios: d.horarios ?? '', fecha_entrevista: d.fechaEntrevista ?? '', hora_entrevista: d.horaEntrevista ?? '',
      fecha_encuentro: d.fechaEncuentro ?? '', hora_encuentro: d.horaEncuentro ?? '', enlace_encuentro: d.enlaceEncuentro ?? '',
      faltan_encuentro: d.faltanEncuentro ?? '',
    };
    // A contrapartes, directores y directivos con género indicado: «Estimado/a» → «Estimada» / «Estimado».
    // A los estudiantes (postulacionId) no se les cambia.
    const g = d.postulacionId ? null : d.genero;
    return {
      asunto: ajustarSaludo(reemplazarVariables(s.asunto, vars), g),
      cuerpo: ajustarSaludo(reemplazarVariables(s.cuerpo, vars), g),
    };
  }

  /** Muestra exactamente a quién le llegaría y cómo se vería, sin enviar nada. */
  async previsualizar(s: SolicitudEnvio, usuarioId: string) {
    const { proceso, comunes } = await this.valoresComunes(usuarioId);
    const { grupo, destinatarios, excluidos } = await this.resolver(s, proceso.id);
    await this.completarEstudiantes(s, grupo, destinatarios, proceso.id);
    await this.completarPendientes(s, grupo, destinatarios);
    await this.completarEntrevista(s, destinatarios, proceso.id);
    await this.completarEncuentro(s, grupo, destinatarios, excluidos, proceso.id);
    const advertencias: string[] = [];
    const desconocidas = variablesDesconocidas(`${s.asunto} ${s.cuerpo}`);
    if (desconocidas.length) {
      advertencias.push(`Estas variables no existen y se enviarán tal cual: ${desconocidas.map((v) => `{{${v}}}`).join(', ')}.`);
    }
    if (!s.entrevista && /\{\{\s*(horarios|fecha_entrevista|hora_entrevista)\s*\}\}/i.test(s.cuerpo + s.asunto)) {
      advertencias.push('{{horarios}}, {{fecha_entrevista}} y {{hora_entrevista}} solo tienen valor al enviar desde el calendario de entrevistas.');
    }
    if (grupo !== 'POSTULANTES' && /\{\{\s*(codigo|curso)\s*\}\}/i.test(s.cuerpo + s.asunto)) {
      advertencias.push('{{codigo}} y {{curso}} solo tienen valor en correos a estudiantes.');
    }
    if (grupo !== 'POSTULANTES' && /\{\{\s*(fecha|hora|enlace)_encuentro\s*\}\}/i.test(s.cuerpo + s.asunto)) {
      advertencias.push('{{fecha_encuentro}}, {{hora_encuentro}} y {{enlace_encuentro}} solo tienen valor en correos a estudiantes.');
    }
    if (grupo === 'POSTULANTES' && /\{\{\s*faltan_encuentro\s*\}\}/i.test(s.cuerpo + s.asunto)) {
      advertencias.push('{{faltan_encuentro}} solo tiene valor en correos a liceos.');
    }
    if (grupo === 'POSTULANTES' && /\{\{\s*(lista_)?estudiantes\s*\}\}/i.test(s.cuerpo + s.asunto)) {
      advertencias.push('{{estudiantes}} y {{lista_estudiantes}} solo tienen valor en correos a liceos.');
    }
    return {
      grupo,
      destinatarios: destinatarios.map((d) => ({ ...d, ...this.renderizar(d, s, comunes) })),
      excluidos,
      advertencias,
    };
  }

  // -------------------------------------------------------------------------
  // Envío
  // -------------------------------------------------------------------------

  async enviar(s: SolicitudEnvio, usuarioId: string) {
    const { proceso, comunes } = await this.valoresComunes(usuarioId);
    const { grupo, destinatarios } = await this.resolver(s, proceso.id);
    if (!destinatarios.length) throw new BadRequestException('No hay destinatarios con email para este envío.');
    await this.completarEstudiantes(s, grupo, destinatarios, proceso.id);
    await this.completarPendientes(s, grupo, destinatarios);
    await this.completarEntrevista(s, destinatarios, proceso.id);
    await this.completarEncuentro(s, grupo, destinatarios, null, proceso.id);
    if (!destinatarios.length) throw new BadRequestException('Todos los liceos elegidos ya tienen a sus estudiantes con fecha del encuentro.');
    // Entrevistas: a quiénes corresponde este correo (al colegio: los agendados; al estudiante: cada destinatario).
    const alcance = s.entrevista && !s.envioOrigenId ? (await this.objetivoEntrevista(s, proceso.id)).incluidos : [];
    const alcanzados = s.entrevista?.paso === 'ESTUDIANTE'
      ? alcance.filter((x) => destinatarios.some((d) => d.postulacionId === x.id)) : alcance;

    const adjuntoIds = [...new Set(s.adjuntoIds ?? [])];
    let pesoAdjuntos = 0;
    for (const id of adjuntoIds) pesoAdjuntos += Number((await this.archivos.obtener(id)).tamano_bytes) || 0; // valida que existan
    // Con Microsoft 365 los adjuntos de un correo no pueden sumar más de ~2,8 MB (ver MailerService).
    const limite = this.mailer.limiteAdjuntos;
    if (limite && pesoAdjuntos > limite) {
      const mb = (n: number) => (n / 1024 / 1024).toFixed(1).replace('.', ',');
      throw new BadRequestException(
        `Los adjuntos suman ${mb(pesoAdjuntos)} MB y el correo de la fundación acepta hasta ${mb(limite)} MB por correo. `
        + 'Quita algún archivo o compártelo como enlace (por ejemplo, de OneDrive).');
    }

    let proposito = s.proposito ?? 'OTRO';
    if (s.plantillaId && !s.proposito) {
      const [pl] = await this.ds.query(`SELECT proposito FROM plantillas_correo WHERE id = $1`, [s.plantillaId]);
      proposito = pl?.proposito ?? 'OTRO';
    }
    if (s.envioOrigenId && !s.proposito) {
      const [o] = await this.ds.query(`SELECT proposito FROM envios WHERE id = $1`, [s.envioOrigenId]);
      proposito = o?.proposito ?? proposito;
    }

    // Copia (CC) y copia oculta (CCO). Si un correo está en ambas, queda solo en CC.
    const limpiar = (l?: string[]) => [...new Set((l ?? []).map((x) => x.trim().toLowerCase()).filter(Boolean))];
    const cc = limpiar(s.cc);
    const cco = limpiar(s.cco).filter((x) => !cc.includes(x));

    const envioId = await this.ds.transaction(async (em) => {
      const [envio] = await em.query(
        `INSERT INTO envios (proceso_id, plantilla_id, envio_origen_id, proposito, grupo, asunto, cuerpo, total, enviado_por, cc, cc_modo, cco,
                             entrevista_etapa_id, entrevista_paso)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'CADA', $11, $12, $13) RETURNING id`,
        [proceso.id, s.plantillaId ?? null, s.envioOrigenId ?? null, proposito, grupo, s.asunto, s.cuerpo,
          destinatarios.length, usuarioId, cc, cco,
          alcanzados.length ? s.entrevista!.etapaId : null, alcanzados.length ? s.entrevista!.paso : null],
      );
      // Entrevistas: quedan marcados como «enviado» al tiro; si a alguno el correo no le sale, se desmarca (procesarEnvio).
      if (alcanzados.length) {
        for (const x of alcanzados) {
          await em.query(`INSERT INTO envio_entrevista_estudiantes (envio_id, postulacion_id, liceo_id) VALUES ($1, $2, $3)`,
            [envio.id, x.id, x.liceoId]);
        }
        const [columna, estadoPaso] = s.entrevista!.paso === 'COLEGIO' ? ['enviado_colegio_en', 'POR_SOLICITAR'] : ['enviado_estudiante_en', 'ACEPTADA_COLEGIO'];
        await em.query(
          `UPDATE entrevistas SET ${columna} = NOW() WHERE etapa_id = $1 AND estado = $3 AND postulacion_id = ANY($2::uuid[])`,
          [s.entrevista!.etapaId, alcanzados.map((x) => x.id), estadoPaso]);
      }
      for (const id of adjuntoIds) {
        await em.query(`INSERT INTO envio_adjuntos (envio_id, archivo_id) VALUES ($1, $2)`, [envio.id, id]);
      }
      for (const d of destinatarios) {
        const r = this.renderizar(d, s, comunes);
        await em.query(
          // Un correo informativo a los directivos no espera respuesta: no queda como "sin respuesta" en el inicio.
          `INSERT INTO envio_destinatarios (envio_id, liceo_id, postulacion_id, nombre, email, asunto_final, cuerpo_final, respuesta, respuesta_auto)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [envio.id, d.liceoId, d.postulacionId, d.nombre, d.email, r.asunto.slice(0, 300), r.cuerpo,
            grupo === 'DIRECTIVOS' ? 'RESPONDIDO' : 'PENDIENTE', grupo === 'DIRECTIVOS'],
        );
      }
      // Aviso de resultado: queda registrado a quiénes ya se les avisó.
      const f = s.filtroEtapa;
      if (f && (f.tipo === 'PASA' || f.tipo === 'NO_PASA')) {
        await em.query(
          `UPDATE resultados_etapa SET avisado_en = NOW()
            WHERE etapa_id = $1 AND resultado = $2 AND confirmado AND postulacion_id = ANY($3::uuid[])`,
          [f.etapaId, f.tipo, destinatarios.map((d) => d.postulacionId)]);
      }
      await this.auditoria.registrar(usuarioId, 'ENVIAR_CORREO', 'envios', envio.id,
        { grupo, proposito, total: destinatarios.length, filtroEtapa: f ?? null }, em);
      return envio.id as string;
    });

    // El envío real ocurre en segundo plano: la pantalla muestra el avance
    // consultando el detalle del envío.
    // A los postulantes solo se les marca hito (en su liceo) con la invitación;
    // el resto de los correos a estudiantes no corresponde a ningún hito del liceo.
    const hitos = grupo !== 'POSTULANTES' || proposito === 'INVITACION_ESTUDIANTES'
      ? await hitosDeEnvio(this.ds, proposito, s.plantillaId, s.envioOrigenId) : [];
    // Sin «responder a»: las respuestas llegan a la misma casilla desde la que se envía (la cuenta general).
    void this.procesarEnvio(envioId, proceso.id, hitos);
    return this.detalle(envioId);
  }

  private async procesarEnvio(envioId: string, procesoId: string, hitos: string[]) {
    try {
      const adjuntos = [];
      for (const a of await this.ds.query(
        `SELECT ar.* FROM envio_adjuntos ea JOIN archivos ar ON ar.id = ea.archivo_id WHERE ea.envio_id = $1`, [envioId])) {
        adjuntos.push({ nombre: a.nombre_original, contenido: await this.archivos.leer(a), tipo: a.mime_type });
      }
      const [envio] = await this.ds.query(`SELECT cc, cc_modo, cco, total FROM envios WHERE id = $1`, [envioId]);
      const cc: string[] = envio?.cc ?? [];
      const cco: string[] = envio?.cco ?? [];
      const ccEnCada = envio?.cc_modo !== 'RESUMEN' ? cc : [];
      const pendientes = await this.ds.query(
        `SELECT id, liceo_id, postulacion_id, nombre, email, asunto_final, cuerpo_final FROM envio_destinatarios
          WHERE envio_id = $1 AND entrega = 'PENDIENTE'`, [envioId]);

      for (const d of pendientes) {
        try {
          const { idExterno } = await this.mailer.enviar({
            para: d.email, cc: ccEnCada, cco, asunto: d.asunto_final, texto: d.cuerpo_final, adjuntos,
          });
          await this.ds.query(
            `UPDATE envio_destinatarios SET entrega = 'ENVIADO', id_externo = $2, error = NULL WHERE id = $1`,
            [d.id, idExterno]);
          if (d.liceo_id) for (const hito of hitos) await this.hitos.marcarAutomatico(procesoId, d.liceo_id, hito);
        } catch (e) {
          if (!(e instanceof ErrorCorreo)) this.log.warn(`Correo a ${d.email} falló: ${(e as Error).message}`);
          await this.ds.query(
            `UPDATE envio_destinatarios SET entrega = 'FALLIDO', error = $2 WHERE id = $1`,
            [d.id, mensajeFallo(e)]);
          await this.desmarcarEntrevistas(envioId, d.liceo_id, d.postulacion_id);
        }
        // La pausa entre correos la pone la cola de MailerService (30 por minuto con Microsoft).
      }
      // Copia única (solo envíos antiguos con cc_modo RESUMEN): el primer correo tal como llegó, con la lista de a quién se envió.
      if (envio?.cc_modo === 'RESUMEN' && cc.length && pendientes.length) {
        const ejemplo = pendientes[0];
        const lista = pendientes.map((d: { nombre: string; email: string }) => `- ${d.nombre} <${d.email}>`).join('\n');
        try {
          await this.mailer.enviar({
            para: cc.join(', '),
            asunto: `[Copia] ${ejemplo.asunto_final}`,
            texto: `Copia de un correo enviado desde la plataforma a ${pendientes.length} destinatario${pendientes.length === 1 ? '' : 's'}.`
              + ` Cada uno lo recibió con sus propios datos; este es el que recibió ${ejemplo.nombre}.\n\n`
              + `Destinatarios:\n${lista}\n\n────────────────────────\n\n${ejemplo.cuerpo_final}`,
            adjuntos,
          });
        } catch (e) {
          this.log.warn(`No se pudo enviar la copia del envío ${envioId}: ${(e as Error).message}`);
        }
      }
    } catch (e) {
      this.log.error(`Error procesando el envío ${envioId}: ${(e as Error).message}`);
    }
  }

  /** Si el correo de entrevistas no le pudo salir a alguien, vuelve a «falta enviar» (✉) para que se pueda reintentar. */
  private async desmarcarEntrevistas(envioId: string, liceoId: string | null, postulacionId: string | null) {
    try {
      const [e] = await this.ds.query(`SELECT entrevista_etapa_id AS etapa, entrevista_paso AS paso, enviado_en FROM envios WHERE id = $1`, [envioId]);
      if (!e?.paso) return;
      if (e.paso === 'COLEGIO' && liceoId) {
        await this.ds.query(
          `UPDATE entrevistas SET enviado_colegio_en = NULL
            WHERE etapa_id = $1 AND enviado_colegio_en >= $4
              AND postulacion_id IN (SELECT postulacion_id FROM envio_entrevista_estudiantes WHERE envio_id = $2 AND liceo_id = $3)`,
          [e.etapa, envioId, liceoId, e.enviado_en]);
      } else if (e.paso === 'ESTUDIANTE' && postulacionId) {
        await this.ds.query(
          `UPDATE entrevistas SET enviado_estudiante_en = NULL WHERE etapa_id = $1 AND postulacion_id = $2 AND enviado_estudiante_en >= $3`,
          [e.etapa, postulacionId, e.enviado_en]);
      }
    } catch (err) {
      this.log.warn(`No se pudo desmarcar la entrevista del envío ${envioId}: ${(err as Error).message}`);
    }
  }

  // -------------------------------------------------------------------------
  // Consulta y seguimiento
  // -------------------------------------------------------------------------

  async listar() {
    const proceso = await this.proceso.obtener();
    const procesoId = proceso.id;
    const lista = await this.ds.query(
      `SELECT e.id, e.grupo, e.proposito, e.asunto, e.total, e.enviado_en, e.envio_origen_id,
              u.nombre_completo AS enviado_por,
              COUNT(*) FILTER (WHERE d.entrega IN ('ENVIADO','ENTREGADO'))::int AS enviados,
              COUNT(*) FILTER (WHERE d.entrega IN ('REBOTADO','FALLIDO'))::int AS con_problema,
              COUNT(*) FILTER (WHERE d.entrega = 'PENDIENTE')::int AS en_cola,
              COUNT(*) FILTER (WHERE d.respuesta = 'RESPONDIDO')::int AS respondidos,
              COUNT(*) FILTER (WHERE d.respuesta = 'PENDIENTE')::int AS sin_respuesta,
              (SELECT COUNT(*)::int FROM envio_adjuntos ea WHERE ea.envio_id = e.id) AS adjuntos
         FROM envios e
         JOIN envio_destinatarios d ON d.envio_id = e.id
         LEFT JOIN usuarios u ON u.id = e.enviado_por
        WHERE e.proceso_id = $1
        GROUP BY e.id, u.nombre_completo
        ORDER BY e.enviado_en DESC`,
      [procesoId],
    );
    return lista.map((e: any) => ({ ...e, asunto: asuntoVisible(e.asunto, proceso.anio) }));
  }

  /** Los demás usuarios activos del equipo: por defecto van en copia de cada envío. */
  ccSugeridos(usuarioId: string): Promise<{ nombre: string; email: string }[]> {
    return this.ds.query(
      `SELECT nombre_completo AS nombre, email FROM usuarios
        WHERE activo AND rol = 'EQUIPO' AND id <> $1 ORDER BY nombre_completo`, [usuarioId]);
  }

  async detalle(id: string) {
    const proceso = await this.proceso.obtener();
    const procesoId = proceso.id;
    const [e] = await this.ds.query(
      `SELECT e.*, u.nombre_completo AS enviado_por_nombre FROM envios e
         LEFT JOIN usuarios u ON u.id = e.enviado_por WHERE e.id = $1 AND e.proceso_id = $2`, [id, procesoId]);
    if (!e) throw new NotFoundException('Envío no encontrado.');
    const destinatarios = await this.ds.query(
      `SELECT d.id, d.liceo_id, d.postulacion_id, d.nombre, d.email, d.entrega, d.error, d.respuesta,
              d.respuesta_nota, d.respuesta_auto, d.respondido_en, d.asunto_final, d.cuerpo_final,
              l.nombre AS liceo, p.codigo, COALESCE(pl.estado, 'PENDIENTE') AS participacion,
              ur.nombre_completo AS respondido_por
         FROM envio_destinatarios d
         LEFT JOIN liceos l ON l.id = d.liceo_id
         LEFT JOIN postulaciones p ON p.id = d.postulacion_id
         LEFT JOIN participaciones_liceo pl ON pl.liceo_id = d.liceo_id AND pl.proceso_id = $2
         LEFT JOIN usuarios ur ON ur.id = d.respondido_por
        WHERE d.envio_id = $1
        ORDER BY d.respuesta ASC, l.nombre, d.nombre`, // primero los que faltan
      [id, procesoId]);
    const adjuntos = await this.ds.query(
      `SELECT ar.id, ar.nombre_original, ar.tamano_bytes FROM envio_adjuntos ea
         JOIN archivos ar ON ar.id = ea.archivo_id WHERE ea.envio_id = $1`, [id]);
    return { ...e, asunto_visible: asuntoVisible(e.asunto, proceso.anio), destinatarios, adjuntos };
  }

  /**
   * Marca (o desmarca) que un destinatario respondió. En el primer correo a los
   * liceos (presentación, o el de inicio que además pide las notas) se puede
   * indicar además si el liceo participa o no.
   */
  async marcarRespuesta(
    envioId: string,
    destinatarioId: string,
    datos: { respondido: boolean; nota?: string; participa?: boolean },
    usuarioId: string,
  ) {
    const procesoId = await this.proceso.id();
    const [d] = await this.ds.query(
      `SELECT d.id, d.liceo_id, e.proposito, e.grupo, pl.hito_respuesta
         FROM envio_destinatarios d JOIN envios e ON e.id = d.envio_id
         LEFT JOIN plantillas_correo pl
           ON pl.id = COALESCE(e.plantilla_id, (SELECT o.plantilla_id FROM envios o WHERE o.id = e.envio_origen_id))
        WHERE d.id = $1 AND d.envio_id = $2 AND e.proceso_id = $3`, [destinatarioId, envioId, procesoId]);
    if (!d) throw new NotFoundException('Destinatario no encontrado.');

    await this.ds.transaction(async (em) => {
      await em.query(
        `UPDATE envio_destinatarios SET
           respuesta = $2::varchar, respuesta_auto = FALSE,
           respondido_en = CASE WHEN $2::varchar = 'RESPONDIDO' THEN NOW() END,
           respondido_por = CASE WHEN $2::varchar = 'RESPONDIDO' THEN $3::uuid END,
           respuesta_nota = COALESCE($4, respuesta_nota)
         WHERE id = $1`,
        [d.id, datos.respondido ? 'RESPONDIDO' : 'PENDIENTE', usuarioId, datos.nota ?? null]);

      if (d.liceo_id && d.grupo !== 'POSTULANTES') {
        const hito = d.hito_respuesta ?? HITO_RESPUESTA_POR_PROPOSITO[d.proposito];
        if (hito && datos.respondido) await this.hitos.marcarAutomatico(procesoId, d.liceo_id, hito, em);
        if (['PRESENTACION', 'SOLICITUD_NOTAS'].includes(d.proposito) && datos.participa !== undefined) {
          await em.query(
            `INSERT INTO participaciones_liceo (proceso_id, liceo_id, estado) VALUES ($1, $2, $3)
             ON CONFLICT (proceso_id, liceo_id) DO UPDATE SET estado = $3`,
            [procesoId, d.liceo_id, datos.participa ? 'PARTICIPA' : 'NO_PARTICIPA']);
        }
      }
      await this.auditoria.registrar(usuarioId, 'MARCAR_RESPUESTA', 'envio_destinatarios', d.id, datos, em);
    });
    return this.detalle(envioId);
  }

  // -------------------------------------------------------------------------
  // Avisos del proveedor de correo (entregado / rebotado)
  // -------------------------------------------------------------------------

  /**
   * Recibe eventos del proveedor (formato Brevo: { event, "message-id", reason }).
   * Acepta un evento o una lista. Devuelve cuántos destinatarios se actualizaron.
   */
  async eventoProveedor(cuerpo: unknown) {
    const eventos = Array.isArray(cuerpo) ? cuerpo : [cuerpo];
    let actualizados = 0;
    for (const ev of eventos as any[]) {
      const id = limpiarMessageId(ev?.['message-id'] ?? ev?.messageId ?? '');
      const tipo = String(ev?.event ?? '').toLowerCase();
      if (!id || !tipo) continue;
      let entrega: string | null = null;
      if (tipo === 'delivered') entrega = 'ENTREGADO';
      else if (['hard_bounce', 'soft_bounce', 'blocked', 'invalid_email', 'error', 'spam'].includes(tipo)) entrega = 'REBOTADO';
      if (!entrega) continue;
      const r = await this.ds.query(
        `UPDATE envio_destinatarios SET entrega = $2::varchar, error = COALESCE($3, error)
          WHERE id_externo = $1 AND NOT (entrega = 'REBOTADO' AND $2::varchar = 'ENTREGADO') RETURNING id`,
        [id, entrega, entrega === 'REBOTADO' ? String(ev.reason ?? tipo).slice(0, 1000) : null]);
      actualizados += filas(r).length;
    }
    return { actualizados };
  }
}

/** Lo que se guarda (y se muestra) cuando un correo no sale: sin mensajes técnicos crudos. */
function mensajeFallo(e: unknown): string {
  if (e instanceof ErrorCorreo) return e.message.slice(0, 1000);
  return 'No se pudo enviar el correo. Intenta de nuevo más tarde.';
}
