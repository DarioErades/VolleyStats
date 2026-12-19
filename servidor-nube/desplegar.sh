#!/usr/bin/env bash
# Despliega VolleyStats Nube en la VPS (Docker + Traefik de Coolify) en voley.darioerades.es.
# Uso (desde Git Bash, en la carpeta del repo):  bash servidor-nube/desplegar.sh
# Los datos viven en ~/proyectos/volleystats-nube/datos de la VPS y no se tocan al desplegar.
set -euo pipefail

VPS="${VPS:-administrador@vps.darioerades.es}"
DESTINO="proyectos/volleystats-nube"
cd "$(dirname "$0")"

node scripts/copiar-lib.mjs
tar czf - Dockerfile docker-compose.yml .dockerignore package.json src web scripts \
  | ssh "$VPS" "mkdir -p $DESTINO/datos && tar xzf - -C $DESTINO && cd $DESTINO && UID_HOST=\$(id -u) GID_HOST=\$(id -g) docker compose up -d --build && docker compose ps"
echo "Desplegado. Comprueba: https://voley.darioerades.es/api/salud"
