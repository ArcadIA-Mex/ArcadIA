# Confirmed rubric grading

Teachers interpret a rubric once during assignment setup and confirm its criteria and rules. They can correct the original text and interpret again; changing the text or assignment maximum invalidates the confirmation. The assignment review page lets teachers adopt or revise an interpretation for existing assignments before requesting new drafts. Published grades are not automatically changed.

Supported modes:
- Points: preserve explicit criterion maxima; their sum must equal the assignment maximum.
- Weighted: preserve percentages totaling 100; calculate the scaled total on the server.
- Levels: preserve descriptors and explicit numeric mappings. If a numeric mapping is missing, teachers must clarify it before automatic numeric grading; the system never invents one.
- Holistic: retain free-text guidance and an overall evidence-backed assessment without fabricated weighted categories.

Explicit additive penalties and caps are evaluated separately and applied by the server (penalties, then caps, bounded at zero). Unsupported or conflicting formulas must be clarified in the source rubric. Interpretation remains AI-assisted and requires teacher review: source quotations verify provenance, not semantic correctness.

The grading response must include each criterion and rule exactly once. Numeric criteria are bounded by their maxima, positive criterion scores require quoted evidence, and quoted evidence must exist verbatim in the supplied submission. Missing work may have empty evidence with an explanation. Holistic grades require evidence for positive scores. Invalid output retries once, then follows existing teacher-review failure handling. Numeric totals are calculated by the backend. Criterion explanations and quotations appear in AI feedback. A grading audit JSON snapshot stores the confirmed plan, model response, model name and grading timestamp on the submission; bulk documents carry the snapshot until matched.

Legacy clients and assignments without a confirmed plan retain the existing grading path. New web setup flows require confirmation for nonempty rubrics. This compatibility fallback can be removed after existing clients and assignments migrate.

## Deployment

Apply PostgreSQL migration `011_rubric_plan.up.sql` before deploying the updated backend. It adds `published_assignments.rubric_plan` and `grading_audit` to submissions and bulk documents. SQLite initialization applies equivalent column additions. Deploy the backend before the frontend. Do not downgrade the database while this backend is serving requests.

Tests use deterministic AI fixtures to verify validation, ownership, persistence, scoring and retry behavior. They do not establish real-provider grading accuracy; calibrate against teacher-reviewed essays before relying on the new drafts.
