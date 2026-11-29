#!/usr/bin/env bash
# Levanta todo (BD + backend + frontend + túnel) y muestra el link para compartir.
set -e
cd "$(dirname "$0")/.."
docker compose --profile app --profile demo -f docker-compose.yml -f demo/docker-compose.demo.yml up -d --build
echo "Esperando el link público..."
for _ in $(seq 1 40); do
  url=$(docker logs becas-tunel 2>&1 | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | head -1 || true)
  [ -n "$url" ] && break
  sleep 2
done
if [ -n "$url" ]; then
  echo; echo "LINK PARA LOS JEFES:  $url"
  echo "Usuario de prueba: coordinacion@fcg.cl  /  Demo1234!"
else
  echo "No apareció el link. Revisa con: docker logs becas-tunel"
fi
