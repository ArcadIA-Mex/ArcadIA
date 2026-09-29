import { adminHandlers } from './admin';
import { authHandlers } from './auth';
import { contentHandlers } from './content';
import { fileHandlers } from './files';
import { insightHandlers } from './insights';
import { learningHandlers } from './learning';
import { pilotHandlers } from './pilot';
import { quizHandlers } from './quizzes';
import { studentHandlers } from './student';
import { teacherHandlers } from './teacher';

export const handlers = [...pilotHandlers, ...authHandlers, ...learningHandlers, ...studentHandlers, ...quizHandlers, ...teacherHandlers, ...adminHandlers, ...contentHandlers, ...insightHandlers, ...fileHandlers];
