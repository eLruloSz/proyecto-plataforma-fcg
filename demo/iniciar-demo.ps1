# Levanta todo (BD + backend + frontend + túnel) y muestra el link para compartir.
# Ejecutar desde cualquier carpeta:  .\demo\iniciar-demo.ps1
$raiz = Split-Path -Parent $PSScriptRoot
Set-Location $raiz

docker compose --profile app --profile demo -f docker-compose.yml -f demo/docker-compose.demo.yml up -d --build
if ($LASTEXITCODE -ne 0) { Write-Host "Falló docker compose. ¿Está abierto Docker Desktop?" -ForegroundColor Red; exit 1 }

Write-Host "Esperando el link público..." -ForegroundColor Cyan
$url = $null
for ($i = 0; $i -lt 40 -and -not $url; $i++) {
  Start-Sleep -Seconds 2
  $m = docker logs becas-tunel 2>&1 | Select-String -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' | Select-Object -First 1
  if ($m) { $url = $m.Matches[0].Value }
}
if ($url) {
  Write-Host ""
  Write-Host "LINK PARA LOS JEFES:  $url" -ForegroundColor Green
  Write-Host "Usuario de prueba: coordinacion@fcg.cl  /  Demo1234!"
  Write-Host "(Mantén este PC encendido y con Docker abierto mientras prueban.)"
} else {
  Write-Host "No apareció el link. Revisa con: docker logs becas-tunel" -ForegroundColor Yellow
}
