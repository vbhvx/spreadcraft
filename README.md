# Spreadcraft

A market-making simulator for prediction markets. You define a market (an event with a hidden true probability and a crowd of informed, noise and momentum traders) and a quoting strategy, run it against a seeded, deterministic engine, and watch whether the maker survives: quotes, fills, inventory, cash, realised and unrealised P&L, drawdown and settlement at 1 or 0.

**Simulation only.** Markets, traders and money are synthetic. There is no real venue, no real market data and no real funds. Nothing here is advice.

Next.js 15 (App Router), React 19, TypeScript, Postgres, Tailwind 4. The engine is plain TypeScript in `src/engine` and runs in the browser and on the server.

## Run it

```sh
createdb spreadcraft
export DATABASE_URL=postgresql://$(whoami)@localhost:5432/spreadcraft
npm install
npm run db:migrate
npm run dev            # http://localhost:3000
```

Copy `.env.example` for the other settings. Outside production an unset `SECRET_KEY` falls back to a dev key; in production an unset or short (under 32 characters) `SECRET_KEY` or `INTERNAL_JOB_TOKEN` stops the app at start. `X-Forwarded-For` is ignored unless `TRUSTED_PROXY_HOPS` says how many proxies you run. Mail goes to a database table shown at `/dev/mail`; Google and GitHub sign-in are simulated screens; billing is simulated.

## Checks

```sh
npm run typecheck
npm run lint
npm test               # needs DATABASE_URL pointing at a scratch database named build_*, test_* or *_test (it is wiped)
npm run build
npm run e2e            # BASE_URL=... against a running production build (Chrome installed)
npm run a11y           # axe-core, WCAG 2.0/2.1/2.2 A and AA, same setup as e2e
```

## Where things are

| Path | What |
|---|---|
| `src/engine` | seeded streams (`rng`), order book (`book`), quote rule (`quote`), ledger (`accounting`), discrete-event simulation (`sim`), batches and sweeps (`batch`) |
| `src/server` | services: identity, sessions, API keys, billing (simulated), workspaces, scenarios, strategies, runs, batches, sweeps, library |
| `src/app/api/v1` | REST API; every route declares a permission through `route()` |
| `src/app/(app)/w/[ws]` | the workspace app: dashboard, simulator, scenarios, strategies, runs, sweeps, compare, library, analytics, activity, notifications, inbox, profile, members |
| `src/components/sim` | simulator UI: charts, ladder, metrics, timeline, event log, forms |
| `db/migrations` | SQL schema |
| `tests` | engine (hand-computed cases, properties, golden hash), services, route permission walk |

The user-facing documentation (quick start, quote model, order book rules, fills and P&L, risk controls, determinism, API) is at `/docs`.

## Notes

- Runs are computed in the browser for interactive play and recomputed on the server when saved. A saved run stores its inputs, summary, a down-sampled series and a fingerprint of its event log; the log itself is regenerated on demand and checked against the fingerprint.
- Quotas are per workspace and month and are spent with a conditional update, so concurrent requests cannot overspend.
- `npm run calibrate` prints a quick comparison of the preset strategies over 40 seeds.
