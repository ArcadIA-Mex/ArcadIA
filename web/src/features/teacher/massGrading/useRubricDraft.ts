import { useState } from 'react';
import { messageForError, teacher } from '@/api';
import type { RubricPlan } from '@/api/rubric';
import { readFileAsBase64 } from '@/features/files/readFileAsBase64';

/**
 * The rubric text and its confirmed interpretation. Any new text drops the old plan, because a
 * plan is only valid for the exact text it was made from.
 */
export function useRubricDraft() {
  const [source, setSource] = useState('');
  const [plan, setPlan] = useState<RubricPlan | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [filename, setFilename] = useState('');
  const [reading, setReading] = useState(false);

  function replace(text: string, options: { uncertain: boolean; filename?: string }) {
    setSource(text);
    setPlan(null);
    setUncertain(options.uncertain);
    if (options.filename !== undefined) setFilename(options.filename);
  }

  async function importFile(file: File, messages: { readError: string; failed: string }, onError: (message: string) => void) {
    setReading(true);
    try {
      const fileData = await readFileAsBase64(file, messages.readError);
      const result = await teacher.uploadRubric({ filename: file.name, file_data: fileData });
      replace(result.text, { uncertain: !!result.lowConfidence, filename: result.filename });
    } catch (error) {
      onError(messageForError(error, messages.failed));
    } finally {
      setReading(false);
    }
  }

  return {
    source,
    plan,
    uncertain,
    filename,
    reading,
    /** The teacher typed in the criteria box. The interpreter ignores a plan that no longer matches. */
    edit: setSource,
    applyGenerated: (text: string) => replace(text, { uncertain: false }),
    clear: () => replace('', { uncertain: false, filename: '' }),
    importFile,
    confirm: setPlan,
    startInterpretation: () => setPlan(null),
    /** True when the confirmed plan was made from the current text. */
    isConfirmed: () => !!plan && plan.source === source.trim(),
  };
}

export type RubricDraft = ReturnType<typeof useRubricDraft>;
