# Private cloud signalling pilot

A Cloudflare Workers Free / SQLite Durable Object pilot uses the MQTT 3.1.1 WebSocket subset already sent by Windows, Android and Enigma2. No user's computer, home server or home Internet is required. This is **not a production broker**.

The Worker is disabled by default (PILOT_ENABLED=0, no public workers.dev route). The cloud-hosted CI job uses only a local emulator on the CI runner and randomly generated throwaway credentials; there are no production endpoints or provider keys here.

## Security scope

- Both peers must have their own issuer-provisioned 256-bit random password.
- A server secret PILOT_ACCOUNTS contains per-account SHA-256 password hashes, expiry epoch in milliseconds and exact topic ACLs. Do not commit this file or reuse Remote passwords.
- Only a single read topic and up to four exact permitted write topics per account; no wildcard subscriptions, anonymous access, retained messages, session persistence or QoS 1/2.
- A maximum 32 open sockets, eight pending authentications and one active connection per account; bounded packets, message rate and bytes. Pilot only. Configuration or authorization failure closes access.
- The broker forwards opaque signalling envelopes only; existing application passwords, WebRTC and device consent remain unchanged.
- This is not a full MQTT implementation. One complete MQTT packet per WebSocket message is required, matching the current Paker clients.
- Production requires independently reviewed enrollment, authorization for dynamically generated controller IDs, revocation, per-account quotas, abuse resistance, interoperability and measured capacity. No shared production secret in distributed clients.
- Use only Workers Free with no paid plan enabled; current free quotas may be exhausted, and reconnect/fallback behavior must not evade provider enforcement. No TURN relay is enabled.

## Verify

    node --test cloud-signal/tests/protocol.test.mjs

The separate GitHub Actions workflow builds the Worker with wrangler --dry-run, starts the Workers emulator and exchanges data between two real Paker Signal instances. It does not publish or create an account. A real production deployment requires an authorized PakerSoft Cloudflare account with verified zero spend settings, a separate enrollment design and compatibility testing. See docs/CLOUD-SIGNALLING.md (cloud migration PR).
