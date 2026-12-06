import { useQuery } from '@tanstack/react-query';
import { api, Dashboard as D } from '../api';
import { Cargando, ErrorCarga } from '../ui';

export function AvanceProceso() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.get<D>('/dashboard'),
  });

  if (isLoading) return <Cargando />;
  if (error || !data) return <ErrorCarga error={error} />;

  const e = data.embudo;
  const max = Math.max(1, e.invitados, ...data.porEtapa.map((x) => x.llegaron));

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">
          {data.proceso.nombre} · Menú general
        </p>
        <h1 className="mt-1 text-xl font-semibold text-gray-900">Avance del proceso</h1>
        <p className="text-sm text-gray-500">Resumen de cuántos estudiantes llegaron a cada etapa del concurso.</p>
      </div>

      <div className="tarjeta p-4">
        <div className="mb-3 flex items-baseline justify-between">
          <span className="text-xs font-semibold text-gray-600">Avance del proceso</span>
          <span className="text-xs text-gray-400">cuántos llegaron a cada etapa</span>
        </div>
        <dl className="space-y-2">
          <div className="grid grid-cols-[190px_1fr_90px] items-center gap-3 text-sm">
            <dt className="text-gray-600">Invitados</dt>
            <dd className="h-4 rounded bg-gray-100">
              <div className="h-4 rounded bg-gray-400" style={{ width: `${(e.invitados / max) * 100}%` }} />
            </dd>
            <dd className="text-right font-semibold tabular-nums">{e.invitados}</dd>
          </div>
          {data.porEtapa.map((x) => (
            <div key={x.id} className="grid grid-cols-[190px_1fr_90px] items-center gap-3 text-sm">
              <dt className={`truncate ${x.estado === 'ACTIVA' ? 'font-semibold text-gray-900' : 'text-gray-600'}`}>
                {x.orden}. {x.nombre}
              </dt>
              <dd className="relative h-4 rounded bg-gray-100">
                <div
                  className={`h-4 rounded ${x.estado === 'PENDIENTE' ? 'bg-gray-300' : 'bg-gray-800'}`}
                  style={{ width: `${(x.llegaron / max) * 100}%` }}
                />
                {x.cupo != null && x.cupo <= max && (
                  <div
                    className="absolute inset-y-[-3px] w-0.5 bg-red-500"
                    style={{ left: `${(x.cupo / max) * 100}%` }}
                    title={`Cupo: ${x.cupo}`}
                  />
                )}
              </dd>
              <dd className="text-right tabular-nums">
                <span className="font-semibold">{x.llegaron}</span>
                {x.cupo != null && <span className="text-xs text-gray-400"> / {x.cupo}</span>}
              </dd>
            </div>
          ))}
          <div className="grid grid-cols-[190px_1fr_90px] items-center gap-3 text-sm">
            <dt className="text-gray-600">Becarios</dt>
            <dd className="h-4 rounded bg-gray-100">
              <div className="h-4 rounded bg-green-700" style={{ width: `${(e.becarios / max) * 100}%` }} />
            </dd>
            <dd className="text-right font-semibold tabular-nums">{e.becarios}</dd>
          </div>
        </dl>
        {data.porEtapa.some((x) => x.cupo != null) && (
          <p className="mt-2 text-xs text-gray-400">La línea roja marca el cupo de la etapa.</p>
        )}
      </div>
    </div>
  );
}