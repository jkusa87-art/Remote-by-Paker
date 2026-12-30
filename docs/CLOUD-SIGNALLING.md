# Cloud-only signalling — PakerSoft

Status: migration proposal and client-side resilience tests, **not an activated production service**.

## Non-negotiable constraints
- No user-owned computer, laptop, router, home server or home Internet is used as an infrastructure server.
- No paid trial, payment-enabled tier, pay-as-you-go overages or unapproved spending.
- Signalling is distinct from media/data: retain WebRTC P2P where possible. Do not silently enable paid relays.
- Use only accounts/endpoints for which PakerSoft has authorization and the service permits the workload. Do not treat demo/test brokers as production infrastructure or rotate accounts to evade quotas or enforcement.
- Never put provider master keys or shared production secrets in the public repository, binaries, or logs.

## Candidate services (checked 2026-12-30)
- Cloudflare Workers Free + SQLite Durable Objects: proprietary signalling adapter needed; 100,000 metered requests/day, 13,000 GB-s/day; hibernating WebSocket connections. Free limits fail closed. Use authenticated registration, per-device routing authorization, bounds and telemetry. See https://developers.cloudflare.com/durable-objects/platform/pricing/ and https://developers.cloudflare.com/durable-objects/best-practices/websockets/
- EMQX Cloud Serverless: existing MQTT/WebSocket clients can use an authorized WSS endpoint and provisioned account credentials. Set spend limit **0** before deployment, never increase it. 1,000,000 session minutes and 1 GB per month; that is about 23 continuously connected clients in a 30-day month, before traffic limits. Services stop at quota; restart only in accordance with provider rules. See https://docs.emqx.com/en/cloud/latest/deployments/spend_limit.html
- HiveMQ Cloud Serverless is retired 2026-12-31; do not rely on it as a new deployment. Public demonstration brokers are not a production substitute. https://docs.hivemq.com/hivemq-cloud/serverless-end-of-life.html
- Cloudflare Realtime STUN is free; TURN has a shared 1,000 GB monthly free allowance before metered charges. TURN stays off until a verifiable hard-zero-expenditure mechanism and short-lived per-session authorization are in place. https://developers.cloudflare.com/realtime/turn/faq/

## Availability design
Existing clients subscribe through multiple configured brokers, deduplicate authenticated signalling envelopes and continue when one transport disconnects. Preserve this interoperability. Tests exercise loss of primary and secondary brokers, surviving message delivery, deduplication and complete outage. Exponential backoff with jitter across desktop/web, Android and Enigma2 avoids synchronized reconnect storms. It does not create new provider accounts, circumvent quota controls or automatically transmit secrets.

For the next phase, add an authenticated cloud signalling adapter, an independently updateable signed list of allowed production endpoints and explicit provider availability/quotas. Make sure both peers share at least one reachable provider; choosing a single active endpoint independently on each peer can partition connectivity. Keep backup warm only when quota and service conditions allow it; test asymmetric reachability. Existing devices must continue using the existing protocol until migration has been tested. Disable an endpoint if the provider revokes authorization. If no approved zero-cost service is available, show a clear unavailable status instead of incurring charges or evading restrictions.

## Production rollout gate
1. Authorize PakerSoft cloud accounts and verify free-tier billing enforcement.
2. Build and independently review device enrollment, authentication, rate limiting, revocation and endpoint routing. Current signalling encryption derives from the device ID and does not provide secrecy against a party that knows the ID.
3. Test direct P2P, auth, mixed client versions, failover, NAT and reconnects on cloud-hosted CI; load-test only service accounts that permit the test or isolated CI mocks, never shared demo endpoints.
4. Test realistic limits on a restricted pilot and document actual capacity. No claims of unlimited users or guaranteed availability.
5. Roll out opt-in with rollback; only promote production endpoints after verification. Do not alter currently distributed settings in this change.
