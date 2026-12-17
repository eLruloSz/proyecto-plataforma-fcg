import { DragEvent, Fragment, ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, BloqueoAgenda, CalendarioEntrevistas, Etapa, EstadoEntrevista, EstudianteAgenda, Proceso } from '../api';
import { useSesion } from '../sesion';
import { useProceso } from '../Layout';
import { DescargarPautas } from './DescargarPautas';
import { useEtapa } from '../etapa';
import { Caja, Cargando, ErrorCarga, fecha, Icono, Modal, useAviso, Vacio, coincideBusqueda } from '../ui';

/**
 * Los colores siguen el flujo real, de izquierda a derecha:
 * Disponibilidad colegio → Disponibilidad estudiante → Confirmada → Realizada. Gris = se cayó (con motivo).
 * Solo los dos primeros (amarillo y naranjo) mandan un correo: ✉ = falta enviarlo, ✉→ = enviado, esperando respuesta.
 * El color avanza cuando llega la respuesta, no cuando se envía.
 * Sin fecha no hay color (es la ausencia de fecha, no un estado).
 */
export const ESTADOS: Record<EstadoEntrevista, { texto: string; chip: string; punto: string }> = {
  POR_SOLICITAR: { texto: 'Disponibilidad colegio', chip: 'bg-yellow-200 text-yellow-950 border-yellow-300', punto: 'bg-yellow-300' },
  ACEPTADA_COLEGIO: { texto: 'Disponibilidad estudiante', chip: 'bg-orange-400 text-orange-950 border-orange-500', punto: 'bg-orange-400' },
  CONFIRMADA: { texto: 'Confirmada', chip: 'bg-green-600 text-white border-green-700', punto: 'bg-green-600' },
  REALIZADA: { texto: 'Realizada', chip: 'bg-sky-500 text-white border-sky-600', punto: 'bg-sky-500' },
  CANCELADA: { texto: 'Cancelada', chip: 'bg-gray-300 text-gray-600 border-gray-400', punto: 'bg-gray-400' },
};
const ORDEN_ESTADOS = Object.keys(ESTADOS) as EstadoEntrevista[];
/** Cuadrito de color para las listas desplegables (que no pueden llevar colores propios). */
const CUADRO: Record<EstadoEntrevista, string> = { POR_SOLICITAR: '🟨', ACEPTADA_COLEGIO: '🟧', CONFIRMADA: '🟩', REALIZADA: '🟦', CANCELADA: '⬜' };
const MOTIVOS = ['Colegio no puede', 'Estudiante no puede', 'Conflicto de horario', 'Cancelada por la fundación', 'No se presentó', 'Otro'];
/** Estados en que el colegio o el estudiante ya conocen la fecha (mover la entrevista pide confirmación). */
const YA_INFORMADAS: EstadoEntrevista[] = ['ACEPTADA_COLEGIO', 'CONFIRMADA'];
/** Correo de la etapa en que está: 'PENDIENTE' (✉ falta enviar), 'ENVIADO' (✉→ esperando respuesta) o null (este color no manda correo). */
const correoDe = (e: EstudianteAgenda): 'PENDIENTE' | 'ENVIADO' | null => {
  const x = e.entrevista;
  const st = estadoVisible(e);
  if (!x || !st) return null;
  if (st === 'POR_SOLICITAR') return x.enviado_colegio_en ? 'ENVIADO' : 'PENDIENTE';
  if (st === 'ACEPTADA_COLEGIO') return x.enviado_estudiante_en ? 'ENVIADO' : 'PENDIENTE';
  return null;
};
const TEXTO_CORREO: Record<'POR_SOLICITAR' | 'ACEPTADA_COLEGIO', { PENDIENTE: string; ENVIADO: string }> = {
  POR_SOLICITAR: { PENDIENTE: 'Falta consultar al colegio su disponibilidad', ENVIADO: 'Consulta enviada al colegio: esperando su respuesta' },
  ACEPTADA_COLEGIO: { PENDIENTE: 'Falta consultar al estudiante su disponibilidad', ENVIADO: 'Consulta enviada al estudiante: esperando su respuesta' },
};
/** Marca ✉ / ✉→ para chips y listas. */
function MarcaCorreo({ e }: { e: EstudianteAgenda }) {
  const c = correoDe(e);
  const st = estadoVisible(e);
  if (!c || (st !== 'POR_SOLICITAR' && st !== 'ACEPTADA_COLEGIO')) return null;
  return <span className="ml-1 font-semibold" title={TEXTO_CORREO[st][c]}>{c === 'PENDIENTE' ? '✉' : '✉→'}</span>;
}
/** Nombre corto del colegio para espacios chicos: sin «Colegio»/«Liceo» al comienzo. */
const corto = (n: string) => n.replace(/^(colegio|liceo|escuela|instituto)\s+/i, '');
/** Color que se ve: sin fecha no hay color (null). */
const estadoVisible = (e: EstudianteAgenda): EstadoEntrevista | null => {
  const x = e.entrevista;
  if (!x || (x.estado === 'POR_SOLICITAR' && !x.fecha_hora)) return null;
  return x.estado;
};
const CLAVES_ENTREVISTA = ['ENTREVISTA', 'ENTREVISTA_COMITE'];

// --- Fechas en hora local -----------------------------------------------------
const dos = (n: number) => String(n).padStart(2, '0');
const claveDia = (d: Date) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
const lunesDe = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const masDias = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const fechaCorta = (iso: string) => `${new Date(iso).toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' })} · ${horaDe(iso)}`;
const horaDe = (iso: string) => { const d = new Date(iso); return `${dos(d.getHours())}:${dos(d.getMinutes())}`; };
const aIso = (dia: string, hora: string) => new Date(`${dia}T${hora}:00`).toISOString();
const nombreDia = (d: Date) => d.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'short' });
const nombre = (e: EstudianteAgenda) => `${e.nombres.split(' ')[0]} ${e.apellido_paterno}`;

function Chip({ estado, children, onClick, alerta }: { estado: EstadoEntrevista; children: ReactNode; onClick?: () => void; alerta?: boolean }) {
  return (
    <button onClick={onClick}
      className={`w-full rounded-md border px-2 py-1 text-left text-xs leading-tight shadow-sm transition hover:brightness-95 ${ESTADOS[estado].chip} ${alerta ? 'ring-2 ring-red-500 ring-offset-1' : ''}`}>
      {children}
    </button>
  );
}

/**
 * Calendario de entrevistas: semana a semana, días en columnas y bloques
 * horarios en filas, como la planilla "Cronograma Entrevistas" de la fundación.
 */
export function Entrevistas() {
  const { etapaId: param } = useParams<{ etapaId?: string }>();
  const { data: proceso } = useProceso();
  const { actual, vista, verEtapa } = useEtapa();
  const navegar = useNavigate();
  const { soloLectura } = useSesion();
  const [verRondas, setVerRondas] = useState(false);
  const etapasEntrevista = useMemo(
    () => proceso?.etapas.filter((e) => CLAVES_ENTREVISTA.includes(e.clave ?? '')) ?? [], [proceso]);
  // La etapa de la dirección; si no viene, la que se está mirando (si es de entrevistas) o la primera de entrevistas.
  const etapaId = param ?? (vista && CLAVES_ENTREVISTA.includes(vista.clave ?? '') ? vista.id : etapasEntrevista[0]?.id);
  // Una sola vez por enlace: así no "persigue" a la etapa cuando cambia la etapa en curso.
  const sincronizada = useRef<string | null>(null);
  useEffect(() => {
    if (!param || !actual || sincronizada.current === param) return;
    sincronizada.current = param;
    if (param !== vista?.id) verEtapa(param === actual.id ? null : param);
  }, [param, actual, vista, verEtapa]);

  const { data, isLoading, error } = useQuery({
    queryKey: ['entrevistas', etapaId], enabled: !!etapaId,
    queryFn: () => api.get<CalendarioEntrevistas>(`/entrevistas/${etapaId}`),
  });
  // Semana que se está mirando (se recuerda por etapa: al cambiar de etapa se vuelve a calcular).
  const [semanaSel, setSemanaSel] = useState<{ etapa: string; lunes: Date } | null>(null);
  const semana = semanaSel && semanaSel.etapa === etapaId ? semanaSel.lunes : null;
  // Ventana "Descargar Word" y cuáles pautas ya se descargaron (solo como aviso; se pueden bajar de nuevo).
  const [verPautas, setVerPautas] = useState(false);
  const [pautasBajadas, setPautasBajadas] = useState<Set<string>>(new Set());
  const setSemana = (d: Date) => setSemanaSel({ etapa: etapaId!, lunes: d });
  const [editando, setEditando] = useState<{ e: EstudianteAgenda; dia?: string; hora?: string } | null>(null);
  const [celda, setCelda] = useState<{ dia: string; hora: string | null } | null>(null);
  const [editandoHoras, setEditandoHoras] = useState(false);
  // Filtro por colegio (liceo_codigo; '' = todos). Se recuerda por etapa, igual que la semana.
  const [colegioSel, setColegioSel] = useState<{ etapa: string; codigo: string } | null>(null);
  // Filtro por color (estado) en "Por agendar".
  const [estadoSel, setEstadoSel] = useState<EstadoEntrevista | 'SIN_FECHA' | ''>('');
  // Mover una entrevista que ya se informó pide confirmación.
  const [aceptan, setAceptan] = useState<EstudianteAgenda[] | null>(null);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const colegioAcepto = useMutation({
    mutationFn: (ids: string[]) => api.post<CalendarioEntrevistas>(`/entrevistas/${etapaId}/colegio-acepto`, { ids }),
    onSuccess: (c) => { aplicar(c); avisar('Colegio confirmó: ahora se puede consultar a los estudiantes'); setAceptan(null); },
    onError: (err: Error) => avisar(err.message, 'error'),
  });
  const [porMover, setPorMover] = useState<{ e: EstudianteAgenda; dia: string; hora: string } | null>(null);
  // Arrastrar y soltar: un estudiante de "Por agendar" (o una entrevista ya agendada) a un bloque.
  const avisar = useAviso();
  const aplicar = useGuardarCalendario(etapaId ?? '');
  const [arrastrando, setArrastrando] = useState<EstudianteAgenda | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  const soltar = useMutation({
    // Solo se manda la fecha: el servidor decide el estado (queda "Agendada"; si ya estaba informada, vuelve a ese punto).
    mutationFn: ({ e, dia, hora }: { e: EstudianteAgenda; dia: string; hora: string }) =>
      api.put<CalendarioEntrevistas>(`/entrevistas/${etapaId}/estudiantes/${e.id}`, { fechaHora: aIso(dia, hora) }),
    onSuccess: (c, { e, dia, hora }) => {
      aplicar(c);
      avisar(`${e.nombres} ${e.apellido_paterno}: ${new Date(aIso(dia, hora)).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'short' })}, ${hora} hrs`);
    },
    onError: (err: Error) => avisar(err.message, 'error'),
  });
  /** Arrastre: se pasan como props explícitas (no con spread) para que el análisis estático no lo marque como DOM XSS. */
  const puedeArrastrar = (e: EstudianteAgenda) => estadoVisible(e) !== 'REALIZADA';
  const iniciarArrastre = (ev: DragEvent, e: EstudianteAgenda) => { ev.dataTransfer.setData('text/plain', String(e.id)); ev.dataTransfer.effectAllowed = 'move'; setArrastrando(e); };
  const terminarArrastre = () => { setArrastrando(null); setSobre(null); };
  /** Propiedades para que un bloque reciba lo que se suelta. */
  const destino = (dia: string, hora: string) => {
    const clave = `${dia} ${hora}`;
    return {
      onDragOver: (ev: DragEvent) => { if (!arrastrando) return; ev.preventDefault(); ev.dataTransfer.dropEffect = 'move'; if (sobre !== clave) setSobre(clave); },
      onDragLeave: (ev: DragEvent) => { if (!ev.currentTarget.contains(ev.relatedTarget as Node)) setSobre((x) => (x === clave ? null : x)); },
      onDrop: (ev: DragEvent) => {
        ev.preventDefault();
        const e = arrastrando;
        setArrastrando(null); setSobre(null);
        if (!e) return;
        const ya = e.entrevista?.fecha_hora && e.entrevista.estado !== 'CANCELADA'
          && claveDia(new Date(e.entrevista.fecha_hora)) === dia && horaDe(e.entrevista.fecha_hora) === hora;
        if (ya) return;
        const st = estadoVisible(e);
        if (st === 'REALIZADA') { avisar('Una entrevista realizada no se puede mover. Si fue un error, ábrela y cámbiala a «Confirmada».', 'error'); return; }
        if ((st && YA_INFORMADAS.includes(st)) || (st === 'POR_SOLICITAR' && e.entrevista?.enviado_colegio_en)) { setPorMover({ e, dia, hora }); return; }
        soltar.mutate({ e, dia, hora });
      },
    };
  };

  /** Elegir un colegio salta a la semana de su próxima entrevista (así se ve su semana al tiro). */
  const elegirColegio = (codigo: string) => {
    setColegioSel({ etapa: etapaId!, codigo });
    if (!codigo || !data) return;
    const f = data.estudiantes.filter((e) => e.liceo_codigo === codigo && e.entrevista?.fecha_hora)
      .map((e) => new Date(e.entrevista!.fecha_hora!)).sort((a, b) => +a - +b);
    const prox = f.find((d) => d >= new Date()) ?? f.at(-1);
    if (prox) setSemana(lunesDe(prox));
  };

  // Semana inicial: la de la próxima entrevista agendada (o la última, o la actual).
  useEffect(() => {
    if (!data || semana) return;
    const fechas = data.estudiantes.map((e) => e.entrevista?.fecha_hora).filter((x): x is string => !!x).map((x) => new Date(x)).sort((a, b) => +a - +b);
    const ahora = new Date();
    const proxima = fechas.find((d) => d >= ahora) ?? fechas.at(-1) ?? ahora;
    setSemana(lunesDe(proxima));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, semana]);

  if (!proceso) return <Cargando />;
  if (!etapasEntrevista.length) {
    return <Caja tono="amarillo">El proceso no tiene etapas de entrevista (con clave ENTREVISTA o ENTREVISTA_COMITE).</Caja>;
  }
  if (isLoading || !semana) return <Cargando />;
  if (error || !data) return <ErrorCarga error={error} />;

  const lunes = semana;
  // Por agendar: los que siguen en la etapa sin fecha (sin color) o con la entrevista cancelada (gris).
  const esPorAgendar = (e: EstudianteAgenda) => e.en_esta_etapa && !e.confirmado
    && (estadoVisible(e) === null || e.entrevista?.estado === 'CANCELADA');
  // Colegios de la etapa, con cuántos estudiantes tienen y cuántos faltan por agendar.
  const colegios = [...data.estudiantes.filter((e) => e.en_esta_etapa).reduce((m, e) => {
    const c = m.get(e.liceo_codigo) ?? { codigo: e.liceo_codigo, id: e.liceo_id, nombre: e.liceo, total: 0, pendientes: 0 };
    c.total += 1;
    if (esPorAgendar(e)) c.pendientes += 1;
    return m.set(e.liceo_codigo, c);
  }, new Map<string, { codigo: string; id: string; nombre: string; total: number; pendientes: number }>()).values()]
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const colegio = colegioSel && colegioSel.etapa === etapaId && colegios.some((c) => c.codigo === colegioSel.codigo) ? colegioSel.codigo : '';
  const colegioNombre = colegios.find((c) => c.codigo === colegio)?.nombre ?? '';
  const colegioId = colegios.find((c) => c.codigo === colegio)?.id ?? '';
  // Con un colegio elegido, el calendario, los totales y "Por agendar" muestran solo a sus estudiantes.
  const visibles = colegio ? data.estudiantes.filter((e) => e.liceo_codigo === colegio) : data.estudiantes;
  const idsVisibles = new Set(visibles.map((e) => e.id));
  // Todas las entrevistas (de todos los colegios): para los choques de horario y para que la grilla no cambie de forma al filtrar.
  const conEntrevista = data.estudiantes.filter((e) => e.entrevista?.fecha_hora);
  const enSemanaTodos = conEntrevista.filter((e) => { const d = new Date(e.entrevista!.fecha_hora!); return d >= lunes && d < masDias(lunes, 7); });
  const enSemana = colegio ? enSemanaTodos.filter((e) => idsVisibles.has(e.id)) : enSemanaTodos;
  // Lunes a viernes; sábado y domingo solo si hay algo agendado.
  const dias = [0, 1, 2, 3, 4, 5, 6].map((i) => masDias(lunes, i))
    .filter((d, i) => i < 5 || enSemanaTodos.some((e) => claveDia(new Date(e.entrevista!.fecha_hora!)) === claveDia(d)));
  const horas = [...new Set([...data.etapa.horas, ...enSemanaTodos.map((e) => horaDe(e.entrevista!.fecha_hora!))])].sort();
  const bloqueoDia = (dia: string) => data.bloqueos.find((b) => b.fecha === dia && !b.hora);
  const bloqueoHora = (dia: string, hora: string) => data.bloqueos.find((b) => b.fecha === dia && b.hora === hora);
  const enCelda = (dia: string, hora: string) =>
    enSemana.filter((e) => claveDia(new Date(e.entrevista!.fecha_hora!)) === dia && horaDe(e.entrevista!.fecha_hora!) === hora);

  // A quién ofrece el modal «+ agendar»: los por agendar del colegio elegido (o de todos), por colegio.
  const alfa = (a: EstudianteAgenda, b: EstudianteAgenda) =>
    a.liceo.localeCompare(b.liceo, 'es') || a.apellido_paterno.localeCompare(b.apellido_paterno, 'es') || a.nombres.localeCompare(b.nombres, 'es');
  const porAgendar = visibles.filter(esPorAgendar).sort(alfa);
  // Panel «Estudiantes»: todos los de la etapa (del colegio elegido), sin fecha primero y luego por fecha.
  const delPanel = visibles.filter((e) => e.en_esta_etapa || e.entrevista);
  const cuantos = (st: EstadoEntrevista | null) => delPanel.filter((e) => estadoVisible(e) === st).length;
  const sinFechaN = visibles.filter((e) => e.en_esta_etapa && !e.confirmado && estadoVisible(e) === null).length;
  const totalPendientes = colegios.reduce((n, c) => n + c.pendientes, 0);
  const lista = delPanel
    .filter((e) => !estadoSel || (estadoSel === 'SIN_FECHA' ? estadoVisible(e) === null : estadoVisible(e) === estadoSel))
    .sort((a, b) => a.liceo.localeCompare(b.liceo, 'es')
      || (+!!a.entrevista?.fecha_hora - +!!b.entrevista?.fecha_hora)
      || (a.entrevista?.fecha_hora ?? '').localeCompare(b.entrevista?.fecha_hora ?? '')
      || alfa(a, b));
  const detalle = (e: EstudianteAgenda) => {
    const x = e.entrevista;
    const st = estadoVisible(e);
    if (st === null) return 'sin fecha';
    if (st === 'CANCELADA') return `cancelada${x?.fecha_hora ? ` · era ${fechaCorta(x.fecha_hora)}` : ''}${x?.motivo ? ` · ${x.motivo}` : ''}`;
    return x?.fecha_hora ? fechaCorta(x.fecha_hora) : ESTADOS[st].texto;
  };
  // En la grilla, cuántos de otros colegios ocupan cada bloque (solo al filtrar).
  const deOtros = (dia: string, hora: string) => colegio
    ? enSemanaTodos.filter((e) => !idsVisibles.has(e.id) && e.entrevista!.estado !== 'CANCELADA'
        && claveDia(new Date(e.entrevista!.fecha_hora!)) === dia && horaDe(e.entrevista!.fecha_hora!) === hora).length
    : 0;
  // Choques automáticos: dos o más entrevistas activas (no canceladas) en el mismo día y hora, en cualquier semana.
  const porHorario = new Map<string, string[]>();
  for (const e of conEntrevista) {
    if (e.entrevista!.estado === 'CANCELADA') continue;
    const k = new Date(e.entrevista!.fecha_hora!).toISOString();
    porHorario.set(k, [...(porHorario.get(k) ?? []), e.id]);
  }
  const enChoque = new Set([...porHorario.values()].filter((l) => l.length > 1).flat());
  // Los choques se calculan con todos los colegios (dos entrevistas a la misma hora chocan sea del colegio que sea).
  const enChoqueVis = new Set([...enChoque].filter((id) => idsVisibles.has(id)));
  const etapaVista = proceso?.etapas.find((x) => x.id === data.etapa.id);
  // Rondas de la etapa de entrevistas (por defecto 2). Con una sola ronda la lista tiene una etapa sin número de ronda.
  const rondas = etapaVista?.clave === 'ENTREVISTA' ? (proceso?.etapas ?? []).filter((x) => x.clave === 'ENTREVISTA') : [];
  const rondasEnCurso = rondas.some((x) => x.estado === 'ACTIVA');
  // Correos del colegio elegido: quién entra en cada envío y quién queda fuera.
  const delColegio = colegio ? data.estudiantes.filter((e) => e.liceo_codigo === colegio && e.en_esta_etapa) : [];
  const porEnviarColegio = delColegio.filter((e) => estadoVisible(e) === 'POR_SOLICITAR' && !e.entrevista?.enviado_colegio_en);
  const esperandoColegio = delColegio.filter((e) => estadoVisible(e) === 'POR_SOLICITAR' && !!e.entrevista?.enviado_colegio_en);
  const porAvisarEstudiante = delColegio.filter((e) => e.entrevista?.estado === 'ACEPTADA_COLEGIO' && !e.entrevista.enviado_estudiante_en);
  const sinFechaColegio = delColegio.filter((e) => estadoVisible(e) === null).length;
  // El botón verde es el paso que toca: el más avanzado que tenga pendientes. Los demás, en blanco (o gris si no hay nada).
  const paso = porAvisarEstudiante.length ? 'ESTUDIANTE' : esperandoColegio.length ? 'ACEPTO' : porEnviarColegio.length ? 'COLEGIO' : null;
  const clasePaso = (p: 'COLEGIO' | 'ACEPTO' | 'ESTUDIANTE') =>
    `w-full justify-start gap-2 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-50 ${paso === p ? 'btn-primario shadow-sm' : 'btn-secundario text-gray-600'}`;
  /** Número del paso a la izquierda del botón (1 consultar al colegio, 2 confirmó, 3 consultar al estudiante). */
  const numeroPaso = (n: number, p: 'COLEGIO' | 'ACEPTO' | 'ESTUDIANTE') => (
    <span className={`inline-flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${paso === p ? 'bg-white text-marca-700' : 'bg-gray-100 text-gray-500'}`}>{n}</span>
  );
  const irAComunicacion = (paso: 'COLEGIO' | 'ESTUDIANTE') => navegar(
    `/comunicacion?proposito=${paso === 'COLEGIO' ? 'SOLICITUD_ENTREVISTA' : 'CONFIRMACION_ENTREVISTA'}&liceo=${colegioId}&entrevista=${data.etapa.id}&paso=${paso}&volver=${encodeURIComponent(`/entrevistas/${data.etapa.id}`)}`);
  const cuenta = (s: EstadoEntrevista) => visibles.filter((e) => estadoVisible(e) === s).length;
  const etiquetaSemana = `${lunes.toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })} – ${masDias(lunes, 4).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' })}`;

  return (
    <div className="max-w-full space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="titulo">Calendario de entrevistas <span className="font-normal text-gray-500">· {data.etapa.nombre}</span></h1>
          {/* Etapa hecha en rondas: cada ronda tiene su propio calendario (en la ronda 2 están solo los que avanzaron en la 1). */}
          {rondasEnCurso && !soloLectura && (
            <p className="mt-1 text-sm text-gray-600">
              Este año la etapa se hace en <strong>{rondas.length} {rondas.length === 1 ? 'ronda' : 'rondas'}</strong>.{' '}
              <button className="text-sm font-medium text-gray-900 underline underline-offset-2 hover:text-gray-600" onClick={() => setVerRondas(true)}>
                Cambiar rondas
              </button>
            </p>
          )}
          {rondas.length > 1 && (
            <div className="my-2 inline-flex rounded-md border border-gray-200 bg-white p-0.5 text-sm" role="tablist" aria-label="Rondas de entrevistas">
              {rondas.map((r) => (
                <button key={r.id} role="tab" aria-selected={r.id === data.etapa.id} disabled={r.estado === 'PENDIENTE'}
                  title={r.estado === 'PENDIENTE' ? 'Comienza al terminar la ronda anterior' : undefined}
                  onClick={() => { verEtapa(r.id === actual?.id ? null : r.id); navegar(`/entrevistas/${r.id}`); }}
                  className={`rounded px-3 py-1 disabled:cursor-default disabled:text-gray-300 ${r.id === data.etapa.id ? 'bg-gray-900 font-medium text-white' : 'text-gray-600 hover:bg-gray-50'}`}>
                  Ronda {r.ronda}{r.estado === 'ACTIVA' && r.id !== data.etapa.id ? ' · en curso' : ''}
                </button>
              ))}
            </div>
          )}
          <p className="text-sm text-gray-500">Haz clic en un bloque libre para agendar, o en una entrevista para cambiar su estado, moverla o comentar. También puedes <strong className="font-medium text-gray-700">arrastrar</strong> a un estudiante de «Por agendar» (o una entrevista ya agendada) hasta un bloque.</p>
        </div>
        <button className="btn-word" onClick={() => setVerPautas(true)}
          title="Descargar la pauta de entrevista en Word de cada estudiante y subir la pauta completada después de la entrevista"><Icono tipo="bajar" /> Pautas Word: descargar y subir</button>
      </div>
      {verRondas && <RondasEntrevista rondas={rondas} onCerrar={() => setVerRondas(false)} />}
      {verPautas && (
        <DescargarPautas etapaId={data.etapa.id} etapaNombre={data.etapa.nombre} bajadas={pautasBajadas}
          onBajadas={(claves) => setPautasBajadas((s) => new Set([...s, ...claves]))} onCerrar={() => setVerPautas(false)} />
      )}

      {/* Leyenda con totales: sin fecha + el flujo en orden + choques de horario */}
      <div className="flex flex-wrap gap-2 text-xs">
        <span className="rounded-md border border-gray-300 bg-white px-2 py-1 text-gray-600">Sin fecha · <strong>{sinFechaN}</strong></span>
        {ORDEN_ESTADOS.map((s) => (
          <span key={s} className={`rounded-md border px-2 py-1 ${ESTADOS[s].chip}`}>{ESTADOS[s].texto} · <strong>{cuenta(s)}</strong></span>
        ))}
        {enChoqueVis.size > 0 && (
          <span className="rounded-md border border-red-300 bg-red-50 px-2 py-1 text-red-700"
            title="Dos o más entrevistas a la misma hora (borde rojo en el calendario)">⚠ Mismo horario · <strong>{enChoqueVis.size}</strong></span>
        )}
      </div>

      {/* Navegación de semanas */}
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-secundario btn-chico" onClick={() => setSemana(masDias(lunes, -7))} aria-label="Semana anterior">‹ Anterior</button>
        <span className="min-w-[180px] text-center text-sm font-semibold text-gray-900">{etiquetaSemana}</span>
        <button className="btn-secundario btn-chico" onClick={() => setSemana(masDias(lunes, 7))} aria-label="Semana siguiente">Siguiente ›</button>
        <button className="btn-secundario btn-chico" onClick={() => setSemana(lunesDe(new Date()))}>Hoy</button>
        <input type="date" className="input w-auto py-1 text-xs" aria-label="Ir a una fecha"
          onChange={(ev) => ev.target.value && setSemana(lunesDe(new Date(`${ev.target.value}T12:00:00`)))} />
        {colegio && (
          <span className="inline-flex items-center gap-1 rounded-full border border-marca-200 bg-marca-50 px-2.5 py-0.5 text-xs text-marca-800" title="El calendario muestra solo a este colegio">
            {corto(colegioNombre)}
            <button className="font-bold hover:text-marca-950" onClick={() => elegirColegio('')} aria-label="Ver todos los colegios">✕</button>
          </span>
        )}
        {/* Horarios de los bloques del calendario: se cambian con el botón (antes era un enlace pequeño). */}
        <span className="ml-auto flex items-center gap-2 text-sm text-gray-600">
          <span>Bloques: <strong className="font-semibold text-gray-800">{data.etapa.horas.join(' · ')}</strong></span>
          <button className="btn-secundario btn-chico border-marca-200 text-marca-800 hover:bg-marca-50" onClick={() => setEditandoHoras(true)}
            title="Cambiar los horarios de los bloques del calendario">✎ Editar bloques</button>
        </span>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_310px]">
        {/* Grilla de la semana */}
        <div className="tarjeta overflow-x-auto">
          <table className="w-full min-w-[720px] table-fixed border-collapse text-sm">
            <thead>
              <tr>
                <th className="w-20 border-b border-gray-200 bg-gray-50 px-2 py-2 text-left text-xs font-semibold text-gray-600">Horario</th>
                {dias.map((d) => {
                  const b = bloqueoDia(claveDia(d));
                  return (
                    <th key={claveDia(d)} className={`border-b border-l border-gray-200 px-2 py-2 text-left text-xs font-semibold capitalize ${b ? 'bg-gray-800 text-white' : 'bg-gray-50 text-gray-700'}`}>
                      <button className="w-full text-left capitalize hover:underline" onClick={() => setCelda({ dia: claveDia(d), hora: null })}
                        title={b ? `Bloqueado: ${b.motivo}` : 'Bloquear este día'}>{nombreDia(d)}</button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {horas.map((h) => (
                <tr key={h}>
                  <td className="border-b border-gray-100 px-2 py-2 align-top text-xs font-semibold text-gray-600">{h} hrs</td>
                  {dias.map((d) => {
                    const dia = claveDia(d);
                    const bd = bloqueoDia(dia);
                    const bh = bloqueoHora(dia, h);
                    const lista = enCelda(dia, h);
                    const activas = lista.filter((e) => e.entrevista!.estado !== 'CANCELADA');
                    const choque = activas.length > 1;
                    if (bd) {
                      return (
                        <td key={dia} className="border-b border-l border-gray-700 bg-gray-800 px-2 py-2 align-top text-xs text-gray-300">
                          {h === horas[0] && bd.motivo}
                          {lista.map((e) => <div key={e.id} className="mt-1"><Chip estado={e.entrevista!.estado} onClick={() => setEditando({ e })}>{nombre(e)}</Chip></div>)}
                        </td>
                      );
                    }
                    const dst = !bh ? destino(dia, h) : null;
                    return (
                      <td key={dia} onDragOver={dst?.onDragOver} onDragLeave={dst?.onDragLeave} onDrop={dst?.onDrop}
                        className={`group h-[72px] border-b border-l border-gray-100 px-1.5 py-1.5 align-top ${bh ? 'bg-[repeating-linear-gradient(45deg,#f3f4f6,#f3f4f6_6px,#e5e7eb_6px,#e5e7eb_12px)]' : ''} ${
                          sobre === `${dia} ${h}` ? 'bg-marca-50 outline-dashed outline-2 -outline-offset-2 outline-marca-400' : arrastrando && !bh ? 'bg-gray-50/60' : ''}`}>
                        <div className="space-y-1">
                          {bh && (
                            <button className="w-full rounded px-1 text-left text-xs text-gray-600 hover:underline" onClick={() => setCelda({ dia, hora: h })}>
                              🔒 {bh.motivo}
                            </button>
                          )}
                          {lista.map((e) => (
                            <div key={e.id} draggable={puedeArrastrar(e)} onDragStart={(ev) => iniciarArrastre(ev, e)} onDragEnd={terminarArrastre} className={`cursor-grab active:cursor-grabbing ${arrastrando?.id === e.id ? 'opacity-40' : ''}`}>
                              <Chip estado={e.entrevista!.estado} alerta={choque && e.entrevista!.estado !== 'CANCELADA'} onClick={() => setEditando({ e })}>
                                <div className="truncate font-medium">{nombre(e)}<MarcaCorreo e={e} /></div>
                                <div className="truncate opacity-80">{e.entrevista!.estado === 'CANCELADA' && e.entrevista!.motivo ? e.entrevista!.motivo : `${e.liceo_codigo}. ${e.liceo}`}</div>
                              </Chip>
                            </div>
                          ))}
                          {sobre === `${dia} ${h}` && arrastrando && (
                            <div className="rounded border border-dashed border-marca-400 px-1 py-1 text-xs text-marca-700">Soltar: {arrastrando.nombres} {arrastrando.apellido_paterno}</div>
                          )}
                          {choque && <div className="text-[11px] font-medium text-red-700">⚠ {activas.length} en el mismo horario</div>}
                          {deOtros(dia, h) > 0 && (
                            <div className="text-[11px] text-gray-400" title="Ese bloque ya lo ocupa alguien de otro colegio">+{deOtros(dia, h)} de otro colegio</div>
                          )}
                          {!bh && !activas.length && !(sobre === `${dia} ${h}` && arrastrando) && (
                            <button onClick={() => setCelda({ dia, hora: h })}
                              className="w-full rounded border border-dashed border-transparent px-1 py-1 text-left text-xs text-gray-300 group-hover:border-gray-300 group-hover:text-gray-500">
                              + agendar
                            </button>
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Estudiantes: registro de todos (sin fecha primero); sirve también para agendar arrastrando */}
        <aside className="tarjeta h-fit">
          <div className="space-y-1.5 border-b border-gray-200 px-3 py-2.5">
            <h2 className="subtitulo">Estudiantes ({lista.length})</h2>
            {/* Colegio: el filtro principal. Con un colegio elegido aparecen los botones de correo y de confirmación. */}
            <div className={`rounded-md border p-2 ${colegio ? 'border-green-300 bg-green-50' : 'border-[#ED7D31]/60 bg-[#FCE4D6]/50'}`}>
              <label htmlFor="filtro-colegio" className="mb-1 flex items-baseline justify-between gap-2 text-xs font-semibold text-gray-800">
                {colegio ? 'Colegio elegido' : 'Elige un colegio'}
                <span className="font-normal text-gray-500">
                  {colegio ? `${colegios.find((c) => c.codigo === colegio)?.pendientes ?? 0} por agendar` : `${totalPendientes} por agendar`}
                </span>
              </label>
              <select id="filtro-colegio" aria-label="Colegio" className="input w-full min-w-0 py-2 text-sm font-medium" value={colegio}
                title={colegio ? colegioNombre : 'Todos los colegios'} onChange={(ev) => elegirColegio(ev.target.value)}>
                <option value="">Todos los colegios</option>
                {colegios.map((c) => <option key={c.codigo} value={c.codigo}>{corto(c.nombre)}{c.pendientes ? ` · ${c.pendientes}` : ''}</option>)}
              </select>
              {!colegio && !soloLectura && (
                <p className="mt-1 text-[11px] leading-snug text-[#8A3B0C]">Elígelo para consultar al colegio, marcar lo que confirmó y avisar a los estudiantes.</p>
              )}
              {colegio && (
                <button className="mt-1 text-[11px] text-gray-500 underline hover:text-gray-800" onClick={() => elegirColegio('')}>Ver todos los colegios</button>
              )}
            </div>
            <select aria-label="Color (estado)" className="input w-full min-w-0 py-1 text-xs" value={estadoSel}
              onChange={(ev) => setEstadoSel(ev.target.value as EstadoEntrevista | 'SIN_FECHA' | '')}>
              <option value="">Todos los colores ({delPanel.length})</option>
              <option value="SIN_FECHA">⚪ Sin fecha ({cuantos(null)})</option>
              {ORDEN_ESTADOS.map((st) => <option key={st} value={st}>{CUADRO[st]} {ESTADOS[st].texto} ({cuantos(st)})</option>)}
            </select>
            <p className="text-[11px] leading-snug text-gray-500">Arrastra a un bloque o haz clic.</p>
            {!soloLectura && colegio && (
              <div className="space-y-1.5 border-t border-gray-100 pt-2">
                <p className="text-xs font-semibold text-gray-800">Pasos con este colegio</p>
                {colegio && (
                  <>
                    <button className={clasePaso('COLEGIO')} disabled={!porEnviarColegio.length}
                      title="Envía a la contraparte del colegio los horarios para que confirme su disponibilidad" onClick={() => irAComunicacion('COLEGIO')}>
                      {numeroPaso(1, 'COLEGIO')} ✉ Consultar al colegio <span className="ml-auto tabular-nums">({porEnviarColegio.length})</span>
                    </button>
                    <button className={clasePaso('ACEPTO')} disabled={!esperandoColegio.length}
                      title="Cuando el colegio responda, elige cuáles horarios aceptó" onClick={() => { setAceptan(esperandoColegio); setMarcados(new Set(esperandoColegio.map((x) => x.id))); }}>
                      {numeroPaso(2, 'ACEPTO')} ✓ Colegio confirmó <span className="ml-auto tabular-nums">({esperandoColegio.length})</span>
                    </button>
                    <button className={clasePaso('ESTUDIANTE')} disabled={!porAvisarEstudiante.length}
                      title="Envía a cada estudiante su fecha y hora para que confirme" onClick={() => irAComunicacion('ESTUDIANTE')}>
                      {numeroPaso(3, 'ESTUDIANTE')} ✉ Consultar al estudiante <span className="ml-auto tabular-nums">({porAvisarEstudiante.length})</span>
                    </button>
                    {sinFechaColegio > 0 && <p className="text-xs leading-snug text-gray-500">Quedan fuera: {sinFechaColegio} sin fecha.</p>}
                  </>
                )}
              </div>
            )}
          </div>
          <ul className="max-h-[520px] divide-y divide-gray-100 overflow-y-auto">
            {lista.length === 0 && <li><Vacio>{colegio || estadoSel ? 'Nadie con este filtro.' : 'No hay estudiantes en esta etapa.'}</Vacio></li>}
            {lista.map((e, i) => {
              const st = estadoVisible(e);
              // Sin filtro de colegio, un encabezado por colegio con su cantidad.
              const encabezado = !colegio && (i === 0 || lista[i - 1].liceo_codigo !== e.liceo_codigo);
              return (
                <Fragment key={e.id}>
                  {encabezado && (
                    <li className="sticky top-0 z-10 truncate bg-gray-50 px-3 py-1 text-xs font-semibold text-gray-600" title={e.liceo}>
                      {corto(e.liceo)} ({lista.filter((x) => x.liceo_codigo === e.liceo_codigo).length})
                    </li>
                  )}
                  <li draggable={puedeArrastrar(e)} onDragStart={(ev) => iniciarArrastre(ev, e)} onDragEnd={terminarArrastre} className={`${st === 'REALIZADA' ? '' : 'cursor-grab active:cursor-grabbing'} ${arrastrando?.id === e.id ? 'opacity-40' : ''}`}>
                    <button className="flex w-full items-start gap-2 px-3 py-2 text-left text-sm hover:bg-gray-50" onClick={() => setEditando({ e })}>
                      <span className={`mt-1.5 h-2.5 w-2.5 flex-shrink-0 rounded-full ${st ? ESTADOS[st].punto : 'border border-gray-400 bg-white'}`}
                        title={st ? ESTADOS[st].texto : 'Sin fecha'} />
                      <span className="min-w-0">
                        <span className="block truncate text-gray-900">{e.nombres} {e.apellido_paterno}<MarcaCorreo e={e} /></span>
                        <span className="block truncate text-xs text-gray-400" title={detalle(e)}>{e.codigo} · {detalle(e)}</span>
                      </span>
                    </button>
                  </li>
                </Fragment>
              );
            })}
          </ul>
        </aside>
      </div>

      {aceptan && (
        <Modal titulo="¿Qué horarios confirmó el colegio?" onCerrar={() => setAceptan(null)} ancho="max-w-md"
          pie={<>
            <button className="btn-secundario" onClick={() => setAceptan(null)}>Todavía no</button>
            <button className="btn-primario" disabled={colegioAcepto.isPending || !marcados.size} onClick={() => colegioAcepto.mutate([...marcados])}>
              Confirmar ({marcados.size})
            </button>
          </>}>
          <div className="space-y-2 text-sm text-gray-700">
            <p>Marcados pasan a <strong>Disponibilidad estudiante</strong>. Desmarca a quien el colegio <strong>no</strong> aceptó: se queda como está (muévelo a otro horario y vuelve a consultar).</p>
            <ul className="space-y-1">
              {aceptan.map((e) => (
                <li key={e.id}>
                  <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-gray-50">
                    <input type="checkbox" checked={marcados.has(e.id)}
                      onChange={() => setMarcados((m) => { const n = new Set(m); if (n.has(e.id)) n.delete(e.id); else n.add(e.id); return n; })} />
                    <span>{nombre(e)} · {fechaCorta(e.entrevista!.fecha_hora!)}</span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        </Modal>
      )}
      {porMover && (() => {
        const st = estadoVisible(porMover.e)!;
        const quien = st === 'POR_SOLICITAR' ? 'Ya se envió esta fecha al colegio.' : st === 'ACEPTADA_COLEGIO' ? 'El colegio ya aceptó esta fecha.' : 'Esta entrevista ya está confirmada.';
        return (
          <Modal titulo="¿Mover esta entrevista?" onCerrar={() => setPorMover(null)} ancho="max-w-md"
            pie={<>
              <button className="btn-secundario" onClick={() => setPorMover(null)}>No mover</button>
              <button className="btn-primario" onClick={() => { soltar.mutate(porMover); setPorMover(null); }}>Sí, mover</button>
            </>}>
            <div className="space-y-2 text-sm text-gray-700">
              <p><strong>{porMover.e.nombres} {porMover.e.apellido_paterno}</strong> · <span className={`rounded border px-1.5 py-0.5 text-xs ${ESTADOS[st].chip}`}>{ESTADOS[st].texto}</span></p>
              <p>{quien} Si la mueves vuelve a <strong>Disponibilidad colegio</strong> y habrá que consultarla de nuevo al colegio.</p>
            </div>
          </Modal>
        );
      })()}
      {editando && (
        <EditarEntrevista calendario={data} estudiante={editando.e} diaInicial={editando.dia} horaInicial={editando.hora}
          onCerrar={() => setEditando(null)} />
      )}
      {celda && (
        <AccionCelda calendario={data} dia={celda.dia} hora={celda.hora} porAgendar={porAgendar} colegio={colegio ? colegioNombre : ''}
          onAgendar={(e) => { setCelda(null); setEditando({ e, dia: celda.dia, hora: celda.hora ?? undefined }); }}
          onCerrar={() => setCelda(null)} />
      )}
      {editandoHoras && <EditarHoras calendario={data} onCerrar={() => setEditandoHoras(false)} />}
    </div>
  );
}

/** Al guardar cualquier cambio, el servidor devuelve el calendario completo actualizado. */
function useGuardarCalendario(etapaId: string) {
  const qc = useQueryClient();
  return (c: CalendarioEntrevistas) => {
    qc.setQueryData(['entrevistas', etapaId], c);
    qc.invalidateQueries({ queryKey: ['avance'] });
  };
}

/** Descarga un archivo del servidor (con el token de la sesión) y avisa si falla. */
function BotonDescarga({ ruta, nombre, texto, titulo }: { ruta: string; nombre: string; texto: string; titulo?: string }) {
  const avisar = useAviso();
  const [bajando, setBajando] = useState(false);
  const bajar = async () => {
    setBajando(true);
    try { await api.descargar(ruta, nombre); }
    catch (e) { avisar((e as Error).message, 'error'); }
    finally { setBajando(false); }
  };
  return <button className="btn-word btn-chico" disabled={bajando} onClick={bajar} title={titulo}>{bajando ? 'Preparando…' : <><Icono tipo="bajar" /> {texto}</>}</button>;
}

function EditarEntrevista({ calendario, estudiante: e, diaInicial, horaInicial, onCerrar }: {
  calendario: CalendarioEntrevistas; estudiante: EstudianteAgenda; diaInicial?: string; horaInicial?: string; onCerrar: () => void;
}) {
  const avisar = useAviso();
  const aplicar = useGuardarCalendario(calendario.etapa.id);
  const actual = e.entrevista;
  const [dia, setDia] = useState(diaInicial ?? (actual?.fecha_hora ? claveDia(new Date(actual.fecha_hora)) : ''));
  const [hora, setHora] = useState(horaInicial ?? (actual?.fecha_hora ? horaDe(actual.fecha_hora) : calendario.etapa.horas[0] ?? '10:00'));
  // Agendar deja la entrevista en «Agendada» (amarillo). El estado solo se manda si la persona lo cambia: el servidor aplica el flujo.
  const estadoInicial: EstadoEntrevista = actual?.estado ?? 'POR_SOLICITAR';
  const [estado, setEstado] = useState<EstadoEntrevista>(estadoInicial);
  const [motivo, setMotivo] = useState(actual?.motivo ?? '');
  // Marca manual del correo del paso actual (por si se avisó por otro medio, o para deshacer).
  const pasoCorreo = actual && (actual.estado === 'ACEPTADA_COLEGIO' || (actual.estado === 'POR_SOLICITAR' && !!actual.fecha_hora)) ? actual.estado : null;
  const correoActual = pasoCorreo === 'ACEPTADA_COLEGIO' ? !!actual?.enviado_estudiante_en : !!actual?.enviado_colegio_en;
  const [correoMarcado, setCorreoMarcado] = useState(correoActual);
  const [comentario, setComentario] = useState(actual?.comentario ?? '');
  const realizada = estadoInicial === 'REALIZADA' && estado === 'REALIZADA';
  const fechaCambia = !!dia && !!actual?.fecha_hora && aIso(dia, hora) !== new Date(actual.fecha_hora).toISOString();
  const cancelaSinMotivo = estado === 'CANCELADA' && estadoInicial !== 'CANCELADA' && !motivo;

  const guardar = useMutation({
    mutationFn: (quitar?: boolean) => api.put<CalendarioEntrevistas>(`/entrevistas/${calendario.etapa.id}/estudiantes/${e.id}`, quitar
      ? { fechaHora: null, comentario: comentario || null }
      : {
        fechaHora: dia ? aIso(dia, hora) : null, comentario: comentario || null,
        ...(estado !== estadoInicial ? { estado } : {}),
        ...(estado === 'CANCELADA' && motivo ? { motivo } : {}),
        ...(correoMarcado !== correoActual ? { correoEnviado: correoMarcado } : {}),
      }),
    onSuccess: (c, quitar) => { aplicar(c); avisar(quitar ? 'Entrevista quitada del calendario' : 'Entrevista guardada'); onCerrar(); },
    onError: (err: Error) => avisar(err.message, 'error'),
  });
  const horasDisponibles = [...new Set([...calendario.etapa.horas, hora])].sort();

  return (
    <Modal titulo={`Entrevista — ${e.nombres} ${e.apellido_paterno} ${e.apellido_materno ?? ''}`} onCerrar={onCerrar} ancho="max-w-lg"
      pie={<>
        {actual?.fecha_hora && <button className="mr-auto text-sm text-red-700 hover:underline" onClick={() => guardar.mutate(true)}>Quitar del calendario</button>}
        <button className="btn-secundario" onClick={onCerrar}>Cancelar</button>
        <button className="btn-primario" disabled={guardar.isPending || (!!dia && !hora) || cancelaSinMotivo} onClick={() => guardar.mutate(false)}>Guardar</button>
      </>}>
      <div className="space-y-4 text-sm">
        <div className="rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-600">
          <div><span className="font-mono">{e.codigo}</span> · {e.liceo_codigo}. {e.liceo}</div>
          <div>{e.email ?? 'sin email'} · {e.telefono ?? 'sin teléfono'}</div>
          <div className="mt-2">
            <BotonDescarga ruta={`/entrevistas/${calendario.etapa.id}/estudiantes/${e.id}/pauta`}
              nombre={`Pauta ${e.codigo} ${e.apellido_paterno} ${e.nombres}.docx`} texto="Descargar pauta (Word)"
              titulo="Pauta de entrevista con los datos de este estudiante" />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="label">Día</span>
            <input type="date" className="input py-1.5" value={dia} disabled={realizada} onChange={(ev) => setDia(ev.target.value)} />
          </label>
          <label className="block">
            <span className="label">Hora</span>
            <select className="input py-1.5" value={hora} onChange={(ev) => setHora(ev.target.value)} disabled={!dia || realizada}>
              {horasDisponibles.map((h) => <option key={h} value={h}>{h} hrs</option>)}
            </select>
          </label>
        </div>
        {realizada && <p className="-mt-2 text-xs text-gray-500">Una entrevista realizada no se mueve. Si fue un error, cámbiala a «Confirmada».</p>}
        {fechaCambia && estado === estadoInicial && (YA_INFORMADAS.includes(estadoInicial) || (estadoInicial === 'POR_SOLICITAR' && !!actual?.enviado_colegio_en)) && (
          <p className="-mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">
            Al cambiar la fecha vuelve a <strong>Disponibilidad colegio</strong>: habrá que consultarla de nuevo al colegio.
          </p>
        )}
        <div>
          <span className="label">Estado</span>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {ORDEN_ESTADOS.map((s) => {
              // Sin fecha solo puede estar «Agendada» (sin color) o cancelada.
              const bloqueado = !dia && s !== 'POR_SOLICITAR' && s !== 'CANCELADA';
              return (
                <button key={s} onClick={() => setEstado(s)} aria-pressed={estado === s} disabled={bloqueado}
                  title={bloqueado ? 'Primero ponle fecha' : undefined}
                  className={`rounded-md border px-2 py-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-40 ${estado === s ? `${ESTADOS[s].chip} font-semibold ring-2 ring-gray-900 ring-offset-1` : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`}>
                  {s === 'POR_SOLICITAR' && !dia ? 'Sin fecha' : ESTADOS[s].texto}
                </button>
              );
            })}
          </div>
        </div>
        {estado === 'CANCELADA' && (
          <label className="block">
            <span className="label">Motivo de la cancelación</span>
            <select className="input py-1.5" value={motivo} onChange={(ev) => setMotivo(ev.target.value)}>
              <option value="">Elige un motivo…</option>
              {MOTIVOS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
        )}
        {pasoCorreo && estado === estadoInicial && !fechaCambia && (
          <label className="flex items-start gap-2 rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-700">
            <input type="checkbox" className="mt-0.5" checked={correoMarcado} onChange={(ev) => setCorreoMarcado(ev.target.checked)} />
            <span>{pasoCorreo === 'ACEPTADA_COLEGIO' ? 'Ya se le avisó al estudiante' : 'Ya se envió la fecha al colegio'} (✉→). Normalmente se marca solo al enviar el correo desde aquí; úsalo si se avisó por otro medio.</span>
          </label>
        )}
        {actual?.fecha_anterior && <p className="text-xs text-gray-500">Fecha anterior: {fechaCorta(actual.fecha_anterior)}</p>}
        <label className="block">
          <span className="label">Comentarios</span>
          <textarea rows={3} className="input" placeholder="Ej: viene con su apoderada; pidió cambiar al jueves" value={comentario} onChange={(ev) => setComentario(ev.target.value)} />
        </label>
        {(e.entrevistas_anteriores ?? []).length > 0 && (
          <div>
            <span className="label">Entrevistas anteriores</span>
            <ul className="space-y-1.5">
              {e.entrevistas_anteriores.map((x, i) => (
                <li key={i} className="rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5 text-gray-500">
                    <span className="font-medium text-gray-700">{x.etapa}</span>
                    {x.estado && <span className={`rounded border px-1.5 py-0.5 ${ESTADOS[x.estado].chip}`}>{ESTADOS[x.estado].texto}</span>}
                    {x.fecha_hora && <span>{fecha(x.fecha_hora)}</span>}
                  </div>
                  <p className="mt-1 whitespace-pre-line text-gray-700">{x.comentario ?? <span className="text-gray-400">Sin comentarios.</span>}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
        {actual && <p className="text-xs text-gray-400">Última modificación: {fecha(actual.actualizado_en)}</p>}
      </div>
    </Modal>
  );
}

/** Clic en un bloque libre (agendar o bloquear) o en el nombre de un día (bloquear el día completo). */
function AccionCelda({ calendario, dia, hora, porAgendar, colegio, onAgendar, onCerrar }: {
  calendario: CalendarioEntrevistas; dia: string; hora: string | null; porAgendar: EstudianteAgenda[]; colegio: string;
  onAgendar: (e: EstudianteAgenda) => void; onCerrar: () => void;
}) {
  const avisar = useAviso();
  const aplicar = useGuardarCalendario(calendario.etapa.id);
  const [q, setQ] = useState('');
  const [motivo, setMotivo] = useState('');
  const existente: BloqueoAgenda | undefined = calendario.bloqueos.find((b) => b.fecha === dia && b.hora === hora);
  const bloquear = useMutation({
    mutationFn: () => api.post<CalendarioEntrevistas>(`/entrevistas/${calendario.etapa.id}/bloqueos`, { fecha: dia, hora, motivo }),
    onSuccess: (c) => { aplicar(c); avisar(hora ? 'Horario bloqueado' : 'Día bloqueado'); onCerrar(); },
    onError: (e: Error) => avisar(e.message, 'error'),
  });
  const desbloquear = useMutation({
    mutationFn: (id: string) => api.del<CalendarioEntrevistas>(`/entrevistas/${calendario.etapa.id}/bloqueos/${id}`),
    onSuccess: (c) => { aplicar(c); avisar('Bloqueo quitado'); onCerrar(); },
  });
  const titulo = new Date(`${dia}T12:00:00`).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
  const lista = porAgendar.filter((e) => coincideBusqueda(`${e.codigo} ${e.nombres} ${e.apellido_paterno} ${e.apellido_materno ?? ''} ${e.liceo}`, q));

  return (
    <Modal titulo={`${titulo}${hora ? `, ${hora} hrs` : ''}`} onCerrar={onCerrar} ancho="max-w-lg">
      <div className="space-y-5 text-sm">
        {existente ? (
          <Caja tono="amarillo">
            <div className="flex items-center justify-between gap-3">
              <span>Bloqueado: <strong>{existente.motivo}</strong></span>
              <button className="btn-secundario btn-chico" onClick={() => desbloquear.mutate(existente.id)}>Quitar bloqueo</button>
            </div>
          </Caja>
        ) : (
          <>
            {hora && (
              <section>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Agendar a{colegio && <span className="font-normal normal-case"> · solo {colegio}</span>}</h3>
                {porAgendar.length === 0 ? <p className="text-gray-500">{colegio ? 'No quedan estudiantes por agendar en este colegio.' : 'No quedan estudiantes por agendar en esta etapa.'}</p> : (
                  <>
                    <input className="input mb-2 py-1.5" placeholder="Buscar por nombre, Id o liceo…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
                    <ul className="max-h-60 divide-y divide-gray-100 overflow-y-auto rounded-md border border-gray-200">
                      {lista.map((e) => (
                        <li key={e.id}>
                          <button className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-gray-50" onClick={() => onAgendar(e)}>
                            <span>{e.nombres} {e.apellido_paterno} <span className="text-xs text-gray-400">· {e.liceo_codigo}. {e.liceo}</span></span>
                            <span className="text-xs text-gray-400">{e.codigo}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </section>
            )}
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">{hora ? 'O bloquear este horario' : 'Bloquear el día completo'}</h3>
              <div className="flex gap-2">
                <input className="input py-1.5" placeholder="Motivo (ej. Directorio, feriado)" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                <button className="btn-secundario" disabled={!motivo.trim() || bloquear.isPending} onClick={() => bloquear.mutate()}>Bloquear</button>
              </div>
            </section>
          </>
        )}
      </div>
    </Modal>
  );
}

function EditarHoras({ calendario, onCerrar }: { calendario: CalendarioEntrevistas; onCerrar: () => void }) {
  const avisar = useAviso();
  const aplicar = useGuardarCalendario(calendario.etapa.id);
  const [texto, setTexto] = useState(calendario.etapa.horas.join(', '));
  const horas = texto.split(/[,\s]+/).filter(Boolean).map((h) => (/^\d{1,2}$/.test(h) ? `${dos(Number(h))}:00` : h.padStart(5, '0')));
  const validas = horas.length > 0 && horas.every((h) => /^([01]\d|2[0-3]):[0-5]\d$/.test(h));
  const guardar = useMutation({
    mutationFn: () => api.put<CalendarioEntrevistas>(`/entrevistas/${calendario.etapa.id}/horas`, { horas }),
    onSuccess: (c) => { aplicar(c); avisar('Bloques horarios guardados'); onCerrar(); },
    onError: (e: Error) => avisar(e.message, 'error'),
  });
  return (
    <Modal titulo="Bloques horarios de entrevista" onCerrar={onCerrar} ancho="max-w-md"
      pie={<><button className="btn-secundario" onClick={onCerrar}>Cancelar</button>
        <button className="btn-primario" disabled={!validas || guardar.isPending} onClick={() => guardar.mutate()}>Guardar</button></>}>
      <label className="block text-sm">
        <span className="label">Horas de inicio, separadas por coma</span>
        <input className="input" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="10:00, 11:00, 12:00" />
      </label>
      <p className="mt-2 text-xs text-gray-500">{validas ? `Quedarían: ${horas.sort().join(' · ')}` : 'Escribe horas como 10:00 o 15:30.'}</p>
    </Modal>
  );
}

/**
 * En cuántas rondas se hace la etapa de entrevistas este año. Por defecto son 2;
 * solo se cambia mientras la etapa está en curso, y no se puede quitar una ronda
 * que ya comenzó. A cada ronda llegan solo los que avanzan en la anterior.
 */
function RondasEntrevista({ rondas, onCerrar }: { rondas: Etapa[]; onCerrar: () => void }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const [cantidad, setCantidad] = useState(rondas.length);
  // No se puede bajar de la última ronda que ya comenzó.
  const minimo = Math.max(1, ...rondas.map((r, i) => (r.estado !== 'PENDIENTE' || r.estudiantes > 0 ? i + 1 : 0)));
  const guardar = useMutation({
    mutationFn: () => api.put<Proceso>('/proceso/rondas-entrevista', { cantidad }),
    onSuccess: (p) => {
      qc.setQueryData(['proceso'], p);
      ['avance', 'dashboard', 'entrevistas'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      avisar(cantidad === 1 ? 'La etapa queda en una sola ronda' : `La etapa queda en ${cantidad} rondas`);
      onCerrar();
    },
    onError: (e: Error) => avisar(e.message, 'error'),
  });
  return (
    <Modal titulo="Rondas de entrevistas" onCerrar={onCerrar} ancho="max-w-md"
      pie={<>
        <button className="btn-secundario" onClick={onCerrar}>Cancelar</button>
        <button className="btn-primario" disabled={cantidad === rondas.length || guardar.isPending} onClick={() => guardar.mutate()}>Guardar</button>
      </>}>
      <p className="text-sm text-gray-600">
        La etapa de entrevistas se repite en rondas: a cada ronda llegan solo los estudiantes que avanzan en la anterior.
        Cada ronda tiene su propio calendario, sus resultados y sus avisos.
      </p>
      <div className="mt-4 flex gap-2" role="radiogroup" aria-label="Cantidad de rondas">
        {[1, 2, 3, 4].map((n) => (
          <button key={n} role="radio" aria-checked={cantidad === n} disabled={n < minimo} onClick={() => setCantidad(n)}
            title={n < minimo ? 'No se puede quitar una ronda que ya comenzó' : undefined}
            className={`flex-1 rounded-md border px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-40 ${cantidad === n ? 'border-gray-900 bg-gray-900 font-semibold text-white' : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'}`}>
            {n} {n === 1 ? 'ronda' : 'rondas'}
          </button>
        ))}
      </div>
      <p className="mt-3 text-xs text-gray-500">Cada año parte con 2 rondas. Este cambio vale solo para el proceso en curso.</p>
    </Modal>
  );
}
