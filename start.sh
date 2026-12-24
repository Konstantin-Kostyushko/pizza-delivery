#!/bin/sh
set -eu
cd "$(dirname "$0")"
for tool in node pnpm; do
  command -v "$tool" >/dev/null 2>&1 || { echo "Missing $tool. See README.md for prerequisites." >&2; exit 1; }
done
pnpm install --frozen-lockfile
pnpm build
node --import tsx apps/start.ts local init
echo 'http://localhost:8080/login'
echo 'user@pizza.test / admin@pizza.test'
echo 'Read the demo password in another terminal with: cat .local/password'
exec node --import tsx apps/start.ts local
