import type { Env, Prospect, AssessmentResponse } from './types';

function uuid(): string {
  return crypto.randomUUID();
}

export function generateRefToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export async function getProspectByRef(db: D1Database, ref: string): Promise<Prospect | null> {
  return db.prepare('SELECT * FROM prospects WHERE ref_token = ?').bind(ref).first<Prospect>();
}

export async function getProspectById(db: D1Database, id: string): Promise<Prospect | null> {
  return db.prepare('SELECT * FROM prospects WHERE id = ?').bind(id).first<Prospect>();
}

export async function listProspects(db: D1Database): Promise<Prospect[]> {
  const result = await db.prepare('SELECT * FROM prospects ORDER BY created_at DESC').all<Prospect>();
  return result.results || [];
}

export async function createProspect(
  db: D1Database,
  data: { linkedin_name: string; company: string; role: string; source_url?: string }
): Promise<Prospect> {
  const id = uuid();
  const ref_token = generateRefToken();
  const now = new Date().toISOString();

  await db.prepare(
    'INSERT INTO prospects (id, ref_token, linkedin_name, company, role, source_url, created_at, invited_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(id, ref_token, data.linkedin_name, data.company, data.role, data.source_url || null, now, now).run();

  return { id, ref_token, linkedin_name: data.linkedin_name, company: data.company, role: data.role, source_url: data.source_url || null, created_at: now, invited_at: now };
}

export async function getOrCreateResponse(db: D1Database, prospectId: string): Promise<AssessmentResponse> {
  const existing = await db.prepare(
    'SELECT * FROM assessment_responses WHERE prospect_id = ? ORDER BY started_at DESC LIMIT 1'
  ).bind(prospectId).first<AssessmentResponse>();

  if (existing) return existing;

  const id = uuid();
  const now = new Date().toISOString();
  await db.prepare(
    'INSERT INTO assessment_responses (id, prospect_id, started_at, answers_json) VALUES (?, ?, ?, ?)'
  ).bind(id, prospectId, now, '{}').run();

  return { id, prospect_id: prospectId, started_at: now, completed_at: null, answers_json: '{}', scores_json: null, narrative_md: null, intel_md: null, total_seconds: 0 };
}

export async function saveAnswer(
  db: D1Database,
  responseId: string,
  questionId: string,
  answerId: string
): Promise<Record<string, string>> {
  const resp = await db.prepare('SELECT answers_json FROM assessment_responses WHERE id = ?')
    .bind(responseId).first<{ answers_json: string }>();

  const answers = resp ? JSON.parse(resp.answers_json) : {};
  answers[questionId] = answerId;

  await db.prepare('UPDATE assessment_responses SET answers_json = ? WHERE id = ?')
    .bind(JSON.stringify(answers), responseId).run();

  return answers;
}

export async function completeAssessment(
  db: D1Database,
  responseId: string,
  scoresJson: string,
  narrativeMd: string | null,
  intelMd: string | null,
  totalSeconds: number
): Promise<void> {
  const now = new Date().toISOString();
  await db.prepare(
    'UPDATE assessment_responses SET completed_at = ?, scores_json = ?, narrative_md = ?, intel_md = ?, total_seconds = ? WHERE id = ?'
  ).bind(now, scoresJson, narrativeMd, intelMd, totalSeconds, responseId).run();
}

export async function updateNarratives(
  db: D1Database,
  responseId: string,
  narrativeMd: string | null,
  intelMd: string | null
): Promise<void> {
  await db.prepare(
    'UPDATE assessment_responses SET narrative_md = ?, intel_md = ? WHERE id = ?'
  ).bind(narrativeMd, intelMd, responseId).run();
}

export async function getResponseForProspect(db: D1Database, prospectId: string): Promise<AssessmentResponse | null> {
  return db.prepare(
    'SELECT * FROM assessment_responses WHERE prospect_id = ? ORDER BY started_at DESC LIMIT 1'
  ).bind(prospectId).first<AssessmentResponse>();
}

export async function logEvent(
  db: D1Database,
  prospectId: string,
  eventType: string,
  questionId?: string,
  answerId?: string
): Promise<void> {
  const id = uuid();
  const now = new Date().toISOString();
  await db.prepare(
    'INSERT INTO events (id, prospect_id, event_type, question_id, answer_id, timestamp) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(id, prospectId, eventType, questionId || null, answerId || null, now).run();
}
