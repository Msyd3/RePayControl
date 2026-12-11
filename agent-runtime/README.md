# RePay Agent Runtime

This is a private, provider-neutral boundary between RePay channels and an agent engine. The contract is `POST /v1/turn` and returns a normalized `reply`; channels never call OpenClaw directly.

## Why it is isolated

- WhatsApp remains connected to RePay's existing Meta webhook.
- RePay owns authorisation, payment approval, vault access and audit records.
- The engine can be swapped from OpenClaw to Hermes, OpenBot or a RePay-native runtime without changing channels, skills, MCP clients or payment policy.

## Initial configuration

Set these only in the runtime environment: `GROQ_API_KEY`, `OPENCLAW_GATEWAY_TOKEN`, `AGENT_RUNTIME_TOKEN`, and `OPENCLAW_BIN` only if the binary has a non-default path. `AGENT_RUNTIME_HOST` remains loopback by default; use a private network where available, or bind a protected Tarout ingress only for the initial test.

The first deployment must use a dedicated persistent volume for OpenClaw's workspace and sessions. Do not enable OpenClaw's own WhatsApp channel: RePay's Meta channel remains the sole customer-facing sender.
