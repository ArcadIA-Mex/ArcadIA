import { Redirect } from 'expo-router';

/** Legacy route — use tareas/nueva with Crear / Historial toggle. */
export default function TareasIndexRedirect() {
  return <Redirect href="/(teacher)/tareas/nueva" />;
}
