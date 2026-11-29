#!/usr/bin/env bash
cd "$(dirname "$0")/.."
docker compose --profile app --profile demo -f docker-compose.yml -f demo/docker-compose.demo.yml down
