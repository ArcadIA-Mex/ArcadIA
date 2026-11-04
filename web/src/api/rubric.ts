export interface RubricPlan {
  version: 1;
  source: string;
  maxScore: number;
  mode: 'points' | 'weighted' | 'levels' | 'holistic';
  criteria: Array<{ id: string; label: string; source: string; maxPoints: number | null; levels: Array<{ label: string; description: string; points: number | null }> }>;
  rules: Array<{ id: string; source: string; condition: string; kind: 'cap' | 'penalty'; points: number }>;
  questions: string[];
}
