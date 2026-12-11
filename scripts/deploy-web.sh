#!/usr/bin/env bash
# Run on the VPS: pull the latest main and rebuild the web container (data keeps syncing independently).
set -euo pipefail
cd "$(dirname "$0")/.."
git pull -q
docker compose -p odyssey -f compose.web.yaml up -d --build
docker image prune -f >/dev/null
# nginx in the new container needs a moment after "Started": retry for up to 30 s
for _ in $(seq 1 15); do
  code=$(curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:8022/odyssey/ || true)
  [ "$code" = "200" ] && break
  sleep 2
done
echo "local check: HTTP $code"
[ "$code" = "200" ]
