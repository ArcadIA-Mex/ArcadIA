import type { ReviewStatus } from '@/api/proposed';
import type { Tone } from '@/ui';

export const STATUS_TONE: Record<ReviewStatus, Tone> = {
  ungraded: 'neutral',
  draft: 'info',
  approved: 'warning',
  released: 'success',
};
