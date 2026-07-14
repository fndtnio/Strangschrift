#!/bin/sh
# Serve the Strangschrift playground over HTTP (the examples dropdown
# needs http://, not file://). Usage: ./serve.sh [port]

cd "$(dirname "$0")" || exit 1

PORT="${1:-8000}"

echo "Serving Strangschrift at http://localhost:$PORT"
exec python3 -m http.server "$PORT"
