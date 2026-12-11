#!/bin/sh
set -eu

: "${GROQ_API_KEY:?GROQ_API_KEY is required}"
: "${OPENCLAW_GATEWAY_TOKEN:?OPENCLAW_GATEWAY_TOKEN is required}"
: "${AGENT_RUNTIME_TOKEN:?AGENT_RUNTIME_TOKEN is required}"

openclaw config validate
openclaw gateway run --bind loopback --port 18789 &
gateway_pid=$!
trap 'kill "$gateway_pid" 2>/dev/null || true' EXIT INT TERM

node src/server.mjs
