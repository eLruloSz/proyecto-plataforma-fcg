# Demo para los jefes (sin tocar el proyecto)

Todo lo de esta carpeta es **adicional**: no modifica `docker-compose.yml`, ni el backend, ni el frontend.
Publica la app con un túnel gratis de Cloudflare (sin cuenta, sin dominio, sin abrir puertos).

## Requisitos
Solo **Docker Desktop abierto**. No hace falta instalar `cloudflared` (corre en un contenedor).

## Iniciar
- Windows (PowerShell): `.\demo\iniciar-demo.ps1`
- Linux / Mac: `./demo/iniciar-demo.sh`

La primera vez tarda unos minutos (construye las imágenes). Al final imprime:

    LINK PARA LOS JEFES:  https://algo-random.trycloudflare.com

Ese link es lo único que necesitan. Entran con `coordinacion@fcg.cl` / `Demo1234!`
(o `direccion@fcg.cl`, mismo clave).

## Detener
- Windows: `.\demo\detener-demo.ps1`  ·  Linux/Mac: `./demo/detener-demo.sh`

## Botón "Reiniciar datos de la demo"
Aparece abajo en el menú (solo para usuarios del Equipo) y un aviso amarillo arriba. Pide escribir `REINICIAR`.
- Vuelve los datos al estado guardado como base. La base se guarda sola la primera vez que arranca la demo.
- Si dejas la demo con datos listos (p. ej. cargaste nóminas), usa en ese mismo cuadro
  "Guardar estado actual como base" (pide escribir `GUARDAR`): desde ahí "Reiniciar" vuelve a ese punto.
- No toca la estructura de la BD ni los archivos subidos (logo/firma), solo los datos.
- Seguridad: existe **solo** si el backend arranca con `DEMO_MODE=true`, que únicamente está en
  `demo/docker-compose.demo.yml`. En el compose normal y en producción no se carga el módulo (404)
  y el botón no se dibuja. **Nunca definas `DEMO_MODE` en producción.**

## Importante
- **El link cambia cada vez que reinicias el túnel** (`restart` del PC o `iniciar` de nuevo).
  Si solo cierras y abres Docker, mira el link nuevo con: `docker logs becas-tunel`.
- El PC debe quedar **encendido, con Docker abierto y sin suspensión** mientras prueban.
- Solo se expone el frontend. La base de datos (5432) y Mailpit (8025) quedan solo en tu PC.
- Los correos **no salen a internet**: van a Mailpit (`http://localhost:8025`, solo lo ves tú).
  Los links de correos (invitaciones, "olvidé mi clave") apuntan a `localhost:8080`, así que los jefes no los pueden abrir; para la demo, invita/crea usuarios tú.
- Usa **datos ficticios** (los de demo o `db/prueba-completa`), no datos reales de estudiantes.
- Cualquiera con el link puede intentar entrar. Ya hay login, pero cambia las claves de los usuarios demo
  desde **Mi perfil** y, opcional, define un secreto propio antes de iniciar:
  - PowerShell: `$env:DEMO_JWT_SECRET = "un-texto-largo-aleatorio-de-mas-de-32-caracteres"`
  - Linux/Mac: `export DEMO_JWT_SECRET="..."`

## Si algo falla
- `docker logs becas-tunel` → ver el link o errores del túnel.
- `docker logs becas-backend` → errores de la API.
- Base de datos desde cero (borra todo): `docker compose --profile app --profile demo -f docker-compose.yml -f demo/docker-compose.demo.yml down -v`
