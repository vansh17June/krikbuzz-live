# Design walkthrough

## Follow one ball

The custom [Node server](../server.ts) runs Next.js, the simulator and an ordinary WebSocket server on one port. The client loads the current score and current sequence together. Browser sessions use NextAuth Credentials. API login shares the same verifier.

[The scheduler](../lib/game.ts) checks a database deadline. All replicas recheck it under a PostgreSQL row lock. Only the first eligible writer can advance the match. The cricket engine updates a copy of the current scorecard. It stores runs, wickets and legal-ball counts separately. Run rate is six times the runs divided by legal deliveries. A wide adds a run without advancing the legal-ball counter.

One transaction stores the ball, scorecard, sequence, any prediction awards and an event for the broadcast workers. A rollback cannot publish a phantom delivery. Redis wakes the workers after commit, or PostgreSQL sends a notification when running without Redis. Every instance reads the ordered event log and fans out to its local clients. A periodic read covers a dropped notification. Short-lived broadcast events are cleaned after ten minutes. The permanent ball history remains intact.

## Reconnect during a delivery

[The hub](../lib/hub.ts) registers the socket in buffering mode first. If a client saw 100 and the snapshot now reads 105, the server queries the range 101 through 105 in ascending chunks. New deliveries are queued while this happens. After sync it skips queued duplicates and forwards 106 onward. A slow connection can be closed to bound memory. The client resumes from the last applied delivery. Replayed balls and current live stats are reconciled at the sync boundary.

## Predict while an over starts

The prediction transaction and the simulator both lock the same match row. If the bowling transaction wins, the fan's requested over is no longer eligible. If the prediction transaction wins, the database still enforces one user per cycle, innings and over. Points are assigned at over completion and standings travel over the socket.

## Keep generated text grounded

[The AI module](../lib/ai.ts) receives a question and predicts an intent. The answer formatter selects values from a stored scorecard and its recent delivery records. A model cannot supply SQL or add statistical values to the displayed response. Unknown intents get a refusal. Intent classification can still be wrong. Each response includes the sequence it describes.

Commentary begins with a factual local sentence. In live mode Gemini writes a short line with controlled slots. The code validates its vocabulary and fills in the recorded play and result, then broadcasts the replacement. For recaps Gemini selects an editorial focus and the order of three verified highlights. Gemini runs outside the scoring transaction. Moderation runs before chat persistence.

## What breaks first at 100,000 fans?

Measure actual serialized event size and the socket send queues first. A 1 KB packet sent to 100,000 fans every 2.5 seconds is about 40 MB/s before framing. Current live packets include player cards and are larger. Full-room chat could dominate the ball stream. A reconnection wave can exhaust database connections even before network bandwidth runs out.

A larger deployment would cache recent immutable deliveries, send compact live deltas, share replay ranges across fans and split chat distribution into rooms. Database changes would include partitioned ball history, batch scoring, cached standings and less contention on the single match lock. Move model generation and Web Push to a durable queue with explicit retry budgets. Keep reconnect jitter, pressure limits and database watermarks. Measure worst-client latency, missing sequences, outbox lag and provider failures under real load before claiming a particular capacity.
