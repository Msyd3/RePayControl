# RePay Agent Runtime

This is a private, provider-neutral boundary between RePay channels and an agent engine. The contract is `POST /v1/turn` and returns a normalized `reply`; channels never call OpenClaw directly.

## Why it is isolated

- WhatsApp remains connected to RePay's existing Meta webhook.
- RePay owns authorisation, payment approval, vault access and audit records.
- The engine can be swapped from OpenClaw to Hermes, OpenBot or a RePay-native runtime without changing channels, skills, MCP clients or payment policy.

## Initial configuration

Set these only in the runtime environment: `AGENT_RUNTIME_TOKEN`, the model provider credentials required by OpenClaw, and `OPENCLAW_BIN` only if the binary has a non-default path. Bind this service privately; it listens on loopback by default.

The first deployment must use a dedicated persistent volume for OpenClaw's workspace and sessions. Do not enable OpenClaw's own WhatsApp channel: RePay's Meta channel remains the sole customer-facing sender.
