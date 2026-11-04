# Mass grading

Open Assessments → Upload assignments. Choose a teacher-owned class, enter a title and a 100-point rubric, optionally add instructions, and select/drop up to 45 PDF/PNG/JPEG papers (10 MB each). Uploads run sequentially so only one base64 payload is held at a time. Failed uploads retain their IDs for safe retries. Keep the page open until uploads finish; committed files continue processing after navigation or a server restart.

The existing submission grading worker also claims bulk documents, one at a time, with a 15-minute lease. OCR/transcription runs before identity matching. Only a confident name with exactly one normalized full-name match in the active class roster is assigned automatically. Uncertain handwriting, ambiguous names, duplicate papers and processing failures appear under Needs teacher review. Teachers can download the original and select an unassigned student. Manual assignment queues grading through the existing file worker.

Grades are private drafts. Use Review matched assignments to inspect the file, adjust the score and feedback, and explicitly publish. The missing-student list is provisional until all queued documents finish. A student's existing submission is never overwritten.

Text PDFs use local extraction. Scanned PDFs use OpenRouter's file-parser OCR; this requires the configured AI provider credentials and may incur OCR charges. See https://openrouter.ai/docs/guides/overview/multimodal/pdfs . Incomplete or unreadable transcriptions require teacher review. No external queue or new schema migration is needed: jobs use the existing bulk grading tables.

Validation: frontend/backend TypeScript checks and backend lifecycle coverage for ownership, idempotency, the 45-file limit, automatic/private grading, uncertain/manual matching, duplicate protection and assignment deletion. Live provider accuracy still depends on handwriting quality and should be reviewed before releasing grades.
