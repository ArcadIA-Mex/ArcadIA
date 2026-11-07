import { featureUsageHandlers } from './featureUsage';
import { adminHandlers } from './admin';
import { assistantHandlers } from './assistant';
import { authHandlers } from './auth';
import { contentHandlers } from './content';
import { draftHandlers } from './drafts';
import { fileHandlers } from './files';
import { insightHandlers } from './insights';
import { learningHandlers } from './learning';
import { lessonHandlers } from './lessons';
import { quizHandlers } from './quizzes';
import { studentHandlers } from './student';
import { studyHandlers } from './study';
import { studentAssistantHandlers } from './studentAssistant';
import { teacherHandlers } from './teacher';
import { v2Handlers } from './v2';

export const handlers = [...featureUsageHandlers, ...v2Handlers, ...authHandlers, ...learningHandlers, ...studentHandlers, ...studyHandlers, ...studentAssistantHandlers, ...quizHandlers, ...teacherHandlers, ...fileHandlers, ...draftHandlers, ...assistantHandlers, ...lessonHandlers, ...adminHandlers, ...contentHandlers, ...insightHandlers];
