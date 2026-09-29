import { Navigate } from 'react-router';

/** Evalúa has no screen yet. If a school gets the flag 'on' before it ships, go back to the list. */
export function EvaluaPlaceholder() {
  return <Navigate to="/estudiante/agentes" replace />;
}
