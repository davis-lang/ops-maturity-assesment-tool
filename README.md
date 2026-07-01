# Opsfinitive Assessment Kiosk

A web-based diagnostic tool that assesses an operations team's maturity across six operating layers (ITSM, Network/Infra, DevSecOps, App Delivery, AI/Agentic, ML/Observability), generates a personalized written assessment for the prospect, and produces a private intel packet for follow-up conversations.

## Architecture

- **Runtime:** Cloudflare Workers
- **Framework:** Hono (TypeScript)
- **Database:** Cloudflare D1 (SQLite-at-the-edge)
- **Frontend:** Server-rendered HTML (no SPA framework)
- **LLM:** Anthropic Claude API for narrative generation
- **Auth:** Cloudflare Access on admin routes

## Project Structure

```
src/
  index.ts        Entry point and routing
  public.ts       Prospect-facing routes (/assess, /assess/q/:id, /assess/results)
  admin.ts        Admin routes (/admin, /admin/prospect/new, /admin/prospect/:id)
  layout.ts       Shared HTML layout, CSS, radar chart SVG
  scoring.ts      Deterministic scoring engine
  db.ts           D1 database queries
  llm.ts          Anthropic API integration (narrative + intel generation)
  types.ts        TypeScript interfaces

content/
  questions.json        Assessment questions (3 framing + 12 layer questions)
  scoring.json          Tier thresholds and layer weights
  recommendations.json  Per-layer/tier recommendation matrix

migrations/
  0001_init.sql   D1 schema (prospects, assessment_responses, events)

public/
  assets/         Static assets (logo)
```

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) >= 18
- [Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/) (installed via devDependencies)
- A Cloudflare account
- An Anthropic API key

### Local Development

1. **Install dependencies:**

   ```bash
   npm install
   ```

2. **Set up environment variables:**

   ```bash
   cp .dev.vars.example .dev.vars
   ```

   Edit `.dev.vars` and add your Anthropic API key:

   ```
   ANTHROPIC_API_KEY=sk-ant-your-key-here
   ```

3. **Run the D1 migration locally:**

   ```bash
   npm run db:migrate:local
   ```

4. **Seed a test prospect (optional):**

   ```bash
   npx wrangler d1 execute assessment-db --local --command \
     "INSERT INTO prospects (id, ref_token, linkedin_name, company, role, created_at, invited_at) \
      VALUES ('test-001', 'test-abc123', 'John Doe', 'Acme Corp', 'VP Engineering', datetime('now'), datetime('now'));"
   ```

5. **Start the dev server:**

   ```bash
   npm run dev
   ```

6. **Open in browser:**

   - Assessment: `http://localhost:8787/assess?ref=test-abc123`
   - Admin panel: `http://localhost:8787/admin`

### Deployment

1. **Create a D1 database:**

   ```bash
   npx wrangler d1 create assessment-db
   ```

2. **Update `wrangler.toml`** with the `database_id` returned by the command above.

3. **Set your Anthropic API key as a secret:**

   ```bash
   npx wrangler secret put ANTHROPIC_API_KEY
   ```

4. **Run the migration on the remote database:**

   ```bash
   npm run db:migrate:remote
   ```

5. **Deploy:**

   ```bash
   npm run deploy
   ```

6. **Set up Cloudflare Access** on `/admin/*` routes to restrict access to authorized users only.

## How It Works

### Prospect Flow

1. Admin creates a prospect in `/admin/prospect/new` and gets a unique assessment link.
2. Prospect opens the link, enters their first name, and answers 15 multiple-choice questions.
3. Scores are computed deterministically per layer. Claude generates a personalized narrative with cross-layer insights.
4. Prospect sees their results: overall tier, weakest layer, and tool recommendations.

### Admin Flow

1. `/admin` shows all prospects with status, progress, tier, and weakest layer.
2. Clicking a completed prospect shows their full detail: scores, radar chart, narrative, and a private intel brief with suggested follow-up DM.
3. Intel can be re-generated on demand.

### Scoring

- Each layer has 2 scored questions (1-5 scale).
- Layer score = average of question scores.
- Tier is bucketed from the average: Tier 1 (< 2.0) through Tier 5 (>= 4.25).
- Overall score = weighted average across layers (AI/Agentic weighted 1.5x).

### LLM Integration

Two Claude API calls per completion:

- **Prospect narrative** — 3-section assessment with a mandatory cross-layer causal insight.
- **Admin intel** — characterization, tee-up angles, questions to ask, qualification flags, and a suggested follow-up DM.

Falls back to deterministic-only output if the API is unavailable.

## Contributing

### Setup

1. Fork the repo and clone your fork.
2. Follow the [Local Development](#local-development) steps above.
3. Create a feature branch from `main`.

### Code Conventions

- **TypeScript** with strict mode enabled.
- **No SPA framework** — all HTML is server-rendered via Hono's `html` tagged template literals.
- **Inline styles** matching the design system (Space Grotesk headings, IBM Plex Sans body, IBM Plex Mono labels).
- **No client-side JS** except where progressive enhancement is needed (e.g. copy-to-clipboard buttons).

### Content Changes

Questions, scoring rules, and recommendations live in `content/*.json` and can be updated independently of code. When modifying content:

- Keep the total question count around 15 (3 framing + 2 per layer) for a ~4 minute completion time.
- Maintain the honesty principle: at least 60% of recommendations should be non-Opsfinitive.
- Test scoring changes against sample answer sets to verify tier boundaries behave as expected.

### Pull Requests

- Keep PRs focused — one feature or fix per PR.
- Include a brief description of what changed and why.
- If modifying content JSON, describe the impact on scoring or recommendations.
- Run `npx tsc --noEmit` before submitting to catch type errors.

### Key Files to Know

| File | What it does | When to edit |
|---|---|---|
| `content/questions.json` | Assessment questions and options | Adding/changing questions |
| `content/recommendations.json` | Per-tier tool recommendations | Updating advice or adding tools |
| `content/scoring.json` | Tier thresholds and layer weights | Adjusting scoring sensitivity |
| `src/public.ts` | All prospect-facing routes and HTML | Changing the assessment UX |
| `src/admin.ts` | All admin routes and HTML | Changing the admin panel |
| `src/llm.ts` | Claude API prompts | Tuning narrative quality |
| `src/layout.ts` | Shared CSS and components | Design system changes |

## License

Proprietary. All rights reserved.
