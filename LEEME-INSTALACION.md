# Instalación del backend — Plataforma de Becas FCG

Hosting: cPanel (Namecheap), aplicación Node.js 22.24.0 en `becas-api`, publicada en
`https://becas.fundacioncarmengoudie.cl/api`, archivo de inicio `dist/main.js`.

No requiere la extensión pgcrypto ni acceso SSH: el backend crea las tablas de la
base de datos solo, en su primer arranque.

## 1. Subir los archivos

1. En **Administrador de archivos**, abrir la carpeta de la aplicación (`becas-api`).
2. Subir `becas-api.zip` y usar **Extract** ahí mismo. Deben quedar directamente en
   `becas-api`: `dist/`, `db/`, `assets/`, `package.json`, `package-lock.json`.
3. Crear la carpeta vacía `becas-api/uploads` (archivos que suben los usuarios).

## 2. Variables de entorno

En **Setup Node.js App → (editar la aplicación) → Environment variables**, agregar:

| Variable | Valor |
|---|---|
| `DATABASE_URL` | `postgresql://USUARIO:CONTRASEÑA@localhost:5432/NOMBRE_BASE` (si la contraseña tiene símbolos como `@ : / # ?`, escribirlos codificados, ej. `@` → `%40`) |
| `DATABASE_SSL` | `false` |
| `JWT_SECRET` | Una cadena aleatoria de 64 caracteres o más (ej. de un gestor de contraseñas). Firma las sesiones: no compartirla. |
| `JWT_EXPIRES` | `8h` |
| `APP_URL` | `https://becas.fundacioncarmengoudie.cl` |
| `CORS_ORIGINS` | `https://becas.fundacioncarmengoudie.cl` |
| `UPLOAD_DIR` | Ruta completa de la carpeta del paso 1.3, ej. `/home/CUENTA/becas-api/uploads` |
| `MIGRAR_AL_INICIAR` | `true` |
| `ADMIN_EMAIL` | `m.ropert@fundacioncarmengoudie.cl,m.cordovez@fundacioncarmengoudie.cl` (las dos coordinadoras, separadas por coma) |
| `ADMIN_PASSWORD` | Contraseña temporal (la misma para ambas; cada una la cambia en **Mi perfil** al entrar) |
| `MAIL_FROM` | `Fundación Carmen Goudie <postulacion@fundacioncarmengoudie.cl>` (casilla general desde la que salen los correos y nombre que ven los destinatarios) |
| `ADMIN_NOMBRE` | `Max Ropert,Mónica Cordovez` (en el mismo orden que `ADMIN_EMAIL`) |

Guardar con **Save**.

### Correo (Microsoft 365)

Los correos salen desde la casilla general `postulacion@fundacioncarmengoudie.cl`
(variable `MAIL_FROM`, ya incluida arriba). Cuando la fundación registre la aplicación
en Microsoft Entra (permiso **Mail.Send** de aplicación), agregar:

| Variable | Valor |
|---|---|
| `MS_TENANT_ID` | Id. de directorio (inquilino), de la página de la aplicación en Entra |
| `MS_CLIENT_ID` | Id. de aplicación (cliente) |
| `MS_CLIENT_SECRET` | El **valor** del secreto de cliente |

Y reiniciar la aplicación. Mientras no estén, la plataforma funciona igual, pero los
correos **no se envían** (quedan solo registrados, modo simulación). En el log se ve
cuál modo está activo: `Envío con Microsoft 365 desde ...` o `modo simulación`.

El secreto de cliente tiene fecha de vencimiento (se elige al crearlo en Entra). Al
vencer, los correos dejan de enviarse hasta crear uno nuevo y reemplazar `MS_CLIENT_SECRET`.

## 3. Instalar y arrancar

1. **Run NPM Install** (instala las librerías desde `package.json`; tarda unos minutos).
2. **Restart**.
3. El primer arranque crea las tablas (todos los scripts de `db/`) y las cuentas de las dos coordinadoras.
   Puede tardar unos segundos más que los siguientes.

## 4. Verificar

- `https://becas.fundacioncarmengoudie.cl/api/auth/yo` debe responder un texto como
  `{"message":"Unauthorized","statusCode":401}`. Es lo correcto: significa que el backend
  responde y que pide iniciar sesión.
- `https://becas.fundacioncarmengoudie.cl` debe permitir iniciar sesión con cada correo de
  `ADMIN_EMAIL` y la contraseña temporal. Otras cuentas (ej. de solo consulta) se crean
  después por invitación desde **Usuarios**.

## Si algo falla

- **La app no arranca:** revisar el log de la aplicación (archivo `stderr.log` en
  `becas-api`, o el log indicado en Setup Node.js App). Los errores de la base de datos
  aparecen como `Falló el script NN_...sql: ...`.
- **`/api/auth/yo` responde `"Cannot GET /auth/yo"` (404):** el servidor le quita el `/api`
  a las rutas. Agregar la variable `API_PREFIX` con valor `/` y reiniciar.
- **`/api/auth/yo` muestra la página de la plataforma o un error de Apache:** la petición
  no está llegando a la aplicación Node (revisar la URL de la aplicación y el bloque del
  `.htaccess` indicado abajo).
- **El frontend muestra la página pero no puede iniciar sesión:** revisar que en el
  `.htaccess` de la carpeta del subdominio siga el bloque
  `CLOUDLINUX PASSENGER CONFIGURATION` que agregó cPanel al crear la aplicación.
