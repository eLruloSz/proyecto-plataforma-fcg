import { ReactNode, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, CalendarioEntrevistas, Dashboard as D, TareasEtapa } from '../api';
import { useEtapa } from '../etapa';
import { Caja, Cargando, ErrorCarga, EtiquetaParticipacion } from '../ui';
import { TerminarEtapa } from './TerminarEtapa';
import { SeguimientoInicio } from './SeguimientoCompacto';
import { Tareas, usePanelTareas } from './TareasEtapa';

// El Inicio de TODAS las etapas tiene la misma forma, en tres bloques que dicen de qué hablan:
// El Inicio habla SOLO de la etapa que se está mirando:
//   1. Esta etapa   → la foto de la etapa: llegaron / avanzan / no avanzan / sin decidir.
//   2. Pendiente    → lo que falta en esta etapa (liceos atrasados, entrevistas por agendar…).
// Lo general (Avance del proceso) tiene su pantalla; los correos esperando respuesta, su pestaña en Comunicación.

function Cifra({ valor, texto, detalle, tono }: { valor: number; texto: string; detalle?: string; tono?: string }) {
  return (
    <div className="tarjeta p-4">
      <div className={`text-2xl font-bold tabular-nums ${tono ?? 'text-gray-900'}`}>{valor}</div>
      <div className="mt-1 text-xs text-gray-500">{texto}</div>
      {detalle && <div className="mt-0.5 text-xs text-gray-400">{detalle}</div>}
    </div>
  );
}

const ETIQUETAS = {
  etapa: { texto: 'Esta etapa', clase: 'bg-[#ED7D31] text-white' },
  pendiente: { texto: 'Pendiente', clase: 'bg-yellow-400 text-yellow-950' },
} as const;

/** Bloque del Inicio con una etiqueta de color que deja claro si es general, de la etapa o pendiente. */
function Bloque({ tipo, titulo, explicacion, children }: { tipo: keyof typeof ETIQUETAS; titulo: string; explicacion: string; children: ReactNode }) {
  const e = ETIQUETAS[tipo];
  return (
    <section className="space-y-3">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${e.clase}`}>{e.texto}</span>
          <h2 className="subtitulo">{titulo}</h2>
        </div>
        <p className="mt-1 text-xs text-gray-500">{explicacion}</p>
      </div>
      {children}
    </section>
  );
}

/** Cuadro "Avance por etapa": cuántos estudiantes llegaron a cada etapa. Marca la etapa que se está mirando. */
function AvanceProceso({ data, etapaId }: { data: D; etapaId?: string }) {
  const e = data.embudo;
  const max = Math.max(1, e.invitados, ...data.porEtapa.map((x) => x.llegaron));
  const siguen = data.porEtapa.reduce((s, x) => s + x.en_etapa, 0);
  const fila = 'grid grid-cols-[190px_1fr_90px] items-center gap-3 rounded px-1.5 py-0.5 text-sm';
  return (
    <div className="tarjeta p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-xs font-semibold text-gray-600">Avance por etapa</span>
        <span className="text-xs text-gray-500">{siguen} siguen en el proceso · {e.becarios} becarios</span>
      </div>
      <dl className="space-y-1">
        <div className={fila}>
          <dt className="text-gray-600">Invitados</dt>
          <dd className="h-4 rounded bg-gray-100"><div className="h-4 rounded bg-gray-400" style={{ width: `${(e.invitados / max) * 100}%` }} /></dd>
          <dd className="text-right font-semibold tabular-nums">{e.invitados}</dd>
        </div>
        {data.porEtapa.map((x) => {
          const mirando = x.id === etapaId;
          return (
            <div key={x.id} className={`${fila} ${mirando ? 'bg-[#FCE4D6] ring-1 ring-[#ED7D31]/40' : ''}`}>
              <dt className={`truncate ${mirando || x.estado === 'ACTIVA' ? 'font-semibold text-gray-900' : 'text-gray-600'}`}
                title={`${x.orden}. ${x.nombre}${x.estado === 'ACTIVA' ? ' (en curso)' : ''}`}>
                {x.orden}. {x.nombre}
              </dt>
              <dd className="relative h-4 rounded bg-gray-100">
                <div className={`h-4 rounded ${x.estado === 'PENDIENTE' ? 'bg-gray-300' : 'bg-gray-800'}`} style={{ width: `${(x.llegaron / max) * 100}%` }} />
                {x.cupo != null && x.cupo <= max && (
                  <div className="absolute inset-y-[-3px] w-0.5 bg-red-500" style={{ left: `${(x.cupo / max) * 100}%` }} title={`Cupo: ${x.cupo}`} />
                )}
              </dd>
              <dd className="text-right tabular-nums">
                <span className="font-semibold">{x.llegaron}</span>
                {x.cupo != null && <span className="text-xs text-gray-400"> / {x.cupo}</span>}
              </dd>
            </div>
          );
        })}
        <div className={fila}>
          <dt className="text-gray-600">Becarios</dt>
          <dd className="h-4 rounded bg-gray-100"><div className="h-4 rounded bg-green-700" style={{ width: `${(e.becarios / max) * 100}%` }} /></dd>
          <dd className="text-right font-semibold tabular-nums">{e.becarios}</dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-gray-400">
        {etapaId && <><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-[#FCE4D6] ring-1 ring-[#ED7D31]/40 align-middle" />etapa que estás mirando. </>}
        {data.porEtapa.some((x) => x.cupo != null) && 'La línea roja marca el cupo de la etapa.'}
      </p>
    </div>
  );
}

/** Foto de la etapa: lo mismo en todas (llegaron = avanzan + no avanzan + sin decidir). */
function DatosEtapa({ t }: { t: TareasEtapa }) {
  const r = t.resumen;
  const avanzan = r.marcados_pasa + r.confirmados_pasa;
  const noAvanzan = r.marcados_no_pasa + r.confirmados_no_pasa;
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Cifra valor={r.total} texto="Llegaron a esta etapa" />
      <Cifra valor={avanzan} texto={t.siguiente ? `Avanzan a la etapa ${t.siguiente.orden}` : 'Quedan como becarios'} tono="text-green-700"
        detalle={[r.confirmados_pasa < avanzan && `${r.confirmados_pasa} confirmados`, t.etapa.cupo && `cupo ${t.etapa.cupo}`].filter(Boolean).join(' · ') || undefined} />
      <Cifra valor={noAvanzan} texto="No avanzan" detalle={r.confirmados_no_pasa < noAvanzan ? `${r.confirmados_no_pasa} confirmados` : undefined} />
      <Cifra valor={r.pendientes_de_decidir} texto="Sin decidir" tono={r.pendientes_de_decidir ? 'text-yellow-600' : undefined} />
    </div>
  );
}

/** Pendiente de una etapa de entrevistas: dónde va cada estudiante en el flujo del calendario. Una línea corta. */
function PendienteEntrevistas({ etapaId }: { etapaId: string }) {
  const { data } = useQuery({ queryKey: ['entrevistas', etapaId], queryFn: () => api.get<CalendarioEntrevistas>(`/entrevistas/${etapaId}`) });
  if (!data) return null;
  const vivos = data.estudiantes.filter((e) => e.en_esta_etapa && !e.confirmado);
  const sinFecha = vivos.filter((e) => !e.entrevista || e.entrevista.estado === 'CANCELADA' || (e.entrevista.estado === 'POR_SOLICITAR' && !e.entrevista.fecha_hora)).length;
  const amarillos = vivos.filter((e) => e.entrevista?.estado === 'POR_SOLICITAR' && e.entrevista.fecha_hora);
  const naranjos = vivos.filter((e) => e.entrevista?.estado === 'ACEPTADA_COLEGIO');
  const partes = [
    sinFecha && `${sinFecha} sin fecha`,
    amarillos.filter((e) => !e.entrevista!.enviado_colegio_en).length && `${amarillos.filter((e) => !e.entrevista!.enviado_colegio_en).length} por consultar al colegio`,
    amarillos.filter((e) => e.entrevista!.enviado_colegio_en).length && `${amarillos.filter((e) => e.entrevista!.enviado_colegio_en).length} esperando respuesta del colegio`,
    naranjos.filter((e) => !e.entrevista!.enviado_estudiante_en).length && `${naranjos.filter((e) => !e.entrevista!.enviado_estudiante_en).length} por consultar al estudiante`,
    naranjos.filter((e) => e.entrevista!.enviado_estudiante_en).length && `${naranjos.filter((e) => e.entrevista!.enviado_estudiante_en).length} esperando respuesta del estudiante`,
  ].filter(Boolean) as string[];
  return (
    <Link to={`/entrevistas/${etapaId}`} className="tarjeta flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-gray-50">
      <span className="text-gray-700">{partes.length ? partes.join(' · ') : 'Todas las entrevistas están al día.'}</span>
      <span className="whitespace-nowrap text-gray-500">Abrir calendario →</span>
    </Link>
  );
}

/** Lo propio de la etapa 1 (invitación): respuesta de los invitados, liceos y el detalle por liceo. */
function DatosInvitacion({ data }: { data: D }) {
  const { embudo: e, liceos: l } = data;
  const pct = (n: number) => (e.invitados ? `${Math.round((n / e.invitados) * 100)}% de los invitados` : undefined);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Cifra valor={e.confirmaron} texto="Invitados que aceptaron postular" detalle={pct(e.confirmaron)} tono="text-green-700" />
        <Cifra valor={e.rechazaron} texto="Invitados que rechazaron" />
        <Cifra valor={l.participan} texto="Liceos que participan" tono="text-green-700" detalle={`de ${l.total} liceos · ${l.no_participan} no participan`} />
        <Cifra valor={l.con_nomina} texto="Nóminas recibidas" />
      </div>
      <details className="tarjeta group">
        <summary className="cursor-pointer select-none px-4 py-3 text-sm font-semibold text-gray-700 hover:bg-gray-50">Ver el detalle por liceo</summary>
        <div className="overflow-x-auto border-t border-gray-100">
          <table className="tabla">
            <thead>
              <tr>
                <th>Liceo</th><th>Participación</th>
                <th className="text-right">Alumnos en nómina</th><th className="text-right">Invitados</th>
                <th className="text-right">Aceptaron</th><th className="text-right">Sin respuesta</th>
              </tr>
            </thead>
            <tbody>
              {data.porLiceo.map((x) => (
                <tr key={x.id}>
                  <td><Link to={`/liceos/${x.id}`} className="hover:underline"><span className="text-gray-400">{x.codigo}.</span> {x.nombre}</Link></td>
                  <td><EtiquetaParticipacion estado={x.participacion} /></td>
                  <td className="text-right tabular-nums">{x.alumnos_nomina || '—'}</td>
                  <td className="text-right tabular-nums">{x.invitados || '—'}</td>
                  <td className={`text-right tabular-nums ${x.confirmaron ? 'text-green-700' : ''}`}>{x.confirmaron || '—'}</td>
                  <td className={`text-right tabular-nums ${x.sin_respuesta ? 'text-yellow-700' : ''}`}>{x.sin_respuesta || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

/**
 * Inicio: qué hacer en la etapa que se está mirando (la en curso, o una
 * terminada en modo consulta). Misma forma en todas las etapas: General, Esta etapa y Pendiente.
 */
export function Dashboard() {
  const { vista, consultando } = useEtapa();
  const { fijo } = usePanelTareas();
  const [terminando, setTerminando] = useState(false);
  const { data, isLoading, error } = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<D>('/dashboard') });
  const { data: t, error: errorT } = useQuery({
    queryKey: ['tareas', vista?.id], enabled: !!vista,
    queryFn: () => api.get<TareasEtapa>(`/dashboard/tareas?etapaId=${vista!.id}`),
  });
  if (isLoading || !t) return errorT ? <ErrorCarga error={errorT} /> : <Cargando />;
  if (error || !data) return <ErrorCarga error={error} />;

  return (
    <div className="max-w-7xl space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">
          {data.proceso.nombre} · Etapa {t.etapa.orden} de {t.total_etapas}{consultando ? ' (consulta)' : ''}
        </p>
        <h1 className="mt-1 text-xl font-semibold text-gray-900">{t.etapa.nombre}</h1>
        {t.etapa.descripcion && <p className="text-sm text-gray-500">{t.etapa.descripcion}</p>}
      </div>

      {/* Si el cuadro de tareas está fijado, ya se ve en el panel del costado (en todas las páginas). */}
      <div className={`grid items-start gap-6 ${fijo ? '' : 'xl:grid-cols-[minmax(0,1fr)_19rem]'}`}>
        {/* Primero en el código para que en pantallas angostas quede arriba. */}
        {!fijo && (
          <aside className="xl:sticky xl:top-0 xl:col-start-2 xl:row-start-1">
            <Tareas t={t} consultando={consultando} onTerminar={() => setTerminando(true)} />
          </aside>
        )}

        <div className="min-w-0 space-y-8 xl:col-start-1 xl:row-start-1">
          {data.rebotadosRecientes > 0 && (
            <Caja tono="rojo">
              <strong>{data.rebotadosRecientes} correo{data.rebotadosRecientes > 1 ? 's no llegaron' : ' no llegó'}</strong> en las últimas 24 horas (rebotados o con error).{' '}
              <Link to="/comunicacion?pestana=pendientes" className="underline">Revisar en Comunicación</Link>
            </Caja>
          )}

          <Bloque tipo="etapa" titulo={`Etapa ${t.etapa.orden}: ${t.etapa.nombre}`}
            explicacion="Solo los estudiantes de esta etapa: cuántos llegaron y qué pasó con ellos.">
            <DatosEtapa t={t} />
            {t.etapa.tipo === 'INVITACION' && <DatosInvitacion data={data} />}
          </Bloque>

          {/* Las tareas pendientes de la etapa están en "Qué hacer ahora": aquí solo lo atrasado de ESTA etapa. */}
          <Bloque tipo="pendiente" titulo="Pendiente de esta etapa"
            explicacion="Liceos atrasados en los hitos de esta etapa y lo que falta avanzar. Las tareas están en «Qué hacer ahora»; los correos esperando respuesta, en Comunicación.">
            {t.etapa.tipo === 'ENTREVISTA' && <PendienteEntrevistas etapaId={t.etapa.id} />}
            <SeguimientoInicio etapaId={t.etapa.id} />
          </Bloque>
        </div>
      </div>

      {terminando && <TerminarEtapa etapaId={t.etapa.id} onCerrar={() => setTerminando(false)} />}
    </div>
  );
}

/** Página "Avance del proceso" (menú general): cuántos estudiantes llegaron a cada etapa. */
export function PaginaAvanceProceso() {
  const { data, isLoading, error } = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<D>('/dashboard') });
  if (isLoading) return <Cargando />;
  if (error || !data) return <ErrorCarga error={error} />;
  return (
    <div className="max-w-4xl space-y-4">
      <div>
        <h1 className="titulo">Avance del proceso</h1>
        <p className="text-sm text-gray-500">{data.proceso.nombre}: cuántos estudiantes llegaron a cada etapa. La línea roja marca el cupo de la etapa.</p>
      </div>
      <AvanceProceso data={data} />
    </div>
  );
}
