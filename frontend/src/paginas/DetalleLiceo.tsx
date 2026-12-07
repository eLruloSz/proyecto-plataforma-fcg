import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, Contacto, Genero, Invitado, Liceo, ModoSugerencia, Nomina, Participacion, Previsualizacion } from '../api';
import { Caja, Cargando, Etiqueta, ErrorCarga, EstadoEnProceso, fecha, Icono, Modal, nota, SelectorGenero, useAviso, Vacio } from '../ui';

// ---------------------------------------------------------------------------
// Contactos
// ---------------------------------------------------------------------------
function TarjetaContacto({ liceo, tipo }: { liceo: Liceo; tipo: 'contraparte' | 'director' }) {
  const c = liceo[tipo];
  const [editando, setEditando] = useState(false);
  const titulo = tipo === 'contraparte' ? 'Contraparte (encargado/a de la beca)' : 'Director/a';
  return (
    <div className="tarjeta p-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-xs font-semibold text-gray-600">{titulo}</h3>
        <button className="btn-secundario btn-chico" onClick={() => setEditando(true)}>{c ? 'Editar' : 'Agregar'}</button>
      </div>
      {c ? (
        <div className="text-sm">
          <div className="font-medium text-gray-900">{c.nombre}</div>
          <div className="text-gray-500">{c.cargo || '—'}</div>
          <div className={c.email ? 'text-gray-700' : 'font-medium text-red-700'}>{c.email || 'Sin email: no recibirá correos'}</div>
          {c.telefono && <div className="text-gray-500">{c.telefono}</div>}
        </div>
      ) : <p className="text-sm text-gray-400">No registrado.</p>}
      {editando && <FormContacto liceo={liceo} tipo={tipo} actual={c} onCerrar={() => setEditando(false)} />}
    </div>
  );
}

function FormContacto({ liceo, tipo, actual, onCerrar }: { liceo: Liceo; tipo: 'contraparte' | 'director'; actual: Contacto | null; onCerrar: () => void }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const [f, setF] = useState({ nombre: actual?.nombre ?? '', cargo: actual?.cargo ?? '', email: actual?.email ?? '', telefono: actual?.telefono ?? '' });
  const [genero, setGenero] = useState<Genero | ''>(actual?.genero ?? '');
  const [error, setError] = useState('');
  const guardar = useMutation({
    mutationFn: () => api.put<Liceo>(`/liceos/${liceo.id}/${tipo}`, { ...f, email: f.email.trim() || null, genero: genero || null }),
    onSuccess: (l) => { qc.setQueryData(['liceo', liceo.id], l); qc.invalidateQueries({ queryKey: ['liceos'] }); avisar('Contacto guardado'); onCerrar(); },
    onError: (e: Error) => setError(e.message),
  });
  const enviar = () => {
    if (!f.nombre.trim()) return setError('El nombre es obligatorio.');
    if (f.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return setError('El email no tiene un formato válido.');
    guardar.mutate();
  };
  const campo = (k: keyof typeof f, label: string, tipoInput = 'text') => (
    <div>
      <label className="label" htmlFor={`c-${k}`}>{label}</label>
      <input id={`c-${k}`} type={tipoInput} className="input" value={f[k]} onChange={(e) => { setF({ ...f, [k]: e.target.value }); setError(''); }} />
    </div>
  );
  return (
    <Modal titulo={tipo === 'contraparte' ? 'Contraparte del liceo' : 'Director/a del liceo'} onCerrar={onCerrar} ancho="max-w-lg"
      pie={<><button className="btn-secundario" onClick={onCerrar}>Cancelar</button><button className="btn-primario" disabled={guardar.isPending} onClick={enviar}>Guardar</button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        {campo('nombre', 'Nombre')}
        {campo('cargo', 'Cargo (ej. Orientadora, Jefa UTP)')}
        {campo('email', 'Email', 'email')}
        {campo('telefono', 'Teléfono')}
        <div className="sm:col-span-2">
          <label className="label" htmlFor="c-genero">Género (para el saludo de los correos)</label>
          <SelectorGenero id="c-genero" valor={genero} onCambio={setGenero} />
        </div>
      </div>
      {error && <p className="mt-3 text-sm text-red-700" role="alert">{error}</p>}
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Carga de la nómina (previsualizar → confirmar)
// ---------------------------------------------------------------------------
function SubirNomina({ liceo, hayNomina }: { liceo: Liceo; hayNomina: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();
  const avisar = useAviso();
  const [archivo, setArchivo] = useState<File | null>(null);
  const [previa, setPrevia] = useState<Previsualizacion | null>(null);

  const previsualizar = useMutation({
    mutationFn: (f: File) => api.subir<Previsualizacion>(`/liceos/${liceo.id}/nomina/previsualizar`, f),
    onSuccess: setPrevia,
    onError: (e: Error) => { avisar(e.message, 'error'); setArchivo(null); },
  });
  const confirmar = useMutation({
    mutationFn: () => api.subir(`/liceos/${liceo.id}/nomina`, archivo!),
    onSuccess: () => {
      avisar(`Nómina cargada: ${previa?.totalAlumnos} alumnos`);
      ['nomina', 'liceo', 'liceos', 'dashboard', 'hitos', 'envios'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      cerrar();
    },
    onError: (e: Error) => avisar(e.message, 'error'),
  });
  const cerrar = () => { setPrevia(null); setArchivo(null); if (input.current) input.current.value = ''; };

  return (
    <>
      <input ref={input} type="file" accept=".xlsx" className="hidden" onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) { setArchivo(f); previsualizar.mutate(f); }
      }} />
      <button className={hayNomina ? 'btn-excel-suave' : 'btn-excel'} disabled={previsualizar.isPending} onClick={() => input.current?.click()}>
        {previsualizar.isPending ? 'Leyendo archivo…' : <><Icono tipo="carpeta" /> {hayNomina ? 'Reemplazar nómina' : 'Subir nómina (Excel)'}</>}
      </button>

      {previa && (
        <Modal titulo={`Revisar nómina — ${archivo?.name}`} onCerrar={cerrar} ancho="max-w-3xl" ajustado
          pie={<>
            <button className="btn-secundario" onClick={cerrar}>Cancelar</button>
            <button className="btn-primario" disabled={!previa.totalAlumnos || confirmar.isPending} onClick={() => confirmar.mutate()}>
              {confirmar.isPending ? 'Guardando…' : `Cargar ${previa.totalAlumnos} alumnos`}
            </button>
          </>}>
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="tarjeta px-3 py-2"><span className="text-lg font-bold">{previa.totalAlumnos}</span> <span className="text-xs text-gray-500">alumnos a cargar</span></div>
              <div className="tarjeta px-3 py-2"><span className="text-lg font-bold">{previa.cursos.length}</span> <span className="text-xs text-gray-500">cursos</span></div>
              <div className="tarjeta px-3 py-2"><span className={`text-lg font-bold ${previa.errores.length ? 'text-red-700' : ''}`}>{previa.errores.length}</span> <span className="text-xs text-gray-500">filas con error</span></div>
            </div>

            {previa.cursos.length > 0 && (
              <table className="tabla tarjeta [&_td]:py-1.5 [&_th]:py-1.5">
                <thead><tr><th>Curso</th><th>Como venía</th><th>Especialidad</th><th className="text-right">Alumnos</th></tr></thead>
                <tbody>{previa.cursos.map((c) => (
                  <tr key={c.curso}><td className="font-medium">{c.curso}</td><td className="text-gray-500">{c.cursoOriginal}</td><td className="text-gray-500">{c.especialidad ?? '—'}</td><td className="text-right">{c.alumnos}</td></tr>
                ))}</tbody>
              </table>
            )}

            {previa.alumnos.length > 0 && <ListaPrevia alumnos={previa.alumnos} />}

            {previa.errores.length > 0 && (
              <Caja tono="rojo" titulo="Estas filas NO se cargarán (corrígelas en el Excel y vuelve a subirlo si son importantes)">
                <ul className="list-disc space-y-0.5 pl-5">
                  {previa.errores.map((e, i) => <li key={i}>{e.hoja && <strong>{e.hoja}{e.fila ? `, fila ${e.fila}` : ''}: </strong>}{e.mensaje}</li>)}
                </ul>
              </Caja>
            )}
            {previa.advertencias.length > 0 && (
              <Caja tono="amarillo" titulo="Revisar (se cargan igual)">
                <ul className="list-disc space-y-0.5 pl-5">
                  {previa.advertencias.map((e, i) => <li key={i}>{e.hoja && <strong>{e.hoja}{e.fila ? `, fila ${e.fila}` : ''}: </strong>}{e.mensaje}</li>)}
                </ul>
              </Caja>
            )}
            {!previa.errores.length && !previa.advertencias.length && <Caja tono="verde">El archivo se leyó sin problemas.</Caja>}
          </div>
        </Modal>
      )}
    </>
  );
}

/** Vista previa: todos los alumnos del archivo en una sola lista, del mejor al peor promedio. */
function ListaPrevia({ alumnos }: { alumnos: Previsualizacion['alumnos'] }) {
  const ordenados = [...alumnos].sort((x, y) => y.promedio - x.promedio);
  // Lugar en el liceo: los empates comparten lugar (1, 2, 2, 4), igual que en el curso.
  const lugar = ordenados.map((a) => ordenados.findIndex((b) => b.promedio === a.promedio) + 1);
  return (
    <div>
      <div className="mb-1.5 text-xs font-semibold text-gray-600">Alumnos del liceo, del mejor al peor promedio</div>
      <div className="tarjeta max-h-[30vh] overflow-auto">
        <table className="tabla [&_td]:py-1.5">
          <thead><tr><th className="w-14">Lugar</th><th>Alumno</th><th>Curso</th><th className="w-16">En curso</th><th className="text-right">1°</th><th className="text-right">2°</th><th className="text-right">Prom.</th></tr></thead>
          <tbody>
            {ordenados.map((a, i) => (
              <tr key={`${a.curso}-${i}`}>
                <td className="tabular-nums text-gray-500">{lugar[i]}°</td>
                <td>{a.apellidoPaterno} {a.apellidoMaterno}, {a.nombres}</td>
                <td className="whitespace-nowrap text-gray-600">{a.curso}</td>
                <td className="tabular-nums text-gray-500">{a.posicionCurso}°</td>
                <td className="text-right tabular-nums text-gray-500">{nota(a.promedio1m)}</td>
                <td className="text-right tabular-nums text-gray-500">{nota(a.promedio2m)}</td>
                <td className="text-right font-semibold tabular-nums">{nota(a.promedio)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Nómina del liceo (una sola lista) y selección de invitados
// ---------------------------------------------------------------------------
function SeleccionInvitados({ liceo }: { liceo: Liceo }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const [modo, setModo] = useState<ModoSugerencia>('liceo');
  const [n, setN] = useState(10);
  const [curso, setCurso] = useState('');
  const { data, isLoading, error } = useQuery({
    queryKey: ['nomina', liceo.id, modo, n],
    queryFn: () => api.get<Nomina>(`/liceos/${liceo.id}/nomina?modo=${modo}&n=${n}`),
    placeholderData: (prev) => prev,
  });
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [confirmando, setConfirmando] = useState(false);
  const [eliminando, setEliminando] = useState(false);

  // Al cargar (o cambiar la sugerencia), se marcan los sugeridos que aún no están invitados.
  useEffect(() => {
    if (!data) return;
    setElegidos(new Set(data.alumnos.filter((a) => a.sugerido && !a.codigo).map((a) => a.id)));
  }, [data]);

  const alumnosElegidos = useMemo(() => data?.alumnos.filter((a) => elegidos.has(a.id)) ?? [], [data, elegidos]);
  const lista = useMemo(() => (data?.alumnos ?? []).filter((a) => !curso || a.curso === curso), [data, curso]);

  const invitar = useMutation({
    mutationFn: () => api.post<{ invitados: { codigo: string }[] }>('/invitados', { alumnoIds: [...elegidos] }),
    onSuccess: (r) => {
      avisar(`${r.invitados.length} invitados: ${r.invitados[0]?.codigo} … ${r.invitados.at(-1)?.codigo}`);
      ['nomina', 'liceo', 'liceos', 'dashboard', 'invitados', 'hitos', 'proceso'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      setConfirmando(false);
    },
    onError: (e: Error) => avisar(e.message, 'error'),
  });
  const eliminar = useMutation({
    mutationFn: () => api.del(`/liceos/${liceo.id}/nomina`),
    onSuccess: () => { ['nomina', 'liceo', 'liceos', 'dashboard'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); setEliminando(false); avisar('Nómina eliminada'); },
  });

  if (isLoading) return <Cargando />;
  if (error) return <ErrorCarga error={error} />;
  if (!data?.carga) {
    return (
      <div className="tarjeta flex flex-col items-center gap-3 px-4 py-10 text-center">
        <p className="text-sm text-gray-500">Este liceo aún no tiene nómina. Sube el Excel que envió el liceo (la plantilla con una hoja por curso).</p>
        <SubirNomina liceo={liceo} hayNomina={false} />
      </div>
    );
  }

  const alternar = (id: string) => setElegidos((s) => { const x = new Set(s); x.has(id) ? x.delete(id) : x.add(id); return x; });
  const cambiarModo = (m: ModoSugerencia) => { setModo(m); setN(m === 'curso' ? 3 : 10); };
  const total = data.alumnos.length;
  const invitados = data.alumnos.filter((a) => a.codigo).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-gray-600">
          <strong>{total}</strong> alumnos en {data.cursos.length} cursos · {data.carga.nombre_archivo} · cargada {fecha(data.carga.cargado_en)}
          {invitados > 0 && <> · <strong className="text-gray-900">{invitados} invitados</strong></>}
        </div>
        <div className="flex gap-2">
          <SubirNomina liceo={liceo} hayNomina />
          <button className="btn-peligro" onClick={() => setEliminando(true)}>Eliminar</button>
        </div>
      </div>

      <div className="tarjeta flex flex-wrap items-center gap-x-2 gap-y-3 bg-gray-50 px-4 py-3 text-sm">
        <label htmlFor="sugerirN">Sugerir los</label>
        <input id="sugerirN" type="number" min={0} max={200} className="input w-16 py-1" value={n}
          onChange={(e) => setN(Math.max(0, Math.min(200, Number(e.target.value) || 0)))} />
        <span>primeros</span>
        <select className="input w-auto py-1" value={modo} onChange={(e) => cambiarModo(e.target.value as ModoSugerencia)} aria-label="Cómo sugerir">
          <option value="liceo">del liceo (sin importar el curso)</option>
          <option value="curso">de cada curso</option>
        </select>
        <span className="text-gray-500">(los empates entran todos)</span>
        <div className="ml-auto flex items-center gap-2">
          <span className="text-gray-500">{elegidos.size} seleccionados</span>
          <button className="btn-primario" disabled={!elegidos.size} onClick={() => setConfirmando(true)}>Crear Invitados</button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-sm" role="group" aria-label="Filtrar por curso">
        <span className="mr-1 text-gray-500">Curso:</span>
        {[{ curso: '', alumnos: data.alumnos }, ...data.cursos].map((c) => (
          <button key={c.curso || 'todos'} onClick={() => setCurso(c.curso)} aria-pressed={curso === c.curso}
            className={`rounded-full border px-2.5 py-0.5 text-xs ${curso === c.curso ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-300 bg-white text-gray-600 hover:bg-gray-50'}`}>
            {c.curso || 'Todos'} <span className="opacity-60">{c.alumnos.length}</span>
          </button>
        ))}
      </div>

      <div className="tarjeta max-h-[640px] overflow-auto">
        <table className="tabla">
          <thead>
            <tr>
              <th className="w-8" />
              <th className="w-20" title="Lugar entre todos los alumnos del liceo">Lugar liceo</th>
              <th>Alumno</th>
              <th>Curso</th>
              <th className="w-20" title="Lugar dentro de su curso">Lugar curso</th>
              <th className="text-right">1°</th><th className="text-right">2°</th><th className="text-right">Prom.</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((a) => (
              <tr key={a.id} className={a.codigo ? 'bg-green-50/60' : elegidos.has(a.id) ? 'bg-yellow-50/60' : ''}>
                <td>
                  {a.codigo ? <span title="Ya invitado">✓</span> : (
                    <input type="checkbox" checked={elegidos.has(a.id)} onChange={() => alternar(a.id)}
                      aria-label={`Seleccionar a ${a.nombres} ${a.apellido_paterno}`} />
                  )}
                </td>
                <td className="font-semibold tabular-nums text-gray-900">{a.posicion_liceo}°</td>
                <td>
                  {a.apellido_paterno} {a.apellido_materno}, {a.nombres}
                  {a.codigo && <span className="ml-2"><Etiqueta tono="verde">{a.codigo}</Etiqueta></span>}
                </td>
                <td className="whitespace-nowrap text-gray-600">{a.curso}</td>
                <td className="tabular-nums text-gray-500">{a.posicion_curso}°</td>
                <td className="text-right tabular-nums text-gray-500">{nota(a.promedio_1m)}</td>
                <td className="text-right tabular-nums text-gray-500">{nota(a.promedio_2m)}</td>
                <td className="text-right font-semibold tabular-nums">{nota(a.promedio)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {confirmando && (
        <Modal titulo={`Invitar a ${alumnosElegidos.length} estudiantes`} onCerrar={() => setConfirmando(false)} ancho="max-w-lg"
          pie={<><button className="btn-secundario" onClick={() => setConfirmando(false)}>Cancelar</button>
            <button className="btn-primario" disabled={invitar.isPending} onClick={() => invitar.mutate()}>Confirmar</button></>}>
          <p className="mb-3 text-sm text-gray-600">Cada estudiante recibirá su Id (ej. <code>{liceo.codigo}.0XXa</code>) y aparecerá en la lista de Invitados. Un Id entregado no se reutiliza.</p>
          <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">
            {alumnosElegidos.map((a) => <li key={a.id}><span className="text-gray-400">{a.posicion_liceo}° del liceo · {a.curso} ({a.posicion_curso}°)</span> {a.nombres} {a.apellido_paterno} <span className="text-gray-400">({nota(a.promedio)})</span></li>)}
          </ul>
        </Modal>
      )}
      {eliminando && (
        <Modal titulo="Eliminar nómina" onCerrar={() => setEliminando(false)} ancho="max-w-md"
          pie={<><button className="btn-secundario" onClick={() => setEliminando(false)}>Cancelar</button><button className="btn-peligro" onClick={() => eliminar.mutate()}>Eliminar</button></>}>
          <p className="text-sm text-gray-700">Se borrarán los {total} alumnos de la nómina. {invitados > 0 && `Los ${invitados} invitados se mantienen con su Id.`}</p>
        </Modal>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Página
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Seguimiento de los estudiantes del liceo (lo que se informa a la contraparte)

function EstudiantesLiceo({ liceo }: { liceo: Liceo }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['invitados', { liceoId: liceo.id }],
    queryFn: () => api.get<Invitado[]>(`/invitados?liceoId=${liceo.id}`),
  });
  if (isLoading) return <Cargando />;
  if (error) return <ErrorCarga error={error} />;
  const lista = data ?? [];
  const activos = lista.filter((i) => !['NO_CONTINUA', 'DESISTIO'].includes(i.estado) && i.confirmacion !== 'RECHAZADO');
  const conFaltantes = activos.filter((i) => i.faltan.length > 0).length;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-600">
          {lista.length} invitado{lista.length === 1 ? '' : 's'} · {activos.length} siguen en el proceso
          {conFaltantes > 0 && <> · <span className="text-yellow-700">{conFaltantes} con documentos pendientes</span></>}
        </p>
        <Link className={`btn-primario ${lista.length ? '' : 'pointer-events-none opacity-50'}`}
          to={`/comunicacion?liceo=${liceo.id}&proposito=INFORME_LICEO`}
          title={liceo.contraparte?.email ? `Se envía a ${liceo.contraparte.email}` : 'La contraparte no tiene email'}>
          Enviar informe a la contraparte
        </Link>
      </div>
      {!liceo.contraparte?.email && lista.length > 0 && (
        <Caja tono="amarillo">La contraparte de este liceo no tiene email registrado: agrégalo arriba para poder enviarle el informe.</Caja>
      )}
      <div className="tarjeta overflow-x-auto">
        <table className="tabla">
          <thead><tr><th>Id</th><th>Estudiante</th><th>Curso</th><th>Aceptó postular</th><th>Situación actual</th></tr></thead>
          <tbody>
            {lista.length === 0 && <tr><td colSpan={5}><Vacio>Este liceo aún no tiene estudiantes invitados.</Vacio></td></tr>}
            {lista.map((i) => (
              <tr key={i.id}>
                <td className="font-mono text-xs">{i.codigo}</td>
                <td className="whitespace-nowrap">{i.apellido_paterno} {i.apellido_materno}, {i.nombres}</td>
                <td>{i.curso}</td>
                <td>
                  {i.confirmacion === 'CONFIRMADO' && <Etiqueta tono="verde">Sí</Etiqueta>}
                  {i.confirmacion === 'RECHAZADO' && <Etiqueta tono="gris">No</Etiqueta>}
                  {i.confirmacion === 'PENDIENTE' && <Etiqueta tono="amarillo">Sin respuesta</Etiqueta>}
                </td>
                <td><EstadoEnProceso i={i} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-400">El informe usa la plantilla “Informe de estudiantes para la contraparte”: la variable {'{{estudiantes}}'} se reemplaza por esta lista al momento de enviar.</p>
    </div>
  );
}

export function DetalleLiceo() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const avisar = useAviso();
  const { data: liceo, isLoading, error } = useQuery({ queryKey: ['liceo', id], queryFn: () => api.get<Liceo>(`/liceos/${id}`) });
  const participacion = useMutation({
    mutationFn: (estado: Participacion) => api.put<Liceo>(`/liceos/${id}/participacion`, { estado }),
    onSuccess: (l) => { qc.setQueryData(['liceo', id], l); ['liceos', 'dashboard', 'hitos'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); avisar('Participación actualizada'); },
  });

  if (isLoading) return <Cargando />;
  if (error || !liceo) return <ErrorCarga error={error} />;

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <Link to="/liceos" className="text-xs text-gray-500 hover:text-gray-900">← Liceos</Link>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="titulo"><span className="text-gray-400">{liceo.codigo}.</span> {liceo.nombre}</h1>
            <p className="text-sm text-gray-500">{liceo.comuna}</p>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="part" className="text-sm text-gray-600">Participación:</label>
            <select id="part" className="input w-auto" value={liceo.participacion}
              onChange={(e) => participacion.mutate(e.target.value as Participacion)}>
              <option value="PENDIENTE">Sin respuesta</option>
              <option value="PARTICIPA">Participa</option>
              <option value="NO_PARTICIPA">No participa</option>
            </select>
            <Link className="btn-secundario" to={`/comunicacion?liceo=${liceo.id}`}>Escribir a este liceo</Link>
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <TarjetaContacto liceo={liceo} tipo="contraparte" />
        <TarjetaContacto liceo={liceo} tipo="director" />
      </div>

      <section>
        <h2 className="subtitulo mb-3">Nómina de notas e invitados</h2>
        <SeleccionInvitados liceo={liceo} />
      </section>

      <section>
        <h2 className="subtitulo mb-3">Seguimiento de estudiantes</h2>
        <EstudiantesLiceo liceo={liceo} />
      </section>
    </div>
  );
}