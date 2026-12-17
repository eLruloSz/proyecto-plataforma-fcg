# Prueba si los scripts de db/ funcionan en PostgreSQL 10 (la versión del
# hosting de la fundación). Levanta un Postgres 10 temporal en Docker, ejecuta
# todos los scripts en orden y lo elimina al terminar. No toca tu base local.
#
# Uso (desde la raíz del repo, con Docker Desktop abierto):
#   .\scripts\probar-postgres10.ps1

# Continue: psql escribe avisos (NOTICE) en stderr y no deben cortar el script.
$ErrorActionPreference = 'Continue'
$raiz = Split-Path -Parent $PSScriptRoot
$carpetaDb = Join-Path $raiz 'db'
$nombre = 'becas-prueba-pg10'

docker rm -f $nombre 2>$null | Out-Null
docker run -d --name $nombre -e POSTGRES_PASSWORD=prueba -e POSTGRES_DB=becas `
  -v "${carpetaDb}:/db:ro" postgres:10-alpine | Out-Null

Write-Host 'Esperando a que arranque Postgres 10...'
do { Start-Sleep -Seconds 2; docker exec $nombre pg_isready -U postgres -d becas 2>$null | Out-Null } until ($LASTEXITCODE -eq 0)

$ok = $true
foreach ($a in (Get-ChildItem $carpetaDb -Filter '*.sql' -File | Sort-Object Name)) {
  docker exec $nombre psql -U postgres -d becas -v ON_ERROR_STOP=1 -q -f "/db/$($a.Name)" 2>&1 | Out-String | Set-Variable salida
  if ($LASTEXITCODE -ne 0) { Write-Host "FALLA  $($a.Name)" -ForegroundColor Red; Write-Host $salida; $ok = $false; break }
  Write-Host "ok     $($a.Name)"
}

docker rm -f $nombre | Out-Null
if ($ok) { Write-Host 'Todos los scripts funcionan en PostgreSQL 10.' -ForegroundColor Green }
