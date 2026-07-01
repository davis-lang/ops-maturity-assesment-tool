import { Hono } from 'hono';
import { html, raw } from 'hono/html';
import type { Env } from './types';
import { baseLayout, logoHeader, radarChart } from './layout';
import { buildQuestionList, computeScores, LAYERS, TIER_LABELS, LAYER_COLORS } from './scoring';
import { getProspectByRef, getOrCreateResponse, saveAnswer, completeAssessment, logEvent, getResponseForProspect, updateNarratives } from './db';
import { generateProspectNarrative, generateAdminIntel } from './llm';
import recommendations from '../content/recommendations.json';

type HonoEnv = { Bindings: Env };

const app = new Hono<HonoEnv>();

// GET /assess?ref=:token — Landing page
app.get('/assess', async (c) => {
  const ref = c.req.query('ref');
  if (!ref) return c.text('This assessment requires a personalized link.', 403);

  const prospect = await getProspectByRef(c.env.DB, ref);
  if (!prospect) return c.text('Not found', 404);

  await logEvent(c.env.DB, prospect.id, 'landed');

  const questionList = buildQuestionList();

  const layerChips = LAYERS.map(l => html`
    <div style="display: flex; align-items: center; gap: 7px;">
      <span class="tag tag-gold">${l.code}</span>
      <span style="font-size: 12.5px; color: #888f99;">${l.name}</span>
    </div>
  `);

  const content = html`
    <div style="min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 40px 24px; background: radial-gradient(120% 80% at 50% -10%, #f7f9ff 0%, #eef0f4 55%, #e7e9ee 100%);">
      <div style="width: 100%; max-width: 560px;" class="k-fade">
        <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 44px;">
          ${logoHeader('light', 'ASSESSMENT')}
        </div>

        <h1 class="font-space" style="font-weight: 600; font-size: clamp(30px, 6vw, 46px); line-height: 1.08; letter-spacing: -.025em; margin: 0 0 22px;">
          Here's an honest read on where your operations actually stand.
        </h1>
        <p style="font-size: clamp(16px, 2.2vw, 18px); line-height: 1.6; color: #565d68; margin: 0 0 14px; max-width: 48ch;">
          Six layers, fifteen questions, about four minutes. No email gate, no funnel. You'll get a real assessment back — including the gap that matters most and a few tools worth considering, most of which aren't ours.
        </p>
        <p style="font-size: 15px; line-height: 1.6; color: #888f99; margin: 0 0 36px;">
          If it's useful, reply to my DM. If it's not, you've lost four minutes. Fair trade.
        </p>

        <form method="POST" action="/assess/start?ref=${ref}" style="margin: 0 0 16px;">
          <label style="display: flex; flex-direction: column; gap: 8px; margin-bottom: 20px;">
            <span class="font-mono" style="font-size: 12px; color: #565d68; letter-spacing: .03em;">Your first name</span>
            <input name="first_name" class="k-input" placeholder="e.g. John" required autofocus
              style="font-size: 17px; padding: 14px 16px; border-radius: 12px;" />
          </label>
          <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 16px;">
            <button type="submit" class="btn-primary">
              Begin assessment
              <span class="font-mono" style="font-size: 13px; opacity: .6;">→</span>
            </button>
            <div class="font-mono" style="font-size: 12px; color: #9aa0aa;">${questionList.length} questions · ~4 min · no sign-up</div>
          </div>
        </form>

        <div style="margin-top: 48px; padding-top: 22px; border-top: 1px solid #e2e4ea; display: flex; flex-wrap: wrap; gap: 18px;">
          ${layerChips}
        </div>
      </div>
    </div>
  `;

  return c.html(baseLayout('Assessment', content));
});

// POST /assess/start?ref=:token — Save name and start
app.post('/assess/start', async (c) => {
  const ref = c.req.query('ref');
  if (!ref) return c.text('Missing ref token', 400);

  const prospect = await getProspectByRef(c.env.DB, ref);
  if (!prospect) return c.text('Not found', 404);

  const body = await c.req.parseBody();
  const firstName = (body['first_name'] as string || '').trim();

  if (firstName) {
    await c.env.DB.prepare('UPDATE prospects SET linkedin_name = ? WHERE id = ?')
      .bind(firstName, prospect.id).run();
  }

  const questionList = buildQuestionList();
  return c.redirect(`/assess/q/${questionList[0].id}?ref=${ref}`);
});

// GET /assess/q/:questionId?ref=:token — Question screen
app.get('/assess/q/:questionId', async (c) => {
  const ref = c.req.query('ref');
  const questionId = c.req.param('questionId');
  if (!ref) return c.text('Missing ref token', 400);

  const prospect = await getProspectByRef(c.env.DB, ref);
  if (!prospect) return c.text('Not found', 404);

  const response = await getOrCreateResponse(c.env.DB, prospect.id);
  const questionList = buildQuestionList();
  const qIndex = questionList.findIndex(q => q.id === questionId);
  if (qIndex === -1) return c.text('Question not found', 404);

  const q = questionList[qIndex];
  const answers = JSON.parse(response.answers_json || '{}');
  const selectedAnswer = answers[q.id];

  const layer = q.layer ? LAYERS.find(l => l.id === q.layer) : null;
  const layerTag = layer ? layer.code : 'INTRO';
  const layerName = layer ? layer.name : 'Getting oriented';
  const layerColor = layer ? LAYER_COLORS[q.layer!] || '#0c0e12' : '#0c0e12';
  const progressPct = Math.round((qIndex / questionList.length) * 100);

  const prevUrl = qIndex > 0 ? `/assess/q/${questionList[qIndex - 1].id}?ref=${ref}` : `/assess?ref=${ref}`;
  const hint = q.layer ? 'Select the closest match' : 'No wrong answers here';
  const keys = ['A', 'B', 'C', 'D', 'E', 'F'];

  const options = q.options.map((opt, i) => {
    const selected = selectedAnswer === opt.id;
    return html`
      <form method="POST" action="/assess/answer?ref=${ref}" style="margin: 0;">
        <input type="hidden" name="question_id" value="${q.id}" />
        <input type="hidden" name="answer_id" value="${opt.id}" />
        <input type="hidden" name="q_index" value="${String(qIndex)}" />
        <button type="submit" class="opt-btn ${selected ? 'selected' : ''}">
          <span class="opt-dot"></span>
          <span style="flex: 1; text-align: left; font-size: 15.5px; line-height: 1.4; color: #1a1d24;">${opt.label}</span>
          <span class="font-mono" style="font-size: 11px; color: #c2c7d0;">${keys[i]}</span>
        </button>
      </form>
    `;
  });

  const content = html`
    <div style="min-height: 100vh; display: flex; flex-direction: column; background: #f5f6f8;">
      <!-- progress bar -->
      <div style="position: sticky; top: 0; z-index: 5; background: #ffffffee; backdrop-filter: blur(8px); border-bottom: 1px solid #e7e9ee;">
        <div style="max-width: 680px; margin: 0 auto; padding: 16px 24px; display: flex; align-items: center; gap: 16px;">
          <div style="flex-shrink: 0;">
            <img src="/assets/opsfinitive-logo.png" alt="opsfinitive" style="height: 18px; width: auto; display: block;" />
          </div>
          <div class="progress-track" style="flex: 1;">
            <div class="progress-fill" style="width: ${progressPct}%;"></div>
          </div>
          <span class="font-mono" style="font-size: 12px; color: #888f99; flex-shrink: 0;">${qIndex + 1} / ${questionList.length}</span>
        </div>
      </div>

      <div style="flex: 1; display: flex; align-items: flex-start; justify-content: center; padding: clamp(28px, 6vh, 72px) 24px 48px;">
        <div style="width: 100%; max-width: 600px;" class="k-fade-fast">
          <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 18px;">
            <span class="tag" style="color: #fff; background: ${layerColor};">${layerTag}</span>
            <span class="font-mono" style="font-size: 12px; color: #9aa0aa;">${layerName}</span>
          </div>
          <h2 class="font-space" style="font-weight: 600; font-size: clamp(22px, 4vw, 30px); line-height: 1.2; letter-spacing: -.02em; margin: 0 0 28px;">${q.prompt}</h2>

          <div style="display: flex; flex-direction: column; gap: 10px;">
            ${options}
          </div>

          <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 30px;">
            <a href="${prevUrl}" class="font-mono" style="font-size: 13px; color: #888f99; text-decoration: none;">← Back</a>
            <span class="font-mono" style="font-size: 11px; color: #b6bcc6;">${hint}</span>
          </div>
        </div>
      </div>
    </div>
  `;

  return c.html(baseLayout(`Question ${qIndex + 1}`, content));
});

// POST /assess/answer?ref=:token — Save answer and redirect
app.post('/assess/answer', async (c) => {
  const ref = c.req.query('ref');
  if (!ref) return c.text('Missing ref token', 400);

  const prospect = await getProspectByRef(c.env.DB, ref);
  if (!prospect) return c.text('Not found', 404);

  const response = await getOrCreateResponse(c.env.DB, prospect.id);
  const body = await c.req.parseBody();
  const questionId = body['question_id'] as string;
  const answerId = body['answer_id'] as string;
  const qIndex = parseInt(body['q_index'] as string, 10);

  if (!questionId || !answerId) return c.text('Bad request', 400);

  const answers = await saveAnswer(c.env.DB, response.id, questionId, answerId);
  await logEvent(c.env.DB, prospect.id, 'answered', questionId, answerId);

  const questionList = buildQuestionList();
  const isLast = qIndex >= questionList.length - 1;

  if (isLast) {
    // Compute scores
    const scores = computeScores(answers);
    const vertical = answers['vertical'] || 'other';

    // Get recommendations
    const recs = getRecommendationsForScores(scores, vertical);

    // Generate narratives (non-blocking for speed, but we wait for results page)
    const narrativeInput = {
      prospect: { linkedin_name: prospect.linkedin_name, company: prospect.company, role: prospect.role },
      framing: { vertical: answers['vertical'] || '', team_size: answers['team_size'] || '', driver: answers['driver'] || '' },
      scores,
      recommendations: recs,
    };

    const [narrative, intel] = await Promise.all([
      generateProspectNarrative(c.env, narrativeInput),
      generateAdminIntel(c.env, narrativeInput),
    ]);

    await completeAssessment(c.env.DB, response.id, JSON.stringify(scores), narrative, intel, 0);
    await logEvent(c.env.DB, prospect.id, 'completed');

    return c.redirect(`/assess/results?ref=${ref}`);
  }

  const nextQ = questionList[qIndex + 1];
  return c.redirect(`/assess/q/${nextQ.id}?ref=${ref}`);
});

// GET /assess/results?ref=:token — Results page
app.get('/assess/results', async (c) => {
  const ref = c.req.query('ref');
  if (!ref) return c.text('Missing ref token', 400);

  const prospect = await getProspectByRef(c.env.DB, ref);
  if (!prospect) return c.text('Not found', 404);

  const response = await getResponseForProspect(c.env.DB, prospect.id);
  if (!response) return c.redirect(`/assess?ref=${ref}`);

  const answers = JSON.parse(response.answers_json || '{}');
  let scores;
  if (response.scores_json) {
    scores = JSON.parse(response.scores_json);
  } else {
    scores = computeScores(answers);
  }

  const vertical = answers['vertical'] || 'other';
  const recs = getRecommendationsForScores(scores, vertical);
  const weakest = LAYERS.find(l => l.id === scores.weakestLayer);

  // Parse narrative sections
  const narrative = response.narrative_md || '';
  const narrativeSections = parseNarrativeSections(narrative);

  const recCards = recs.slice(0, 5).map(r => {
    const isOps = r.is_opsfinitive_relevant;
    const toolTags = r.tools.map(t => html`
      <span class="font-mono" style="font-size: 11px; color: #565d68; background: #f1f3f6; border: 1px solid #e7e9ee; border-radius: 5px; padding: 3px 8px;">${t}</span>
    `);
    return html`
      <div class="card ${isOps ? 'card-ops' : ''}" style="padding: 20px;">
        <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; margin-bottom: 10px;">
          <h3 class="font-space" style="font-weight: 600; font-size: 17px; line-height: 1.25; margin: 0; letter-spacing: -.01em;">${r.title}</h3>
          <span class="font-mono" style="font-size: 9.5px; font-weight: 500; letter-spacing: .06em; color: ${isOps ? '#8A6300' : '#aab0ba'}; background: ${isOps ? '#FEF6D6' : '#f4f5f8'}; border-radius: 4px; padding: 3px 7px; flex-shrink: 0; white-space: nowrap;">
            ${isOps ? 'OPSFINITIVE' : 'NEUTRAL'}
          </span>
        </div>
        <p style="font-size: 14px; line-height: 1.55; color: #565d68; margin: 0 0 14px;">${r.rationale}</p>
        <div style="display: flex; flex-wrap: wrap; gap: 6px;">
          ${toolTags}
        </div>
      </div>
    `;
  });

  const content = html`
    <div class="k-scroll" style="min-height: 100vh; background: #f5f6f8;">
      <div style="background: #0c0e12; color: #fff; padding: 14px 0;">
        <div style="max-width: 880px; margin: 0 auto; padding: 0 24px; display: flex; align-items: center; gap: 12px;">
          ${logoHeader('dark', 'YOUR ASSESSMENT')}
        </div>
      </div>

      <div style="max-width: 880px; margin: 0 auto; padding: clamp(32px, 5vw, 56px) 24px 80px;" class="k-fade">
        <!-- hero: overall + radar -->
        <div style="display: flex; flex-wrap: wrap; gap: 40px; align-items: center; justify-content: space-between; margin-bottom: 8px;">
          <div style="flex: 1; min-width: 280px;">
            <div class="font-mono" style="font-size: 12px; color: #8A6300; letter-spacing: .04em; margin-bottom: 14px;">// WHERE YOU ARE</div>
            <div style="display: flex; align-items: baseline; gap: 14px; margin-bottom: 16px;">
              <span class="font-space" style="font-weight: 700; font-size: clamp(48px, 9vw, 72px); line-height: .9; letter-spacing: -.03em;">Tier ${scores.overallTier}</span>
              <span class="font-space" style="font-weight: 600; font-size: clamp(20px, 3.5vw, 26px); color: #C99700; letter-spacing: -.01em;">${TIER_LABELS[scores.overallTier]}</span>
            </div>
            <p style="font-size: clamp(15px, 2vw, 17px); line-height: 1.6; color: #565d68; margin: 0; max-width: 44ch;">
              ${narrativeSections.where || `Your overall operational maturity places you at Tier ${scores.overallTier} — ${TIER_LABELS[scores.overallTier]}.`}
            </p>
          </div>
          <div style="flex-shrink: 0; background: #fff; border: 1px solid #e7e9ee; border-radius: 18px; padding: 24px 20px 18px; box-shadow: 0 2px 16px rgba(12,14,18,.05);">
            ${radarChart(scores.perLayer, 260)}
          </div>
        </div>

        <!-- the gap -->
        <div style="margin-top: 44px; background: #fff; border: 1px solid #e7e9ee; border-left: 4px solid #e8590c; border-radius: 14px; padding: clamp(24px, 4vw, 36px); box-shadow: 0 2px 16px rgba(12,14,18,.04);">
          <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 18px; flex-wrap: wrap;">
            <span class="font-mono" style="font-size: 12px; color: #e8590c; letter-spacing: .04em;">// THE GAP THAT MATTERS MOST</span>
            <span class="font-space" style="font-weight: 600; font-size: 18px;">${weakest ? weakest.name : 'N/A'}</span>
          </div>
          ${narrativeSections.gap.length > 0
            ? narrativeSections.gap.map(p => html`<p style="font-size: 16px; line-height: 1.65; color: #2a2e36; margin: 0 0 14px;">${raw(p)}</p>`)
            : html`<p style="font-size: 16px; line-height: 1.65; color: #2a2e36; margin: 0 0 14px;">Your weakest layer is ${weakest?.name || 'unknown'} at Tier ${weakest ? scores.perLayer[weakest.id].tier : '?'}. This is where focused improvement will have the highest leverage on your overall maturity.</p>`
          }
        </div>

        <!-- recommendations -->
        <div style="margin-top: 44px;">
          <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; margin-bottom: 20px;">
            <div class="font-mono" style="font-size: 12px; color: #8A6300; letter-spacing: .04em;">// TOOLS TO CONSIDER</div>
            <span class="font-mono" style="font-size: 11px; color: #9aa0aa;">most of these aren't ours — on purpose</span>
          </div>
          <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr)); gap: 14px;">
            ${recCards}
          </div>
        </div>

        <p style="margin-top: 40px; font-family: 'IBM Plex Mono'; font-size: 12px; color: #b6bcc6; text-align: center; line-height: 1.6;">
          No "book a call" button. If this was useful, just reply to the DM.<br>— Davis
        </p>
      </div>
    </div>
  `;

  return c.html(baseLayout('Results', content));
});

function getRecommendationsForScores(scores: any, vertical: string) {
  const recsData = recommendations as any;
  const results: Array<{ title: string; rationale: string; tools: string[]; is_opsfinitive_relevant: boolean; layer: string }> = [];

  for (const layer of LAYERS) {
    const ls = scores.perLayer[layer.id];
    if (!ls || ls.answered === 0) continue;

    const layerRecs = recsData[layer.id];
    if (!layerRecs) continue;

    const tierRecs = layerRecs[String(ls.tier)];
    if (!tierRecs) continue;

    const recs = tierRecs[vertical] || tierRecs['any'] || [];
    for (const r of recs) {
      results.push({ ...r, layer: layer.id });
    }
  }
  return results;
}

function parseNarrativeSections(md: string): { where: string; gap: string[]; tools: string } {
  if (!md) return { where: '', gap: [], tools: '' };

  const sections = md.split(/##\s+/);
  let where = '';
  let gap: string[] = [];
  let tools = '';

  for (const section of sections) {
    const lower = section.toLowerCase();
    if (lower.startsWith('where you are')) {
      where = section.replace(/^where you are\s*/i, '').trim();
    } else if (lower.startsWith('the gap')) {
      const paragraphs = section.replace(/^the gap[^\n]*\n*/i, '').trim().split(/\n\n+/);
      gap = paragraphs.filter(p => p.trim());
    } else if (lower.startsWith('tools')) {
      tools = section.replace(/^tools[^\n]*\n*/i, '').trim();
    }
  }

  return { where, gap, tools };
}

export default app;
