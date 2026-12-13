import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ImagePlus, RefreshCw, Trash2, X } from 'lucide-react';
import { uploadItemImage, useArchiveItem, useDeleteImage, useInventoryItem, useSaveItem, useUploadImage, useVerifyStock, type ItemInput } from '../../api/inventory';
import { PartLabel } from '../../components/inventory/PartLabel';
import { preparePhoto } from '../../lib/images';
import { ApiError, uploadUrl } from '../../api/client';
import type { InventoryItem } from '../../api/types';
import { PageHeader } from '../../components/ui/PageHeader';
import { Field } from '../../components/ui/Field';
import { SpecEditor, specRowsToPayload, type SpecRow } from '../../components/ui/SpecEditor';
import { StatusBadge, StockConfidenceBadge } from '../../components/ui/Badges';
import { ConfirmDialog } from '../../components/ui/Dialog';
import { Alert, ErrorState, LoadingBlock } from '../../components/ui/States';
import { useToast } from '../../components/ui/Toast';
import { CATEGORIES, CONDITION_LABEL, STOCK_STATUS } from '../../lib/labels';
import { date } from '../../lib/format';

interface FormState {
  name: string;
  manufacturer: string;
  partNumber: string;
  modelNumber: string;
  sku: string;
  category: string;
  description: string;
  condition: 'new' | 'used' | 'refurbished';
  conditionNotes: string;
  quantityAvailable: string;
  minOrderQuantity: string;
  unit: string;
  price: string;
  currency: string;
  visibility: 'network' | 'private';
  storageLocation: string;
  markUnavailable: boolean;
  confirmStock: boolean;
}

const empty: FormState = {
  name: '', manufacturer: '', partNumber: '', modelNumber: '', sku: '', category: '', description: '', condition: 'new', conditionNotes: '',
  quantityAvailable: '', minOrderQuantity: '1', unit: 'pcs', price: '', currency: 'INR', visibility: 'network', storageLocation: '', markUnavailable: false, confirmStock: true,
};

function fromItem(i: InventoryItem): FormState {
  return {
    name: i.name, manufacturer: i.manufacturer ?? '', partNumber: i.partNumber ?? '', modelNumber: i.modelNumber ?? '', sku: i.sku ?? '', category: i.category,
    description: i.description ?? '', condition: i.condition, conditionNotes: i.conditionNotes ?? '', quantityAvailable: String(i.quantityAvailable),
    minOrderQuantity: String(i.minOrderQuantity), unit: i.unit, price: i.priceMinor == null ? '' : String(i.priceMinor / 100), currency: i.currency,
    visibility: i.visibility, storageLocation: i.storageLocation ?? '', markUnavailable: i.status === 'unavailable' && i.quantityAvailable > 0, confirmStock: false,
  };
}

export default function InventoryFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const { data: item, isLoading, error } = useInventoryItem(id);
  if (isEdit && isLoading) return <LoadingBlock />;
  if (isEdit && (error || !item)) return <ErrorState error={error} />;
  if (isEdit && item && !item.isOwn) return <ErrorState error={new ApiError(404, 'NOT_FOUND', 'Not found')} />;
  return <ItemForm key={item?.id ?? 'new'} item={item} />;
}

function ItemForm({ item }: { item?: InventoryItem }) {
  const nav = useNavigate();
  const toast = useToast();
  const [f, setF] = useState<FormState>(item ? fromItem(item) : empty);
  const [specs, setSpecs] = useState<SpecRow[]>(item ? item.specs.map((s) => ({ label: s.label, value: s.value, unit: s.unit ?? '' })) : []);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmArchive, setConfirmArchive] = useState(false);
  /** Photos chosen while adding a new part; uploaded right after it is created. */
  const [pending, setPending] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const save = useSaveItem(item?.id);
  const archive = useArchiveItem();
  const verify = useVerifyStock();
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((x) => ({ ...x, [k]: v }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (f.name.trim().length < 2) errs.name = 'Part name is required.';
    if (!f.category) errs.category = 'Select a category.';
    if (f.quantityAvailable === '' || !Number.isInteger(Number(f.quantityAvailable)) || Number(f.quantityAvailable) < 0) errs.quantityAvailable = 'Enter a whole number of 0 or more.';
    if (f.price !== '' && (Number.isNaN(Number(f.price)) || Number(f.price) < 0)) errs.price = 'Enter a valid price.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const body: Partial<ItemInput> = {
      name: f.name.trim(), manufacturer: f.manufacturer || null, partNumber: f.partNumber || null, modelNumber: f.modelNumber || null, sku: f.sku || null,
      category: f.category, description: f.description || null, condition: f.condition, conditionNotes: f.conditionNotes || null,
      quantityAvailable: Number(f.quantityAvailable), minOrderQuantity: Number(f.minOrderQuantity || 1), unit: f.unit || 'pcs',
      price: f.price === '' ? null : Number(f.price), currency: f.currency.toUpperCase(), visibility: f.visibility, storageLocation: f.storageLocation || null,
      specs: specRowsToPayload(specs), confirmStock: f.confirmStock, markUnavailable: f.markUnavailable,
    };
    save.mutate(body, {
      onSuccess: async (saved) => {
        if (!item && pending.length) {
          setUploading(true);
          let failed = 0;
          for (const file of pending) await uploadItemImage(saved.id, file).catch(() => (failed += 1));
          setUploading(false);
          if (failed) toast.error(`${failed} photo${failed > 1 ? 's' : ''} could not be uploaded. Add them again on the part's page.`);
        }
        toast.success(item ? 'Listing updated.' : 'Part listed. Its QR label is ready below.');
        nav(`/app/inventory/${saved.id}`, { replace: true });
      },
      onError: (err) => {
        if (err instanceof ApiError) setErrors(err.fieldErrors());
        toast.error(err);
      },
    });
  };

  return (
    <>
      <PageHeader
        crumbs={[{ label: 'Inventory', to: '/app/inventory' }, { label: item ? item.name : 'Add part' }]}
        title={item ? item.name : 'Add a part'}
        meta={item && (
          <div className="cluster">
            <StatusBadge status={STOCK_STATUS[item.status]} />
            <StockConfidenceBadge confidence={item.stockConfidence} />
            {(item.quantityReserved ?? 0) > 0 && <span className="badge">{item.quantityReserved} reserved for accepted orders</span>}
          </div>
        )}
        actions={item && (
          <>
            <button type="button" className="btn" disabled={verify.isPending} onClick={() => verify.mutate(item.id, { onSuccess: () => toast.success('Stock count confirmed.'), onError: (e) => toast.error(e) })}>
              <RefreshCw /> Confirm stock today
            </button>
            <button type="button" className="btn btn--danger" onClick={() => setConfirmArchive(true)}><Trash2 /> Remove</button>
          </>
        )}
      />
      <form onSubmit={submit} noValidate className="panel">
        <div className="panel__body">
          <section className="form-section">
            <div className="form-section__intro"><h2>Identification</h2><p>The manufacturer part number is the strongest matching signal. Enter it exactly as printed.</p></div>
            <div className="form-grid">
              <Field label="Part name" required error={errors.name} className="span-all">
                <input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="Deep groove ball bearing" />
              </Field>
              <Field label="Manufacturer" error={errors.manufacturer}><input className="input" value={f.manufacturer} onChange={(e) => set('manufacturer', e.target.value)} placeholder="SKF" /></Field>
              <Field label="Manufacturer part number" error={errors.partNumber}><input className="input input--mono" value={f.partNumber} onChange={(e) => set('partNumber', e.target.value)} placeholder="6205-2RS1" /></Field>
              <Field label="Model"><input className="input input--mono" value={f.modelNumber} onChange={(e) => set('modelNumber', e.target.value)} /></Field>
              <Field label="Internal SKU" hint="Private to your organization."><input className="input input--mono" value={f.sku} onChange={(e) => set('sku', e.target.value)} /></Field>
              <Field label="Category" required error={errors.category}>
                <select className="select" value={f.category} onChange={(e) => set('category', e.target.value)}>
                  <option value="">Select…</option>
                  {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                </select>
              </Field>
              <Field label="Description" className="span-all"><textarea className="textarea" value={f.description} onChange={(e) => set('description', e.target.value)} /></Field>
            </div>
          </section>
          <section className="form-section">
            <div className="form-section__intro"><h2>Technical specifications</h2><p>Dimensions and ratings used to check compatibility. Include units — PARTLINK converts mm/in, kW/hp, bar/psi.</p></div>
            <SpecEditor rows={specs} onChange={setSpecs} />
          </section>
          <section className="form-section">
            <div className="form-section__intro"><h2>Condition</h2><p>Used and refurbished parts are always labelled as such to buyers.</p></div>
            <div className="stack">
              <div className="chip-toggle" role="group" aria-label="Condition">
                {(['new', 'refurbished', 'used'] as const).map((c) => (
                  <button key={c} type="button" aria-pressed={f.condition === c} onClick={() => set('condition', c)}>{CONDITION_LABEL[c]}</button>
                ))}
              </div>
              {f.condition !== 'new' && (
                <Field label="Condition details" hint="Tests performed, wear, hours in service, what was replaced.">
                  <textarea className="textarea" value={f.conditionNotes} onChange={(e) => set('conditionNotes', e.target.value)} />
                </Field>
              )}
            </div>
          </section>
          <section className="form-section">
            <div className="form-section__intro"><h2>Stock & price</h2><p>Changing the on-hand quantity records a stock verification.</p></div>
            <div className="form-grid form-grid--3">
              <Field label="On-hand quantity" required error={errors.quantityAvailable}><input className="input" type="number" min={0} inputMode="numeric" value={f.quantityAvailable} onChange={(e) => set('quantityAvailable', e.target.value)} /></Field>
              <Field label="Unit"><input className="input" value={f.unit} onChange={(e) => set('unit', e.target.value)} /></Field>
              <Field label="Minimum order"><input className="input" type="number" min={1} inputMode="numeric" value={f.minOrderQuantity} onChange={(e) => set('minOrderQuantity', e.target.value)} /></Field>
              <Field label="Unit price" error={errors.price} hint="Indicative; final price is set in quotations."><input className="input" inputMode="decimal" value={f.price} onChange={(e) => set('price', e.target.value)} /></Field>
              <Field label="Currency" error={errors.currency}><input className="input input--mono" maxLength={3} value={f.currency} onChange={(e) => set('currency', e.target.value.toUpperCase())} /></Field>
              <Field label="Storage location" hint="Private."><input className="input" value={f.storageLocation} onChange={(e) => set('storageLocation', e.target.value)} placeholder="Store 2, Rack B-4" /></Field>
            </div>
            <div className="stack-sm" style={{ marginTop: 'var(--s-4)' }}>
              <label className="check">
                <input type="checkbox" checked={f.confirmStock} onChange={(e) => set('confirmStock', e.target.checked)} />
                <span className="check__text">I confirm this quantity was physically counted today<small>{item?.lastVerifiedAt ? `Last confirmed ${date(item.lastVerifiedAt)}.` : 'Without confirmation the listing shows as “pending verification”.'}</small></span>
              </label>
              <label className="check">
                <input type="checkbox" checked={f.markUnavailable} onChange={(e) => set('markUnavailable', e.target.checked)} />
                <span className="check__text">Temporarily unavailable<small>Hide from matching without deleting the listing.</small></span>
              </label>
            </div>
          </section>
          <section className="form-section">
            <div className="form-section__intro"><h2>Visibility</h2><p>Private listings are visible only to your organization.</p></div>
            <div className="chip-toggle" role="group" aria-label="Visibility">
              <button type="button" aria-pressed={f.visibility === 'network'} onClick={() => set('visibility', 'network')}>Network — discoverable</button>
              <button type="button" aria-pressed={f.visibility === 'private'} onClick={() => set('visibility', 'private')}>Private</button>
            </div>
          </section>
          {item ? <ImagesSection item={item} /> : <PendingPhotos files={pending} onChange={setPending} />}
          {item?.code && (
            <section className="form-section">
              <div className="form-section__intro">
                <h2>QR label</h2>
                <p>Stick it on the part or its shelf. Anyone who scans it sees the part&rsquo;s details; price and stock are shown to signed-in members only.</p>
              </div>
              <PartLabel part={{ code: item.code, name: item.name, manufacturer: item.manufacturer, partNumber: item.partNumber }} />
            </section>
          )}
          <div className="form-actions">
            <button type="button" className="btn" onClick={() => nav('/app/inventory')}>Cancel</button>
            <button type="submit" className="btn btn--primary" disabled={save.isPending || uploading}>
              {(save.isPending || uploading) && <span className="spinner" aria-hidden />}{' '}
              {uploading ? 'Uploading photos…' : item ? 'Save changes' : 'Add to inventory'}
            </button>
          </div>
          {!item && <p className="text-xs text-muted" style={{ marginTop: 8, textAlign: 'right' }}>A QR label is created for the part as soon as you add it.</p>}
        </div>
      </form>
      {item && (
        <ConfirmDialog
          open={confirmArchive}
          title="Remove this listing?"
          confirmLabel="Remove listing"
          tone="danger"
          busy={archive.isPending}
          onClose={() => setConfirmArchive(false)}
          onConfirm={() =>
            archive.mutate(item.id, {
              onSuccess: () => { toast.success('Listing removed.'); nav('/app/inventory', { replace: true }); },
              onError: (e) => { toast.error(e); setConfirmArchive(false); },
            })
          }
        >
          <p><strong>{item.name}</strong> will no longer be discoverable. Past quotations and transactions keep their records.</p>
        </ConfirmDialog>
      )}
    </>
  );
}

function ImagesSection({ item }: { item: InventoryItem }) {
  const upload = useUploadImage(item.id);
  const del = useDeleteImage(item.id);
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setError(null), [item.images.length]);
  const onFiles = async (list: FileList | null) => {
    const files = [...(list ?? [])].slice(0, 6 - item.images.length);
    if (!files.length) return;
    setBusy(true);
    setError(null);
    let added = 0;
    for (const file of files) {
      try {
        await upload.mutateAsync(await preparePhoto(file));
        added += 1;
      } catch (e) {
        setError(e instanceof Error ? e.message : 'A photo could not be uploaded.');
      }
    }
    setBusy(false);
    if (added) toast.success(added > 1 ? `${added} photos added.` : 'Photo added.');
  };
  return (
    <section className="form-section">
      <div className="form-section__intro"><h2>Photos</h2><p>Up to 6 photos (JPEG, PNG or WebP). Large phone photos are resized automatically. Photograph the part number marking where possible.</p></div>
      <div className="stack">
        {error && <Alert tone="danger">{error}</Alert>}
        <div className="image-grid">
          {item.images.map((im) => (
            <figure key={im.id} className="image-tile">
              <img src={uploadUrl(im.url)!} alt={`Photo of ${item.name}`} loading="lazy" />
              <button type="button" className="btn btn--icon btn--sm image-tile__remove" aria-label="Remove photo" onClick={() => del.mutate(im.id)}><X /></button>
            </figure>
          ))}
          {item.images.length < 6 && (
            <button type="button" className="image-add" onClick={() => input.current?.click()} disabled={busy}>
              {busy ? <span className="spinner" /> : <ImagePlus aria-hidden />}
              <span>{busy ? 'Uploading…' : 'Add photos'}</span>
            </button>
          )}
        </div>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { void onFiles(e.target.files); e.target.value = ''; }} />
      </div>
    </section>
  );
}

/** Photo picker for a part that does not exist yet: photos are resized now and uploaded after saving. */
function PendingPhotos({ files, onChange }: { files: File[]; onChange: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  const add = async (list: FileList | null) => {
    const chosen = [...(list ?? [])].slice(0, 6 - files.length);
    if (!chosen.length) return;
    setBusy(true);
    setError(null);
    const ready: File[] = [];
    for (const file of chosen) {
      try {
        ready.push(await preparePhoto(file));
      } catch (e) {
        setError(e instanceof Error ? e.message : 'A photo could not be read.');
      }
    }
    setBusy(false);
    onChange([...files, ...ready]);
  };

  return (
    <section className="form-section">
      <div className="form-section__intro"><h2>Photos</h2><p>Up to 6 photos (JPEG, PNG or WebP). They upload when you add the part. Photograph the part number marking where possible.</p></div>
      <div className="stack">
        {error && <Alert tone="danger">{error}</Alert>}
        <div className="image-grid">
          {previews.map((src, i) => (
            <figure key={src} className="image-tile">
              <img src={src} alt={`Selected photo ${i + 1}`} />
              <button type="button" className="btn btn--icon btn--sm image-tile__remove" aria-label="Remove photo" onClick={() => onChange(files.filter((_, j) => j !== i))}><X /></button>
            </figure>
          ))}
          {files.length < 6 && (
            <button type="button" className="image-add" onClick={() => input.current?.click()} disabled={busy}>
              {busy ? <span className="spinner" /> : <ImagePlus aria-hidden />}
              <span>{busy ? 'Preparing…' : 'Add photos'}</span>
            </button>
          )}
        </div>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
      </div>
    </section>
  );
}
