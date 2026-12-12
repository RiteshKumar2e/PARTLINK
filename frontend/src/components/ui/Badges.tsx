import { BadgeCheck, Clock } from 'lucide-react';
import type { MatchTier, StockConfidence, Urgency, Verification } from '../../api/types';
import { TIER, URGENCY_LABEL } from '../../lib/labels';

type Tone = 'green' | 'amber' | 'red' | 'neutral' | 'ink';

export function Badge({ tone = 'neutral', dot, mono, children, title }: { tone?: Tone; dot?: boolean; mono?: boolean; children: React.ReactNode; title?: string }) {
  const cls = ['badge', tone !== 'neutral' && `badge--${tone}`, dot && 'badge--dot', mono && 'badge--mono'].filter(Boolean).join(' ');
  return (
    <span className={cls} title={title}>
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: { label: string; tone: Tone } }) {
  return (
    <Badge tone={status.tone} dot>
      {status.label}
    </Badge>
  );
}

export function TierBadge({ tier }: { tier: MatchTier }) {
  return (
    <span className={`tier tier--${tier}`} title={TIER[tier].description}>
      {TIER[tier].label}
    </span>
  );
}

export function UrgencyMark({ urgency }: { urgency: Urgency }) {
  return <span className={`urgency urgency--${urgency}`}>{URGENCY_LABEL[urgency]}</span>;
}

export function VerifiedMark({ status, compact }: { status: Verification; compact?: boolean }) {
  if (status === 'verified') {
    return (
      <span className="verify-mark" title="Business verified by PARTLINK">
        <BadgeCheck aria-hidden /> {!compact && 'Verified'}
        {compact && <span className="visually-hidden">Verified</span>}
      </span>
    );
  }
  return (
    <span className="verify-mark verify-mark--pending" title="Not yet verified by PARTLINK">
      <Clock aria-hidden /> {compact ? <span className="visually-hidden">Unverified</span> : status === 'rejected' ? 'Not verified' : 'Unverified'}
    </span>
  );
}

export function StockConfidenceBadge({ confidence }: { confidence: StockConfidence }) {
  const tone: Tone = confidence.level === 'confirmed' ? 'green' : confidence.level === 'aging' ? 'neutral' : 'amber';
  const text =
    confidence.level === 'unconfirmed'
      ? confidence.daysSinceVerification == null
        ? 'Unverified stock'
        : `Unconfirmed · ${confidence.daysSinceVerification}d`
      : `Confirmed ${confidence.daysSinceVerification === 0 ? 'today' : `${confidence.daysSinceVerification}d ago`}`;
  return (
    <Badge tone={tone} title={confidence.label}>
      {text}
    </Badge>
  );
}
