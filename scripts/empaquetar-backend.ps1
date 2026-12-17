# Arma el .zip del backend para el hosting de la fundación (cPanel, app Node.js).
#
# Uso (desde la raíz del repo):
#   .\scripts\empaquetar-backend.ps1
# Resultado: salida\becas-api.zip (la carpeta salida\ no se sube al repo).
#
# Incluye: dist\ (backend compilado), db\ (scripts SQL que el backend ejecuta
# solo al arrancar), assets\ (logo de los correos), package.json,
# package-lock.json y LEEME-INSTALACION.md.
# NO incluye node_modules (se instala en el servidor con "Run NPM Install")
# ni ningún .env (las variables se ingresan en cPanel).

$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $raiz 'backend'
$salida = Join-Path $raiz 'salida'
$destino = Join-Path $salida 'becas-api'
$zip = Join-Path $salida 'becas-api.zip'

Write-Host 'Compilando el backend...'
Push-Location $backend
npm run build
if ($LASTEXITCODE -ne 0) { Pop-Location; Write-Error 'Falló la compilación.'; exit 1 }
Pop-Location

if (Test-Path $destino) { Remove-Item $destino -Recurse -Force }
if (Test-Path $zip) { Remove-Item $zip -Force }
New-Item -ItemType Directory -Path $destino | Out-Null

Copy-Item (Join-Path $backend 'dist') -Destination $destino -Recurse
Copy-Item (Join-Path $backend 'assets') -Destination $destino -Recurse
Copy-Item (Join-Path $backend 'package.json'), (Join-Path $backend 'package-lock.json') -Destination $destino
Copy-Item (Join-Path $raiz 'LEEME-INSTALACION.md') -Destination $destino

# Solo los scripts SQL (no las nóminas ni los Excel de prueba de db\)
$dbDestino = Join-Path $destino 'db'
New-Item -ItemType Directory -Path (Join-Path $dbDestino 'produccion') | Out-Null
Get-ChildItem (Join-Path $raiz 'db') -Filter '*.sql' -File | Copy-Item -Destination $dbDestino
Copy-Item (Join-Path $raiz 'db\produccion\*.sql') -Destination (Join-Path $dbDestino 'produccion')

Get-ChildItem $destino -Recurse -Filter '*.tsbuildinfo' | Remove-Item -Force

# tar.exe (incluido en Windows 10/11) y no Compress-Archive: en Windows PowerShell 5.1
# Compress-Archive guarda las rutas con \ y en Linux (el servidor) quedarían mal.
$elementos = (Get-ChildItem $destino).Name
tar.exe -a -c -f $zip -C $destino @elementos
if ($LASTEXITCODE -ne 0) { Write-Error 'No se pudo crear el .zip.'; exit 1 }
$mb = [math]::Round((Get-Item $zip).Length / 1MB, 2)
Write-Host "Listo: $zip ($mb MB)" -ForegroundColor Green
