import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, InicioProceso, Proceso, TareasEtapa } from '../api';
import { useProceso } from '../Layout';
import { numeroEtapa, useEtapa } from '../etapa';
import { Caja, Cargando, Modal, useAviso } from '../ui';

/**
 * Terminar la etapa en curso y pasar a la siguiente (avanza la barra de arriba).
 * Se puede terminar aunque queden cosas pendientes: se muestran como advertencia.
 */
export function TerminarEtapa({ etapaId, onCerrar, mensaje }: { etapaId: string; onCerrar: () => void; mensaje?: string }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const navegar = useNavigate();
  const { verEtapa } = useEtapa();
  // Siempre datos frescos: se abre justo después de confirmar resultados.
  const { data: t, isFetching } = useQuery({
    queryKey: ['tareas', etapaId], queryFn: () => api.get<TareasEtapa>(`/dashboard/tareas?etapaId=${etapaId}`),
    staleTime: 0, refetchOnMount: 'always',
  });

  // Última etapa: terminarla = cerrar el concurso completo (se confirma escribiendo el año).
  const { data: proceso } = useProceso();
  const [anio, setAnio] = useState('');
  const cerrar = useMutation({
    mutationFn: () => api.post<InicioProceso>('/proceso/cerrar', { anio: Number(anio) }),
    onSuccess: (i) => {
      // Sin proceso activo, la app vuelve a la pantalla de inicio (Concursos anteriores / Iniciar proceso).
      qc.removeQueries({ predicate: (x) => x.queryKey[0] !== 'inicio' });
      qc.setQueryData(['inicio'], i);
      avisar(`Concurso ${proceso?.anio} cerrado: sus datos quedan en Concursos anteriores`);
      navegar('/');
      onCerrar();
    },
    onError: (e: Error) => avisar(e.message, 'error'),
  });

  const terminar = useMutation({
    mutationFn: () => api.post<Proceso>(`/proceso/etapas/${t!.siguiente!.id}/activar`),
    onSuccess: (p) => {
      qc.setQueryData(['proceso'], p);
      ['tareas', 'avance', 'dashboard', 'entrevistas', 'invitados'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      verEtapa(null);
      navegar('/');
      const sig = p.etapas.find((x) => x.id === t!.siguiente!.id);
      avisar(`Comenzó la ${sig ? numeroEtapa(p.etapas, sig).etiqueta.toLowerCase() : `etapa ${t!.siguiente!.orden}`}: ${t!.siguiente!.nombre}`);
      onCerrar();
    },
    onError: (e: Error) => avisar(e.message, 'error'),
  });

  if (!t || isFetching) return <Modal titulo="Terminar etapa" onCerrar={onCerrar} ancho="max-w-lg"><Cargando /></Modal>;
  const pendientes = t.tareas.filter((x) => !x.hecha);
  const r = t.resumen;

  if (!t.siguiente) {
    const anioProceso = proceso?.anio;
    return (
      <Modal titulo={`Cerrar el concurso ${anioProceso ?? ''}`} onCerrar={onCerrar} ancho="max-w-lg"
        pie={<>
          <button className="btn-secundario" onClick={onCerrar}>Todavía no</button>
          <button className="btn-peligro" disabled={!anioProceso || anio !== String(anioProceso) || cerrar.isPending} onClick={() => cerrar.mutate()}>
            {cerrar.isPending ? 'Cerrando…' : `Cerrar concurso ${anioProceso ?? ''}`}
          </button>
        </>}>
        <div className="space-y-3 text-sm">
          {mensaje && <p className="text-gray-700">{mensaje}</p>}
          <p className="text-gray-700">
            <strong>{t.etapa.nombre}</strong> es la última etapa: al terminarla se cierra el concurso {anioProceso} completo.
            Sus datos quedan guardados en <strong>Concursos anteriores</strong> (solo para consulta) y el sistema vuelve a la
            pantalla para iniciar el concurso {anioProceso ? anioProceso + 1 : 'siguiente'}.
          </p>
          {r.sin_avisar_pasa + r.sin_avisar_no_pasa > 0 && (
            <Caja tono="amarillo" titulo="Hay estudiantes sin avisar de su resultado">
              <p>Después de cerrar ya no se podrán enviar correos desde este concurso.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {r.sin_avisar_pasa > 0 && (
                  <button className="btn-secundario btn-chico" onClick={() => { onCerrar(); navegar(`/comunicacion?nuevo=1&etapa=${t.etapa.id}&tipo=PASA&soloSinAviso=1`); }}>
                    Avisar a los seleccionados ({r.sin_avisar_pasa})
                  </button>
                )}
                {r.sin_avisar_no_pasa > 0 && (
                  <button className="btn-secundario btn-chico" onClick={() => { onCerrar(); navegar(`/comunicacion?nuevo=1&etapa=${t.etapa.id}&tipo=NO_PASA&soloSinAviso=1`); }}>
                    Avisar a los no seleccionados ({r.sin_avisar_no_pasa})
                  </button>
                )}
              </div>
            </Caja>
          )}
          {pendientes.length > 0 ? (
            <Caja tono="amarillo" titulo="Quedan cosas pendientes en esta etapa">
              <ul className="list-disc space-y-0.5 pl-5">
                {pendientes.map((x) => <li key={x.clave}>{x.titulo}: {x.detalle}</li>)}
              </ul>
              <p className="mt-2">Puedes cerrar igual.</p>
            </Caja>
          ) : <Caja tono="verde">Todas las tareas de la etapa están hechas.</Caja>}
          <Caja tono="rojo">Un concurso cerrado no se puede volver a abrir.</Caja>
          <div>
            <label className="label" htmlFor="anio-cierre-final">Para confirmar, escribe el año del concurso ({anioProceso})</label>
            <input id="anio-cierre-final" className="input" inputMode="numeric" value={anio} onChange={(e) => setAnio(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && anioProceso && anio === String(anioProceso) && cerrar.mutate()} />
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal titulo={`Terminar la etapa ${t.etapa.orden}: ${t.etapa.nombre}`} onCerrar={onCerrar} ancho="max-w-lg"
      pie={<>
        <button className="btn-secundario" onClick={onCerrar}>Todavía no</button>
        <button className="btn-primario" disabled={terminar.isPending} onClick={() => terminar.mutate()}>
          {terminar.isPending ? 'Pasando…' : `Pasar a ${t.siguiente.nombre}`}
        </button>
      </>}>
      <div className="space-y-3 text-sm">
        {mensaje && <p className="text-gray-700">{mensaje}</p>}
        <p className="text-gray-700">
          La etapa {t.etapa.orden} queda como terminada (verde) y comienza <strong>{t.siguiente.orden}. {t.siguiente.nombre}</strong>.
          El menú pasa a mostrar lo de la nueva etapa; esta se podrá seguir consultando con un clic en la barra de arriba.
        </p>
        {r.sin_avisar_pasa + r.sin_avisar_no_pasa > 0 && (
          <Caja tono="amarillo" titulo="Hay estudiantes sin avisar de su resultado">
            <p>Es mejor avisarles antes de terminar la etapa (después también se puede, desde el aviso de la etapa siguiente).</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {r.sin_avisar_pasa > 0 && (
                <button className="btn-secundario btn-chico" onClick={() => { onCerrar(); navegar(`/comunicacion?nuevo=1&etapa=${t.etapa.id}&tipo=PASA&soloSinAviso=1&volver=${encodeURIComponent(`/avance/${t.etapa.id}?paso=avisar`)}`); }}>
                  Avisar a los que avanzan ({r.sin_avisar_pasa})
                </button>
              )}
              {r.sin_avisar_no_pasa > 0 && (
                <button className="btn-secundario btn-chico" onClick={() => { onCerrar(); navegar(`/comunicacion?nuevo=1&etapa=${t.etapa.id}&tipo=NO_PASA&soloSinAviso=1&volver=${encodeURIComponent(`/avance/${t.etapa.id}?paso=avisar`)}`); }}>
                  Avisar a los que no avanzan ({r.sin_avisar_no_pasa})
                </button>
              )}
            </div>
          </Caja>
        )}
        {pendientes.length > 0 ? (
          <Caja tono="amarillo" titulo="Quedan cosas pendientes en esta etapa">
            <ul className="list-disc space-y-0.5 pl-5">
              {pendientes.map((x) => <li key={x.clave}>{x.titulo}: {x.detalle}</li>)}
            </ul>
            {r.pendientes_de_decidir > 0 && (
              <p className="mt-2">Los {r.pendientes_de_decidir} estudiantes sin decidir se quedan en esta etapa hasta que se decida por ellos.</p>
            )}
            <p className="mt-2">Puedes terminarla igual.</p>
          </Caja>
        ) : <Caja tono="verde">Todas las tareas de la etapa están hechas.</Caja>}
      </div>
    </Modal>
  );
}