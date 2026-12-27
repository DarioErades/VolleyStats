#!/usr/bin/env bash
# Despliega VolleyStats Nube por SSH en un servidor con Docker Compose.
# Uso: VPS=usuario@tu-servidor.com bash servidor-nube/desplegar.sh
# Los datos viven en ~/proyectos/volleystats-nube/datos y no se tocan al desplegar.
# Si el servidor ya tiene su docker-compose.yml (proxy, dominio) se respeta.
set -euo pipefail

VPS="${VPS:?Indica el destino SSH (ej. VPS=usuario@tu-servidor.com bash servidor-nube/desplegar.sh)}"
DESTINO="${DESTINO:-proyectos/volleystats-nube}"
cd "$(dirname "$0")"

node scripts/copiar-lib.mjs
ssh "$VPS" "mkdir -p $DESTINO/datos && cd $DESTINO && if [ ! -f docker-compose.yml ]; then cat > docker-compose.yml; fi" < docker-compose.yml
tar czf - Dockerfile .dockerignore package.json src web scripts \
  | ssh "$VPS" "tar xzf - -C $DESTINO && cd $DESTINO && (docker compose exec -T \$(docker compose config --services | head -1) node scripts/backup.mjs || echo 'Sin copia de seguridad previa') && UID_HOST=\$(id -u) GID_HOST=\$(id -g) docker compose up -d --build && docker compose ps"
echo "Desplegado correctamente en $VPS ($DESTINO)."
