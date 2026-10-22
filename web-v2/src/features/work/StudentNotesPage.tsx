import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { student } from '@/api';
import type { ClassNote } from '@/api';
import { formatDate, useI18n } from '@/i18n';
import { downloadBlob } from '@/lib/download';
import { Badge, Button, Card, EmptyState, FormError, PageHeader, QueryState, Stack } from '@/ui';
import { useState } from 'react';

export function StudentNotesPage() {
  const { locale } = useI18n();
  const [error, setError] = useState('');
  const notes = useQuery({ queryKey: ['student', 'class-notes'], queryFn: () => student.classNotes() });

  async function download(file: ClassNote['files'][number]) {
    try {
      const data = await student.classNoteFile(file.id);
      const bytes = Uint8Array.from(atob(data.file_data), (c) => c.charCodeAt(0));
      downloadBlob(data.filename, new Blob([bytes], { type: data.mime_type ?? 'application/octet-stream' }));
    } catch {
      setError(locale === 'es' ? 'No se pudo descargar el archivo.' : 'The file could not be downloaded.');
    }
  }

  return (
    <Stack>
      <PageHeader
        title={locale === 'es' ? 'Notas de clase' : 'Class notes'}
        subtitle={locale === 'es' ? 'Consulta los apuntes y materiales que tus docentes compartieron con tu grupo.' : 'Read the notes and materials your teachers shared with your class.'}
      />
      <FormError>{error}</FormError>
      <QueryState query={notes}>
        {(items) => items.length === 0 ? (
          <EmptyState title={locale === 'es' ? 'Aún no hay notas de clase' : 'No class notes yet'} />
        ) : (
          <Stack gap={4}>
            {items.map((note) => (
              <Card key={note.id}>
                <Stack gap={3}>
                  <div>
                    <h2>{note.subject ?? (locale === 'es' ? 'Clase' : 'Class')}</h2>
                    <Badge>{formatDate(new Date(`${note.note_date}T12:00:00`), locale)}</Badge>
                    {(note.teacher_nombre || note.teacher_apellido) && (
                      <p>{note.teacher_nombre} {note.teacher_apellido}</p>
                    )}
                  </div>
                  {note.content.trim() && <p style={{ whiteSpace: 'pre-wrap' }}>{note.content}</p>}
                  {note.files.length > 0 && (
                    <Stack gap={2}>
                      {note.files.map((file) => (
                        <div key={file.id}>
                          <Button variant="secondary" icon={<Download size={16} />} onClick={() => void download(file)}>
                            {locale === 'es' ? 'Descargar' : 'Download'} {file.filename}
                          </Button>
                        </div>
                      ))}
                    </Stack>
                  )}
                </Stack>
              </Card>
            ))}
          </Stack>
        )}
      </QueryState>
    </Stack>
  );
}
