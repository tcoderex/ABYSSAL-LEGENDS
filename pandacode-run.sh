#!/usr/bin/env sh
# pandacode-preview: http://127.0.0.1:3000
# Runs the Abyssal Legends app: tsx server.ts boots Express + Vite dev middleware.
set -e
cd "$(dirname "$0")"

if [ ! -d node_modules ]; then
  npm install --no-audit --no-fund --legacy-peer-deps
fi

exec npm run dev
