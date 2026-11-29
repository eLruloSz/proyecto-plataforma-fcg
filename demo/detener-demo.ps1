# Apaga el túnel y la app (los datos se conservan). Para borrar los datos: agrega -v al final.
Set-Location (Split-Path -Parent $PSScriptRoot)
docker compose --profile app --profile demo -f docker-compose.yml -f demo/docker-compose.demo.yml down
