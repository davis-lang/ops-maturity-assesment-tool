export interface Env {
  DB: D1Database;
  KV: KVNamespace;
  ANTHROPIC_API_KEY: string;
  ANTHROPIC_MODEL: string;
  MONTHLY_TOKEN_CAP: string;
}

export interface Prospect {
  id: string;
  ref_token: string;
  linkedin_name: string;
  company: string;
  role: string;
  source_url: string | null;
  created_at: string;
  invited_at: string | null;
}

export interface AssessmentResponse {
  id: string;
  prospect_id: string;
  started_at: string;
  completed_at: string | null;
  answers_json: string;
  scores_json: string | null;
  narrative_md: string | null;
  intel_md: string | null;
  total_seconds: number;
}

export interface Event {
  id: string;
  prospect_id: string;
  event_type: 'landed' | 'answered' | 'completed' | 'abandoned';
  question_id: string | null;
  answer_id: string | null;
  timestamp: string;
}

// Content types
export interface QuestionOption {
  id: string;
  label: string;
  score?: number;
}

export interface Question {
  id: string;
  layer: string | null;
  prompt: string;
  weight_axis?: string;
  type?: 'multi_select';
  options: QuestionOption[];
}

export interface QuestionsConfig {
  version: string;
  framing: Question[];
  layers: Record<string, Question[]>;
}

export interface ScoringConfig {
  layer_tier_thresholds: Record<string, [number, number]>;
  overall_weight: Record<string, number>;
}

export interface Recommendation {
  title: string;
  rationale: string;
  tools: string[];
  is_opsfinitive_relevant: boolean;
}

export interface LayerScores {
  [layerId: string]: {
    avg: number;
    tier: number;
    answered: number;
  };
}

export interface Scores {
  perLayer: LayerScores;
  overallAvg: number;
  overallTier: number;
  weakestLayer: string | null;
}
