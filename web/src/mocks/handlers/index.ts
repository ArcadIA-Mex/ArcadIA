import { featureUsageHandlers } from './featureUsage';
import { adminHandlers } from './admin';
import { authHandlers } from './auth';
import { contentHandlers } from './content';
import { insightHandlers } from './insights';
import { learningHandlers } from './learning';
import { quizHandlers } from './quizzes';
import { studentHandlers } from './student';
import { teacherHandlers } from './teacher';
import { v2Handlers } from './v2';

export const handlers = [...featureUsageHandlers, ...v2Handlers, ...authHandlers, ...learningHandlers, ...studentHandlers, ...quizHandlers, ...teacherHandlers, ...adminHandlers, ...contentHandlers, ...insightHandlers];
