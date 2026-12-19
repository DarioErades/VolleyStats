#!/usr/bin/env bash
# Despliega VolleyStats Nube por SSH en un servidor con Docker Compose.
# Uso: VPS=usuario@tu-servidor.com bash servidor-nube/desplegar.sh
# Los datos viven en ~/proyectos/volleystats-nube/datos y no se tocan al desplegar.
set -euo pipefail

VPS="${VPS:?Indica el destino SSH (ej. VPS=usuario@tu-servidor.com bash servidor-nube/desplegar.sh)}"
DESTINO="${DESTINO:-proyectos/volleystats-nube}"
cd "$(dirname "$0")"

node scripts/copiar-lib.mjs
tar czf - Dockerfile docker-compose.yml .dockerignore package.json src web scripts \
  | ssh "$VPS" "mkdir -p $DESTINO/datos && tar xzf - -C $DESTINO && cd $DESTINO && (docker compose exec -T nube node scripts/backup.mjs || true) && UID_HOST=\$(id -u) GID_HOST=\$(id -g) docker compose up -d --build && docker compose ps"
echo "Desplegado correctamente en $VPS ($DESTINO)."
