# Despliegue de prueba

Ambiente para que la fundación pruebe la plataforma antes de producción.

| Parte | Dónde | Cómo se sube |
|---|---|---|
| Frontend (React) | `https://becas.fundacioncarmengoudie.cl` (hosting Namecheap de la fundación) | `npm run build` y subir `frontend/dist/` por FTP |
| Backend (NestJS) | Railway, desde el repo de GitHub | Automático en cada push a `main` |
| Base de datos (PostgreSQL) | Railway, en el mismo proyecto | Se carga una vez con `scripts/cargar-bd-remota.ps1` |

> Solo datos de prueba: Railway no es de la fundación. Nunca cargar datos reales de estudiantes aquí.

## 1. Railway: base de datos

1. Entrar a https://railway.com con la cuenta de GitHub.
2. **New Project → Database → PostgreSQL.**
3. En el servicio Postgres, pestaña **Variables**, copiar `DATABASE_PUBLIC_URL` (se usa solo en el paso 2).

## 2. Cargar las tablas

Con Docker Desktop abierto, desde la raíz del repo en PowerShell:

```powershell
.\scripts\cargar-bd-remota.ps1
```

Pega la `DATABASE_PUBLIC_URL`. Se ejecutan los 25 scripts de `db/` en orden. Solo una vez, sobre la base vacía.

## 3. Railway: backend

1. En el mismo proyecto: **+ Create → GitHub Repo →** `proyecto-plataforma-fcg`.
2. En el servicio nuevo, **Settings → Source → Root Directory:** `/backend` (ahí está el `Dockerfile`).
3. **Variables** (ver `backend/.env.example`):

| Variable | Valor |
|---|---|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (Railway la completa sola, por la red interna) |
| `DATABASE_SSL` | `false` |
| `JWT_SECRET` | un secreto largo nuevo: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `JWT_EXPIRES` | `8h` |
| `PORT` | `3000` |
| `APP_URL` | `https://becas.fundacioncarmengoudie.cl` |
| `CORS_ORIGINS` | `https://becas.fundacioncarmengoudie.cl` |
| `UPLOAD_DIR` | `/app/uploads` |
| `MAIL_REDIRIGIR_A` | tu correo personal (todos los correos llegan ahí) |
| `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET` | los de la app registrada en Microsoft Entra (los entrega la fundación); con ellos se envía por Microsoft 365 |
| `MAIL_FROM` | la cuenta general de la fundación: `Fundación Carmen Goudie <postulacion@fundacioncarmengoudie.cl>` (con los `MS_*`; mientras se prueba con otro SMTP, el de esa cuenta de prueba) |
| `SMTP_*` | solo si todavía no están los `MS_*` (ver `.env.example` de la raíz); sin ninguno los correos no salen pero la plataforma funciona |
| `MAIL_WEBHOOK_TOKEN` | un texto aleatorio (con Microsoft 365 no se usa) |

4. **Volumen** para los archivos subidos: clic derecho en el servicio → **Attach Volume**, ruta `/app/uploads`. Sin esto se pierden en cada despliegue.
5. **Settings → Networking → Generate Domain** (puerto `3000`). Queda algo como `https://xxxx.up.railway.app`.
6. Probar: `https://xxxx.up.railway.app/api/docs` debe mostrar la documentación de la API.

## 4. Frontend al subdominio

1. Crear `frontend/.env.production` (no lleva secretos):
   ```
   VITE_API_URL=https://xxxx.up.railway.app/api
   ```
2. En `frontend/`: `npm run build`.
3. Con FileZilla (datos FTP entregados por el técnico), subir **el contenido** de `frontend/dist/` (no la carpeta) al directorio del subdominio. Incluye el `.htaccess` (en FileZilla: Servidor → Forzar mostrar archivos ocultos).
4. Abrir `https://becas.fundacioncarmengoudie.cl`, entrar y recargar estando en una página interna (no debe dar 404).

## 5. Después de cargar

- Los usuarios de `02_datos_demo.sql` tienen la contraseña pública `Demo1234!`: cambiarla apenas se pruebe que funciona, o crear las cuentas reales por invitación y no usar esas.
- Cada cambio al backend: push a `main` y Railway lo vuelve a desplegar.
- Cada cambio al frontend: `npm run build` y volver a subir `dist/` por FTP.
- Cada script nuevo en `db/` (26_..., 27_...): ejecutarlo a mano en la base de Railway (no lo hace solo).
