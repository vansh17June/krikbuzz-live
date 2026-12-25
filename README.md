# Krikbuzz Live

A mobile-first T20 match centre. Two simulated teams play a fresh match roughly every ten minutes. Every completed delivery has a permanent sequence number. Guests can follow the match, inspect both scorecards and see rankings. Fans can predict overs, chat and ask questions.

## Run locally

Use Node.js 24 LTS and npm. From this directory run

```sh
npm ci
npm run build
npm start
```

Open [Krikbuzz Live](http://localhost:3000). During development use `npm run dev` instead of building and starting. Start one local process at a time. The custom server hosts Next.js, WebSockets, and the simulator. A plain `next start` skips the latter two.

On a new checkout the app initializes a dedicated loopback-only PostgreSQL cluster on port 55439 under `.local/pg`. The cluster persists across restarts. The app generates local credentials and Web Push keys in `.local/config.json`. Keep this directory private, including any cloud backups. Never commit it. To use an existing PostgreSQL service, set `DATABASE_URL` for a dedicated application database and set `NEXTAUTH_SECRET` to a strong random secret. Schema creation is serialized via a PostgreSQL transaction lock on first boot. The schema lives in [Prisma](prisma/schema.prisma) and [the initial SQL migration](prisma/001.sql).

Use `.env.example` as a reference for `.env.local`. Shell environment variables take priority. Set `PORT` or `LOCAL_PG_PORT` if needed. For HTTPS set `NEXTAUTH_URL` to the exact public origin.

Stop a foreground server with Ctrl+C. For the Windows background preview, run `npm run stop:local` in this checkout. It verifies that the Node process owns this project's embedded PostgreSQL cluster before stopping it. It leaves the saved data in place.

## Enable AI

| Mode | Behaviour |
| --- | --- |
| `off` or no Gemini key | Local commentary, factual highlights, supported English questions and a basic abuse filter. No model calls. |
| `interactive` (local default with a key) | Gemini moderates chat and classifies questions. Commentary and highlights come from the scoring engine. |
| `live` | Also ask Gemini for commentary after each delivery and a summary after each innings. |

For full AI features, provide `GEMINI_API_KEY` in the server environment. Stop the running process, then use `npm run start:live` or set `AI_MODE=live` and restart. Continuous mode makes about 34,560 delivery requests per day at the nominal cadence, plus recaps, chat and questions. It runs when the page is closed too. Check provider limits and billing first. Change `GEMINI_MODEL` if a different [Gemini model](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite) is needed.

Gemini sees chat messages or questions only when those features are invoked. Generated commentary is separate from the live score. A failed or invalid response leaves the factual line in place. Known unsafe chat returns 422. With AI enabled an unavailable moderator returns 503 and publishes nothing. Local-only moderation is a development fallback.

## Accounts and administration

Choose **Sign in → Create an account**. Accounts start as fans. Use at least eight characters for the password. NextAuth Credentials handles browser sessions, and the API can issue an independent 24-hour opaque Bearer token. Only a digest of that token is stored. Passwords use Node's asynchronous scrypt with an individual random salt.

With the app running, promote an existing account from a trusted shell in this project.

```sh
npm run admin -- you@example.com
```

Sign out and back in to reveal the simulator control under the profile menu. Admin simulation bowls one additional delivery. It cannot pause the always-on demo. There is no default administrator password.

## Match rules

- Each innings ends after 120 legal deliveries, ten wickets or a successful chase. The next delivery begins the next innings or match. The side that bats first alternates between matches.
- Wides and no-balls add extras and repeat the legal delivery number. No-balls award a free hit. The simulator models bowled dismissals and five rotating bowlers. It omits run-outs, byes, rain rules and super overs.
- `over` in a prediction is one-based. A display label of `7.1` belongs to over 8. Use `nextPrediction` from the match response, including its optional cycle to protect against stale submissions.
- A fan can pick once. The first delivery locks that over even if illegal. A complete over counts extras. Correct picks earn 10, adjacent buckets earn 3, opposite buckets earn 0. An incomplete or unplayed over is void.
- Each cycle has a separate top 100. Ties use correct picks, then time of the latest points-earning submission, then user ID. Archived ranks can be queried by cycle.
- Ball numbers never reset. Team scores and predictions do. Regular and extra deliveries both increment `seq`.

## Phone features

The production build registers a service worker. Open it online first to cache the app shell. The last scorecard and up to 70 deliveries are stored on that device. Offline scores are marked as saved. The client disables submissions until replay completes. Authentication and private API responses stay out of the service-worker cache.

Use the bell for opt-in Web Push. Local VAPID keys are generated on first boot. On a hosted service set the same `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` across all replicas. Generate a pair once with `npx web-push generate-vapid-keys` and keep the private key in server secrets. Notifications require permission and a browser that supports Web Push on HTTPS or localhost. Voice questions use the browser's speech recognition when available. The microphone fills the question field for review before sending.

## Deployment

A long-running host must support WebSocket upgrades on `/ws`. Terminate TLS at the proxy and keep the original Host header. A static export cannot run this project.

### Docker Compose

Create a private `.env` with two different random hex strings, one each for `POSTGRES_PASSWORD` and `NEXTAUTH_SECRET`. Generate each with `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. Set Gemini and push keys as needed. With the local server stopped run

```sh
docker compose up --build
```

[Caddy](Caddyfile) balances two application instances on localhost port 3000. Both use a PostgreSQL volume and Redis. The database and Redis have no host port bindings. Stop with `docker compose down` to retain the volume.

### Render

[render.yaml](render.yaml) describes two always-on Docker web instances, a private database and a Redis-compatible key-value service in Singapore. **This blueprint uses paid resources and live AI.** Review costs and credentials before applying. Connect the repository in Render, select the blueprint, supply Gemini and VAPID secrets, and review the proposed services. The server uses Render’s external URL unless `NEXTAUTH_URL` is set. For a custom domain set the latter explicitly. See [Render Blueprint reference](https://render.com/docs/blueprint-spec) and [WebSocket hosting](https://render.com/docs/websocket).

## More detail

- [API and WebSocket contract](docs/api.md)
- [How to explain the design and scale limits](docs/walkthrough.md)

The project currently has no automated test suite. The production build includes TypeScript compilation. No public latency or load-test results are claimed.
