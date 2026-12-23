# New World

The 2030 customer food app. Built by a small team of AI agents led by **Steve**.

- `CLAUDE.md` — Steve's brief and how the team works
- `.claude/agents/` — the team: product, design, engineering, AI, research, food adviser
- `docs/` — vision, decisions, research, design, roadmap
- `apps/`, `services/`, `ai/` — code

Open this folder in Claude Code and talk to Steve.

## Run the prototype

Needs Node 22+.

```
npm install
npm run dev        # http://localhost:3000  (no key needed: the agent runs in rules mode)
npm test           # unit tests (order service + agent)
npm run typecheck  # packages and apps/web
npm run build      # production build of the web app
npm run eval       # 55 tuning requests, rules mode, free (add -- --service real for the real seed)
npm run eval -- --set holdout   # Julie's holdout (25 cases), rules mode, free. Measure only, never tune on it.
```

End-to-end test (needs a dev server in rules mode with fast tracking; any free port):

```
NEXT_DIST_DIR=.next/e2e AGENT_MODE=rules TRACKING_SPEED=300 npm run dev -w @newworld/web -- -p 3100   # terminal 1
BASE_URL=http://localhost:3100 npm run test:e2e              # terminal 2
```

### Turn on Claude (Sahil, your own key)

1. `cp .env.example apps/web/.env.local` (this file is git-ignored; never commit it).
2. Open `apps/web/.env.local` and paste your key after `ANTHROPIC_API_KEY=`. Leave `AGENT_MODE=` empty.
3. Restart `npm run dev`. `GET /api/health` now says `"agentMode": "llm"`; each turn logs its cost in ₹ to the terminal.
   To switch Claude off again without removing the key, set `AGENT_MODE=rules`.

Measure what Claude really costs (paid, about ₹2 for the 25 holdout cases; reads the key from `apps/web/.env.local`):

```
npm run eval:live
```

It prints pass rate, safety violations (must be 0), latency and `costPerOrderInr` from the real token counts.

Stack and API contract: `docs/decisions/0002-prototype-stack-and-contract.md`.
