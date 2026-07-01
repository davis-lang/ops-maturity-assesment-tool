import type { Env, Scores } from './types';
import { LAYERS, TIER_LABELS } from './scoring';

interface NarrativeInput {
  prospect: { linkedin_name: string; company: string; role: string };
  framing: { vertical: string; team_size: string; driver: string };
  scores: Scores;
  recommendations: Array<{ title: string; rationale: string; tools: string[]; layer: string }>;
}

export async function generateProspectNarrative(
  env: Env,
  input: NarrativeInput
): Promise<string | null> {
  try {
    const layerSummary = LAYERS.map(l => {
      const s = input.scores.perLayer[l.id];
      return `- ${l.name} (${l.code}): Tier ${s.tier} (avg ${s.avg.toFixed(1)}/5)`;
    }).join('\n');

    const weakest = LAYERS.find(l => l.id === input.scores.weakestLayer);
    const recSummary = input.recommendations.map(r =>
      `- [${r.layer}] ${r.title}: ${r.rationale}`
    ).join('\n');

    const systemPrompt = `You are writing a prospect-facing assessment narrative for Opsfinitive, an operations consulting firm. Your voice is honest, direct, and not salesy — match the tone "we don't arrive with a template."

Rules:
- Three sections: "Where you are" (1 paragraph), "The gap that matters most" (2 paragraphs about their weakest layer), "Tools to consider" (brief framing for the recommendation list that follows).
- Max ~400 words total.
- NEVER invent scores, tiers, or recommendations. Use ONLY what's provided below. Write around the data, not over it.
- Never claim certainty beyond what their answers support.
- If their score in any layer is 4 or 5, acknowledge they're already strong there and don't pad with recommendations they don't need.
- CRITICAL: You MUST identify and articulate at least one explicit cross-layer causal link. Examples:
  * "Your AI/agentic ambitions are bottlenecked by tier-2 observability — autonomous remediation can't be safe without telemetry the agents can read."
  * "Your DevSecOps maturity is undermined by tier-2 ITSM — your engineers ship safely but service operations can't keep up."
- Output clean Markdown with ## headings for each section.
- Do NOT include a title/header — the page already has one.`;

    const userPrompt = `Prospect: ${input.prospect.linkedin_name} at ${input.prospect.company} (${input.prospect.role})
Vertical: ${input.framing.vertical}
Team size: ${input.framing.team_size}
Driver: ${input.framing.driver}

Overall: Tier ${input.scores.overallTier} (${TIER_LABELS[input.scores.overallTier]}) — avg ${input.scores.overallAvg.toFixed(2)}/5

Per-layer scores:
${layerSummary}

Weakest layer: ${weakest ? weakest.name : 'N/A'}

Recommendations to reference:
${recSummary}`;

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514',
        max_tokens: 800,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });

    if (!response.ok) {
      console.error('Anthropic API error:', response.status, await response.text());
      return null;
    }

    const data = await response.json() as any;

    // Log token usage
    if (data.usage) {
      console.log(`[LLM] narrative tokens: input=${data.usage.input_tokens} output=${data.usage.output_tokens}`);
    }

    return data.content?.[0]?.text || null;
  } catch (err) {
    console.error('Failed to generate narrative:', err);
    return null;
  }
}

export async function generateAdminIntel(
  env: Env,
  input: NarrativeInput
): Promise<string | null> {
  try {
    const layerSummary = LAYERS.map(l => {
      const s = input.scores.perLayer[l.id];
      return `- ${l.name}: Tier ${s.tier} (avg ${s.avg.toFixed(1)})`;
    }).join('\n');

    const weakest = LAYERS.find(l => l.id === input.scores.weakestLayer);

    const systemPrompt = `You are writing an admin-only intel brief for Davis Kuriakose, founder of Opsfinitive. Audience is Davis only. Be direct, no fluff.

Output four sections in Markdown:

## Characterization
One-line prospect characterization (e.g. "Mid-stage telecom ops director at 200-engineer carrier; strong in network ops, weak in observability and agentic readiness; primary driver is alarm-fatigue from a recent outage").

## Tee-up angles
2–3 tee-up lines for the follow-up DM, in Davis's voice. These should be conversational openers, not sales pitches.

## Questions to ask next
3 questions worth asking in the next conversation, ranked by what would most reveal whether Opsfinitive is the right answer (or honestly not). Number them.

## Qualification
Red flags or qualification concerns — e.g. "Team size of 30 is below typical fit." If no concerns, say so briefly.

Also add a final section:

## Suggested DM
A ready-to-paste follow-up LinkedIn DM (2-3 sentences, conversational, references their specific gap, no pitch).`;

    const userPrompt = `Prospect: ${input.prospect.linkedin_name}
Company: ${input.prospect.company}
Role: ${input.prospect.role}
Vertical: ${input.framing.vertical}
Team size: ${input.framing.team_size}
Driver: ${input.framing.driver}

Overall: Tier ${input.scores.overallTier} — avg ${input.scores.overallAvg.toFixed(2)}/5

Per-layer:
${layerSummary}

Weakest layer: ${weakest ? weakest.name : 'N/A'}`;

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514',
        max_tokens: 1000,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });

    if (!response.ok) {
      console.error('Anthropic API error:', response.status, await response.text());
      return null;
    }

    const data = await response.json() as any;

    if (data.usage) {
      console.log(`[LLM] intel tokens: input=${data.usage.input_tokens} output=${data.usage.output_tokens}`);
    }

    return data.content?.[0]?.text || null;
  } catch (err) {
    console.error('Failed to generate intel:', err);
    return null;
  }
}
