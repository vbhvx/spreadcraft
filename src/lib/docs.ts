export type Block =
  | { t: 'p'; text: string }
  | { t: 'h'; text: string }
  | { t: 'h3'; text: string }
  | { t: 'ul'; items: string[] }
  | { t: 'code'; text: string }
  | { t: 'table'; head: string[]; rows: string[][] }

export interface DocPage { slug: string; title: string; summary: string; blocks: Block[] }

export const DOCS: DocPage[] = [
  {
    slug: 'quick-start', title: 'Quick start', summary: 'From a new account to a first run you can replay.',
    blocks: [
      { t: 'p', text: 'Spreadcraft simulates the job of a market maker in a prediction market. A binary event will resolve YES or NO. Shares pay 1 on YES and 0 on NO, so a share is priced between 0.01 and 0.99. Your strategy posts a bid and an ask. Synthetic traders arrive and trade against them. You watch whether the spread you earn covers the traders who know more than you do. Every market, trader and dollar is synthetic.' },
      { t: 'h', text: 'Run the baseline' },
      { t: 'ul', items: [
        'Sign up. Your personal workspace comes with a sample scenario and a sample strategy.',
        'Open the Simulator and press Run simulation. The baseline maker quotes a tight two-tick spread.',
        'Press play, or drag the timeline. The chart, the order book, the inventory chart and the event log move together.',
        'Read the result: the baseline usually loses to the informed traders even though it earns the spread on most fills.',
        'Widen the spread to eight ticks and press Rerun. The seed does not change, so the difference is your change alone.',
        'Pin the first run as a baseline before you rerun and the two runs are drawn on top of each other.',
        'Save both runs, open Compare, and read what differs.',
      ] },
      { t: 'h', text: 'Things to know' },
      { t: 'ul', items: [
        'A run is marked stale when you change a parameter after it ran. Rerun to refresh it.',
        'Saving a run stores its inputs, not its event log. The log is regenerated from the inputs and checked against a stored fingerprint.',
        'Public pages and shared scenarios run without an account. Saving and forking need one.',
        'API keys and public sharing need a verified email. In this build the verification link lands in the dev mailbox at /dev/mail.',
      ] },
    ],
  },
  {
    slug: 'quote-model', title: 'The quote model', summary: 'How bid, ask and size are chosen, with hand-computed cases.',
    blocks: [
      { t: 'p', text: 'The default strategy is an Avellaneda-Stoikov style rule adapted to a bounded price. It works directly in ticks (one tick is 0.01). It runs on a timer, after each fill, and whenever the price moves enough, as set by the requote threshold.' },
      { t: 'h', text: 'Fair value' },
      { t: 'p', text: 'The maker never sees the true probability. Its fair value is half an exponentially weighted average of recent trade prices (weight 0.25 per trade, starting at the scenario opening price) and half the midpoint of the best bid and ask posted by other traders. Informed traders move the market only by trading, so a fair value built this way lags the truth. That lag is the adverse selection the simulator teaches.' },
      { t: 'h', text: 'The rule' },
      { t: 'code', text: 'q   = inventory / maxInventory, limited to [-1, 1]\nM   = 1 + terminalWiden * clamp((elapsed - 0.8) / 0.2, 0, 1)\nh   = baseSpread / 2 * M + 0.5 * riskAversion * sigma    half-spread, in ticks\nr   = fair - riskAversion * q * baseSpread / 2           reservation price\nbid = floor(r - h)        ask = ceil(r + h)' },
      { t: 'p', text: 'sigma is a moving average of how far the mid price moves each simulated second, in ticks. After rounding, the quotes are limited to 1 through 99, kept at least one tick apart, and slid off any order posted by someone else so the maker never trades against the crowd by accident. A bid always stays below the maker\'s own ask.' },
      { t: 'h', text: 'Hand-computed cases' },
      { t: 'table', head: ['Case', 'Working', 'Quotes'], rows: [
        ['Fair 50, spread 2, risk aversion 0.2, flat', 'h = 1, r = 50', 'bid 49, ask 51'],
        ['Long 50 of 100, risk aversion 1, spread 8, fair 50', 'r = 50 - 1 x 0.5 x 4 = 48, h = 4', 'bid 44 (half size), ask 52'],
        ['End of the horizon, spread 2, terminal widening 1', 'M = 2, h = 2, r = 50', 'bid 48, ask 52'],
        ['Risk aversion 2, sigma 3, spread 2', 'h = 1 + 0.5 x 2 x 3 = 4', 'bid 46, ask 54'],
        ['Fair 99.4, spread 2', 'ask rounds to 101, limited to 99', 'ask 99, bid below it'],
      ] },
      { t: 'p', text: 'These cases are unit tests in the repository, so the page and the code cannot drift apart.' },
      { t: 'h', text: 'Sizes' },
      { t: 'p', text: 'The side that would grow your position is scaled by (1 - |q|) and is zero at the cap. The reducing side keeps its full size. Sizes are also limited so the position never passes the inventory cap and the worst-case loss never passes the exposure limit (see Risk controls). With a quote size of 10 and q = 0.5, the growing side posts 5 shares.' },
      { t: 'h', text: 'Other models' },
      { t: 'ul', items: [
        'Fixed spread: the same rule with risk aversion, volatility and terminal widening switched off.',
        'Ladder: the same two prices plus further levels, each a fixed number of ticks beyond the last, with the same size per level.',
        'Idle: never quotes. It is the do-nothing baseline: no fills, no risk, a profit of exactly zero.',
      ] },
    ],
  },
  {
    slug: 'order-book', title: 'Order book rules', summary: 'Price-time priority, the tick grid, collateral and self-trades.',
    blocks: [
      { t: 'ul', items: [
        'Prices sit on a grid of 0.01 between 0.01 and 0.99. They are stored as whole ticks from 1 to 99.',
        'There is one central book. Each price holds a first-in, first-out queue. A better price always trades first; at the same price the earlier order trades first.',
        'Synthetic traders send orders that trade at once against the best resting prices and never rest themselves. Background liquidity sits at 6, 8 and 10 ticks either side of the last trade and is refreshed every 30 simulated seconds.',
        'A bid must stay below the maker\'s own ask. The maker\'s quotes are post-only: they slide off the crowd\'s prices instead of crossing.',
        'No self-trades. If an incoming order would meet a resting order from the same owner, the resting order is cancelled and the log records it.',
      ] },
      { t: 'h', text: 'Matching, by example' },
      { t: 'p', text: 'Three asks rest: 5 at 52 (first), 5 at 51 (second) and 5 at 51 (third). A buyer sends 12 shares with a limit of 52. It takes 5 at 51 from the second order, then 5 at 51 from the third, then 2 at 52. The same sequence is a unit test.' },
      { t: 'h', text: 'Collateral' },
      { t: 'p', text: 'The model is fully collateralised. A bid at price p reserves p per share. An ask reserves (1 - p) per share for the shares you do not already hold, because a short YES position owes 1 if the event happens. An order that does not fit the free cash is rejected and recorded in the log as a reject.' },
      { t: 'p', text: 'With a bankroll of 10 dollars (1,000 cents): a 10-share bid at 49 reserves 490, a 10-share short ask at 51 reserves 490, which leaves 20 cents free. A second bid of 10 shares at 49 needs 490 more and is rejected.' },
      { t: 'h', text: 'Fees' },
      { t: 'p', text: 'The taker pays a fee in basis points of notional (the default is 100, which is 1%). Informed traders add the fee to the edge they need before they trade, so a higher fee protects the maker. The maker pays no fee and may earn a rebate on resting orders that are hit (default 0).' },
    ],
  },
  {
    slug: 'fills-and-pnl', title: 'Fills, inventory and P&L', summary: 'How cash, inventory and profit are tracked, and why the pieces add up.',
    blocks: [
      { t: 'p', text: 'Cash is a whole number of cents. Inventory is signed YES shares: negative means short YES, which is the same as being long NO. A fill moves both. Buying 10 at 48 takes 480 cents of cash and adds 10 shares.' },
      { t: 'h', text: 'Two views of the same profit' },
      { t: 'table', head: ['View', 'Pieces'], rows: [
        ['Where it came from', 'spread captured + inventory marked to mid + settlement + fee rebates'],
        ['By position', 'realised (average cost) + unrealised + fee rebates'],
      ] },
      { t: 'p', text: 'Spread captured is the sum over fills of size times how far the fill was from the mid just before it. Inventory marked to mid is the position times each change of the mid while you hold it. Settlement is the final position times (payout - last mid). The four pieces add up exactly to the change in cash after settlement, and a test checks it on random runs.' },
      { t: 'h', text: 'Hand-computed' },
      { t: 'ul', items: [
        'Buy 10 at 48 and sell 10 at 52 with the mid at 50: each leg earns 10 x 2 = 20 cents of spread, so 40 cents in total. Cash ends 40 cents higher and the position is flat.',
        'Buy 10 at 48, then the mid falls from 50 to 46: inventory marked to mid is 10 x (46 - 50) = -40 cents, and the unrealised profit on the position is 10 x (46 - 48) = -20 cents.',
        'Short 10 at 52 and the event resolves NO: cash is 520 cents higher and nothing is owed. If it resolves YES, 1,000 cents is owed, a loss of 480.',
      ] },
      { t: 'h', text: 'Other metrics' },
      { t: 'ul', items: [
        'Adverse selection: after each fill, how far the mid moved against you after 1, 10 and 60 simulated seconds, weighted by size.',
        'Max drawdown: the largest fall of equity (cash plus inventory at the mid) from a previous peak.',
        'Sharpe-like ratio: the mean over the standard deviation of equity changes every 10 simulated seconds. It is not annualised.',
        'Quote uptime: the share of simulated time both a bid and an ask were resting.',
        'Exposure: the worst-case loss of the open position, in cents.',
      ] },
      { t: 'h', text: 'Resolution' },
      { t: 'p', text: 'At the horizon a seeded draw decides the outcome: YES if the draw is below the true probability at that moment. In the last fifth of the horizon the true probability is pulled toward the outcome the draw will give, so prices converge the way real markets do. Every position then settles at 1 or 0.' },
    ],
  },
  {
    slug: 'risk-controls', title: 'Risk controls', summary: 'Inventory caps, exposure limits, kill switches and requote rules.',
    blocks: [
      { t: 'ul', items: [
        'Max inventory per market: the largest net position either way. Past it the maker quotes only the side that reduces the position.',
        'Max total exposure: the worst-case loss of the position plus the next order. A growing order is shrunk to fit.',
        'Requote threshold: a quote moves only when it would shift by this many ticks, which keeps the book calm and the log short.',
        'Requote timer: simulated seconds between routine checks. A fill always triggers a check, and a quote is never replaced twice within a quarter of a simulated second unless a fill caused it.',
        'Terminal widening: extra spread in the last fifth of the horizon, when a price is about to jump to 0 or 1.',
        'Kill switches: stop quoting for the rest of the run when equity falls from its peak by a set amount (drawdown), or when the total loss reaches a set amount. Zero turns a switch off. The log records the moment it fires.',
      ] },
      { t: 'p', text: 'Across many seeds, the simulator also reports the probability of ruin: the share of seeds that lose at least half the starting bankroll.' },
    ],
  },
  {
    slug: 'determinism', title: 'Determinism and seeds', summary: 'Why the same inputs always give the same log.',
    blocks: [
      { t: 'p', text: 'The same scenario, strategy, seed and engine version always produce the same event log. Time inside a run is simulated event time, in milliseconds; the wall clock is never read by the engine.' },
      { t: 'h', text: 'How' },
      { t: 'ul', items: [
        'Each source of randomness is its own stream, derived from the seed and a stream number: the latent probability, news jumps, informed traders, noise traders, momentum traders and the resolution draw. Adding a trader type never changes what another stream sees. A test changes the trader population and checks that the true-probability path is identical.',
        'The generator is xoshiro128**, seeded with SplitMix32. It uses 32-bit integer arithmetic only.',
        'Events sit in a binary heap ordered by time and then by a sequence number, so ties break the same way every time.',
        'Cash and shares are integers. Floating point is used only for the latent process and the quote maths, in a fixed order of operations.',
      ] },
      { t: 'h', text: 'The fingerprint' },
      { t: 'p', text: 'Every run shows a fingerprint of its event log. Saving a run stores the inputs and the fingerprint but not the log. Opening a saved run regenerates the log from the inputs and compares it with the stored fingerprint. If they differ, the page says so.' },
      { t: 'h', text: 'Engine versions' },
      { t: 'p', text: 'A change that alters the output for the same inputs gets a new engine version. A run stores the version it used. Versions are active, deprecated or retired, and a run on a version that is no longer active is replayed with a visible notice. This build ships engine 1.0.0.' },
      { t: 'h', text: 'Limits of this claim' },
      { t: 'p', text: 'The engine runs on JavaScript, using Math.exp, Math.log, Math.sin and Math.cos. Those are deterministic inside one JavaScript engine, but different engines could in principle differ in the last digit. The design document plans a Rust core with its own math routines to remove that risk; this build does not have one.' },
    ],
  },
  {
    slug: 'api', title: 'API', summary: 'Scenarios, strategies, runs, batches and sweeps from code.',
    blocks: [
      { t: 'p', text: 'The REST API lives at /api/v1 on the same origin as the app and returns JSON. Create a key under Settings, Security (a verified email and your password are needed). A key works in one workspace only. Send it as a bearer token.' },
      { t: 'code', text: 'curl -s -X POST "$APP/api/v1/runs" \\\n  -H "Authorization: Bearer spk_live_xxxxxxxx_..." \\\n  -H "Content-Type: application/json" \\\n  -d \'{"scenarioId":"scn_...","strategyId":"str_...","seed":42}\'' },
      { t: 'p', text: 'Browser sessions also work, with a ?workspace=<slug> query and a same-origin request. Keys carry scopes: read, run and write.' },
      { t: 'table', head: ['Route', 'Needs', 'Notes'], rows: [
        ['GET, POST /scenarios', 'read, write', '422 invalid_params names the bad field'],
        ['GET, PATCH, DELETE /scenarios/{id}', 'read, write', 'PATCH needs the version you read: 409 if it moved'],
        ['POST /scenarios/{id}/fork', 'write', 'a copy in the same workspace'],
        ['POST, DELETE /scenarios/{id}/share', 'browser session', 'verified email needed'],
        ['GET, POST /strategies', 'read, write', 'creating makes version 1'],
        ['POST /strategies/{id}/versions', 'write', 'versions are immutable'],
        ['GET, POST /runs', 'read, run', '201 created, 200 for an identical earlier run'],
        ['GET, DELETE /runs/{id}', 'read, write', ''],
        ['GET /runs/{id}/log?from=&limit=', 'read', 'regenerated from inputs, hash checked'],
        ['GET /runs/{id}/export', 'read', 'CSV'],
        ['GET, POST /batches', 'read, run', 'n seeds, capped by plan'],
        ['GET, POST /sweeps', 'read, run', 'up to two axes of ten values'],
        ['GET /library, /engine/versions, /health', 'public', ''],
        ['GET, POST /keys, DELETE /keys/{id}', 'browser session', 'password step-up'],
      ] },
      { t: 'h', text: 'Differences from the design' },
      { t: 'p', text: 'Runs finish inside the request, so there is no queued state, no job polling and no event stream: a run answers 201 with its summary. The design document describes a separate worker; this build runs the engine in the web process.' },
      { t: 'h', text: 'Errors and limits' },
      { t: 'p', text: 'Errors are application/problem+json with a title such as QUOTA_EXCEEDED (402), UNPROCESSABLE (422), CONFLICT (409), RATE_LIMITED (429) or FORBIDDEN (403). A repeated run for the same inputs returns the earlier one and spends nothing. Run creation is limited to 30 a minute, and each plan has monthly run and batch-seed quotas and a daily request budget. Responses carry ratelimit-limit, ratelimit-remaining and ratelimit-reset.' },
    ],
  },
  {
    slug: 'simulation', title: 'What is simulated', summary: 'The boundaries, stated plainly.',
    blocks: [
      { t: 'ul', items: [
        'Markets: every market, event and probability is generated. There is no real venue and no real market data.',
        'Traders: informed, noise and momentum traders are simple statistical agents. They are not calibrated to any real market.',
        'Money: every balance is simulated cash. Nothing here is advice and nothing predicts a real result; it shows mechanics only.',
        'Billing: plans, cards and invoices are records in this app. No card number is stored, only a brand and the last four digits.',
        'Email: messages go to a dev mailbox page. Nothing is sent.',
        'Sign in with Google or GitHub: a simulated provider screen, not the real ones.',
        'Not modelled: queue position beyond price-time priority, latency, venue margining, funding costs and regulation.',
      ] },
    ],
  },
]

export const docBySlug = (slug: string): DocPage | undefined => DOCS.find((d) => d.slug === slug)
