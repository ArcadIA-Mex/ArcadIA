export const USAGE_FEATURES = ['assessment_creation', 'grading_review', 'grade_release', 'trends', 'teaching_analysis', 'textbook_exercises', 'assistant', 'draft_review', 'lesson_plans', 'teacher_files', 'calendar'] as const;
export type UsageFeature = typeof USAGE_FEATURES[number];
export type UsageOrigin = 'ui' | 'server';
export type UIUsageAction = 'attempt' | 'view';
export type UsageAction = UIUsageAction | 'generated' | 'created' | 'released' | 'refreshed';
export interface UIUsageEvent { id: string; feature: UsageFeature; action: UIUsageAction }
export const MAX_USAGE_BATCH = 20;
export const USAGE_RETENTION_DAYS = 30;
export const USAGE_PAIRS: Record<UsageOrigin, Partial<Record<UsageFeature, readonly UsageAction[]>>> = {
  ui: { assessment_creation: ['attempt'], grading_review: ['view'], grade_release: ['attempt'], trends: ['view'], teaching_analysis: ['attempt'], textbook_exercises: ['attempt'], assistant: ['view', 'attempt'], draft_review: ['view'], lesson_plans: ['view', 'attempt'], teacher_files: ['attempt'], calendar: ['view'] },
  server: { assessment_creation: ['generated', 'created'], grade_release: ['released'], teaching_analysis: ['refreshed'], textbook_exercises: ['generated'], assistant: ['generated'], lesson_plans: ['generated'], teacher_files: ['created'] },
};
export function validUsagePair(origin: UsageOrigin, feature: unknown, action: unknown): boolean {
  return typeof feature === 'string' && USAGE_FEATURES.includes(feature as UsageFeature) && typeof action === 'string' && !!USAGE_PAIRS[origin][feature as UsageFeature]?.includes(action as UsageAction);
}
export function validUsageEvent(value: unknown): value is UIUsageEvent {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return Object.keys(row).length === 3 && Object.keys(row).every(key => ['id', 'feature', 'action'].includes(key)) && typeof row.id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(row.id) && validUsagePair('ui', row.feature, row.action);
}
/** Known routes only. URLs and resource IDs are never retained. */
export function serverUsageEvent(method: string, path: string): { feature: UsageFeature; action: UsageAction; condition?: 'released' | 'published' | 'prompt_count' } | null {
  if (method === 'POST') {
    if (['/api/teacher/assignments/generate', '/api/teacher/quiz'].includes(path)) return { feature: 'assessment_creation', action: 'generated' };
    if (['/api/teacher/assignments', '/api/teacher/quizzes/publish'].includes(path)) return { feature: 'assessment_creation', action: 'created' };
    if (/^\/api\/teacher\/assignments\/submissions\/[^/]+\/confirm$/.test(path)) return { feature: 'grade_release', action: 'released' };
    if (/^\/api\/teacher\/assignments\/[^/]+\/publish-all$/.test(path)) return { feature: 'grade_release', action: 'released', condition: 'published' };
    if (path === '/api/teacher/pedagogy/refresh') return { feature: 'teaching_analysis', action: 'refreshed', condition: 'prompt_count' };
    if (path === '/api/teacher/assistant') return { feature: 'assistant', action: 'generated' };
    if (path === '/api/teacher/lessons') return { feature: 'lesson_plans', action: 'generated' };
    if (path === '/api/teacher/files') return { feature: 'teacher_files', action: 'created' };
  }
  if (method === 'PATCH' && /^\/api\/teacher\/assignments\/submissions\/[^/]+$/.test(path)) return { feature: 'grade_release', action: 'released', condition: 'released' };
  return null;
}
export interface FeatureUsageReport {
  days: number; retentionDays: number; timezone: string;
  summary: Array<{ feature: UsageFeature; action: UsageAction; origin: UsageOrigin; count: number }>;
  daily: Array<{ day: string; origin: UsageOrigin; count: number }>;
}
