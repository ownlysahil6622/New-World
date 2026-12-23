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
npm run dev        # http://localhost:3000  (no key needed: agent runs in rules mode)
npm test           # unit tests (order service + agent)
npm run typecheck  # packages and apps/web
npm run build      # production build of the web app
npm run eval       # 50-request agent eval, rules mode, free (add -- --service real for the real seed)
```

End-to-end test (needs the dev server running, fast tracking):

```
AGENT_MODE=rules TRACKING_SPEED=300 npm run dev   # terminal 1
npm run test:e2e                                  # terminal 2
```

Optional: copy `.env.example` to `apps/web/.env.local` and set `ANTHROPIC_API_KEY`
to use Claude. Stack and API contract: `docs/decisions/0002-prototype-stack-and-contract.md`.
