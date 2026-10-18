import type { RouteObject } from 'react-router';
import { gatedPage, page } from './lazy';

const home = () => import('@/features/home/StudentHome');
const agents = () => import('@/features/agents/AgentsPage');
const agent = () => import('@/features/agents/AgentPage');
// Evalúa has no screen yet: with the flag 'on' this route falls back to the agents list.
const evalua = () => import('@/features/agents/EvaluaPlaceholder');
const explore = () => import('@/features/explore/ExplorePage');
const subject = () => import('@/features/explore/SubjectPage');
const book = () => import('@/features/explore/BookPage');
const unit = () => import('@/features/explore/UnitPage');
const work = () => import('@/features/work/WorkPage');
const assignment = () => import('@/features/work/StudentAssignmentPage');
const quiz = () => import('@/features/quizzes/QuizPage');
const profile = () => import('@/features/profile/StudentProfilePage');

export const studentRoutes: RouteObject[] = [
  { index: true, ...page(home, 'StudentHome') },
  { path: 'agentes', ...page(agents, 'AgentsPage') },
  { path: 'agentes/evalua', ...gatedPage('agent_evalua', evalua, 'EvaluaPlaceholder') },
  { path: 'agentes/:agent', ...page(agent, 'AgentPage') },
  { path: 'explorar', ...page(explore, 'ExplorePage') },
  { path: 'explorar/materia/:subject', ...page(subject, 'SubjectPage') },
  { path: 'explorar/libro/:book', ...page(book, 'BookPage') },
  { path: 'explorar/libro/:book/unidad/:unitId', ...page(unit, 'UnitPage') },
  { path: 'trabajo', ...page(work, 'WorkPage') },
  { path: 'trabajo/tarea/:id', ...page(assignment, 'StudentAssignmentPage') },
  { path: 'trabajo/quiz/:id', ...page(quiz, 'QuizPage') },
  { path: 'perfil', ...page(profile, 'StudentProfilePage') },
];
