import { PasswordInput } from '../../components/ui/PasswordInput';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Copy, Send, Trash2, UserPlus } from 'lucide-react';
import { useBusinessInvitations, useInviteBusiness } from '../../api/areas';
import { IndustrialAreaInput } from '../../components/ui/IndustrialAreaInput';
import { changePassword, resendVerification, useDeleteAccount, useMe } from '../../api/auth';
import { ApiError } from '../../api/client';
import { useInviteMember, useMyOrg, useRemoveMember, useUpdateOrg } from '../../api/network';
import type { OrgProfile } from '../../api/types';
import { PageHeader } from '../../components/ui/PageHeader';
import { Badge, VerifiedMark } from '../../components/ui/Badges';
import { ConfirmDialog, Dialog } from '../../components/ui/Dialog';
import { Field } from '../../components/ui/Field';
import { LocationPicker } from '../../components/map/NetworkMap';
import { Alert, ErrorState, LoadingBlock } from '../../components/ui/States';
import { useToast } from '../../components/ui/Toast';
import { AddressFields, type Address } from '../../components/ui/AddressFields';
import { isIndia } from '../../lib/india';
import { ORG_TYPE_LABEL } from '../../lib/labels';
import { relative } from '../../lib/format';

type Tab = 'organization' | 'members' | 'invite' | 'account';

export default function SettingsPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) ?? 'organization';
  const { data: me } = useMe();
  const { data: org, isLoading, error, refetch } = useMyOrg();
  const isAdmin = me?.user.memberRole === 'admin';

  return (
    <>
      <PageHeader title="Settings" subtitle="Your organization profile, team and account security." />
      <div className="tabs" role="tablist" style={{ marginBottom: 'var(--s-5)' }}>
        {(['organization', 'members', 'invite', 'account'] as Tab[]).map((t) => (
          <button key={t} type="button" role="tab" className="tab" aria-selected={tab === t} onClick={() => setParams({ tab: t }, { replace: true })}>
            {t === 'organization' ? 'Organization' : t === 'members' ? 'Team' : t === 'invite' ? 'Invite businesses' : 'Account'}
          </button>
        ))}
      </div>
      {tab === 'account' ? (
        <AccountSettings />
      ) : tab === 'invite' ? (
        <InviteBusinesses />
      ) : isLoading ? (
        <LoadingBlock />
      ) : error || !org ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : tab === 'organization' ? (
        <OrgSettings org={org} canEdit={isAdmin} />
      ) : (
        <MemberSettings org={org} canEdit={isAdmin} myId={me?.user.id} />
      )}
    </>
  );
}

function OrgSettings({ org, canEdit }: { org: OrgProfile; canEdit: boolean }) {
  const update = useUpdateOrg();
  const toast = useToast();
  const init = () => ({
    name: org.name,
    description: org.description ?? '',
    contactEmail: org.contactEmail ?? '',
    phone: org.phone ?? '',
    website: org.website ?? '',
    registrationNumber: org.registrationNumber ?? '',
    addressLine: org.addressLine ?? '',
    city: org.city ?? '',
    region: org.region ?? '',
    country: org.country ?? '',
    postalCode: org.postalCode ?? '',
    industrialArea: org.industrialArea ?? '',
  });
  const [f, setF] = useState(init);
  const [loc, setLoc] = useState(org.latitude != null && org.longitude != null ? { lat: org.latitude, lng: org.longitude } : null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => { setF(init()); setLoc(org.latitude != null && org.longitude != null ? { lat: org.latitude, lng: org.longitude } : null); }, [org]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: keyof ReturnType<typeof init>, v: string) => setF((x) => ({ ...x, [k]: v }));
  const patchAddress = useCallback((p: Partial<Address>) => setF((x) => ({ ...x, ...p })), []);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (f.name.trim().length < 2) errs.name = 'Organization name is required.';
    if (isIndia(f.country) && !f.region.trim()) errs.region = 'Select your state.';
    if (!f.city.trim()) errs.city = 'City is required.';
    if (f.country.trim().length < 2) errs.country = 'Country is required.';
    if (!loc) errs.location = 'Place your site on the map.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    update.mutate(
      {
        name: f.name.trim(),
        description: f.description || null,
        contactEmail: f.contactEmail || null,
        phone: f.phone || null,
        website: f.website || null,
        registrationNumber: f.registrationNumber || null,
        addressLine: f.addressLine,
        city: f.city.trim(),
        region: f.region,
        country: f.country.trim(),
        postalCode: f.postalCode,
        industrialArea: f.industrialArea,
        latitude: loc!.lat,
        longitude: loc!.lng,
      } as Partial<OrgProfile>,
      {
        onSuccess: () => toast.success('Organization profile saved.'),
        onError: (err) => { if (err instanceof ApiError) setErrors(err.fieldErrors()); toast.error(err.message); },
      },
    );
  };

  return (
    <form className="panel" onSubmit={save} noValidate>
      <div className="panel__body">
        {!canEdit && <div style={{ marginBottom: 'var(--s-4)' }}><Alert>Only organization admins can change the profile.</Alert></div>}
        <section className="form-section">
          <div className="form-section__intro">
            <h2>Verification</h2>
            <p>Verified organizations are marked across the network and ranked ahead on equal matches.</p>
          </div>
          <div className="verification-card">
            <div className="cluster"><Badge>{ORG_TYPE_LABEL[org.type]}</Badge><VerifiedMark status={org.verificationStatus} /></div>
            <p className="text-sm text-muted">
              {org.verificationStatus === 'verified'
                ? 'Your business details have been checked by the PARTLINK team.'
                : org.verificationStatus === 'rejected'
                  ? `Verification was declined${org.verificationNote ? `: ${org.verificationNote}` : '.'} Update your registration details and contact support.`
                  : 'Add your business registration number (GSTIN or CIN). The platform team reviews it before marking you verified.'}
            </p>
          </div>
        </section>
        <fieldset disabled={!canEdit} className="settings-fieldset">
          <section className="form-section">
            <div className="form-section__intro"><h2>Profile</h2><p>Shown to other organizations on your public profile and quotations.</p></div>
            <div className="form-grid">
              <Field label="Organization name" required error={errors.name} className="span-all"><input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} /></Field>
              <Field label="Description" className="span-all" error={errors.description}><textarea className="textarea" value={f.description} onChange={(e) => set('description', e.target.value)} /></Field>
              <Field label="Contact email" error={errors.contactEmail}><input className="input" type="email" value={f.contactEmail} onChange={(e) => set('contactEmail', e.target.value)} /></Field>
              <Field label="Phone" error={errors.phone}><input className="input" type="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
              <Field label="Website" error={errors.website}><input className="input" value={f.website} onChange={(e) => set('website', e.target.value)} /></Field>
              <Field label="Registration number" hint="GSTIN or CIN; visible to platform admins only." error={errors.registrationNumber}><input className="input input--mono" value={f.registrationNumber} onChange={(e) => set('registrationNumber', e.target.value)} /></Field>
            </div>
          </section>
          <section className="form-section">
            <div className="form-section__intro"><h2>Location</h2><p>Distances and the supplier map are calculated from this point. Click the map to move it.</p></div>
            <div className="stack">
              <div className="form-grid">
                <Field label="Address" className="span-all"><input className="input" value={f.addressLine} onChange={(e) => set('addressLine', e.target.value)} /></Field>
                <AddressFields value={{ region: f.region, city: f.city, country: f.country, postalCode: f.postalCode }} onChange={patchAddress} errors={errors} />
                <Field label="Industrial area" className="span-all" hint="The estate or MIDC your site is in. Businesses in the same area find each other first." error={errors.industrialArea}>
                  <IndustrialAreaInput value={f.industrialArea} onChange={(v) => set('industrialArea', v)} />
                </Field>
              </div>
              <LocationPicker value={loc} onChange={setLoc} />
              {errors.location && <span className="field__error">{errors.location}</span>}
            </div>
          </section>
        </fieldset>
        {canEdit && (
          <div className="form-actions">
            <button type="submit" className="btn btn--primary" disabled={update.isPending}>{update.isPending && <span className="spinner" aria-hidden />} Save profile</button>
          </div>
        )}
      </div>
    </form>
  );
}

function MemberSettings({ org, canEdit, myId }: { org: OrgProfile; canEdit: boolean; myId?: string }) {
  const [inviting, setInviting] = useState(false);
  const [removing, setRemoving] = useState<OrgProfile['members'][number] | null>(null);
  const remove = useRemoveMember();
  const toast = useToast();
  return (
    <section className="panel">
      <header className="panel__header">
        <h2 className="panel__title">Team <span className="text-muted">· {org.members.length}</span></h2>
        {canEdit && <button type="button" className="btn btn--sm btn--primary" onClick={() => setInviting(true)}><UserPlus /> Invite member</button>}
      </header>
      <div className="table-wrap table-wrap--flush">
        <table className="table table--responsive">
          <thead><tr><th>Name</th><th>Role</th><th>Email status</th><th>Last sign-in</th>{canEdit && <th aria-label="Actions" />}</tr></thead>
          <tbody>
            {org.members.map((m) => (
              <tr key={m.id}>
                <td className="cell-primary"><div className="cell-title">{m.fullName}{m.id === myId && <span className="text-muted"> (you)</span>}</div><div className="cell-sub">{m.email}{m.jobTitle && ` · ${m.jobTitle}`}</div></td>
                <td data-label="Role">{m.memberRole === 'admin' ? <Badge tone="green">Admin</Badge> : <Badge>Member</Badge>}</td>
                <td data-label="Email">{m.disabled ? <Badge tone="red">Disabled</Badge> : m.emailVerified ? <span className="text-sm">Verified</span> : <Badge tone="amber">Pending</Badge>}</td>
                <td data-label="Last sign-in" className="text-sm text-muted">{m.lastLoginAt ? relative(m.lastLoginAt) : 'Never'}</td>
                {canEdit && (
                  <td className="text-right">
                    {m.id !== myId && <button type="button" className="btn btn--sm btn--ghost" onClick={() => setRemoving(m)}>Remove</button>}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <InviteDialog open={inviting} onClose={() => setInviting(false)} />
      <ConfirmDialog
        open={!!removing}
        title={`Remove ${removing?.fullName ?? ''}?`}
        confirmLabel="Remove member"
        tone="danger"
        busy={remove.isPending}
        onClose={() => setRemoving(null)}
        onConfirm={() =>
          remove.mutate(removing!.id, {
            onSuccess: () => { toast.success('Member removed and signed out.'); setRemoving(null); },
            onError: (e) => toast.error(e.message),
          })
        }
      >
        <p>Their access is revoked immediately. Records they created stay with the organization.</p>
      </ConfirmDialog>
    </section>
  );
}

function InviteDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const invite = useInviteMember();
  const toast = useToast();
  const [f, setF] = useState({ fullName: '', email: '', jobTitle: '', memberRole: 'member' as 'admin' | 'member' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [devUrl, setDevUrl] = useState<string | null>(null);
  const close = () => { setF({ fullName: '', email: '', jobTitle: '', memberRole: 'member' }); setErrors({}); setDevUrl(null); invite.reset(); onClose(); };
  const submit = () => {
    invite.mutate(
      { fullName: f.fullName.trim(), email: f.email.trim(), jobTitle: f.jobTitle || undefined, memberRole: f.memberRole },
      {
        onSuccess: (r) => {
          toast.success(`Invitation sent to ${f.email}.`);
          if (r.devInviteUrl) setDevUrl(r.devInviteUrl);
          else close();
        },
        onError: (err) => { if (err instanceof ApiError) setErrors(err.fieldErrors()); },
      },
    );
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      title="Invite a team member"
      footer={devUrl ? <button type="button" className="btn btn--primary" onClick={close}>Done</button> : (
        <>
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <button type="button" className="btn btn--primary" onClick={submit} disabled={invite.isPending}>{invite.isPending && <span className="spinner" aria-hidden />} Send invitation</button>
        </>
      )}
    >
      {devUrl ? (
        <Alert tone="info" title="Development mode">
          Email is in log mode, so no message was sent. Share this one-time link to set a password: <a className="link" href={devUrl}>{devUrl}</a>
        </Alert>
      ) : (
        <div className="stack">
          {invite.error && !(invite.error instanceof ApiError && invite.error.code === 'VALIDATION_FAILED') && <div className="form-error-banner" role="alert">{invite.error.message}</div>}
          <Field label="Full name" required error={errors.fullName}><input className="input" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
          <Field label="Work email" required error={errors.email}><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Job title"><input className="input" value={f.jobTitle} onChange={(e) => setF({ ...f, jobTitle: e.target.value })} /></Field>
          <Field label="Role" hint="Admins can edit the profile and manage the team.">
            <select className="select" value={f.memberRole} onChange={(e) => setF({ ...f, memberRole: e.target.value as 'admin' | 'member' })}>
              <option value="member">Member</option>
              <option value="admin">Admin</option>
            </select>
          </Field>
        </div>
      )}
    </Dialog>
  );
}

function AccountSettings() {
  const { data: me } = useMe();
  const toast = useToast();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [devUrl, setDevUrl] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!cur) errs.currentPassword = 'Enter your current password.';
    if (next.length < 6 || !/[A-Za-z]/.test(next) || !/\d/.test(next)) errs.newPassword = 'At least 6 characters, with letters and numbers.';
    if (next !== confirm) errs.confirm = 'Passwords do not match.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      await changePassword(cur, next);
      toast.success('Password changed. Other sessions were signed out.');
      setCur(''); setNext(''); setConfirm('');
    } catch (err) {
      if (err instanceof ApiError) {
        const fe = err.fieldErrors();
        setErrors(Object.keys(fe).length ? fe : { currentPassword: err.message });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack-lg settings-narrow">
      <section className="panel">
        <header className="panel__header"><h2 className="panel__title">Your account</h2></header>
        <div className="panel__body">
          <dl className="dl">
            <dt>Name</dt><dd>{me?.user.fullName}</dd>
            <dt>Email</dt><dd>{me?.user.email}</dd>
            <dt>Role</dt><dd>{me?.user.memberRole === 'admin' ? 'Organization admin' : 'Member'}</dd>
            <dt>Email status</dt>
            <dd>
              {me?.user.emailVerified ? 'Verified' : (
                <span className="cluster">
                  <Badge tone="amber">Not verified</Badge>
                  <button type="button" className="btn btn--sm" onClick={async () => {
                    try {
                      const r = await resendVerification();
                      toast.success('Verification email sent.');
                      if (r.devVerificationUrl) setDevUrl(r.devVerificationUrl);
                    } catch (err) { toast.error((err as Error).message); }
                  }}>Resend link</button>
                </span>
              )}
            </dd>
          </dl>
          {devUrl && <div style={{ marginTop: 'var(--s-4)' }}><Alert title="Development mode">Email is in log mode. Verify with: <a className="link" href={devUrl}>{devUrl}</a></Alert></div>}
        </div>
      </section>
      <form className="panel" onSubmit={submit} noValidate>
        <header className="panel__header"><h2 className="panel__title">Change password</h2></header>
        <div className="panel__body stack">
          <Field label="Current password" required error={errors.currentPassword}><PasswordInput autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
          <Field label="New password" required error={errors.newPassword} hint="At least 6 characters, with letters and numbers."><PasswordInput autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
          <Field label="Confirm new password" required error={errors.confirm}><PasswordInput autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
          <div className="form-actions"><button type="submit" className="btn btn--primary" disabled={busy}>{busy && <span className="spinner" aria-hidden />} Change password</button></div>
        </div>
      </form>
      <DeleteAccount />
    </div>
  );
}

const DELETE_WORD = 'DELETE';

/** Self-service account deletion for every role. Asks for the password and a typed confirmation. */
function DeleteAccount() {
  const { data: me } = useMe();
  const org = useMyOrg();
  const del = useDeleteAccount();
  const toast = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [word, setWord] = useState('');
  const [error, setError] = useState<string | null>(null);

  const orgName = me?.organization.name ?? 'your organization';
  const othersActive = (org.data?.members ?? []).filter((m) => m.id !== me?.user.id && !m.disabled);
  const soleMember = org.data ? othersActive.length === 0 : false;
  const lastAdmin = me?.user.memberRole === 'admin' && othersActive.length > 0 && !othersActive.some((m) => m.memberRole === 'admin');

  const close = () => { setOpen(false); setPassword(''); setWord(''); setError(null); };

  const submit = async () => {
    if (!password) return setError('Enter your password.');
    if (word.trim().toUpperCase() !== DELETE_WORD) return setError(`Type ${DELETE_WORD} to confirm.`);
    setError(null);
    try {
      const out = await del.mutateAsync(password);
      navigate('/', { replace: true });
      toast.success(
        out.kind === 'organization_deleted' ? `Your account and ${orgName} were deleted.`
          : out.kind === 'organization_closed' ? `Your account was deleted and ${orgName} was closed.`
          : out.promotedName ? `Your account was deleted. ${out.promotedName} is now the admin.`
          : 'Your account was deleted.',
      );
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <section className="panel panel--danger">
      <header className="panel__header"><h2 className="panel__title">Delete account</h2></header>
      <div className="panel__body stack">
        <p className="text-sm">
          Permanently deletes your login. This cannot be undone. You can sign up again later with the same email.
        </p>
        {soleMember ? (
          <p className="text-sm text-muted">
            You are the only member of <strong>{orgName}</strong>, so the organization is deleted too: its listings, requests and quotations.
            If it has deals with other businesses, it is closed and hidden from the network instead, so their records stay intact.
          </p>
        ) : (
          <p className="text-sm text-muted">
            Only your account is removed. <strong>{orgName}</strong> and its data stay with your team.
            {lastAdmin && ` You are its only admin, so ${othersActive[0]?.fullName ?? 'the longest-standing member'} will become admin.`}
          </p>
        )}
        <div><button type="button" className="btn btn--danger" onClick={() => setOpen(true)}><Trash2 size={16} aria-hidden /> Delete my account</button></div>
      </div>
      <Dialog
        open={open}
        onClose={close}
        title="Delete your account?"
        footer={
          <>
            <button type="button" className="btn" onClick={close} disabled={del.isPending}>Cancel</button>
            <button type="button" className="btn btn--danger-solid" onClick={submit} disabled={del.isPending}>
              {del.isPending && <span className="spinner" aria-hidden />} Delete permanently
            </button>
          </>
        }
      >
        <form className="stack" onSubmit={(e) => { e.preventDefault(); void submit(); }} noValidate>
          {error && <Alert tone="danger">{error}</Alert>}
          <Field label="Your password" required>
            <PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Field label={`Type ${DELETE_WORD} to confirm`} required>
            <input className="input" value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" spellCheck={false} />
          </Field>
          <button type="submit" hidden aria-hidden tabIndex={-1} />
        </form>
      </Dialog>
    </section>
  );
}

/**
 * Growth one industrial area at a time: share an invitation link, or have PARTLINK email a neighbouring
 * factory, dealer or repair shop. Businesses that join through it are listed here.
 */
function InviteBusinesses() {
  const { data, isLoading, error, refetch } = useBusinessInvitations();
  const invite = useInviteBusiness();
  const toast = useToast();
  const [f, setF] = useState({ email: '', businessName: '', message: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});

  if (isLoading) return <LoadingBlock />;
  if (error || !data) return <ErrorState error={error} onRetry={() => void refetch()} />;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(data.link);
      toast.success('Invitation link copied. Share it on WhatsApp or email.');
    } catch {
      toast.error('Could not copy. Select the link and copy it manually.');
    }
  };
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(
    `We list our spare parts on PARTLINK so nearby factories can find them when a line stops. Join us${data.industrialArea ? ` in ${data.industrialArea}` : ''}: ${data.link}`,
  )}`;

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(f.email)) return setErrors({ email: 'Enter a valid email address.' });
    setErrors({});
    invite.mutate(
      { email: f.email.trim(), businessName: f.businessName.trim() || undefined, message: f.message.trim() || undefined },
      {
        onSuccess: () => {
          toast.success(`Invitation sent to ${f.email.trim()}.`);
          setF({ email: '', businessName: '', message: '' });
        },
        onError: (err) => {
          if (err instanceof ApiError) setErrors(err.fieldErrors());
          toast.error(err);
        },
      },
    );
  };

  return (
    <div className="stack-lg">
      <section className="panel">
        <header className="panel__header"><h2 className="panel__title">Bring your neighbours onto PARTLINK</h2></header>
        <div className="panel__body stack">
          <p className="text-sm text-muted">
            The more factories, dealers and repair shops {data.industrialArea ? `in ${data.industrialArea}` : 'around you'} list their spares, the faster any line in the area gets restarted, including yours.
            Businesses that sign up through your link are placed in your industrial area.
          </p>
          <div className="invite-link">
            <input className="input input--mono" value={data.link} readOnly aria-label="Your invitation link" onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className="btn" onClick={copy}><Copy /> Copy link</button>
            <a className="btn" href={whatsapp} target="_blank" rel="noreferrer">Share on WhatsApp</a>
          </div>
          {!data.industrialArea && (
            <Alert tone="info">Set your industrial area in the Organization tab so invited businesses join the right cluster.</Alert>
          )}
        </div>
      </section>

      <form className="panel" onSubmit={send} noValidate>
        <header className="panel__header">
          <h2 className="panel__title">Invite by email</h2>
          <span className="text-sm text-muted">{data.sentToday} of {data.dailyLimit} sent today</span>
        </header>
        <div className="panel__body">
          <div className="form-grid">
            <Field label="Email" required error={errors.email}>
              <input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="off" />
            </Field>
            <Field label="Business name" error={errors.businessName}>
              <input className="input" value={f.businessName} onChange={(e) => setF({ ...f, businessName: e.target.value })} />
            </Field>
            <Field label="Personal note" className="span-all" hint="Optional. Added to the invitation email." error={errors.message}>
              <textarea className="textarea" rows={2} maxLength={500} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} />
            </Field>
          </div>
          <div className="form-actions">
            <button type="submit" className="btn btn--primary" disabled={invite.isPending}>
              {invite.isPending ? <span className="spinner" aria-hidden /> : <Send />} Send invitation
            </button>
          </div>
        </div>
      </form>

      <section className="panel">
        <header className="panel__header">
          <h2 className="panel__title">Joined through your invitations <span className="text-muted">· {data.joined.length}</span></h2>
        </header>
        {data.joined.length === 0 ? (
          <div className="panel__body"><p className="text-sm text-muted">No business has joined through your link yet.</p></div>
        ) : (
          <ul className="joined-list">
            {data.joined.map((j) => (
              <li key={j.id}>
                <span><strong>{j.name}</strong> <span className="text-muted">· {ORG_TYPE_LABEL[j.type]}{j.city ? ` · ${j.city}` : ''}</span></span>
                <span className="text-sm text-muted">joined {relative(j.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
