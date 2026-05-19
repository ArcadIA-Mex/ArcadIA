import { Redirect } from 'expo-router';

/** Legacy route — history lives on the quiz screen toggle. */
export default function QuizHistorialRedirect() {
  return <Redirect href="/(teacher)/quiz?tab=history" />;
}
