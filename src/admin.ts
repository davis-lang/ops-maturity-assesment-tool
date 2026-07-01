import { Hono } from 'hono';
import { html, raw } from 'hono/html';
import type { Env, Prospect, AssessmentResponse } from './types';
import { baseLayout, logoHeader, radarChart } from './layout';
import { buildQuestionList, computeScores, LAYERS, TIER_LABELS, LAYER_COLORS } from './scoring';
import { listProspects, createProspect, getProspectById, getResponseForProspect, updateNarratives } from './db';
import { generateAdminIntel, generateProspectNarrative } from './llm';
import recommendations from '../content/recommendations.json';

type HonoEnv = { Bindings: Env };

const app = new Hono<HonoEnv>();

function adminShell(activeTab: string, content: any) {
  const navItems = [
    { key: 'prospects', tag: '01', label: 'Prospects', href: '/admin', badge: '' },
    { key: 'new', tag: '02', label: 'Add prospect', href: '/admin/prospect/new', badge: '' },
    { key: 'insights', tag: '03', label: 'Insights', href: '#', badge: 'v1.1' },
  ];

  const navHtml = navItems.map(item => {
    const active = item.key === activeTab;
    const disabled = item.key === 'insights';
    return html`
      <a href="${disabled ? '#' : item.href}"
         class="admin-nav-btn"
         style="color: ${disabled ? '#4b5563' : (active ? '#fff' : '#9aa0aa')}; background: ${active ? '#1b1f28' : 'transparent'}; cursor: ${disabled ? 'default' : 'pointer'};">
        <span class="font-mono" style="font-size: 11px; opacity: .55;">${item.tag}</span>
        <span>${item.label}</span>
        ${item.badge ? html`<span class="font-mono" style="font-size: 9px; color: #6b7280; background: #15181f; border-radius: 4px; padding: 2px 5px; margin-left: auto;">${item.badge}</span>` : ''}
      </a>
    `;
  });

  return baseLayout('Admin', html`
    <div class="admin-wrap">
      <!-- dark control rail -->
      <div class="admin-rail">
        <div style="display: flex; flex-direction: column; gap: 5px; margin-bottom: 28px; flex-shrink: 0;">
          <img src="/assets/opsfinitive-logo.png" alt="opsfinitive" style="height: 18px; width: auto; display: block; filter: invert(1) brightness(2);" />
          <span class="font-mono" style="font-size: 10px; color: #6b7280; letter-spacing: .12em;">INTEL CONSOLE</span>
        </div>
        <div class="admin-nav" style="display: flex; flex-direction: column; gap: 4px; margin-bottom: auto;">
          ${navHtml}
        </div>
        <div class="admin-foot" style="display: flex; align-items: center; gap: 10px; padding-top: 16px; border-top: 1px solid #1c1f27;">
          <div style="width: 28px; height: 28px; border-radius: 50%; background: #FBC408; display: flex; align-items: center; justify-content: center; font-family: 'Space Grotesk'; font-weight: 600; font-size: 12px; color: #0c0e12;">D</div>
          <div style="line-height: 1.3;">
            <div style="font-size: 12.5px; color: #e5e7eb;">Davis Kuriakose</div>
            <div class="font-mono" style="font-size: 10px; color: #6b7280;">via Cloudflare Access</div>
          </div>
        </div>
      </div>

      <!-- content -->
      <div class="admin-content k-scroll">
        ${content}
      </div>
    </div>
  `);
}

// GET /admin — Prospect list
app.get('/', async (c) => {
  const prospects = await listProspects(c.env.DB);

  // Get responses for all prospects
  const prospectData = await Promise.all(prospects.map(async (p) => {
    const resp = await getResponseForProspect(c.env.DB, p.id);
    let status = 'invited';
    let pct = 0;
    let tier = 0;
    let weakLabel = '—';
    let vertical = '';

    if (resp) {
      const answers = JSON.parse(resp.answers_json || '{}');
      const questionList = buildQuestionList();
      const answeredCount = Object.keys(answers).length;
      pct = Math.round((answeredCount / questionList.length) * 100);
      vertical = answers['vertical'] || '';

      if (resp.completed_at) {
        status = 'completed';
        pct = 100;
        if (resp.scores_json) {
          const scores = JSON.parse(resp.scores_json);
          tier = scores.overallTier;
          const weakLayer = LAYERS.find(l => l.id === scores.weakestLayer);
          weakLabel = weakLayer ? weakLayer.name : '—';
        }
      } else if (answeredCount > 0) {
        status = 'in_progress';
      }
    }

    return { ...p, status, pct, tier, weakLabel, vertical };
  }));

  const completedCount = prospectData.filter(p => p.status === 'completed').length;
  const inProgressCount = prospectData.filter(p => p.status === 'in_progress').length;

  const statusStyles: Record<string, string> = {
    completed: 'status-completed',
    in_progress: 'status-in-progress',
    invited: 'status-invited',
  };
  const statusLabels: Record<string, string> = {
    completed: 'Completed',
    in_progress: 'In progress',
    invited: 'Invited',
  };

  const rows = prospectData.map(p => {
    const pctColor = p.pct === 100 ? '#0e9f6e' : (p.pct > 0 ? '#E8920A' : '#e2e4ea');
    const isClickable = p.status === 'completed';
    const when = timeAgo(p.created_at);

    return html`
      <a href="${isClickable ? `/admin/prospect/${p.id}` : '#'}"
         class="prospect-row"
         data-clickable="${isClickable ? 'true' : 'false'}"
         style="cursor: ${isClickable ? 'pointer' : 'default'}; text-decoration: none;">
        <span style="flex: 1; min-width: 180px; display: flex; flex-direction: column; gap: 2px; text-align: left;">
          <span class="font-space" style="font-weight: 600; font-size: 14.5px; color: #0c0e12;">${p.linkedin_name}</span>
          <span style="font-size: 12.5px; color: #888f99;">${p.role} · ${p.company}</span>
        </span>
        <span style="width: 96px;"><span class="status ${statusStyles[p.status]}">${statusLabels[p.status]}</span></span>
        <span style="width: 92px; display: flex; align-items: center; gap: 8px;">
          <span class="progress-track" style="flex: 1;"><span class="progress-fill" style="width: ${p.pct}%; background: ${pctColor};"></span></span>
          <span class="font-mono" style="font-size: 10.5px; color: #9aa0aa; width: 26px;">${p.pct}%</span>
        </span>
        <span style="width: 70px;"><span class="font-space" style="font-weight: 600; font-size: 13px; color: ${p.tier ? '#0c0e12' : '#c2c7d0'};">${p.tier ? 'T' + p.tier : '—'}</span></span>
        <span style="width: 130px; font-size: 12.5px; color: #565d68; text-align: left;">${p.weakLabel}</span>
        <span style="width: 96px; text-align: right;" class="font-mono" style="font-size: 11px; color: #aab0ba;">${when}</span>
      </a>
    `;
  });

  const content = html`
    <div style="padding: clamp(24px, 4vw, 40px);" class="k-fade-fast">
      <div style="display: flex; align-items: flex-end; justify-content: space-between; flex-wrap: wrap; gap: 16px; margin-bottom: 28px;">
        <div>
          <h1 class="font-space" style="font-weight: 600; font-size: clamp(24px, 4vw, 32px); letter-spacing: -.02em; margin: 0 0 6px;">Prospects</h1>
          <p class="font-mono" style="font-size: 12px; color: #888f99; margin: 0;">${prospects.length} total · ${completedCount} completed · ${inProgressCount} in progress</p>
        </div>
        <a href="/admin/prospect/new" class="btn-primary" style="font-size: 14px; padding: 12px 20px; text-decoration: none;">
          <span style="font-size: 16px; line-height: 1;">+</span> New prospect
        </a>
      </div>

      <!-- table head -->
      <div style="display: flex; align-items: center; gap: 14px; padding: 0 16px 10px; border-bottom: 1px solid #e2e4ea;" class="font-mono" style="font-size: 10.5px; color: #aab0ba; letter-spacing: .05em;">
        <span style="flex: 1; min-width: 180px; font-family: 'IBM Plex Mono'; font-size: 10.5px; color: #aab0ba; letter-spacing: .05em;">PROSPECT</span>
        <span style="width: 96px; font-family: 'IBM Plex Mono'; font-size: 10.5px; color: #aab0ba; letter-spacing: .05em;">STATUS</span>
        <span style="width: 92px; font-family: 'IBM Plex Mono'; font-size: 10.5px; color: #aab0ba; letter-spacing: .05em;">PROGRESS</span>
        <span style="width: 70px; font-family: 'IBM Plex Mono'; font-size: 10.5px; color: #aab0ba; letter-spacing: .05em;">TIER</span>
        <span style="width: 130px; font-family: 'IBM Plex Mono'; font-size: 10.5px; color: #aab0ba; letter-spacing: .05em;">WEAKEST</span>
        <span style="width: 96px; text-align: right; font-family: 'IBM Plex Mono'; font-size: 10.5px; color: #aab0ba; letter-spacing: .05em;">UPDATED</span>
      </div>

      <!-- rows -->
      <div style="display: flex; flex-direction: column;">
        ${rows}
      </div>
    </div>
  `;

  return c.html(adminShell('prospects', content));
});

// GET /admin/prospect/new — Add prospect form
app.get('/prospect/new', async (c) => {
  const content = html`
    <div style="padding: clamp(24px, 4vw, 40px); max-width: 620px;" class="k-fade-fast">
      <a href="/admin" class="font-mono" style="font-size: 12px; color: #888f99; text-decoration: none; display: block; margin-bottom: 20px;">← All prospects</a>
      <h1 class="font-space" style="font-weight: 600; font-size: clamp(24px, 4vw, 30px); letter-spacing: -.02em; margin: 0 0 8px;">Add a prospect</h1>
      <p style="font-size: 14.5px; color: #888f99; margin: 0 0 28px; line-height: 1.5;">You enter what you know from LinkedIn. The prospect never sees or edits these fields — they only answer the assessment.</p>

      <form method="POST" action="/admin/prospect/new" class="card" style="padding: clamp(20px, 3vw, 30px);">
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr)); gap: 18px;">
          <label style="display: flex; flex-direction: column; gap: 7px;">
            <span class="font-mono" style="font-size: 11px; color: #565d68; letter-spacing: .03em;">LinkedIn name</span>
            <input name="linkedin_name" class="k-input" placeholder="e.g. Priya Nair" required />
          </label>
          <label style="display: flex; flex-direction: column; gap: 7px;">
            <span class="font-mono" style="font-size: 11px; color: #565d68; letter-spacing: .03em;">Company</span>
            <input name="company" class="k-input" placeholder="e.g. Voyager Satcom" required />
          </label>
          <label style="display: flex; flex-direction: column; gap: 7px;">
            <span class="font-mono" style="font-size: 11px; color: #565d68; letter-spacing: .03em;">Role (as you know it)</span>
            <input name="role" class="k-input" placeholder="e.g. VP Engineering" required />
          </label>
          <label style="display: flex; flex-direction: column; gap: 7px;">
            <span class="font-mono" style="font-size: 11px; color: #565d68; letter-spacing: .03em;">Profile URL</span>
            <input name="source_url" class="k-input" placeholder="linkedin.com/in/…" />
          </label>
        </div>

        <div style="margin-top: 24px; padding-top: 22px; border-top: 1px solid #eef0f3;">
          <button type="submit" class="btn-gold">Generate assessment link</button>
        </div>
      </form>
    </div>
  `;

  return c.html(adminShell('new', content));
});

// POST /admin/prospect/new — Create prospect
app.post('/prospect/new', async (c) => {
  const body = await c.req.parseBody();
  const prospect = await createProspect(c.env.DB, {
    linkedin_name: body['linkedin_name'] as string,
    company: body['company'] as string,
    role: body['role'] as string,
    source_url: (body['source_url'] as string) || undefined,
  });

  const baseUrl = new URL(c.req.url).origin;
  const assessUrl = `${baseUrl}/assess?ref=${prospect.ref_token}`;

  const content = html`
    <div style="padding: clamp(24px, 4vw, 40px); max-width: 620px;" class="k-fade-fast">
      <a href="/admin" class="font-mono" style="font-size: 12px; color: #888f99; text-decoration: none; display: block; margin-bottom: 20px;">← All prospects</a>
      <h1 class="font-space" style="font-weight: 600; font-size: clamp(24px, 4vw, 30px); letter-spacing: -.02em; margin: 0 0 8px;">Add a prospect</h1>
      <p style="font-size: 14.5px; color: #888f99; margin: 0 0 28px; line-height: 1.5;">You enter what you know from LinkedIn. The prospect never sees or edits these fields — they only answer the assessment.</p>

      <div class="card" style="padding: clamp(20px, 3vw, 30px);">
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr)); gap: 18px;">
          <label style="display: flex; flex-direction: column; gap: 7px;">
            <span class="font-mono" style="font-size: 11px; color: #565d68; letter-spacing: .03em;">LinkedIn name</span>
            <input class="k-input" value="${prospect.linkedin_name}" disabled />
          </label>
          <label style="display: flex; flex-direction: column; gap: 7px;">
            <span class="font-mono" style="font-size: 11px; color: #565d68; letter-spacing: .03em;">Company</span>
            <input class="k-input" value="${prospect.company}" disabled />
          </label>
          <label style="display: flex; flex-direction: column; gap: 7px;">
            <span class="font-mono" style="font-size: 11px; color: #565d68; letter-spacing: .03em;">Role (as you know it)</span>
            <input class="k-input" value="${prospect.role}" disabled />
          </label>
          <label style="display: flex; flex-direction: column; gap: 7px;">
            <span class="font-mono" style="font-size: 11px; color: #565d68; letter-spacing: .03em;">Profile URL</span>
            <input class="k-input" value="${prospect.source_url || ''}" disabled />
          </label>
        </div>

        <div style="margin-top: 24px; padding-top: 22px; border-top: 1px solid #eef0f3;" class="k-fade">
          <div class="font-mono" style="font-size: 11px; color: #0e9f6e; letter-spacing: .03em; margin-bottom: 10px;">✓ TOKEN GENERATED — PASTE INTO LINKEDIN DM</div>
          <div style="display: flex; flex-wrap: wrap; gap: 10px; align-items: center;">
            <code class="font-mono" style="flex: 1; min-width: 220px; font-size: 13px; color: #8A6300; background: #f1f3f6; border: 1px solid #e2e4ea; border-radius: 9px; padding: 12px 14px; overflow-x: auto; white-space: nowrap; display: block;" id="assess-url">${assessUrl}</code>
            <button onclick="navigator.clipboard.writeText(document.getElementById('assess-url').textContent);this.textContent='✓ Copied';setTimeout(()=>this.textContent='Copy link',1600);"
              class="font-space" style="font-weight: 600; font-size: 13px; color: #fff; background: #0c0e12; border: none; border-radius: 9px; padding: 11px 16px; cursor: pointer; white-space: nowrap;">
              Copy link
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

  return c.html(adminShell('new', content));
});

// GET /admin/prospect/:id — Prospect detail
app.get('/prospect/:id', async (c) => {
  const id = c.req.param('id');
  const prospect = await getProspectById(c.env.DB, id);
  if (!prospect) return c.text('Not found', 404);

  const response = await getResponseForProspect(c.env.DB, prospect.id);
  if (!response || !response.completed_at) {
    return c.redirect('/admin');
  }

  const answers = JSON.parse(response.answers_json || '{}');
  const scores = response.scores_json ? JSON.parse(response.scores_json) : computeScores(answers);
  const vertical = answers['vertical'] || '';

  // Parse intel markdown into sections
  const intelMd = response.intel_md || '';
  const intel = parseIntelSections(intelMd);

  const questionList = buildQuestionList();
  const answerRows = questionList.map(q => {
    const ansId = answers[q.id];
    const opt = q.options.find(o => o.id === ansId);
    const short = q.prompt.length > 42 ? q.prompt.slice(0, 40) + '…' : q.prompt;
    return html`
      <div style="display: flex; align-items: baseline; justify-content: space-between; gap: 14px; padding: 9px 0; border-bottom: 1px solid #f1f2f5;">
        <span style="font-size: 13px; color: #888f99; flex: 1;">${short}</span>
        <span style="font-size: 13px; color: #0c0e12; font-weight: 500; text-align: right; max-width: 50%;">${opt ? opt.label : '—'}</span>
      </div>
    `;
  });

  const layerBars = LAYERS.map(l => {
    const ls = scores.perLayer[l.id];
    const pct = ls ? (ls.avg / 5 * 100).toFixed(0) : '0';
    return html`
      <div style="display: flex; align-items: center; gap: 10px;">
        <span class="font-mono" style="font-size: 11px; color: #565d68; width: 38px;">${l.code}</span>
        <span class="layer-bar" style="flex: 1;"><span class="layer-fill" style="width: ${pct}%; background: ${LAYER_COLORS[l.id]};"></span></span>
        <span class="font-mono" style="font-size: 11px; color: #9aa0aa; width: 14px; text-align: right;">${ls ? ls.tier : '–'}</span>
      </div>
    `;
  });

  const weakest = LAYERS.find(l => l.id === scores.weakestLayer);

  // Parse narrative for "where" summary
  const narrativeSections = parseNarrativeSectionsSimple(response.narrative_md || '');

  const teeupHtml = intel.teeups.map(t => html`
    <p style="font-size: 13.5px; line-height: 1.55; color: #c9ccd2; margin: 0; padding-left: 14px; border-left: 2px solid #FBC408;">${t}</p>
  `);

  const questionsHtml = intel.questions.map((q, i) => html`
    <div style="display: flex; gap: 10px; align-items: baseline;">
      <span class="font-mono" style="font-size: 11px; color: #FBC408; flex-shrink: 0;">${i + 1}.</span>
      <span style="font-size: 13.5px; line-height: 1.5; color: #c9ccd2;">${q}</span>
    </div>
  `);

  const when = timeAgo(response.completed_at || response.started_at);

  const content = html`
    <div style="padding: clamp(24px, 4vw, 40px);" class="k-fade-fast">
      <a href="/admin" class="font-mono" style="font-size: 12px; color: #888f99; text-decoration: none; display: block; margin-bottom: 20px;">← All prospects</a>

      <div style="display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 28px;">
        <div>
          <div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 8px;">
            <h1 class="font-space" style="font-weight: 600; font-size: clamp(24px, 4vw, 32px); letter-spacing: -.02em; margin: 0;">${prospect.linkedin_name}</h1>
            <span class="font-mono" style="font-size: 11px; color: #0e9f6e; background: #e7f7ef; border-radius: 5px; padding: 4px 9px;">COMPLETED · ${when}</span>
          </div>
          <p class="font-mono" style="font-size: 13px; color: #888f99; margin: 0;">${prospect.role} · ${prospect.company}${vertical ? ' · ' + vertical.charAt(0).toUpperCase() + vertical.slice(1) : ''}</p>
        </div>
        <div style="display: flex; align-items: baseline; gap: 8px;">
          <span class="font-space" style="font-weight: 700; font-size: 34px; letter-spacing: -.02em;">Tier ${scores.overallTier}</span>
          <span class="font-space" style="font-weight: 600; font-size: 15px; color: #C99700;">${TIER_LABELS[scores.overallTier]}</span>
        </div>
      </div>

      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: 20px;">

        <!-- LEFT: what the prospect saw -->
        <div style="display: flex; flex-direction: column; gap: 20px;">
          <div class="card">
            <div class="font-mono" style="font-size: 11px; color: #888f99; letter-spacing: .04em; margin-bottom: 16px;">LAYER SCORES</div>
            <div style="display: flex; gap: 20px; align-items: center; flex-wrap: wrap;">
              <div style="flex-shrink: 0;">${radarChart(scores.perLayer, 170, { noLabels: true })}</div>
              <div style="flex: 1; min-width: 180px; display: flex; flex-direction: column; gap: 9px;">
                ${layerBars}
              </div>
            </div>
          </div>

          <div class="card">
            <div class="font-mono" style="font-size: 11px; color: #888f99; letter-spacing: .04em; margin-bottom: 14px;">NARRATIVE THEY SAW</div>
            <p style="font-size: 14.5px; line-height: 1.6; color: #2a2e36; margin: 0 0 12px;">${narrativeSections.where || 'Narrative not generated'}</p>
            <p style="font-size: 14.5px; line-height: 1.6; color: #565d68; margin: 0;">Flagged gap: <strong style="color: #e8590c;">${weakest ? weakest.name : 'N/A'}</strong></p>
          </div>

          <div class="card">
            <div class="font-mono" style="font-size: 11px; color: #888f99; letter-spacing: .04em; margin-bottom: 14px;">ANSWERS</div>
            <div style="display: flex; flex-direction: column;">
              ${answerRows}
            </div>
          </div>
        </div>

        <!-- RIGHT: intel (dark, private) -->
        <div style="display: flex; flex-direction: column; gap: 20px;">
          <div class="card-dark">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 18px;">
              <span class="font-mono" style="font-size: 11px; color: #FBC408; letter-spacing: .05em;">// INTEL · DAVIS ONLY</span>
              <form method="POST" action="/admin/prospect/${prospect.id}/regen" style="margin:0;">
                <button type="submit" class="font-mono" style="font-size: 10.5px; color: #9aa0aa; background: #15181f; border: 1px solid #23262e; border-radius: 7px; padding: 6px 10px; cursor: pointer;">↻ Re-generate</button>
              </form>
            </div>

            <div class="font-mono" style="font-size: 10px; color: #6b7280; letter-spacing: .05em; margin-bottom: 8px;">CHARACTERIZATION</div>
            <p style="font-size: 14.5px; line-height: 1.6; color: #e5e7eb; margin: 0 0 22px;">${intel.characterization || 'Intel not generated'}</p>

            <div class="font-mono" style="font-size: 10px; color: #6b7280; letter-spacing: .05em; margin-bottom: 10px;">TEE-UP ANGLES</div>
            <div style="display: flex; flex-direction: column; gap: 10px; margin-bottom: 22px;">
              ${teeupHtml}
            </div>

            <div class="font-mono" style="font-size: 10px; color: #6b7280; letter-spacing: .05em; margin-bottom: 10px;">ASK NEXT (RANKED)</div>
            <div style="display: flex; flex-direction: column; gap: 8px; margin-bottom: 22px;">
              ${questionsHtml}
            </div>

            <div class="font-mono" style="font-size: 10px; color: #6b7280; letter-spacing: .05em; margin-bottom: 8px;">QUALIFICATION</div>
            <p style="font-size: 13.5px; line-height: 1.55; color: #9aa0aa; margin: 0;">${intel.qualification || 'No concerns noted.'}</p>
          </div>

          <div class="card">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 14px;">
              <span class="font-mono" style="font-size: 11px; color: #888f99; letter-spacing: .04em;">SUGGESTED FOLLOW-UP DM</span>
              <button onclick="navigator.clipboard.writeText(document.getElementById('dm-text').textContent);this.textContent='✓ Copied';setTimeout(()=>this.textContent='Copy',1600);"
                class="font-mono" style="font-size: 11px; color: #8A6300; background: #FEF6D6; border: none; border-radius: 7px; padding: 6px 11px; cursor: pointer;">Copy</button>
            </div>
            <p id="dm-text" style="font-size: 14.5px; line-height: 1.65; color: #2a2e36; margin: 0;">${intel.dm || 'DM not generated'}</p>
          </div>
        </div>
      </div>
    </div>
  `;

  return c.html(adminShell('prospects', content));
});

// POST /admin/prospect/:id/regen — Re-generate intel
app.post('/prospect/:id/regen', async (c) => {
  const id = c.req.param('id');
  const prospect = await getProspectById(c.env.DB, id);
  if (!prospect) return c.text('Not found', 404);

  const response = await getResponseForProspect(c.env.DB, prospect.id);
  if (!response) return c.redirect('/admin');

  const answers = JSON.parse(response.answers_json || '{}');
  const scores = response.scores_json ? JSON.parse(response.scores_json) : computeScores(answers);

  const recsData = recommendations as any;
  const recs: any[] = [];
  for (const layer of LAYERS) {
    const ls = scores.perLayer[layer.id];
    if (!ls || ls.answered === 0) continue;
    const layerRecs = recsData[layer.id]?.[String(ls.tier)]?.['any'] || [];
    for (const r of layerRecs) recs.push({ ...r, layer: layer.id });
  }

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

  await updateNarratives(c.env.DB, response.id, narrative, intel);

  return c.redirect(`/admin/prospect/${id}`);
});

// Helper functions
function timeAgo(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString();
}

function parseIntelSections(md: string): {
  characterization: string;
  teeups: string[];
  questions: string[];
  qualification: string;
  dm: string;
} {
  if (!md) return { characterization: '', teeups: [], questions: [], qualification: '', dm: '' };

  const sections = md.split(/##\s+/);
  let characterization = '';
  let teeups: string[] = [];
  let questions: string[] = [];
  let qualification = '';
  let dm = '';

  for (const section of sections) {
    const lower = section.toLowerCase();
    const body = section.replace(/^[^\n]*\n/, '').trim();

    if (lower.startsWith('characterization')) {
      characterization = body;
    } else if (lower.startsWith('tee-up') || lower.startsWith('tee up')) {
      teeups = body.split(/\n+/).filter(l => l.trim()).map(l => l.replace(/^[-•*]\s*/, '').trim());
    } else if (lower.startsWith('questions')) {
      questions = body.split(/\n+/).filter(l => l.trim()).map(l => l.replace(/^\d+\.\s*/, '').trim());
    } else if (lower.startsWith('qualification')) {
      qualification = body;
    } else if (lower.startsWith('suggested dm') || lower.startsWith('suggested follow')) {
      dm = body;
    }
  }

  return { characterization, teeups, questions, qualification, dm };
}

function parseNarrativeSectionsSimple(md: string): { where: string } {
  if (!md) return { where: '' };
  const sections = md.split(/##\s+/);
  for (const section of sections) {
    if (section.toLowerCase().startsWith('where')) {
      return { where: section.replace(/^[^\n]*\n/, '').trim() };
    }
  }
  return { where: md.split('\n\n')[0] || '' };
}

export default app;
