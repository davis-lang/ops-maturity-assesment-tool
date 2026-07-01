import type { QuestionsConfig, Scores } from './types';
import questionsData from '../content/questions.json';
import scoringData from '../content/scoring.json';

const questions = questionsData as QuestionsConfig;
const scoring = scoringData as any;

export const LAYERS = [
  { id: 'itsm', code: 'ITSM', name: 'IT Service Management' },
  { id: 'network_ops', code: 'NET', name: 'Network / Infra' },
  { id: 'devsecops', code: 'DSO', name: 'DevSecOps' },
  { id: 'app_delivery', code: 'APP', name: 'App Delivery' },
  { id: 'ai_agentic', code: 'AGT', name: 'AI / Agentic' },
  { id: 'ml_observability', code: 'OBS', name: 'ML / Observability' },
] as const;

export const TIER_LABELS: Record<number, string> = {
  1: 'Ad-hoc',
  2: 'Emerging',
  3: 'Defined',
  4: 'Managed',
  5: 'Optimized',
};

export const LAYER_COLORS: Record<string, string> = {
  itsm: '#1f5cff',
  network_ops: '#08a6c4',
  devsecops: '#6b4ef0',
  app_delivery: '#0e9f6e',
  ai_agentic: '#e8590c',
  ml_observability: '#0c8ac4',
};

export function tierFromScore(avg: number): number {
  if (avg < 2.0) return 1;
  if (avg < 2.75) return 2;
  if (avg < 3.5) return 3;
  if (avg < 4.25) return 4;
  return 5;
}

export function buildQuestionList() {
  const list = [...questions.framing];
  for (const layer of LAYERS) {
    const layerQs = questions.layers[layer.id];
    if (layerQs) {
      for (const q of layerQs) {
        list.push(q);
      }
    }
  }
  return list;
}

export function getQuestionById(id: string) {
  const all = buildQuestionList();
  return all.find(q => q.id === id) || null;
}

export function computeScores(answers: Record<string, string>): Scores {
  const perLayer: Scores['perLayer'] = {};

  for (const layer of LAYERS) {
    const layerQs = questions.layers[layer.id] || [];
    let sum = 0;
    let n = 0;
    for (const q of layerQs) {
      const ansId = answers[q.id];
      if (ansId) {
        const opt = q.options.find(o => o.id === ansId);
        if (opt && opt.score !== undefined) {
          sum += opt.score;
          n++;
        }
      }
    }
    const avg = n > 0 ? sum / n : 0;
    perLayer[layer.id] = {
      avg,
      tier: n > 0 ? tierFromScore(avg) : 0,
      answered: n,
    };
  }

  const weights = scoring.overall_weight;
  let wsum = 0;
  let w = 0;
  for (const layer of LAYERS) {
    if (perLayer[layer.id].answered > 0) {
      wsum += perLayer[layer.id].avg * (weights[layer.id] || 1);
      w += weights[layer.id] || 1;
    }
  }
  const overallAvg = w > 0 ? wsum / w : 0;

  // Find weakest layer (lowest tier among answered layers)
  let weakestLayer: string | null = null;
  let weakestTier = 6;
  for (const layer of LAYERS) {
    const ls = perLayer[layer.id];
    if (ls.answered > 0 && ls.tier < weakestTier) {
      weakestTier = ls.tier;
      weakestLayer = layer.id;
    }
  }

  return {
    perLayer,
    overallAvg,
    overallTier: overallAvg > 0 ? tierFromScore(overallAvg) : 0,
    weakestLayer,
  };
}

export { questions };
