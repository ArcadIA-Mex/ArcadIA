import { massGradingRoutes } from './massGrading'
import { Hono } from 'hono'
import { recordTeacherUsage } from '../../services/featureUsage'
import { authMiddleware, requireRole, type AppEnv } from '../../middleware/auth'
import { quizzesRoutes } from './quizzes'
import { agentRoutes } from './agent'
import { classesRoutes } from './classes'
import { insightsRoutes } from './insights'
import { notesRoutes } from './notes'
import { curriculumRoutes } from './curriculum'
import { assignmentsRoutes } from './assignments'
import { draftsRoutes } from './drafts'
import { assistantRoutes } from './assistant'
import { lessonsRoutes } from './lessons'
import { filesRoutes } from './files'

export { __resetDraftStemCache } from '../../services/quizGeneration'

/** Every /api/teacher route: signed-in teachers (and admins), split by area. */
export const teacherRoutes = new Hono<AppEnv>()
teacherRoutes.use('*', authMiddleware)
teacherRoutes.use('*', requireRole('docente', 'admin'))
teacherRoutes.use('*', recordTeacherUsage)

teacherRoutes.route('/', quizzesRoutes)
teacherRoutes.route('/', agentRoutes)
teacherRoutes.route('/', classesRoutes)
teacherRoutes.route('/', insightsRoutes)
teacherRoutes.route('/', notesRoutes)
teacherRoutes.route('/', curriculumRoutes)
teacherRoutes.route('/', assignmentsRoutes)
teacherRoutes.route('/', draftsRoutes)
teacherRoutes.route('/', assistantRoutes)
teacherRoutes.route('/', lessonsRoutes)
teacherRoutes.route('/', filesRoutes)

teacherRoutes.route('/', massGradingRoutes)
