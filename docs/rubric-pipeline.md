# Confirmed rubric grading

Teachers interpret a rubric once during assignment setup and confirm its criteria and rules. They can correct the original text and interpret again; changing the text or assignment maximum invalidates the confirmation. The assignment review page lets teachers adopt or revise an interpretation for existing assignments before requesting new drafts. Published grades are not automatically changed.

Supported modes:
- Points: preserve explicit criterion maxima; their sum must equal the assignment maximum.
- Weighted: preserve percentages totaling 100; calculate the scaled total on the server.
- Levels: preserve descriptors and explicit numeric mappings. If a numeric mapping is missing, teachers must clarify it before automatic numeric grading; the system never invents one.
- Holistic: retain free-text guidance and an overall evidence-backed assessment without fabricated weighted categories.

Explicit additive penalties and caps are evaluated separately and applied by the server (penalties, then caps, bounded at zero). Unsupported or conflicting formulas must be clarified in the source rubric. Interpretation remains AI-assisted and requires teacher review: source quotations verify provenance, not semantic correctness.

The grading response must include each criterion and rule exactly once. Numeric criteria are bounded by their maxima, positive criterion scores require quoted evidence, and quoted evidence must exist verbatim in the supplied submission. Missing work may have empty evidence with an explanation. Holistic grades require evidence for positive scores. Invalid output retries once, then follows existing teacher-review failure handling. Numeric totals are calculated by the backend. Criterion explanations and quotations appear in AI feedback. A grading audit JSON snapshot stores the confirmed plan, model response, model name and grading timestamp on the submission. Matching attaches the paper before grading starts. The audit is saved on the submission when grading succeeds.

Legacy clients and assignments without a confirmed plan retain the existing grading path. New web setup flows require confirmation for nonempty rubrics. This compatibility fallback can be removed after existing clients and assignments migrate.

## Deployment

Apply PostgreSQL migrations through `017_grading_version_bigint.up.sql`, including `015_regrade_guidance.up.sql` and `016_matching_heartbeat.up.sql`. Confirmed plans live on assignments and grading audits live on submissions. SQLite initialization applies equivalent column additions. Deploy the backend before the frontend. Do not downgrade the database while this backend is serving requests.

Tests use deterministic AI fixtures to verify validation, ownership, persistence, scoring and retry behavior. They do not establish real-provider grading accuracy; calibrate against teacher-reviewed essays before relying on the new drafts.

Individual regrade requests can include up to 2,000 characters of optional teacher guidance. Migration 015 stores this guidance with the submission so retries and worker restarts retain it. The grader receives it as teacher context alongside the existing rubric; the prior draft remains available until successful replacement.

For question-based assignments, question points are authoritative. Objective answers retain deterministic scores. Each open answer is assessed against the confirmed criteria, scaled to its question points; assignment-wide penalties and caps apply once to the combined result. The audit stores these assessments separately. An AI draft cannot be released during a regrade; a teacher can explicitly publish a manual override to cancel pending grading. Edits made under a previous rubric version must be discarded and reconsidered before release.

Rubric generation is explicitly requested and accepts fractional maxima from 1 to 100. Uncertain rubric OCR requires the teacher to compare extracted criteria and point values with the original before confirming. Grading evidence uses passages bounded to 4,000 characters, independently of the rubric field limits.

Each successful grading audit snapshots the teacher context sent to the model, including assignment instructions, regrade guidance, and any validation correction. Later requests do not rewrite the previous audit. Older audits cannot recover context that was never stored. PostgreSQL CI applies every discovered migration, checks guidance and heartbeat columns, and exercises rollback of the full sequence.
