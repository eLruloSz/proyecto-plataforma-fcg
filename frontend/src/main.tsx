import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import './index.css';
import { ProveedorSesion, useSesion } from './sesion';
import { ProveedorAvisos, Cargando, ErrorCarga } from './ui';
import { Layout } from './Layout';
import { Login } from './paginas/Login';
import { Acceso } from './paginas/Acceso';
import { Usuarios } from './paginas/Usuarios';
import { Dashboard } from './paginas/Dashboard';
import { Liceos } from './paginas/Liceos';
import { DetalleLiceo } from './paginas/DetalleLiceo';
import { Seguimiento } from './paginas/Seguimiento';
import { AvanceProceso } from './paginas/AvanceProceso';
import { Invitados } from './paginas/Invitados';
import { Comunicacion } from './paginas/Comunicacion';
import { DetalleEnvio } from './paginas/DetalleEnvio';
import { Perfil } from './paginas/Perfil';
import { Avance } from './paginas/Avance';
import { Entrevistas } from './paginas/Entrevistas';
import { Seleccion } from './paginas/Seleccion';
import { CargarCartolas } from './paginas/CargarCartolas';
import { CartolasRsh } from './paginas/CartolasRsh';
import { PantallaInicio, useInicio } from './paginas/InicioProceso';
import { DetalleGeneracion, PaginaGeneraciones } from './paginas/Generaciones';

// Cualquier cambio guardado (subir una nómina, marcar quién participa, enviar un correo…) puede
// completar una tarea de la etapa: después de cada uno se recalcula "Qué hacer ahora".
const cliente: QueryClient = new QueryClient({
  mutationCache: new MutationCache({
    onSettled: () => { void cliente.invalidateQueries({ queryKey: ['tareas'] }); },
  }),
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 10_000 } },
});

function Rutas() {
  const { usuario, cargando, soloLectura } = useSesion();
  const inicio = useInicio(!!usuario);
  // Enlace de invitación o de "¿Olvidaste tu contraseña?" (con o sin sesión iniciada).
  if (window.location.pathname === '/acceso') return <Acceso />;
  if (cargando) return <Cargando />;
  if (!usuario) return <Login />;
  // Sin proceso activo solo se muestra la pantalla para iniciarlo.
  if (inicio.isLoading) return <Cargando />;
  if (inicio.error || !inicio.data) return <div className="p-6"><ErrorCarga error={inicio.error} /></div>;
  if (!inicio.data.activo) return <PantallaInicio inicio={inicio.data} />;
  return (
    <Routes>
      {/* Pantalla de inicio (sin el menú), a la que se llega desde "Beca Carmen Goudie". */}
      <Route path="inicio/*" element={<PantallaInicio inicio={inicio.data} />} />
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="liceos" element={<Liceos />} />
        <Route path="liceos/:id" element={<DetalleLiceo />} />
        <Route path="seguimiento" element={<Seguimiento />} />
        <Route path="avance-proceso" element={<AvanceProceso />} />
        <Route path="invitados" element={<Invitados />} />
        <Route path="comunicacion" element={<Comunicacion />} />
        <Route path="comunicacion/envios/:id" element={<DetalleEnvio />} />
        <Route path="avance" element={<Avance />} />
        <Route path="avance/:etapaId" element={<Avance />} />
        <Route path="entrevistas" element={<Entrevistas />} />
        <Route path="entrevistas/:etapaId" element={<Entrevistas />} />
        <Route path="seleccion/:etapaId" element={<Seleccion />} />
        <Route path="generaciones" element={<PaginaGeneraciones />} />
        <Route path="generaciones/:anio" element={<DetalleGeneracion />} />
        <Route path="perfil" element={<Perfil />} />
        {!soloLectura && <Route path="usuarios" element={<Usuarios />} />}
        {!soloLectura && <Route path="cartolas" element={<CartolasRsh />} />}
        {!soloLectura && <Route path="cartolas/masiva" element={<CargarCartolas />} />}
        <Route path="*" element={<Navigate to="/" />} />
      </Route>
    </Routes>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={cliente}>
      <BrowserRouter>
        <ProveedorAvisos>
          <ProveedorSesion>
            <Rutas />
          </ProveedorSesion>
        </ProveedorAvisos>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);