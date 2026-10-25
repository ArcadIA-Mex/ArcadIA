import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, FileSpreadsheet } from 'lucide-react';
import { messageForError } from '@/api';
import type { RosterImportResult } from '@/api/proposed';
import { roster } from '@/api/proposed';
import { FileDrop } from '@/features/files/FileDrop';
import { gradeKey, useI18n } from '@/i18n';
import { toCsv } from '@/lib/csv';
import { downloadText } from '@/lib/download';
import type { Column } from '@/ui';
import { Badge, Button, Checkbox, Dialog, FormError, Muted, Stack, Table, useToast } from '@/ui';
import type { ParsedRosterRow, RosterIssue } from './roster';
import { parseRoster, rosterTemplate } from './roster';

type Stage = { kind: 'pick'; error?: string } | { kind: 'preview'; rows: ParsedRosterRow[] } | { kind: 'done'; rows: ParsedRosterRow[]; result: RosterImportResult };

/** #54: CSV roster import. Rows are checked in the browser, then by the server (dry run), then created. */
export function RosterImportDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [stage, setStage] = useState<Stage>({ kind: 'pick' });
  const [onlyErrors, setOnlyErrors] = useState(false);

  const issueText = (i: RosterIssue) => {
    switch (i.code) {
      case 'required':
        return t('roster.errors.required', { field: i.field ? t(`roster.fields.${i.field}`) : '' });
      case 'duplicate':
        return t('roster.errors.duplicate', { row: i.detail ?? '' });
      case 'server':
        return t('roster.errors.server', { message: i.detail ?? '' });
      default:
        return t(`roster.errors.${i.code}`);
    }
  };

  const valid = (rows: ParsedRosterRow[]) => rows.filter((r) => r.value && r.issues.length === 0);
  const payload = (rows: ParsedRosterRow[]) => valid(rows).map((r) => ({ ...r.value!, row: r.row }));

  /** Merges the server's per-row errors into the parsed rows. */
  const withServerErrors = (rows: ParsedRosterRow[], result: RosterImportResult) =>
    rows.map((r) => {
      const extra = result.errors.filter((e) => e.row === r.row).map((e): RosterIssue => ({ field: e.field, code: 'server', detail: e.message }));
      return extra.length ? { ...r, value: null, issues: [...r.issues, ...extra] } : r;
    });

  const dryRun = useMutation({
    mutationFn: (rows: ParsedRosterRow[]) => roster.import(payload(rows), true),
    onSuccess: (result, rows) => setStage({ kind: 'preview', rows: withServerErrors(rows, result) }),
  });

  const commit = useMutation({
    mutationFn: (rows: ParsedRosterRow[]) => roster.import(payload(rows), false),
    onSuccess: (result, rows) => {
      const merged = withServerErrors(rows, result);
      setStage({ kind: 'done', rows: merged, result });
      toast.success(t('roster.done', { n: result.created }));
      void qc.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
    onError: (err) => toast.error(messageForError(err, t('errors.generic'))),
  });

  async function onFiles([file]: File[]) {
    if (!file) return;
    const parsed = parseRoster(await file.text());
    if (!parsed.ok) {
      const error =
        parsed.reason === 'columns'
          ? t('roster.missingColumns', { columns: (parsed.missing ?? []).join(', ') })
          : parsed.reason === 'tooMany'
            ? t('roster.tooMany')
            : t('roster.empty');
      return setStage({ kind: 'pick', error });
    }
    setStage({ kind: 'preview', rows: parsed.rows });
    setOnlyErrors(false);
    if (valid(parsed.rows).length) dryRun.mutate(parsed.rows);
  }

  function downloadErrors(rows: ParsedRosterRow[]) {
    const lines = rows.flatMap((r) =>
      r.issues.map((i) => [r.row, i.field ? t(`roster.fields.${i.field}`) : '', issueText(i), r.raw.nombre, r.raw.apellido, r.raw.email]),
    );
    downloadText(t('roster.errorReportFile'), toCsv([['fila', 'campo', 'error', 'nombre', 'apellido', 'email'], ...lines]));
  }

  function downloadCodes(result: RosterImportResult) {
    downloadText(t('roster.codesFile'), toCsv([['fila', 'email', 'codigo'], ...result.accounts.map((a) => [a.row, a.email, a.activation_code])]));
  }

  const columns: Column<ParsedRosterRow>[] = [
    { key: 'row', header: t('roster.colRow'), numeric: true, render: (r) => r.row },
    {
      key: 'status',
      header: t('roster.colStatus'),
      render: (r) =>
        r.issues.length === 0 ? (
          <Badge tone="success">{t('roster.ok')}</Badge>
        ) : (
          <ul style={{ margin: 0, paddingLeft: 'var(--space-4)', minWidth: '12rem', color: 'var(--color-danger)' }}>
            {r.issues.map((i, k) => (
              <li key={k}>{issueText(i)}</li>
            ))}
          </ul>
        ),
    },
    { key: 'name', header: t('roster.colName'), render: (r) => `${r.raw.nombre} ${r.raw.apellido}`.trim() || '—' },
    { key: 'email', header: t('roster.colEmail'), render: (r) => r.raw.email || '—' },
    { key: 'role', header: t('roster.colRole'), render: (r) => r.value?.rol ?? (r.raw.rol || '—') },
    {
      key: 'group',
      header: t('roster.colGroup'),
      render: (r) => (
        <span style={{ whiteSpace: 'nowrap' }}>
          {r.value?.grado ? `${t(gradeKey(r.value.grado))} · ${r.value.grupo ?? ''}` : [r.raw.grado, r.raw.grupo].filter(Boolean).join(' · ') || '—'}
        </span>
      ),
    },
  ];

  const close = (
    <Button variant="ghost" onClick={onClose}>
      {stage.kind === 'done' ? t('ui.close') : t('ui.cancel')}
    </Button>
  );

  if (stage.kind === 'pick') {
    return (
      <Dialog open wide onClose={onClose} title={t('roster.title')} actions={close}>
        <Stack gap={4}>
          <p>{t('roster.intro')}</p>
          <Muted>{t('roster.columns')}</Muted>
          <Muted>{t('roster.grades')}</Muted>
          <div>
            <Button variant="secondary" size="sm" icon={<Download size={16} />} onClick={() => downloadText(t('roster.templateFile'), rosterTemplate())}>
              {t('roster.template')}
            </Button>
          </div>
          <FileDrop label={t('roster.drop')} hint={t('roster.dropHint')} accept=".csv" maxBytes={1024 * 1024} onFiles={onFiles} onReject={(m) => setStage({ kind: 'pick', error: m })} />
          <FormError>{stage.error}</FormError>
        </Stack>
      </Dialog>
    );
  }

  const rows = stage.rows;
  const errorRows = rows.filter((r) => r.issues.length > 0);
  const ready = valid(rows).length;
  const shown = onlyErrors ? errorRows : rows;

  if (stage.kind === 'done') {
    const { result } = stage;
    return (
      <Dialog
        open
        wide
        onClose={onClose}
        title={t('roster.title')}
        actions={
          <>
            {errorRows.length > 0 && (
              <Button variant="secondary" icon={<Download size={16} />} onClick={() => downloadErrors(rows)}>
                {t('roster.errorReport')}
              </Button>
            )}
            {result.accounts.length > 0 && (
              <Button icon={<Download size={16} />} onClick={() => downloadCodes(result)}>
                {t('roster.codes')}
              </Button>
            )}
            {close}
          </>
        }
      >
        <Stack gap={3}>
          <p role="status">
            <strong>{t('roster.done', { n: result.created })}</strong>
          </p>
          {errorRows.length > 0 && <Muted>{t('roster.skipped', { n: errorRows.length })}</Muted>}
          {result.accounts.length > 0 && <Muted>{t('roster.codesNote')}</Muted>}
        </Stack>
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={t('roster.title')}
      actions={
        <>
          <Button variant="ghost" icon={<FileSpreadsheet size={16} />} onClick={() => setStage({ kind: 'pick' })}>
            {t('roster.another')}
          </Button>
          {errorRows.length > 0 && (
            <Button variant="secondary" icon={<Download size={16} />} onClick={() => downloadErrors(rows)}>
              {t('roster.errorReport')}
            </Button>
          )}
          <Button onClick={() => commit.mutate(rows)} loading={commit.isPending} disabled={ready === 0 || dryRun.isPending || dryRun.isError}>
            {commit.isPending ? t('roster.importing') : t('roster.import', { n: ready })}
          </Button>
        </>
      }
    >
      <Stack gap={3}>
        <p role="status">{t('roster.summary', { total: rows.length, valid: ready, errors: errorRows.length })}</p>
        {dryRun.isPending && <Muted aria-live="polite">{t('roster.checking')}</Muted>}
        {dryRun.isError && (
          <FormError>
            {t('roster.checkFailed')} {messageForError(dryRun.error, t('errors.generic'))}{' '}
            <Button variant="ghost" size="sm" onClick={() => dryRun.mutate(rows)}>
              {t('ui.retry')}
            </Button>
          </FormError>
        )}
        {errorRows.length > 0 && (
          <>
            <Muted>{t('roster.skipNote')}</Muted>
            <Checkbox label={t('roster.onlyErrors')} checked={onlyErrors} onChange={(e) => setOnlyErrors(e.target.checked)} />
          </>
        )}
        <Table caption={t('roster.caption')} columns={columns} rows={shown} rowKey={(r) => String(r.row)} emptyText={t('roster.empty')} />
      </Stack>
    </Dialog>
  );
}
