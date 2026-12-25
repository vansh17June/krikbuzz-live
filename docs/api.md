# API reference

The only public match ID is `demo`. Send JSON with `Content-Type: application/json`. Sign-in returns `{token,user}`. Use `Authorization: Bearer <token>` or a NextAuth session cookie for participation. Errors return an `error` string.

| Request | Access | Input or response |
| --- | --- | --- |
| GET `/api/health` | Public | `{"status":"ok"}` |
| POST `/api/auth/signup` | Public | `{email,password,name}` |
| POST `/api/auth/login` | Public | `{email,password}` |
| GET `/api/matches` | Public | `{matches}` with score, sequence and next prediction |
| GET `/api/matches/demo` | Public | Current snapshot, recent balls, approved chat and leaderboard |
| GET `/api/matches/demo/scorecard` | Public | `{board,score,seq,...}` with both batting and bowling cards |
| GET `/api/matches/demo/balls?since=100` | Public | `{balls}` strictly after 100, ascending through the committed watermark |
| GET `/api/matches/demo/summary` | Public | Current summaries and most recent result |
| POST `/api/matches/demo/predictions` | Fan | `{"innings":1,"over":8,"bucket":"6-10"}`, optionally include `cycle` |
| GET `/api/matches/demo/predictions/me` | Fan | Fan's picks and the current eligible over |
| GET `/api/matches/demo/leaderboard` | Public | `{cycle,leaderboard}`, accepts `?cycle=1` |
| GET `/api/matches/demo/chat` | Public | Up to 60 recent messages |
| POST `/api/matches/demo/chat` | Fan | `{text}`, up to 320 characters and five attempts per rolling ten seconds |
| POST `/api/matches/demo/ask` | Fan | `{question}` returns `{answer,seq}` as of a committed ball |
| POST `/api/matches/demo/simulate` | Admin | `{}` immediately generates one ball |
| POST `/api/notifications` | Public | Browser PushSubscription or `{endpoint,unsubscribe:true}` |

Invalid inputs return 400. Authentication and role errors use 401 and 403. A conflicting or late pick returns 409. Chat moderation uses 422 for rejection, 429 for excessive submissions and 503 when the model is unavailable.

## WebSocket

Read a snapshot and use its `seq` when connecting. For a client that has already applied ball 100, the URL is `/ws?matchId=demo&since=100`. Use the same origin with `ws` locally or `wss` over HTTPS. Omit `since` to join at the current watermark, or use `since=0` to replay all persisted history. The latter grows as the demo runs.

Each `ball` includes integer `seq`, `innings`, `cycle`, `over`, `ball`, `batter`, `bowler`, `runs` off the bat, `extras`, `totalRuns`, `isLegal`, `isWicket`, `score` and a commentary line. A live ball carries a full `board` for convenience. Replayed balls use the smaller historical payload. The `sync` event supplies the scorecard at the end of replay. Only `ball` advances the delivery cursor.

Other events include `commentary` keyed to an existing ball, `chat`, `leaderboard`, `innings_end`, `match_end` and `summary`. REST history is the source for missed balls. The app refreshes chat, rankings and score commentary on reconnect. Match bot messages are local presentations of recorded match events.
