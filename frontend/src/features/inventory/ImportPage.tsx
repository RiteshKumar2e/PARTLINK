import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, CheckCircle2, FileSpreadsheet, UploadCloud } from 'lucide-react';
import { commitImport, importFields, parseImportFile, scanRegisterPhotos, validateImport, type ParsedFile, type ValidationResult } from '../../api/inventory';
import { PageHeader } from '../../components/ui/PageHeader';
import { Alert, ErrorState, LoadingBlock } from '../../components/ui/States';
import { useToast } from '../../components/ui/Toast';
import { CONDITION_LABEL, categoryLabel } from '../../lib/labels';
import { preparePhoto } from '../../lib/images';

/** Register pages keep more detail than part photos so small handwriting stays readable. */
const REGISTER_PHOTO_SIDE = 2000;
const MAX_SCAN_BYTES = 4 * 1024 * 1024;

type Step = 'upload' | 'map' | 'validate' | 'done';
const STEPS: { key: Step; label: string }[] = [
  { key: 'upload', label: 'Upload' },
  { key: 'map', label: 'Map columns' },
  { key: 'validate', label: 'Validate' },
  { key: 'done', label: 'Summary' },
];

export default function ImportPage() {
  const fields = useQuery({ queryKey: ['import-fields'], queryFn: importFields, staleTime: Infinity });
  const [step, setStep] = useState<Step>('upload');
  const [file, setFile] = useState<ParsedFile | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [currency, setCurrency] = useState('INR');
  const [confirmStock, setConfirmStock] = useState(false);
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [summary, setSummary] = useState<{ created: number; updated: number; skipped: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [scanning, setScanning] = useState(false);
  const toast = useToast();
  const qc = useQueryClient();

  useEffect(() => setError(null), [step]);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (!/\.(csv|xlsx|txt)$/i.test(f.name)) return setError('Upload a .csv or .xlsx file.');
    if (f.size > 5 * 1024 * 1024) return setError('Files are limited to 5 MB.');
    setBusy(true);
    setError(null);
    try {
      const parsed = await parseImportFile(f);
      setFile(parsed);
      setMapping(parsed.suggestedMapping);
      setStep('map');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const onPhotos = async (list: FileList | null) => {
    const picked = Array.from(list ?? []);
    if (picked.length === 0) return;
    const maxPages = fields.data?.maxScanPages ?? 5;
    if (picked.length > maxPages) return setError(`Scan up to ${maxPages} pages at a time.`);
    setScanning(true);
    setError(null);
    try {
      const photos = await Promise.all(picked.map((f) => preparePhoto(f, REGISTER_PHOTO_SIDE)));
      if (photos.reduce((n, p) => n + p.size, 0) > MAX_SCAN_BYTES) throw new Error('These photos are too large together. Scan fewer pages at a time.');
      const parsed = await scanRegisterPhotos(photos);
      setFile(parsed);
      setMapping(parsed.suggestedMapping);
      setStep('map');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setScanning(false);
    }
  };

  const missingRequired = useMemo(() => (fields.data?.fields ?? []).filter((f) => f.required && !mapping[f.key]), [fields.data, mapping]);

  const runValidation = async () => {
    if (!file) return;
    setBusy(true);
    try {
      setValidation(await validateImport({ rows: file.rows, mapping, defaultCurrency: currency }));
      setStep('validate');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const runCommit = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const res = await commitImport({ rows: file.rows, mapping, defaultCurrency: currency, confirmStock });
      setSummary(res);
      setStep('done');
      void qc.invalidateQueries({ queryKey: ['inventory'] });
      toast.success(`Imported ${res.created + res.updated} listings.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const reset = () => { setFile(null); setMapping({}); setValidation(null); setSummary(null); setStep('upload'); };
  const stepIdx = STEPS.findIndex((s) => s.key === step);

  return (
    <>
      <PageHeader crumbs={[{ label: 'Inventory', to: '/app/inventory' }, { label: 'Import' }]} title="Import inventory" subtitle="Upload a CSV or Excel sheet (or a photo of your paper stock register), map its columns to PARTLINK fields, review validation errors, then import the valid rows." />
      <ol className="import-steps" aria-label="Import progress">
        {STEPS.map((s, i) => (
          <li key={s.key} className={i < stepIdx ? 'is-done' : i === stepIdx ? 'is-current' : ''} aria-current={i === stepIdx ? 'step' : undefined}>
            <span className="import-steps__n">{i < stepIdx ? <CheckCircle2 size={14} /> : i + 1}</span>{s.label}
          </li>
        ))}
      </ol>
      {error && <div style={{ marginBottom: 'var(--s-4)' }}><Alert tone="danger" title="Something needs attention">{error}</Alert></div>}

      {step === 'upload' && (
        <div className="panel">
          <div className="panel__body stack">
            <div className="import-sources">
            <label
              className={`dropzone${drag ? ' is-drag' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); void onFile(e.dataTransfer.files[0]); }}
            >
              {busy ? <LoadingBlock label="Reading file…" /> : (
                <>
                  <UploadCloud aria-hidden />
                  <strong>Drop a .csv or .xlsx file, or click to browse</strong>
                  <span className="text-sm text-muted">First row must contain column headers. Up to {fields.data?.maxRows ?? 2000} rows, 5 MB.</span>
                </>
              )}
              <input type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => void onFile(e.target.files?.[0])} className="visually-hidden" disabled={busy || scanning} />
            </label>
            {fields.data?.scanEnabled && (
              <label className="dropzone dropzone--scan">
                {scanning ? <LoadingBlock label="Reading the register… this can take up to a minute" /> : (
                  <>
                    <Camera aria-hidden />
                    <strong>Stock kept in a paper register? Take a photo</strong>
                    <span className="text-sm text-muted">Handwritten or printed. Up to {fields.data.maxScanPages} pages at once. Hold the camera straight over a flat, well-lit page.</span>
                  </>
                )}
                <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" multiple onChange={(e) => { void onPhotos(e.target.files); e.target.value = ''; }} className="visually-hidden" disabled={busy || scanning} />
              </label>
            )}
            </div>
            <div className="import-help">
              <h3>Expected columns</h3>
              {fields.isLoading ? <LoadingBlock /> : fields.error ? <ErrorState error={fields.error} /> : (
                <ul>
                  {fields.data!.fields.map((f) => <li key={f.key}><span className="code">{f.label}</span>{f.required && <span className="badge badge--amber">required</span>}</li>)}
                </ul>
              )}
              <p className="text-sm text-muted">Specifications go in one column as <span className="code">Bore=25 mm; OD=52 mm; Seal=2RS</span>. Rows with an existing part number and condition update that listing instead of duplicating it.</p>
            </div>
          </div>
        </div>
      )}

      {step === 'map' && file && fields.data && (
        <div className="panel">
          <div className="panel__header">
            <h2 className="panel__title cluster"><FileSpreadsheet size={16} aria-hidden /> {file.fileName} <span className="text-muted text-sm">· {file.rows.length} rows</span></h2>
          </div>
          <div className="panel__body stack">
            {file.unclearRows && <ScanNotice file={file} />}
            <div className="table-wrap">
              <table className="table table--compact">
                <thead><tr><th>PARTLINK field</th><th>Column in your file</th><th>Sample value</th></tr></thead>
                <tbody>
                  {fields.data.fields.map((fd) => (
                    <tr key={fd.key}>
                      <td>{fd.label}{fd.required && <span className="req" style={{ color: 'var(--red-700)' }}> *</span>}</td>
                      <td>
                        <select className="select" aria-label={`Column for ${fd.label}`} value={mapping[fd.key] ?? ''} onChange={(e) => setMapping((m) => { const n = { ...m }; if (e.target.value) n[fd.key] = e.target.value; else delete n[fd.key]; return n; })} aria-invalid={fd.required && !mapping[fd.key] ? true : undefined}>
                          <option value="">— Not mapped —</option>
                          {file.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                        </select>
                      </td>
                      <td className="code truncate" style={{ maxWidth: 260 }}>{mapping[fd.key] ? file.rows[0]?.[mapping[fd.key]!] ?? '' : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="form-grid">
              <div className="field">
                <label className="field__label" htmlFor="imp-cur">Default currency</label>
                <input id="imp-cur" className="input input--mono" maxLength={3} value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} />
                <span className="field__hint">Used when the file has no currency column.</span>
              </div>
            </div>
            {missingRequired.length > 0 && <Alert tone="warning">Map the required fields: {missingRequired.map((f) => f.label).join(', ')}.</Alert>}
            <div className="form-actions">
              <button type="button" className="btn" onClick={reset}>Choose another file</button>
              <button type="button" className="btn btn--primary" disabled={busy || missingRequired.length > 0} onClick={runValidation}>
                {busy && <span className="spinner" aria-hidden />} Validate rows
              </button>
            </div>
          </div>
        </div>
      )}

      {step === 'validate' && validation && (
        <div className="stack">
          <div className="metric-row">
            <div className="metric"><div className="metric__label">Rows in file</div><div className="metric__value">{validation.totalRows}</div></div>
            <div className="metric"><div className="metric__label">Ready to import</div><div className="metric__value" style={{ color: 'var(--green-700)' }}>{validation.validRows}</div></div>
            <div className="metric"><div className="metric__label">Rows with errors</div><div className="metric__value" style={{ color: validation.invalidRows ? 'var(--red-700)' : undefined }}>{validation.invalidRows}</div></div>
          </div>
          {file?.unclearRows && file.unclearRows.length > 0 && <ScanNotice file={file} />}
          {validation.errors.length > 0 && (
            <section className="panel">
              <div className="panel__header"><h2 className="panel__title">Error report</h2><span className="text-sm text-muted">Rows with errors are skipped. Fix them in your file and re-import later.</span></div>
              <div className="table-wrap" style={{ border: 0, borderRadius: 0, maxHeight: 340 }}>
                <table className="table table--compact">
                  <thead><tr><th className="num">Row</th><th>Field</th><th>Problem</th></tr></thead>
                  <tbody>
                    {validation.errors.map((e, i) => (
                      <tr key={i}><td className="num code">{e.row}</td><td className="code">{e.field}</td><td style={{ color: 'var(--red-700)' }}>{e.message}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          {validation.preview.length > 0 && (
            <section className="panel">
              <div className="panel__header"><h2 className="panel__title">Preview of valid rows</h2><span className="text-sm text-muted">First {validation.preview.length}</span></div>
              <div className="table-wrap" style={{ border: 0, borderRadius: 0 }}>
                <table className="table table--compact">
                  <thead><tr><th className="num">Row</th><th>Part</th><th>Category</th><th>Condition</th><th className="num">Qty</th><th>Specs</th></tr></thead>
                  <tbody>
                    {validation.preview.map((p) => (
                      <tr key={p.row}>
                        <td className="num code">{p.row}</td>
                        <td><div className="cell-title">{p.name}</div><div className="cell-sub">{p.manufacturer} {p.partNumber && <span className="code">{p.partNumber}</span>}</div></td>
                        <td>{categoryLabel(p.category)}</td>
                        <td>{CONDITION_LABEL[p.condition as keyof typeof CONDITION_LABEL]}</td>
                        <td className="num">{p.quantityAvailable}</td>
                        <td className="text-xs text-muted">{p.specs.length ? p.specs.map((s) => `${s.label} ${s.value}`).join(' · ') : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          <div className="panel"><div className="panel__body">
            <label className="check">
              <input type="checkbox" checked={confirmStock} onChange={(e) => setConfirmStock(e.target.checked)} />
              <span className="check__text">These quantities reflect a physical stock count made today<small>Leave unchecked if the sheet is older; listings will show as “pending verification” until confirmed.</small></span>
            </label>
          </div></div>
          <div className="form-actions" style={{ borderTop: 0, paddingTop: 0 }}>
            <button type="button" className="btn" onClick={() => setStep('map')}>Back to mapping</button>
            <button type="button" className="btn btn--primary" disabled={busy || validation.validRows === 0} onClick={runCommit}>
              {busy && <span className="spinner" aria-hidden />} Import {validation.validRows} valid row{validation.validRows === 1 ? '' : 's'}
            </button>
          </div>
        </div>
      )}

      {step === 'done' && summary && (
        <div className="panel"><div className="panel__body stack">
          <Alert tone="success" title="Import complete">
            {summary.created} new listing{summary.created === 1 ? '' : 's'} created, {summary.updated} updated{summary.skipped ? `, ${summary.skipped} row${summary.skipped === 1 ? '' : 's'} skipped due to errors` : ''}.
          </Alert>
          <div className="cluster">
            <Link to="/app/inventory" className="btn btn--primary">View inventory</Link>
            <button type="button" className="btn" onClick={reset}>Import another file</button>
          </div>
        </div></div>
      )}
    </>
  );
}

/** Shown after a register photo scan: which rows the reader was unsure of, so they get checked before import. */
function ScanNotice({ file }: { file: ParsedFile }) {
  const unclear = file.unclearRows ?? [];
  return (
    <Alert tone={unclear.length ? 'warning' : 'info'} title={`Read ${file.rows.length} line${file.rows.length === 1 ? '' : 's'} from the register`}>
      {unclear.length
        ? `Rows ${unclear.join(', ')} were hard to read. Check their part numbers and quantities in the preview before importing.`
        : 'Check the preview against the page before importing.'}
      {file.notes ? ` ${file.notes}` : ''}
    </Alert>
  );
}
