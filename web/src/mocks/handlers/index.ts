import { adminHandlers } from './admin';
import { authHandlers } from './auth';
import { contentHandlers } from './content';
import { draftHandlers } from './drafts';
import { insightHandlers } from './insights';
import { learningHandlers } from './learning';
import { quizHandlers } from './quizzes';
import { studentHandlers } from './student';
import { teacherHandlers } from './teacher';
import { v2Handlers } from './v2';

export const handlers = [...v2Handlers, ...authHandlers, ...learningHandlers, ...studentHandlers, ...quizHandlers, ...teacherHandlers, ...draftHandlers, ...adminHandlers, ...contentHandlers, ...insightHandlers];
