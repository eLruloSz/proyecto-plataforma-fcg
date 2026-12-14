import { useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api, CampoInscripcion, Encuentro, PreviaInscripciones, PreviaTeams, VistaAvance } from '../api';
import { Caja, Etiqueta, Icono, Modal, useAviso, Vacio } from '../ui';
import { fechaEncuentro } from './Encuentro';

type Fila = VistaAvance['estudiantes'][number];
const nombreFila = (f: Fila) => `${f.nombres} ${f.apellido_paterno} ${f.apellido_materno ?? ''}`.trim();
const ordenar = (l: Fila[]) => [...l].sort((a, b) => `${a.apellido_paterno} ${a.nombres}`.localeCompare(`${b.apellido_paterno} ${b.nombres}`, 'es'));
const CLAVES_AL_GUARDAR = ['encuentros', 'avance', 'tareas', 'dashboard', 'invitados'];

/** Botón para elegir el archivo (paso 1 de las dos importaciones). */
function ElegirArchivo({ acepta, texto, cargando, onArchivo }: { acepta: string; texto: string; cargando: boolean; onArchivo: (f: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={input} type="file" accept={acepta} className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onArchivo(f); e.target.value = ''; }} />
      <button className="btn-excel" disabled={cargando} onClick={() => input.current?.click()}>
        {cargando ? 'Leyendo archivo…' : <><Icono tipo="carpeta" /> {texto}</>}
      </button>
    </>
  );
}

function Filtros<K extends string>({ opciones, valor, onCambiar }: { opciones: readonly (readonly [K, string])[]; valor: K; onCambiar: (k: K) => void }) {
  return (
    <div className="flex flex-wrap gap-1 text-sm" role="group" aria-label="Filtrar filas">
      {opciones.map(([k, t]) => (
        <button key={k} onClick={() => onCambiar(k)} aria-pressed={valor === k}
          className={`rounded-full border px-3 py-0.5 text-xs ${valor === k ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-300 bg-white text-gray-600 hover:bg-gray-50'}`}>{t}</button>
      ))}
    </div>
  );
}

/** Selector de estudiante: primero los sugeridos, después todos los de la etapa. */
function ElegirEstudiante({ valor, sugeridos, estudiantes, onCambiar, etiqueta, rojo }: {
  valor: string; sugeridos: { id: string; codigo: string; nombre: string }[]; estudiantes: Fila[];
  onCambiar: (id: string) => void; etiqueta: string; rojo?: boolean;
}) {
  return (
    <select className={`input py-1 text-xs ${rojo ? 'border-red-400' : ''}`} value={valor} onChange={(e) => onCambiar(e.target.value)} aria-label={etiqueta}>
      <option value="">— Nadie —</option>
      {sugeridos.length > 0 && (
        <optgroup label="Posibles">{sugeridos.map((c) => <option key={c.id} value={c.id}>{c.codigo} · {c.nombre}</option>)}</optgroup>
      )}
      <optgroup label="Todos los estudiantes">
        {estudiantes.map((f) => <option key={f.id} value={f.id}>{f.codigo} · {nombreFila(f)}</option>)}
      </optgroup>
    </select>
  );
}

// ===========================================================================
// 1. Inscripciones desde el formulario de horarios (Microsoft Forms)
// ===========================================================================

const NOMBRES_CAMPO: Record<CampoInscripcion, string> = {
  nombre: 'Nombres', apellido1: 'Apellido paterno', apellido2: 'Apellido materno', rut: 'RUT', liceo: 'Colegio', horario: 'Horario elegido',
};
/** Qué fecha recibe cada horario del archivo: una que existe, una nueva (se crea al guardar) o ninguna. */
type DestinoHorario = { tipo: 'existe'; eventoId: string } | { tipo: 'nueva'; fecha: string } | { tipo: 'ninguna' };

/**
 * Sube el Excel del formulario donde cada estudiante elige su horario del encuentro,
 * muestra a quién corresponde cada respuesta y en qué fecha queda, y guarda todo de una vez.
 */
export function ImportarInscripciones({ estudiantes, etapaId, onCerrar }: { estudiantes: Fila[]; etapaId: string; onCerrar: () => void }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const [archivo, setArchivo] = useState<File | null>(null);
  const [previa, setPrevia] = useState<PreviaInscripciones | null>(null);
  const [destinos, setDestinos] = useState<Record<string, DestinoHorario>>({});
  const [elegido, setElegido] = useState<Record<number, { incluir: boolean; id: string }>>({});
  const [filtro, setFiltro] = useState<'todas' | 'revisar' | 'sin-calce' | 'sin-responder'>('todas');
  const [verColumnas, setVerColumnas] = useState(false);
  const lista = useMemo(() => ordenar(estudiantes), [estudiantes]);
  const porId = useMemo(() => new Map(estudiantes.map((f) => [f.id, f])), [estudiantes]);

  const leer = useMutation({
    mutationFn: (v: { archivo: File; mapeo?: Record<string, number | null> }) => {
      const f = new FormData();
      f.append('archivo', v.archivo);
      if (v.mapeo) f.append('mapeo', JSON.stringify(v.mapeo));
      return api.enviarFormulario<PreviaInscripciones>('/encuentros/importar-inscripciones/previsualizar', f);
    },
    onSuccess: (p) => {
      setPrevia(p);
      setDestinos(Object.fromEntries(p.horarios.map((h) => [h.texto,
        h.eventoId ? { tipo: 'existe', eventoId: h.eventoId } : h.fecha ? { tipo: 'nueva', fecha: h.fecha } : { tipo: 'ninguna' }] as const)));
      setElegido(Object.fromEntries(p.filas.map((f) => [f.fila, {
        incluir: f.calce === 'CALZA' && !f.repetida && !!f.respuesta.horario && !f.avisos.some((a) => a.includes('ya no sigue')),
        id: f.invitado?.id ?? '',
      }])));
    },
    onError: (e: Error) => avisar(e.message, 'error'),
  });

  const filas = previa?.filas ?? [];
  const destinoDe = (horario: string | null): DestinoHorario => (horario && destinos[horario]) || { tipo: 'ninguna' };
  const textoDestino = (d: DestinoHorario) => d.tipo === 'existe'
    ? fechaEncuentro(previa?.fechas.find((x) => x.id === d.eventoId)?.fecha ?? '') : d.tipo === 'nueva' ? `${fechaEncuentro(d.fecha)} (nueva)` : null;

  const asignaciones = useMemo(() => filas.flatMap((f) => {
    const e = elegido[f.fila];
    const d = destinoDe(f.respuesta.horario);
    if (!e?.incluir || !e.id || d.tipo === 'ninguna') return [];
    return [d.tipo === 'existe' ? { postulacionId: e.id, eventoId: d.eventoId } : { postulacionId: e.id, nuevaFecha: d.fecha }];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [filas, elegido, destinos]);
  const repetidos = useMemo(() => {
    const n = new Map<string, number>();
    asignaciones.forEach((a) => n.set(a.postulacionId, (n.get(a.postulacionId) ?? 0) + 1));
    return new Set([...n].filter(([, c]) => c > 1).map(([id]) => id));
  }, [asignaciones]);
  const nuevas = new Set(Object.values(destinos).filter((d) => d.tipo === 'nueva').map((d) => (d as { fecha: string }).fecha));

  const guardar = useMutation({
    mutationFn: () => api.post<{ inscritos: number; cambiados: number; fechasCreadas: number; encuentros: Encuentro[] }>('/encuentros/importar-inscripciones', { asignaciones }),
    onSuccess: (r) => {
      qc.setQueryData(['encuentros'], r.encuentros);
      CLAVES_AL_GUARDAR.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      avisar(`${r.inscritos} estudiantes con su fecha (${r.cambiados} cambiaron)${r.fechasCreadas ? ` · ${r.fechasCreadas} fechas nuevas` : ''}`);
      onCerrar();
    },
    onError: (e: Error) => avisar(e.message, 'error'),
  });

  if (!previa) {
    return (
      <Modal titulo="Subir horarios del encuentro (formulario)" onCerrar={onCerrar} ancho="max-w-lg">
        <div className="space-y-4 text-sm text-gray-700">
          <p>
            Sube el Excel del formulario de <strong>Microsoft Forms</strong> donde cada estudiante elige en qué horario se conectará al
            encuentro online. El sistema busca a qué estudiante corresponde cada respuesta (por colegio y nombre) y en qué fecha queda.
            Nada se guarda hasta que lo revises.
          </p>
          <Caja tono="azul" titulo="¿Cómo descargo el Excel?">
            En Microsoft Forms abre el formulario → pestaña <em>Respuestas</em> → <em>Abrir resultados en Excel</em>. Si se abre en el
            navegador, usa <em>Archivo → Guardar como → Descargar una copia</em>.
          </Caja>
          <ElegirArchivo acepta=".xlsx" texto="Elegir Excel de respuestas" cargando={leer.isPending}
            onArchivo={(f) => { setArchivo(f); leer.mutate({ archivo: f }); }} />
        </div>
      </Modal>
    );
  }

  const revisar = (f: PreviaInscripciones['filas'][number]) => f.calce !== 'CALZA' || f.avisos.length > 0;
  const visibles = filtro === 'revisar' ? filas.filter(revisar) : filtro === 'sin-calce' ? filas.filter((f) => f.calce === 'SIN_CALCE') : filas;
  const r = previa.resumen;

  return (
    <Modal titulo={`Horarios del encuentro — ${archivo?.name ?? ''}`} onCerrar={onCerrar} ancho="max-w-6xl"
      pie={<>
        <span className="mr-auto self-center text-sm text-gray-500">
          {repetidos.size > 0 ? <span className="text-red-700">Hay un mismo estudiante en dos filas: deja solo una.</span>
            : <>Quedarán <strong className="text-gray-900">{asignaciones.length}</strong> estudiantes con su fecha
              {nuevas.size > 0 && <> y se crearán <strong className="text-gray-900">{nuevas.size}</strong> fechas nuevas</>}.</>}
        </span>
        <button className="btn-secundario" onClick={onCerrar}>Cancelar</button>
        <button className="btn-primario" disabled={!asignaciones.length || repetidos.size > 0 || guardar.isPending} onClick={() => guardar.mutate()}>
          {guardar.isPending ? 'Guardando…' : `Inscribir a ${asignaciones.length}`}
        </button>
      </>}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Etiqueta>{r.respuestas} respuestas</Etiqueta>
          <Etiqueta tono="verde">{r.calzan} calzan con un estudiante</Etiqueta>
          {r.ambiguas > 0 && <Etiqueta tono="amarillo">{r.ambiguas} con varios posibles</Etiqueta>}
          {r.sinCalce > 0 && <Etiqueta tono="rojo">{r.sinCalce} sin calce</Etiqueta>}
          {r.repetidas > 0 && <Etiqueta>{r.repetidas} repetidas (vale la última)</Etiqueta>}
          {previa.sinResponder.length > 0 && <Etiqueta tono="amarillo">{previa.sinResponder.length} de la etapa no han respondido</Etiqueta>}
          <button className="ml-auto text-xs text-gray-500 underline hover:text-gray-900" onClick={() => setVerColumnas(!verColumnas)}>
            {verColumnas ? 'Ocultar columnas' : 'Ver columnas usadas'}
          </button>
        </div>

        {verColumnas && (
          <div className="tarjeta bg-gray-50 p-3">
            <p className="mb-2 text-xs text-gray-500">
              Columnas del Excel que se usan. Las columnas “Correo electrónico” y “Nombre” que agrega Forms son la cuenta de quien
              respondió (suele decir “anonymous”), no las respuestas.
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              {(Object.keys(NOMBRES_CAMPO) as CampoInscripcion[]).map((c) => (
                <label key={c} className="text-xs">
                  <span className="label">{NOMBRES_CAMPO[c]}</span>
                  <select className="input py-1 text-xs" value={previa.mapeo[c] ?? ''} disabled={leer.isPending}
                    onChange={(e) => archivo && leer.mutate({ archivo, mapeo: { ...previa.mapeo, [c]: e.target.value ? Number(e.target.value) : null } })}>
                    <option value="">— ninguna —</option>
                    {previa.columnas.map((col) => <option key={col.indice} value={col.indice}>{col.titulo}{col.ejemplo ? ` (ej: ${col.ejemplo.slice(0, 30)})` : ''}</option>)}
                  </select>
                </label>
              ))}
            </div>
          </div>
        )}
        {!verColumnas && !previa.mapeo.horario && (
          <Caja tono="amarillo">No se encontró la pregunta del horario (<button className="underline" onClick={() => setVerColumnas(true)}>elegirla</button>).</Caja>
        )}

        {previa.horarios.length > 0 && (
          <div className="tarjeta p-3">
            <h3 className="mb-2 text-sm font-semibold text-gray-800">Fecha de cada horario del formulario</h3>
            <div className="space-y-1.5">
              {previa.horarios.map((h) => {
                const d = destinoDe(h.texto);
                const valor = d.tipo === 'existe' ? d.eventoId : d.tipo === 'nueva' ? 'nueva' : '';
                return (
                  <div key={h.texto} className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="min-w-[230px] text-gray-700">{h.texto} <span className="text-xs text-gray-400">({h.respuestas})</span></span>
                    <span className="text-gray-400">→</span>
                    <select className="input w-auto py-1 text-xs" value={valor} aria-label={`Fecha para ${h.texto}`}
                      onChange={(e) => setDestinos((x) => ({ ...x, [h.texto]: e.target.value === 'nueva' && h.fecha ? { tipo: 'nueva', fecha: h.fecha }
                        : e.target.value ? { tipo: 'existe', eventoId: e.target.value } : { tipo: 'ninguna' } }))}>
                      <option value="">No inscribir</option>
                      {h.fecha && !h.eventoId && <option value="nueva">Crear la fecha {fechaEncuentro(h.fecha)}</option>}
                      {previa.fechas.map((x) => <option key={x.id} value={x.id}>{fechaEncuentro(x.fecha)}</option>)}
                    </select>
                    {!h.fecha && <span className="text-xs text-yellow-700">No se entendió el día y la hora: elige la fecha a mano.</span>}
                    {d.tipo === 'nueva' && <span className="text-xs text-gray-500">Se crea al guardar (el enlace de Teams lo agregas después en la fecha).</span>}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <Filtros valor={filtro} onCambiar={setFiltro} opciones={[
          ['todas', `Todas (${filas.length})`], ['revisar', `Para revisar (${filas.filter(revisar).length})`],
          ['sin-calce', `Sin calce (${r.sinCalce})`], ['sin-responder', `No han respondido (${previa.sinResponder.length})`],
        ] as const} />

        {filtro === 'sin-responder' ? (
          <div className="tarjeta">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-2 text-sm text-gray-600">
              <span>Estudiantes de la etapa del encuentro que no aparecen en el formulario.</span>
              <Link className="btn-secundario btn-chico" to={`/comunicacion?nuevo=1&etapa=${etapaId}&tipo=ENCUENTRO_SIN_FECHA&volver=${encodeURIComponent(`/avance/${etapaId}`)}`}
                title="Se envía a los que sigan sin fecha al momento de enviar">Recordarles por correo</Link>
            </div>
            <ul className="max-h-[45vh] divide-y divide-gray-100 overflow-y-auto">
              {previa.sinResponder.length === 0 && <li><Vacio>Todos respondieron.</Vacio></li>}
              {previa.sinResponder.map((e) => (
                <li key={e.id} className="flex justify-between gap-3 px-4 py-1.5 text-sm">
                  <span>{e.nombre}{e.encuentroEventoId && <span className="ml-2 text-xs text-gray-400">ya tiene fecha</span>}</span>
                  <span className="text-xs text-gray-400">{e.codigo} · {e.liceo}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="tarjeta max-h-[50vh] overflow-auto">
            <table className="tabla">
              <thead><tr><th className="w-8" /><th>Respuesta del formulario</th><th className="min-w-[240px]">Estudiante</th><th>Queda en</th></tr></thead>
              <tbody>
                {visibles.map((f) => {
                  const e = elegido[f.fila];
                  const d = destinoDe(f.respuesta.horario);
                  const est = e.id ? porId.get(e.id) : undefined;
                  const duplicado = e.incluir && !!e.id && repetidos.has(e.id);
                  const actual = est?.encuentro_evento_id ?? (f.invitado?.id === e.id ? f.invitado?.encuentroEventoId : null);
                  const cambia = d.tipo === 'existe' ? actual && actual !== d.eventoId : d.tipo === 'nueva' ? !!actual : false;
                  return (
                    <tr key={f.fila} className={`align-top ${!e.incluir ? 'text-gray-400' : ''}`}>
                      <td className="pt-3"><input type="checkbox" checked={e.incluir} disabled={!e.id || d.tipo === 'ninguna'}
                        onChange={() => setElegido((x) => ({ ...x, [f.fila]: { ...e, incluir: !e.incluir } }))} aria-label={`Usar la fila ${f.fila}`} /></td>
                      <td className="min-w-[220px]">
                        <div className={e.incluir ? 'font-medium text-gray-900' : ''}>{f.respuesta.nombre ?? '(sin nombre)'}</div>
                        <div className="text-xs text-gray-400">{f.respuesta.liceo ?? 'sin colegio'} · {f.respuesta.horario ?? 'sin horario'} · fila {f.fila}</div>
                        {f.avisos.length > 0 && <ul className="mt-1 space-y-0.5 text-xs text-yellow-800">{f.avisos.map((a, i) => <li key={i}>⚠ {a}</li>)}</ul>}
                      </td>
                      <td>
                        <ElegirEstudiante valor={e.id} sugeridos={f.candidatos} estudiantes={lista} rojo={duplicado} etiqueta={`Estudiante de la fila ${f.fila}`}
                          onCambiar={(id) => setElegido((x) => ({ ...x, [f.fila]: { id, incluir: !!id } }))} />
                        <div className="mt-1 text-xs">
                          {f.calce === 'CALZA' && e.id === f.invitado?.id && <Etiqueta tono="verde">calza</Etiqueta>}
                          {f.calce === 'AMBIGUO' && !e.id && <Etiqueta tono="amarillo">{f.candidatos.length} posibles: elige uno</Etiqueta>}
                          {f.calce === 'SIN_CALCE' && !e.id && <Etiqueta tono="rojo">no está entre los estudiantes</Etiqueta>}
                          {f.repetida && <Etiqueta>respuesta repetida</Etiqueta>}
                          {duplicado && <span className="ml-1 text-red-700">elegido en otra fila</span>}
                        </div>
                      </td>
                      <td className="whitespace-nowrap text-xs">
                        {textoDestino(d) ? <span>{textoDestino(d)}</span> : <span className="text-gray-400">—</span>}
                        {cambia && e.incluir && <div className="text-yellow-700">cambia de fecha</div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
}

// ===========================================================================
// 2. Asistencia desde el informe de Microsoft Teams
// ===========================================================================

/**
 * Sube el informe de asistencia que descarga Teams al terminar una sesión, sugiere a qué
 * estudiante corresponde cada nombre y guarda la asistencia de esa fecha.
 */
export function AsistenciaTeams({ encuentro, estudiantes, onCerrar }: { encuentro: Encuentro; estudiantes: Fila[]; onCerrar: () => void }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const [archivo, setArchivo] = useState<File | null>(null);
  const [previa, setPrevia] = useState<PreviaTeams | null>(null);
  const [minimo, setMinimo] = useState(15);
  /** Lo que la persona cambió a mano en cada fila (lo demás sale de la sugerencia y del mínimo). */
  const [cambios, setCambios] = useState<Record<number, { incluir?: boolean; id?: string }>>({});
  const [marcarAusentes, setMarcarAusentes] = useState(true);
  const lista = useMemo(() => ordenar(estudiantes.filter((f) => !['NO_CONTINUA', 'DESISTIO'].includes(f.estado))), [estudiantes]);

  const leer = useMutation({
    mutationFn: (a: File) => api.subir<PreviaTeams>(`/encuentros/${encuentro.id}/asistencia-teams/previsualizar`, a),
    onSuccess: (p) => { setPrevia(p); setCambios({}); },
    onError: (e: Error) => avisar(e.message, 'error'),
  });

  const filas = previa?.filas ?? [];
  const estado = (f: PreviaTeams['filas'][number]) => {
    const c = cambios[f.fila] ?? {};
    const id = c.id ?? f.invitado?.id ?? '';
    const sugerido = f.calce === 'CALZA' && f.teams.minutos >= minimo;
    return { id, incluir: !!id && (c.incluir ?? sugerido) };
  };
  const presentes = useMemo(() => [...new Set(filas.map(estado).filter((x) => x.incluir).map((x) => x.id))],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filas, cambios, minimo]);
  const minutosDe = useMemo(() => {
    const m = new Map<string, number>();
    filas.forEach((f) => { const e = estado(f); if (e.id) m.set(e.id, (m.get(e.id) ?? 0) + f.teams.minutos); });
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filas, cambios]);
  const noAparecen = (previa?.inscritos ?? []).filter((i) => !presentes.includes(i.id));

  const guardar = useMutation({
    mutationFn: () => api.post<{ asistieron: number; ausentes: number; inscritosNuevos: number; encuentros: Encuentro[] }>(
      `/encuentros/${encuentro.id}/asistencia-teams`, { presentes, marcarAusentes }),
    onSuccess: (r) => {
      qc.setQueryData(['encuentros'], r.encuentros);
      CLAVES_AL_GUARDAR.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      avisar(`Asistencia guardada: ${r.asistieron} asistieron${marcarAusentes ? `, ${r.ausentes} no asistieron` : ''}${r.inscritosNuevos ? ` · ${r.inscritosNuevos} quedaron inscritos en esta fecha` : ''}`);
      onCerrar();
    },
    onError: (e: Error) => avisar(e.message, 'error'),
  });

  const titulo = `Asistencia desde Teams — ${fechaEncuentro(encuentro.fecha)}`;
  if (!previa) {
    return (
      <Modal titulo={titulo} onCerrar={onCerrar} ancho="max-w-lg">
        <div className="space-y-4 text-sm text-gray-700">
          <p>
            Sube el <strong>informe de asistencia</strong> que descarga Microsoft Teams de esta sesión. El sistema sugiere a qué estudiante
            corresponde cada nombre que aparece en Teams; tú lo revisas y confirmas antes de guardar.
          </p>
          <Caja tono="azul" titulo="¿Cómo descargo el informe?">
            En Teams abre la reunión en el calendario → pestaña <em>Asistencia</em> → <em>Descargar</em>. Es un archivo .csv
            (“Informe de asistencia”). Si hay uno por cada sesión, sube el de esta fecha.
          </Caja>
          <ElegirArchivo acepta=".csv,.txt" texto="Elegir informe de Teams (.csv)" cargando={leer.isPending}
            onArchivo={(f) => { setArchivo(f); leer.mutate(f); }} />
        </div>
      </Modal>
    );
  }

  const equipo = filas.filter((f) => f.calce === 'EQUIPO');
  const participantes = filas.filter((f) => f.calce !== 'EQUIPO');
  const porRevisar = participantes.filter((f) => f.calce !== 'CALZA').length;

  return (
    <Modal titulo={titulo} onCerrar={onCerrar} ancho="max-w-5xl"
      pie={<>
        <span className="mr-auto self-center text-sm text-gray-600">
          <strong className="text-green-700">{presentes.length}</strong> asistieron
          {marcarAusentes && <> · <strong className="text-red-700">{noAparecen.length}</strong> inscritos quedan como “no asistió”</>}
        </span>
        <button className="btn-secundario" onClick={onCerrar}>Cancelar</button>
        <button className="btn-primario" disabled={guardar.isPending || (!presentes.length && !marcarAusentes)} onClick={() => guardar.mutate()}>
          {guardar.isPending ? 'Guardando…' : 'Guardar asistencia'}
        </button>
      </>}>
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Etiqueta>{archivo?.name}</Etiqueta>
          {previa.reunion.titulo && <span className="text-gray-700">“{previa.reunion.titulo}”</span>}
          {previa.reunion.inicio && <span className="text-xs text-gray-500">inicio {previa.reunion.inicio}</span>}
          {previa.reunion.duracionMinutos !== null && <span className="text-xs text-gray-500">· {previa.reunion.duracionMinutos} min</span>}
        </div>
        {!previa.fecha.coincide && (
          <Caja tono="amarillo" titulo="El informe parece de otro día">
            La reunión del informe no es del {fechaEncuentro(previa.fecha.fecha)}.
            {previa.fecha.otra ? <> Parece ser la del <strong>{fechaEncuentro(previa.fecha.otra.fecha)}</strong>: cierra y súbelo en esa fecha.</>
              : ' Revisa que sea el informe correcto antes de guardar.'}
          </Caja>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-600">
          <label className="flex items-center gap-1.5">
            Cuenta como asistencia desde
            <input type="number" min={0} max={300} className="input w-16 px-2 py-0.5 text-xs" value={minimo}
              onChange={(e) => setMinimo(Math.max(0, Number(e.target.value) || 0))} aria-label="Minutos mínimos conectado" />
            minutos conectado
          </label>
          {porRevisar > 0 && <Etiqueta tono="amarillo">{porRevisar} nombres para revisar</Etiqueta>}
          {equipo.length > 0 && <span>Se omiten {equipo.length} del equipo de la fundación ({equipo.map((f) => f.teams.nombre).join(', ')}).</span>}
        </div>
        <Caja tono="azul">
          En Teams cada uno escribe su nombre como quiere. Los nombres completos se marcan solos; los que traen solo una parte del nombre
          (ej. “Tiare”) aparecen con una sugerencia que debes confirmar.
        </Caja>

        <div className="tarjeta max-h-[45vh] overflow-auto">
          <table className="tabla">
            <thead><tr><th className="w-8" /><th>Nombre en Teams</th><th>Conectado</th><th className="min-w-[260px]">Estudiante</th></tr></thead>
            <tbody>
              {participantes.map((f) => {
                const e = estado(f);
                const corto = f.teams.minutos < minimo;
                return (
                  <tr key={f.fila} className={`align-top ${!e.incluir ? 'text-gray-400' : ''}`}>
                    <td className="pt-3"><input type="checkbox" checked={e.incluir} disabled={!e.id}
                      onChange={() => setCambios((x) => ({ ...x, [f.fila]: { ...x[f.fila], incluir: !e.incluir } }))} aria-label={`Asistió ${f.teams.nombre}`} /></td>
                    <td>
                      <div className={e.incluir ? 'font-medium text-gray-900' : ''}>{f.teams.nombre}</div>
                      {f.teams.email && <div className="text-xs text-gray-400">{f.teams.email}</div>}
                      {f.avisos.length > 0 && <ul className="mt-1 space-y-0.5 text-xs text-yellow-800">{f.avisos.map((a, i) => <li key={i}>⚠ {a}</li>)}</ul>}
                    </td>
                    <td className="whitespace-nowrap">
                      <span className={corto ? 'text-red-700' : ''}>{f.teams.minutos} min</span>
                      {e.id && (minutosDe.get(e.id) ?? 0) > f.teams.minutos && <div className="text-xs text-gray-400">{minutosDe.get(e.id)} min en total</div>}
                      {corto && <div className="text-xs text-red-700">menos del mínimo</div>}
                    </td>
                    <td>
                      <ElegirEstudiante valor={e.id} sugeridos={f.candidatos} estudiantes={lista} etiqueta={`Estudiante de ${f.teams.nombre}`}
                        onCambiar={(id) => setCambios((x) => ({ ...x, [f.fila]: { id, incluir: !!id } }))} />
                      <div className="mt-1 text-xs">
                        {f.calce === 'CALZA' && e.id === f.invitado?.id && <Etiqueta tono="verde">calza</Etiqueta>}
                        {f.calce === 'SUGERENCIA' && e.id === f.invitado?.id && <Etiqueta tono="amarillo">sugerencia: confirma</Etiqueta>}
                        {f.calce === 'AMBIGUO' && !e.id && <Etiqueta tono="amarillo">{f.candidatos.length} posibles: elige uno</Etiqueta>}
                        {f.calce === 'SIN_CALCE' && !e.id && <Etiqueta tono="rojo">no se reconoce: elige o deja en “Nadie”</Etiqueta>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="tarjeta p-3">
          <label className="flex items-center gap-2 font-medium text-gray-800">
            <input type="checkbox" checked={marcarAusentes} onChange={(e) => setMarcarAusentes(e.target.checked)} />
            Marcar como “no asistió” a los inscritos en esta fecha que no aparecen ({noAparecen.length})
          </label>
          {noAparecen.length > 0 && (
            <ul className="mt-2 grid gap-x-4 text-xs text-gray-600 sm:grid-cols-2">
              {noAparecen.map((i) => <li key={i.id}>{i.nombre} <span className="text-gray-400">· {i.liceo}</span></li>)}
            </ul>
          )}
          {!marcarAusentes && <p className="mt-1 text-xs text-gray-500">Se quedan como están (sin asistencia registrada, o lo que ya tenían).</p>}
        </div>
      </div>
    </Modal>
  );
}
