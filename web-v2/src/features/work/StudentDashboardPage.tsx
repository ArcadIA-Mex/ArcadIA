import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { student, messageForError } from '@/api';
import { useI18n } from '@/i18n';
import { Button, Card, FormError, PageHeader, Stack, TextArea } from '@/ui';

export function StudentDashboardPage() {
  const { locale } = useI18n();
  const es = locale === 'es';
  const [prompt, setPrompt] = useState('');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const chat = useMutation({
    mutationFn: (value: string) => student.agent('explica', value),
    onSuccess: result => { setAnswer(result.respuesta); setError(''); },
    onError: err => setError(messageForError(err, es ? 'No se pudo completar la consulta.' : 'The question could not be answered.')),
  });
  return <Stack>
    <PageHeader title={es ? 'Inicio' : 'Home'} subtitle={es ? 'Aprende con tus libros y pregunta cuando lo necesites.' : 'Learn from your books and ask whenever you need help.'} />
    <Card><Stack gap={3}>
      <h2>{es ? 'Pregunta a ArcadIA' : 'Ask ArcadIA'}</h2>
      <p>{es ? 'Tu respuesta se basa en los libros disponibles para tu grado.' : 'Your answer is grounded in the books available for your grade.'}</p>
      <TextArea label={es ? 'Tu pregunta' : 'Your question'} rows={4} value={prompt} onChange={e => setPrompt(e.target.value)} disabled={chat.isPending} />
      <div><Button loading={chat.isPending} disabled={!prompt.trim()} onClick={() => chat.mutate(prompt.trim())}>{es ? 'Preguntar' : 'Ask'}</Button></div>
      <FormError>{error}</FormError>
      {answer && <div aria-live="polite"><h3>{es ? 'Respuesta' : 'Answer'}</h3><p>{answer}</p></div>}
    </Stack></Card>
  </Stack>;
}
