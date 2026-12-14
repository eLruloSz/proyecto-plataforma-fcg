import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, Dashboard, EnvioDetalle, EnvioResumen, FiltroEtapa, GRUPOS, Plantilla, PROPOSITOS, TipoFiltroEtapa } from '../api';
import { Caja, Cargando, ErrorCarga, Etiqueta, fecha, Modal, useAviso, Vacio } from '../ui';
import { Redactor } from './Redactor';
import { useProceso } from '../Layout';

/** "Etapa 3 · Preselección N°1" (o "Cualquier etapa"). */
function nombreEtapa(orden: number | null, etapas: { orden: number; nombre: string }[] | undefined) {
  if (orden === null) return 'Otras plantillas (sirven en cualquier etapa)';
  const e = etapas?.find((x) => x.orden === orden);
  return e ? `Etapa ${orden} · ${e.nombre}` : `Etapa ${orden}`;
}

function Progreso({ hecho, total }: { hecho: number; total: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 rounded bg-gray-200"><div className="h-1.5 rounded bg-green-600" style={{ width: `${total ? (hecho / total) * 100 : 0}%` }} /></div>
      <span className="text-xs tabular-nums text-gray-600">{hecho}/{total}</span>
    </div>
  );
}

/** Correos de todo el proceso que esperan respuesta o que no llegaron. */
function Pendientes() {
  const { data, isLoading, error } = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<Dashboard>('/dashboard') });
  if (isLoading) return <Cargando />;
  if (error || !data) return <ErrorCarga error={error} />;
  return (
    <div className="space-y-4">
      {data.rebotados > 0 && (
        <Caja tono="rojo"><strong>{data.rebotados} correo{data.rebotados > 1 ? 's no llegaron' : ' no llegó'}</strong> (rebotados o con error). Ábrelos desde «Correos enviados» para ver a quién.</Caja>
      )}
      <div className="tarjeta divide-y divide-gray-100">
        {data.correosPendientes.length === 0 && <Vacio>No hay correos esperando respuesta.</Vacio>}
        {data.correosPendientes.map((c) => (
          <Link key={c.id} to={`/comunicacion/envios/${c.id}`} className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-gray-50">
            <div className="min-w-0">
              <div className="truncate text-sm text-gray-800">{c.asunto}</div>
              <div className="text-xs text-gray-400">{GRUPOS[c.grupo]} · {fecha(c.enviado_en)}</div>
            </div>
            <div className="whitespace-nowrap text-sm">
              <span className="font-semibold text-yellow-700">{c.sin_respuesta}</span>
              <span className="text-gray-400"> de {c.total} sin responder</span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

function ListaEnvios() {
  const { data, isLoading, error } = useQuery({ queryKey: ['envios'], queryFn: () => api.get<EnvioResumen[]>('/comunicacion/envios') });
  if (isLoading) return <Cargando />;
  if (error) return <ErrorCarga error={error} />;
  return (
    <div className="tarjeta overflow-x-auto">
      <table className="tabla">
        <thead><tr><th>Fecha</th><th>Asunto</th><th>Para</th><th>Entrega</th><th>Respondieron</th></tr></thead>
        <tbody>
          {!data?.length && <tr><td colSpan={5}><Vacio>Aún no se han enviado correos.</Vacio></td></tr>}
          {data?.map((e) => (
            <tr key={e.id}>
              <td className="whitespace-nowrap text-gray-500">{fecha(e.enviado_en)}</td>
              <td>
                <Link to={`/comunicacion/envios/${e.id}`} className="font-medium text-gray-900 hover:underline">{e.asunto}</Link>
                <div className="text-xs text-gray-400">
                  {PROPOSITOS[e.proposito] ?? e.proposito}{e.envio_origen_id ? ' · recordatorio' : ''}{e.adjuntos ? ` · 📎 ${e.adjuntos}` : ''}{e.enviado_por ? ` · ${e.enviado_por}` : ''}
                </div>
              </td>
              <td className="whitespace-nowrap text-gray-600">{GRUPOS[e.grupo]} ({e.total})</td>
              <td className="whitespace-nowrap">
                {e.en_cola > 0 && <Etiqueta tono="azul">Enviando… {e.en_cola}</Etiqueta>}
                {e.con_problema > 0 && <Etiqueta tono="rojo">{e.con_problema} no llegaron</Etiqueta>}
                {!e.en_cola && !e.con_problema && <Etiqueta tono="verde">Enviados</Etiqueta>}
              </td>
              <td><Progreso hecho={e.respondidos} total={e.total} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EditarPlantilla({ plantilla, onCerrar }: { plantilla: Plantilla | null; onCerrar: () => void }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const { data: proceso } = useProceso();
  const [f, setF] = useState({
    nombre: plantilla?.nombre ?? '', proposito: plantilla?.proposito ?? 'OTRO', asunto: plantilla?.asunto ?? '', cuerpo: plantilla?.cuerpo ?? '',
    etapaOrden: plantilla?.etapa_orden ?? null as number | null,
    orden: plantilla?.orden ?? null as number | null,
  });
  const [actual, setActual] = useState<Plantilla | null>(plantilla);
  const [error, setError] = useState('');
  const refrescar = () => qc.invalidateQueries({ queryKey: ['plantillas'] });
  const guardar = useMutation({
    mutationFn: () => (actual ? api.patch<Plantilla>(`/comunicacion/plantillas/${actual.id}`, f) : api.post<Plantilla>('/comunicacion/plantillas', f)),
    onSuccess: (p) => { refrescar(); avisar('Plantilla guardada'); if (actual) onCerrar(); else setActual(p); },
    onError: (e: Error) => setError(e.message),
  });
  const adjuntar = useMutation({
    mutationFn: (file: File) => api.subir<Plantilla>(`/comunicacion/plantillas/${actual!.id}/adjuntos`, file),
    onSuccess: (p) => { setActual(p); refrescar(); },
    onError: (e: Error) => avisar(e.message, 'error'),
  });
  const quitar = useMutation({
    mutationFn: (archivoId: string) => api.del<Plantilla>(`/comunicacion/plantillas/${actual!.id}/adjuntos/${archivoId}`),
    onSuccess: (p) => { setActual(p); refrescar(); },
  });
  const enviar = () => {
    if (!f.nombre.trim() || !f.asunto.trim() || !f.cuerpo.trim()) return setError('Completa nombre, asunto y cuerpo.');
    guardar.mutate();
  };
  return (
    <Modal titulo={actual ? 'Editar plantilla' : 'Nueva plantilla'} onCerrar={onCerrar} ancho="max-w-3xl"
      pie={<><button className="btn-secundario" onClick={onCerrar}>{actual && !plantilla ? 'Listo' : 'Cancelar'}</button>
        <button className="btn-primario" disabled={guardar.isPending} onClick={enviar}>{actual ? 'Guardar cambios' : 'Crear plantilla'}</button></>}>
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-[2fr_1.5fr_1.5fr_6rem]">
          <div><label className="label" htmlFor="pn">Nombre</label><input id="pn" className="input" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} /></div>
          <div><label className="label" htmlFor="pp">Tipo de correo</label>
            <select id="pp" className="input" value={f.proposito} onChange={(e) => setF({ ...f, proposito: e.target.value })}>
              {Object.entries(PROPOSITOS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
            </select></div>
          <div><label className="label" htmlFor="pe">Etapa</label>
            <select id="pe" className="input" value={f.etapaOrden ?? ''} onChange={(e) => setF({ ...f, etapaOrden: e.target.value ? Number(e.target.value) : null })}>
              <option value="">Cualquier etapa</option>
              {proceso?.etapas.map((e) => <option key={e.orden} value={e.orden}>{e.orden}. {e.nombre}</option>)}
            </select></div>
          <div><label className="label" htmlFor="po" title="Posición dentro de la etapa: 1 = el primer correo que se envía">N° en la etapa</label>
            <input id="po" type="number" min={1} max={99} className="input" value={f.orden ?? ''}
              onChange={(e) => setF({ ...f, orden: e.target.value ? Math.max(1, Math.min(99, Number(e.target.value))) : null })} /></div>
        </div>
        <p className="-mt-1 text-xs text-gray-400">Si el nombre termina en (contrapartes), (directivos) o (postulantes), el correo parte dirigido a ese grupo.</p>
        <div><label className="label" htmlFor="pa">Asunto</label><input id="pa" className="input" value={f.asunto} onChange={(e) => setF({ ...f, asunto: e.target.value })} /></div>
        <div><label className="label" htmlFor="pc">Cuerpo</label>
          <textarea id="pc" rows={10} className="input font-mono text-[13px]" value={f.cuerpo} onChange={(e) => setF({ ...f, cuerpo: e.target.value })} />
          <p className="mt-1 text-xs text-gray-400">Variables: {'{{nombre}} {{cargo}} {{liceo}} {{anio}} {{firma}} {{codigo}} {{curso}} {{documentos_pendientes}}'} · a liceos: {'{{estudiantes}} {{lista_estudiantes}}'}. Las fechas quedan como [fecha]: complétalas antes de enviar.</p></div>
        <div>
          <span className="label">Adjuntos fijos (se envían siempre con esta plantilla)</span>
          {!actual ? <p className="text-xs text-gray-400">Crea la plantilla para poder agregarle adjuntos.</p> : (
            <div className="flex flex-wrap items-center gap-2">
              {actual.adjuntos.map((a) => (
                <span key={a.id} className="inline-flex items-center gap-1 rounded-md border border-gray-200 bg-gray-50 px-2 py-1 text-xs">
                  <button className="hover:underline" onClick={() => api.descargar(`/comunicacion/adjuntos/${a.id}`, a.nombre)}>📎 {a.nombre}</button>
                  <button onClick={() => quitar.mutate(a.id)} className="ml-1 text-gray-400 hover:text-red-700" aria-label={`Quitar ${a.nombre}`}>✕</button>
                </span>
              ))}
              <label className="btn-secundario btn-chico cursor-pointer">{adjuntar.isPending ? 'Subiendo…' : '+ Adjuntar'}
                <input type="file" className="hidden" onChange={(e) => { const x = e.target.files?.[0]; if (x) adjuntar.mutate(x); e.target.value = ''; }} /></label>
            </div>
          )}
        </div>
        {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}

function Plantillas({ onUsar }: { onUsar: (id: string) => void }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['plantillas'], queryFn: () => api.get<Plantilla[]>('/comunicacion/plantillas') });
  const { data: proceso } = useProceso();
  const [editando, setEditando] = useState<Plantilla | null | 'nueva'>(null);
  const [borrando, setBorrando] = useState<Plantilla | null>(null);
  const borrar = useMutation({
    mutationFn: (id: string) => api.del(`/comunicacion/plantillas/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['plantillas'] }); setBorrando(null); },
  });
  if (isLoading) return <Cargando />;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-gray-500">Ordenadas por etapa y, dentro de cada una, en el orden en que se envían los correos.</p>
        <button className="btn-secundario flex-shrink-0" onClick={() => setEditando('nueva')}>+ Nueva plantilla</button>
      </div>
      <div className="tarjeta divide-y divide-gray-100">
        {data?.map((p, i) => (
          <div key={p.id}>
          {(i === 0 || data[i - 1].etapa_orden !== p.etapa_orden) && (
            <div className="bg-gray-50 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">{nombreEtapa(p.etapa_orden, proceso?.etapas)}</div>
          )}
          <div className="flex items-center justify-between gap-4 px-4 py-3">
            <div className="flex min-w-0 items-start gap-3">
            <span className={`mt-0.5 inline-flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-xs font-semibold ${p.orden ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-400'}`}
              title={p.orden ? `Correo N° ${p.orden} de la etapa` : 'Sin orden'}>{p.orden ?? '·'}</span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-gray-900">
                {nombreSinDestino(p.nombre)}
                <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-normal text-gray-600">{DESTINO[grupoDePlantilla(p)] ?? 'Contrapartes'}</span>
              </div>
              <div className="truncate text-xs text-gray-500">{PROPOSITOS[p.proposito]} · {p.asunto}{p.adjuntos.length ? ` · 📎 ${p.adjuntos.length}` : ''}</div>
            </div>
            </div>
            <div className="flex flex-shrink-0 gap-2">
              <button className="btn-primario btn-chico" onClick={() => onUsar(p.id)}>Usar</button>
              <button className="btn-secundario btn-chico" onClick={() => setEditando(p)}>Editar</button>
              <button className="btn-secundario btn-chico" onClick={() => setBorrando(p)} aria-label={`Eliminar ${p.nombre}`}>✕</button>
            </div>
          </div>
          </div>
        ))}
      </div>
      {editando && <EditarPlantilla plantilla={editando === 'nueva' ? null : editando} onCerrar={() => setEditando(null)} />}
      {borrando && (
        <Modal titulo="Eliminar plantilla" onCerrar={() => setBorrando(null)} ancho="max-w-md"
          pie={<><button className="btn-secundario" onClick={() => setBorrando(null)}>Cancelar</button><button className="btn-peligro" onClick={() => borrar.mutate(borrando.id)}>Eliminar</button></>}>
          <p className="text-sm">¿Eliminar “{borrando.nombre}”? Los correos ya enviados con ella no se ven afectados.</p>
        </Modal>
      )}
    </div>
  );
}

/**
 * /comunicacion                 → lista de envíos y plantillas
 * /comunicacion?nuevo=1         → redactar
 * /comunicacion?liceo=ID        → redactar a un liceo
 * /comunicacion?plantilla=ID    → redactar desde una plantilla
 * /comunicacion?reenviar=ID     → recordatorio a los que no respondieron
 * /comunicacion?base=ID         → nuevo correo a partir de uno ya enviado
 * /comunicacion?proposito=X     → redactar con la primera plantilla de ese tipo (con &liceo=ID, a ese liceo)
 * /comunicacion?nuevo=1&etapa=ID&tipo=PASA|NO_PASA|EN_ETAPA|FALTAN_REQUISITOS[&soloSinAviso=1]
 *                               → correo a estudiantes según su situación en una etapa
 * /comunicacion?nuevo=1&etapa=ID&tipo=ENCUENTRO_SIN_FECHA|ENCUENTRO_FECHA|ENCUENTRO_AUSENTES[&evento=ID]
 *                               → encuentro online: sin fecha / inscritos en una fecha / no se conectaron
 * /comunicacion?proposito=ENCUENTRO_ONLINE&liceo=ID
 *                               → a la contraparte de un liceo, con sus estudiantes sin fecha del encuentro
 * /comunicacion?proposito=SOLICITUD_ENTREVISTA|CONFIRMACION_ENTREVISTA&liceo=ID&entrevista=ETAPA_ID&paso=COLEGIO|ESTUDIANTE
 *                               → correo del calendario de entrevistas (de un colegio a la vez)
 * &volver=/ruta                 → al enviar (o cancelar) se vuelve a esa pantalla en vez del detalle del envío
 */
const TIPOS_FILTRO: TipoFiltroEtapa[] = ['EN_ETAPA', 'FALTAN_REQUISITOS', 'PASA', 'NO_PASA', 'ENCUENTRO_SIN_FECHA', 'ENCUENTRO_FECHA', 'ENCUENTRO_AUSENTES'];

/** Plantilla del encuentro online para cada caso (por el nombre con que la crea la migración 29). */
const PLANTILLA_ENCUENTRO: Partial<Record<TipoFiltroEtapa, RegExp>> = {
  ENCUENTRO_SIN_FECHA: /elige tu fecha/i, ENCUENTRO_FECHA: /tu fecha y enlace/i, ENCUENTRO_AUSENTES: /no alcanzaste/i,
};

/** Plantilla sugerida para cada caso (si existe). */
/**
 * Plantilla que se propone al redactar. Entre las que sirven, primero la de la
 * etapa (etapaOrden); sin etapa conocida, primero las asociadas a alguna etapa
 * (las del proceso real) y después las genéricas.
 */
function plantillaSugerida(plantillas: Plantilla[], proposito: string | null, tipo: TipoFiltroEtapa | undefined, etapaOrden?: number, aLiceo = false) {
  const negativa = (p: Plantilla) => /no contin|no avanza|no pasa|no seleccion/i.test(p.nombre);
  const deEncuentro = tipo && PLANTILLA_ENCUENTRO[tipo];
  const candidatas = deEncuentro ? plantillas.filter((p) => p.proposito === 'ENCUENTRO_ONLINE' && deEncuentro.test(p.nombre))
    : proposito === 'ENCUENTRO_ONLINE' && aLiceo ? plantillas.filter((p) => p.proposito === 'ENCUENTRO_ONLINE' && /\(contrapartes\)/i.test(p.nombre))
    : tipo === 'PASA' ? plantillas.filter((p) => p.proposito === 'AVISO_RESULTADO' && !negativa(p))
    : tipo === 'NO_PASA' ? plantillas.filter((p) => p.proposito === 'AVISO_RESULTADO' && negativa(p))
    : tipo === 'FALTAN_REQUISITOS' ? plantillas.filter((p) => /documentos pendientes/i.test(p.nombre))
    : proposito ? plantillas.filter((p) => p.proposito === proposito)
    : [];
  // Las del encuentro online se eligen por su nombre, sin importar en qué etapa quedaron.
  if (deEncuentro) return candidatas[0];
  const prioridad = (p: Plantilla) => etapaOrden !== undefined
    ? (p.etapa_orden === etapaOrden ? 0 : p.etapa_orden === null ? 1 : 2)
    : (p.etapa_orden !== null ? 0 : 1);
  // Con etapa conocida, una plantilla de OTRA etapa no se propone (sería el texto equivocado).
  return [...candidatas].sort((a, b) => prioridad(a) - prioridad(b) || (a.orden ?? 99) - (b.orden ?? 99)).find((p) => etapaOrden === undefined || prioridad(p) < 2);
}

/** A quién va cada plantilla (etiqueta de la lista). */
const DESTINO: Record<string, string> = {
  CONTRAPARTES: 'Contrapartes', POSTULANTES: 'Estudiantes', DIRECTORES: 'Directores de liceos', DIRECTIVOS: 'Dirección de la fundación',
};
/** "Resultado final (contrapartes)" → "Resultado final": el destinatario ya se muestra como etiqueta. */
function nombreSinDestino(nombre: string) {
  return nombre.replace(/\s*\((contrapartes|postulantes|directivos)\)\s*$/i, '');
}

/** Grupo al que va un correo hecho desde una plantilla. */
function grupoDePlantilla(p: Plantilla): string {
  if (/\(postulantes\)\s*$/i.test(p.nombre)) return 'POSTULANTES';
  if (p.proposito === 'INFORME_DIRECTIVOS') return 'DIRECTIVOS';
  if (/\(directivos\)\s*$/i.test(p.nombre)) return 'DIRECTORES';
  if (/\(contrapartes\)\s*$/i.test(p.nombre)) return 'CONTRAPARTES';
  // Correos con la lista de estudiantes de cada liceo van a las contrapartes.
  if (/\{\{\s*(lista_)?estudiantes\s*\}\}/.test(p.cuerpo)) return 'CONTRAPARTES';
  return ['INVITACION_ESTUDIANTES', 'AVISO_RESULTADO'].includes(p.proposito) ? 'POSTULANTES' : 'CONTRAPARTES';
}
export function Comunicacion() {
  const [params, setParams] = useSearchParams();
  const navegar = useNavigate();
  const { data: resumen } = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<Dashboard>('/dashboard') });
  const [pestana, setPestana] = useState<'envios' | 'plantillas' | 'pendientes'>(params.get('pestana') === 'pendientes' ? 'pendientes' : 'envios');
  const reenviar = params.get('reenviar');
  const base = params.get('base');
  const idOrigen = reenviar ?? base;
  const { data: origen, isLoading } = useQuery({
    queryKey: ['envio', idOrigen], enabled: !!idOrigen,
    queryFn: () => api.get<EnvioDetalle>(`/comunicacion/envios/${idOrigen}`),
  });
  const { data: plantillas } = useQuery({ queryKey: ['plantillas'], queryFn: () => api.get<Plantilla[]>('/comunicacion/plantillas') });
  const { data: proceso } = useProceso();

  const redactando = params.has('nuevo') || params.has('liceo') || params.has('plantilla') || params.has('proposito') || !!idOrigen;
  if (redactando) {
    if (idOrigen && isLoading) return <Cargando />;
    const liceo = params.get('liceo');
    const tipo = params.get('tipo') as TipoFiltroEtapa | null;
    const filtroEtapa: FiltroEtapa | undefined = params.get('etapa') && tipo && TIPOS_FILTRO.includes(tipo)
      ? { etapaId: params.get('etapa')!, tipo, ...(params.get('soloSinAviso') ? { soloSinAviso: true } : {}), ...(params.get('evento') ? { eventoId: params.get('evento')! } : {}) }
      : undefined;
    const paso = params.get('paso');
    const entrevista = params.get('entrevista') && (paso === 'COLEGIO' || paso === 'ESTUDIANTE')
      ? { etapaId: params.get('entrevista')!, paso } as const : undefined;
    const sugerir = !!filtroEtapa || params.has('proposito');
    if (sugerir && !plantillas) return <Cargando />;
    if (filtroEtapa && !proceso) return <Cargando />;
    const etapaOrden = filtroEtapa ? proceso?.etapas.find((e) => e.id === filtroEtapa.etapaId)?.orden : undefined;
    const plantilla = params.get('plantilla')
      ? plantillas?.find((p) => p.id === params.get('plantilla'))
      : sugerir ? plantillaSugerida(plantillas ?? [], params.get('proposito'), filtroEtapa?.tipo, etapaOrden, !!liceo) : undefined;
    // Archivo que viene de otra pantalla (por ejemplo, el Excel de la selección final): va adjunto al correo.
    const adjuntoExterno = params.get('adjunto')
      ? [{ id: params.get('adjunto')!, nombre_original: params.get('adjuntoNombre') ?? 'Archivo adjunto', tamano_bytes: 0 }] : [];
    const propositoUrl = params.get('proposito');
    // Pantalla a la que se vuelve después de enviar (por ejemplo, el avance de la etapa). Solo rutas internas.
    const volverParam = params.get('volver');
    const volver = volverParam && volverParam.startsWith('/') && !volverParam.startsWith('//') ? volverParam : undefined;
    // Desde una plantilla (o un archivo adjunto), se arma un "envío base" con su contenido.
    const desdePlantilla = plantilla || adjuntoExterno.length ? {
      id: '', grupo: entrevista ? (entrevista.paso === 'ESTUDIANTE' ? 'POSTULANTES' : 'LICEO') : liceo ? 'LICEO' : filtroEtapa ? 'POSTULANTES' : plantilla ? grupoDePlantilla(plantilla) : propositoUrl === 'INFORME_DIRECTIVOS' ? 'DIRECTIVOS' : 'CONTRAPARTES',
      proposito: plantilla?.proposito ?? propositoUrl ?? 'OTRO',
      asunto: plantilla?.asunto ?? '', cuerpo: plantilla?.cuerpo ?? '', plantilla_id: plantilla?.id ?? '',
      adjuntos: [...(plantilla?.adjuntos.map((a) => ({ id: a.id, nombre_original: a.nombre, tamano_bytes: a.tamano })) ?? []), ...adjuntoExterno],
    } as unknown as EnvioDetalle : undefined;
    if (params.get('plantilla') && !plantillas) return <Cargando />;
    return (
      <div>
        <h1 className="titulo mb-4">{entrevista ? (entrevista.paso === 'COLEGIO' ? 'Correo al colegio: fechas de entrevista' : 'Correo a los estudiantes: su entrevista') : reenviar ? 'Recordatorio a los que faltan' : filtroEtapa ? 'Correo a estudiantes de una etapa' : 'Nuevo correo'}</h1>
        {volver && <p className="-mt-2 mb-4 text-sm text-gray-500">Al enviar vuelves automáticamente al avance de la etapa para seguir con el siguiente paso.</p>}
        <Redactor
          key={params.toString()}
          inicial={{
            grupo: entrevista ? (entrevista.paso === 'ESTUDIANTE' ? 'POSTULANTES' : 'LICEO') : liceo ? 'LICEO' : undefined,
            filtroEtapa,
            entrevista,
            liceoIds: liceo ? [liceo] : undefined,
            reenviar: reenviar ? origen : undefined,
            base: base ? origen : desdePlantilla,
          }}
          volver={volver}
          onCancelar={() => (volver ? navegar(volver) : idOrigen ? navegar(-1) : setParams({}))}
        />
      </div>
    );
  }

  return (
    <div className="max-w-6xl">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="titulo">Comunicación</h1>
        <button className="btn-primario" onClick={() => setParams({ nuevo: '1' })}>Nuevo correo</button>
      </div>
      <div className="mb-4 flex gap-1 border-b border-gray-200" role="tablist">
        {(['envios', 'plantillas', 'pendientes'] as const).map((p) => (
          <button key={p} role="tab" aria-selected={pestana === p} onClick={() => setPestana(p)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${pestana === p ? 'border-gray-900 font-semibold text-gray-900' : 'border-transparent text-gray-500 hover:text-gray-800'}`}>
            {p === 'envios' ? 'Correos enviados' : p === 'plantillas' ? 'Plantillas' : (
              <>Esperando respuesta{resumen ? <span className="ml-1 rounded-full bg-gray-100 px-1.5 text-xs tabular-nums">{resumen.correosPendientes.length}</span> : null}
                {resumen && resumen.rebotados > 0 && <span className="ml-1 rounded-full bg-red-600 px-1.5 text-xs font-semibold text-white" title="Correos que no llegaron">{resumen.rebotados}</span>}</>
            )}
          </button>
        ))}
      </div>
      {pestana === 'envios' ? <ListaEnvios /> : pestana === 'pendientes' ? <Pendientes /> : <Plantillas onUsar={(id) => setParams({ plantilla: id })} />}
    </div>
  );
}
