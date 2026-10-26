import { adminHandlers } from './admin';
import { authHandlers } from './auth';
import { contentHandlers } from './content';
import { deckHandlers } from './decks';
import { fileHandlers } from './files';
import { insightHandlers } from './insights';
import { learningHandlers } from './learning';
import { pilotHandlers } from './pilot';
import { quizHandlers } from './quizzes';
import { studentHandlers } from './student';
import { teacherHandlers } from './teacher';
import { v2Handlers } from './v2';

export const handlers = [...v2Handlers, ...pilotHandlers, ...authHandlers, ...learningHandlers, ...studentHandlers, ...quizHandlers, ...teacherHandlers, ...adminHandlers, ...contentHandlers, ...deckHandlers, ...insightHandlers, ...fileHandlers];
