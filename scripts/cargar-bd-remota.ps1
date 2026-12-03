# Carga la base de datos de un servidor remoto (ej. Railway) con todos los
# scripts de db/ en orden (01_schema.sql, 02_datos_demo.sql, ...), igual que
# hace docker compose la primera vez en local.
#
# Uso (desde la raíz del repo, con Docker Desktop abierto):
#   .\scripts\cargar-bd-remota.ps1
# Pide la URL de conexión (en Railway: servicio Postgres > Variables >
# DATABASE_PUBLIC_URL). No se guarda en ningún archivo ni en el historial.
#
# OJO: ejecútalo UNA sola vez, sobre una base vacía. Si lo corres de nuevo,
# fallará porque las tablas ya existen.

$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
$carpetaDb = Join-Path $raiz 'db'

$url = Read-Host 'Pega la URL de la base de datos (postgresql://...)'
if (-not $url.StartsWith('postgres')) { Write-Error 'La URL debe empezar con postgresql://'; exit 1 }

$archivos = Get-ChildItem $carpetaDb -Filter '*.sql' | Sort-Object Name
foreach ($a in $archivos) {
  Write-Host "Ejecutando $($a.Name)..."
  docker run --rm -e "DB_URL=$url" -v "${carpetaDb}:/db:ro" postgres:16-alpine `
    sh -c "psql `"`$DB_URL`" -v ON_ERROR_STOP=1 -q -f /db/$($a.Name)"
  if ($LASTEXITCODE -ne 0) { Write-Error "Falló $($a.Name). Se detuvo la carga."; exit 1 }
}
Write-Host "Listo: se cargaron $($archivos.Count) scripts."
