import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, Encuentro, VistaAvance } from '../api';
import { Caja, Icono, Modal, useAviso, Vacio } from '../ui';

type Fila = VistaAvance['estudiantes'][number];
const nombre = (f: Fila) => `${f.apellido_paterno} ${f.apellido_materno ?? ''}, ${f.nombres}`.replace(' ,', ',');

export const fechaEncuentro = (iso: string) =>
  new Date(iso).toLocaleString('es-CL', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function useEncuentros() {
  return useQuery({ queryKey: ['encuentros'], queryFn: () => api.get<Encuentro[]>('/encuentros') });
}

/**
 * Fechas del encuentro online de la etapa 2: inscritos, asistentes y ausentes de
 * cada una, y agregar o quitar fechas. Al hacer clic en una fecha se filtra la tabla.
 */
export function FechasEncuentro({ seleccionada, onSeleccionar, onAsistencia, onTeams, etapaId }: {
  seleccionada?: string; onSeleccionar?: (id: string) => void; onAsistencia?: (e: Encuentro) => void;
  /** Subir el informe de asistencia de Teams de una fecha. */
  onTeams?: (e: Encuentro) => void;
  /** Etapa del encuentro: habilita los correos de cada fecha (recordatorio y a los que no se conectaron). */
  etapaId?: string;
} = {}) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const { data: encuentros } = useEncuentros();
  const [agregando, setAgregando] = useState(false);
  const [nueva, setNueva] = useState({ fecha: '', enlace: '' });
  const aplicar = (l: Encuentro[]) => { qc.setQueryData(['encuentros'], l); qc.invalidateQueries({ queryKey: ['tareas'] }); };
  const crear = useMutation({
    mutationFn: () => api.post<Encuentro[]>('/encuentros', { fecha: new Date(nueva.fecha).toISOString(), enlace: nueva.enlace.trim() || null }),
    onSuccess: (l) => { aplicar(l); setNueva({ fecha: '', enlace: '' }); setAgregando(false); avisar('Fecha agregada'); },
    onError: (e: Error) => avisar(e.message, 'error'),
  });
  const [editandoEnlace, setEditandoEnlace] = useState<{ id: string; enlace: string } | null>(null);
  const guardarEnlace = useMutation({
    mutationFn: (x: { id: string; enlace: string }) => api.patch<Encuentro[]>(`/encuentros/${x.id}`, { enlace: x.enlace.trim() || null }),
    onSuccess: (l) => { aplicar(l); setEditandoEnlace(null); avisar('Enlace guardado'); },
    onError: (e: Error) => avisar(e.message, 'error'),
  });
  const borrar = useMutation({
    mutationFn: (id: string) => api.del<Encuentro[]>(`/encuentros/${id}`),
    onSuccess: (l) => { aplicar(l); avisar('Fecha eliminada'); },
    onError: (e: Error) => avisar(e.message, 'error'),
  });

  return (
    <div className="tarjeta p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Fechas del encuentro online</h2>
          {encuentros && encuentros.length > 0 && (
            <p className="text-xs text-gray-500">
              {onSeleccionar ? 'Haz clic en la fecha para ver solo sus estudiantes en la tabla. ' : ''}
              Después de cada sesión, sube el informe de asistencia de Teams.
            </p>
          )}
        </div>
        {!agregando && <button className="btn-secundario btn-chico" onClick={() => setAgregando(true)}>+ Agregar fecha</button>}
      </div>
      {encuentros?.length === 0 && !agregando && (
        <p className="text-sm text-gray-500">Aún no hay fechas. Agrega las fechas del encuentro para poder inscribir a los estudiantes.</p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {encuentros?.map((e) => {
          const paso = new Date(e.fecha) < new Date();
          const activa = seleccionada === e.id;
          const sinRegistrar = e.inscritos - e.asistentes - e.ausentes;
          const registrada = e.asistentes + e.ausentes > 0;
          const faltaTeams = paso && e.inscritos > 0 && sinRegistrar > 0;
          return (
            <div key={e.id} className={`flex flex-col rounded-lg border p-4 ${activa ? 'border-gray-900 ring-1 ring-gray-900' : faltaTeams ? 'border-yellow-300' : paso ? 'border-gray-200' : 'border-green-200'} ${paso ? 'bg-white' : 'bg-green-50/60'}`}>
              <div className="flex items-start justify-between gap-2">
                <button className="text-left text-base font-semibold capitalize text-gray-900 hover:underline disabled:no-underline" disabled={!onSeleccionar}
                  onClick={() => onSeleccionar?.(activa ? '' : e.id)} title={onSeleccionar ? (activa ? 'Quitar filtro' : 'Ver solo esta fecha en la tabla') : undefined}>
                  {fechaEncuentro(e.fecha)}
                </button>
                <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-medium ${paso ? 'bg-gray-100 text-gray-600' : 'bg-green-100 text-green-800'}`}>{paso ? 'realizado' : 'próximo'}</span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-md bg-gray-50 px-2 py-1.5">
                  <div className="text-lg font-bold tabular-nums text-gray-900">{e.inscritos}</div>
                  <div className="text-[11px] text-gray-500">inscritos</div>
                </div>
                <div className="rounded-md bg-gray-50 px-2 py-1.5">
                  <div className={`text-lg font-bold tabular-nums ${registrada ? 'text-green-700' : 'text-gray-300'}`}>{registrada ? e.asistentes : '—'}</div>
                  <div className="text-[11px] text-gray-500">asistieron</div>
                </div>
                <div className="rounded-md bg-gray-50 px-2 py-1.5">
                  <div className={`text-lg font-bold tabular-nums ${registrada ? 'text-red-700' : 'text-gray-300'}`}>{registrada ? e.ausentes : '—'}</div>
                  <div className="text-[11px] text-gray-500">no asistieron</div>
                </div>
              </div>
              {registrada && e.inscritos > 0 && (
                <div className="mt-2 h-1.5 overflow-hidden rounded bg-gray-100" aria-hidden="true">
                  <div className="h-full bg-green-600" style={{ width: `${(e.asistentes / e.inscritos) * 100}%` }} />
                </div>
              )}

              {/* Acción principal: subir la asistencia de Teams (resaltada si la sesión ya pasó y falta). */}
              {onTeams && (paso || e.inscritos > 0) && (
                <div className={`mt-3 rounded-md ${faltaTeams ? 'border border-yellow-200 bg-yellow-50 p-2.5' : ''}`}>
                  {faltaTeams && (
                    <p className="mb-1.5 text-xs font-medium text-yellow-800">
                      {registrada ? `Faltan ${sinRegistrar} por registrar.` : 'La sesión ya se realizó: falta registrar la asistencia.'}
                    </p>
                  )}
                  <button className={`${faltaTeams ? 'btn-excel' : 'btn-excel-suave'} w-full justify-center`} onClick={() => onTeams(e)}
                    title="Informe de asistencia descargado desde Teams (.csv)">
                    <Icono tipo="carpeta" /> {registrada ? 'Volver a subir asistencia de Teams' : 'Subir asistencia de Teams'}
                  </button>
                </div>
              )}

              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                {onAsistencia && e.inscritos > 0 && (
                  <button className="text-gray-600 underline hover:text-gray-900" onClick={() => onAsistencia(e)}>
                    {registrada ? 'Corregir asistencia a mano' : 'Marcar asistencia a mano'}
                  </button>
                )}
                {etapaId && e.inscritos > 0 && !paso && (
                  <Link className="text-gray-600 underline hover:text-gray-900" title="Correo a los inscritos con su fecha, hora y el enlace de Teams"
                    to={`/comunicacion?nuevo=1&etapa=${etapaId}&tipo=ENCUENTRO_FECHA&evento=${e.id}&volver=${encodeURIComponent(`/avance/${etapaId}`)}`}>Recordatorio con enlace</Link>
                )}
                {etapaId && e.ausentes > 0 && (
                  <Link className="text-gray-600 underline hover:text-gray-900" title="Correo a los inscritos que no se conectaron"
                    to={`/comunicacion?nuevo=1&etapa=${etapaId}&tipo=ENCUENTRO_AUSENTES&evento=${e.id}&volver=${encodeURIComponent(`/avance/${etapaId}`)}`}>Escribir a los {e.ausentes} que no se conectaron</Link>
                )}
                {!e.inscritos && (
                  <button className="text-gray-400 underline hover:text-red-700" onClick={() => borrar.mutate(e.id)}>Eliminar fecha</button>
                )}
              </div>

              <div className="mt-auto pt-2 text-xs">
                {editandoEnlace?.id === e.id ? (
                  <div className="flex gap-1">
                    <input className="input min-w-0 flex-1 px-2 py-1 text-xs" placeholder="https://teams.microsoft.com/…" autoFocus value={editandoEnlace.enlace}
                      onChange={(ev) => setEditandoEnlace({ id: e.id, enlace: ev.target.value })} aria-label="Enlace de Teams"
                      onKeyDown={(ev) => { if (ev.key === 'Enter') guardarEnlace.mutate(editandoEnlace); if (ev.key === 'Escape') setEditandoEnlace(null); }} />
                    <button className="btn-primario btn-chico" disabled={guardarEnlace.isPending} onClick={() => guardarEnlace.mutate(editandoEnlace)}>Guardar</button>
                  </div>
                ) : e.enlace ? (
                  <span className="text-gray-500">
                    <a href={e.enlace} target="_blank" rel="noreferrer" className="underline hover:text-gray-900">Enlace de Teams</a>
                    {!paso && <> · <button className="underline hover:text-gray-900" onClick={() => setEditandoEnlace({ id: e.id, enlace: e.enlace ?? '' })}>cambiar</button></>}
                  </span>
                ) : !paso && (
                  <button className="text-yellow-700 underline" onClick={() => setEditandoEnlace({ id: e.id, enlace: '' })}>Falta el enlace de Teams: agregarlo</button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {agregando && (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="text-sm">
            <span className="label">Día y hora</span>
            <input type="datetime-local" className="input py-1.5" value={nueva.fecha} onChange={(e) => setNueva({ ...nueva, fecha: e.target.value })} />
          </label>
          <label className="min-w-[260px] flex-1 text-sm">
            <span className="label">Enlace de la reunión (opcional)</span>
            <input className="input py-1.5" placeholder="https://teams.microsoft.com/…" value={nueva.enlace} onChange={(e) => setNueva({ ...nueva, enlace: e.target.value })} />
          </label>
          <button className="btn-primario" disabled={!nueva.fecha || crear.isPending} onClick={() => crear.mutate()}>Agregar</button>
          <button className="btn-secundario" onClick={() => setAgregando(false)}>Cancelar</button>
        </div>
      )}
    </div>
  );
}

/**
 * Asistencia de una fecha en un paso: todos parten como "asistió" y solo se
 * desmarcan los que no se conectaron. Si ya se había registrado, se parte de eso.
 */
export function RegistrarAsistencia({ encuentro, estudiantes, onCerrar }: { encuentro: Encuentro; estudiantes: Fila[]; onCerrar: () => void }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const inscritos = useMemo(() => estudiantes.filter((f) => f.encuentro_evento_id === encuentro.id)
    .sort((a, b) => nombre(a).localeCompare(nombre(b))), [estudiantes, encuentro.id]);
  const [ausentes, setAusentes] = useState<Set<string>>(() => new Set(inscritos.filter((f) => f.asistio_encuentro === false).map((f) => f.id)));
  const [buscar, setBuscar] = useState('');
  const visibles = inscritos.filter((f) => !buscar.trim() || `${nombre(f)} ${f.codigo} ${f.liceo}`.toLowerCase().includes(buscar.trim().toLowerCase()));
  const alternar = (id: string) => setAusentes((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const guardar = useMutation({
    mutationFn: () => api.post<{ asistieron: number; ausentes: number; encuentros: Encuentro[] }>(`/encuentros/${encuentro.id}/asistencia`, { ausentes: [...ausentes] }),
    onSuccess: (r) => {
      qc.setQueryData(['encuentros'], r.encuentros);
      ['avance', 'tareas', 'dashboard', 'invitados'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      avisar(`Asistencia guardada: ${r.asistieron} asistieron, ${r.ausentes} no asistieron`);
      onCerrar();
    },
    onError: (e: Error) => avisar(e.message, 'error'),
  });
  return (
    <Modal titulo={`Asistencia — ${fechaEncuentro(encuentro.fecha)}`} onCerrar={onCerrar} ancho="max-w-xl"
      pie={<>
        <span className="mr-auto self-center text-sm text-gray-600">
          <strong className="text-green-700">{inscritos.length - ausentes.size}</strong> asistieron · <strong className="text-red-700">{ausentes.size}</strong> no asistieron
        </span>
        <button className="btn-secundario" onClick={onCerrar}>Cancelar</button>
        <button className="btn-primario" disabled={!inscritos.length || guardar.isPending} onClick={() => guardar.mutate()}>
          {guardar.isPending ? 'Guardando…' : 'Guardar asistencia'}
        </button>
      </>}>
      <div className="space-y-3 text-sm">
        <Caja tono="azul">Todos los inscritos parten como <strong>“asistió”</strong>. Haz clic solo en los que <strong>no</strong> se conectaron.</Caja>
        <div className="flex flex-wrap gap-2">
          <input className="input flex-1" placeholder="Buscar por nombre, Id o liceo" value={buscar} onChange={(e) => setBuscar(e.target.value)} aria-label="Buscar estudiante" />
          <button className="btn-secundario btn-chico" onClick={() => setAusentes(new Set())}>Todos asistieron</button>
          <button className="btn-secundario btn-chico" onClick={() => setAusentes(new Set(inscritos.map((f) => f.id)))}>Nadie asistió</button>
        </div>
        <ul className="max-h-[50vh] divide-y divide-gray-100 overflow-y-auto rounded-md border border-gray-200">
          {visibles.length === 0 && <li><Vacio>{inscritos.length ? 'Nadie coincide con la búsqueda.' : 'No hay inscritos en esta fecha.'}</Vacio></li>}
          {visibles.map((f) => {
            const fue = !ausentes.has(f.id);
            return (
              <li key={f.id}>
                <button onClick={() => alternar(f.id)} aria-pressed={!fue}
                  className={`flex w-full items-center gap-3 px-3 py-1.5 text-left ${fue ? 'hover:bg-gray-50' : 'bg-red-50 hover:bg-red-100'}`}>
                  <span className={`inline-flex w-20 justify-center rounded border px-1.5 py-0.5 text-[11px] font-medium ${fue ? 'border-green-300 bg-green-50 text-green-800' : 'border-red-300 bg-white text-red-700'}`}>
                    {fue ? 'Asistió' : 'No asistió'}
                  </span>
                  <span className={`flex-1 ${fue ? '' : 'text-red-800 line-through decoration-red-300'}`}>{nombre(f)}</span>
                  <span className="max-w-[140px] truncate text-xs text-gray-400" title={f.liceo}>{f.codigo} · {f.liceo}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </Modal>
  );
}

/** Inscribe a varios estudiantes de una vez en una fecha (por defecto, los que aún no tienen fecha). */
export function InscribirEnBloque({ estudiantes, encuentros, onCerrar }: { estudiantes: Fila[]; encuentros: Encuentro[]; onCerrar: () => void }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const candidatos = useMemo(() => estudiantes.filter((f) => f.en_esta_etapa && !f.confirmado)
    .sort((a, b) => nombre(a).localeCompare(nombre(b))), [estudiantes]);
  const [fechaId, setFechaId] = useState(encuentros.find((e) => new Date(e.fecha) > new Date())?.id ?? encuentros[0]?.id ?? '');
  const [incluirConFecha, setIncluirConFecha] = useState(false);
  const [liceo, setLiceo] = useState('');
  const [elegidos, setElegidos] = useState<Set<string>>(() => new Set(candidatos.filter((f) => !f.encuentro_evento_id).map((f) => f.id)));
  const liceos = useMemo(() => [...new Map(candidatos.map((f) => [f.liceo_id, `${f.liceo_codigo}. ${f.liceo}`]))].sort((a, b) => a[1].localeCompare(b[1])), [candidatos]);
  const visibles = candidatos.filter((f) => (incluirConFecha || !f.encuentro_evento_id) && (!liceo || f.liceo_id === liceo));
  const elegidosVisibles = visibles.filter((f) => elegidos.has(f.id));
  // Los primeros N de la lista (en el orden en que se ven) quedan marcados; el resto de la lista, no.
  const [primeros, setPrimeros] = useState('');
  const n = Math.max(0, Math.floor(Number(primeros) || 0));
  const marcarPrimeros = () => setElegidos((s) => {
    const nuevo = new Set(s);
    visibles.forEach((f, i) => (i < n ? nuevo.add(f.id) : nuevo.delete(f.id)));
    return nuevo;
  });
  const marcarVisibles = (si: boolean) => setElegidos((s) => { const n = new Set(s); visibles.forEach((f) => (si ? n.add(f.id) : n.delete(f.id))); return n; });
  const guardar = useMutation({
    mutationFn: () => api.post<{ inscritos: number; encuentros: Encuentro[] }>(`/encuentros/${fechaId}/inscribir`, { postulacionIds: elegidosVisibles.map((f) => f.id) }),
    onSuccess: (r) => {
      qc.setQueryData(['encuentros'], r.encuentros);
      ['avance', 'tareas', 'invitados'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      avisar(`${r.inscritos} estudiantes inscritos`);
      onCerrar();
    },
    onError: (e: Error) => avisar(e.message, 'error'),
  });
  return (
    <Modal titulo="Inscribir en una fecha del encuentro" onCerrar={onCerrar} ancho="max-w-xl"
      pie={<>
        <button className="btn-secundario" onClick={onCerrar}>Cancelar</button>
        <button className="btn-primario" disabled={!fechaId || !elegidosVisibles.length || guardar.isPending} onClick={() => guardar.mutate()}>
          {guardar.isPending ? 'Inscribiendo…' : `Inscribir ${elegidosVisibles.length}`}
        </button>
      </>}>
      <div className="space-y-3 text-sm">
        <div className="flex flex-wrap gap-2">
          <select className="input w-auto" value={fechaId} onChange={(e) => setFechaId(e.target.value)} aria-label="Fecha del encuentro">
            {encuentros.map((e) => <option key={e.id} value={e.id}>{fechaEncuentro(e.fecha)} ({e.inscritos} inscritos)</option>)}
          </select>
          <select className="input w-auto max-w-[220px]" value={liceo} onChange={(e) => setLiceo(e.target.value)} aria-label="Filtrar por liceo">
            <option value="">Todos los liceos</option>
            {liceos.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-gray-600">
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={incluirConFecha} onChange={(e) => setIncluirConFecha(e.target.checked)} />
            Mostrar también a los que ya tienen fecha (se cambian a esta)
          </label>
          <span className="ml-auto flex items-center gap-1.5">
            Marcar los primeros
            <input type="number" min={1} max={visibles.length} className="input w-16 px-2 py-0.5 text-xs" value={primeros}
              onChange={(e) => setPrimeros(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && n > 0 && marcarPrimeros()}
              aria-label="Cantidad de estudiantes a marcar desde el inicio de la lista" />
            <button className="btn-secundario btn-chico" disabled={n < 1 || !visibles.length} onClick={marcarPrimeros}>Marcar</button>
          </span>
          <button className="underline" onClick={() => marcarVisibles(true)}>Marcar todos</button>
          <button className="underline" onClick={() => marcarVisibles(false)}>Ninguno</button>
        </div>
        <p className="text-xs text-gray-500">
          Marcados: <strong>{elegidosVisibles.length}</strong> de {visibles.length}. Tip: inscribe a los primeros N en una fecha;
          como ya quedan con fecha, salen de la lista y los siguientes pasan a ser los primeros para la próxima fecha.
        </p>
        <ul className="max-h-[45vh] divide-y divide-gray-100 overflow-y-auto rounded-md border border-gray-200">
          {visibles.length === 0 && <li><Vacio>No hay estudiantes sin fecha{liceo ? ' en este liceo' : ''}.</Vacio></li>}
          {visibles.map((f, i) => (
            <li key={f.id}>
              <label className="flex cursor-pointer items-center gap-3 px-3 py-1.5 hover:bg-gray-50">
                <span className="w-7 text-right text-[11px] tabular-nums text-gray-400">{i + 1}</span>
                <input type="checkbox" checked={elegidos.has(f.id)}
                  onChange={() => setElegidos((s) => { const n = new Set(s); n.has(f.id) ? n.delete(f.id) : n.add(f.id); return n; })} />
                <span className="flex-1">{nombre(f)}</span>
                {f.encuentro_evento_id && <span className="text-[11px] text-gray-400">ya inscrito</span>}
                <span className="max-w-[140px] truncate text-xs text-gray-400" title={f.liceo}>{f.codigo} · {f.liceo}</span>
              </label>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}
