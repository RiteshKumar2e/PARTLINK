import type { Condition, Fulfilment, MatchTier, OrgType, ProcurementStatus, QuotationStatus, RequestStatus, StockStatus, Urgency } from '../api/types';

export const CATEGORIES = [
  { key: 'bearings', label: 'Bearings' },
  { key: 'belts_chains', label: 'Belts & chains' },
  { key: 'motors_drives', label: 'Motors & drives' },
  { key: 'sensors', label: 'Sensors & switches' },
  { key: 'valves', label: 'Valves' },
  { key: 'pumps', label: 'Pumps' },
  { key: 'pneumatics', label: 'Pneumatics' },
  { key: 'hydraulics', label: 'Hydraulics' },
  { key: 'seals_gaskets', label: 'Seals & gaskets' },
  { key: 'gears_couplings', label: 'Gears & couplings' },
  { key: 'electrical', label: 'Electrical & controls' },
  { key: 'filters', label: 'Filters' },
  { key: 'fasteners', label: 'Fasteners' },
  { key: 'other', label: 'Other' },
] as const;

export const categoryLabel = (k: string) => CATEGORIES.find((c) => c.key === k)?.label ?? k;

export const ORG_TYPE_LABEL: Record<OrgType, string> = {
  factory: 'Factory',
  supplier: 'Supplier / dealer',
  repair_shop: 'Repair shop',
  platform: 'Platform administrator',
};

export const CONDITION_LABEL: Record<Condition, string> = { new: 'New', used: 'Used', refurbished: 'Refurbished' };
export const FULFILMENT_LABEL: Record<Fulfilment, string> = { pickup: 'Pickup', delivery: 'Delivery', either: 'Pickup or delivery' };
export const URGENCY_LABEL: Record<Urgency, string> = { critical: 'Critical', high: 'High', normal: 'Normal', low: 'Low' };

type Tone = 'green' | 'amber' | 'red' | 'neutral' | 'ink';

export const STOCK_STATUS: Record<StockStatus, { label: string; tone: Tone }> = {
  available: { label: 'Available', tone: 'green' },
  reserved: { label: 'Reserved', tone: 'neutral' },
  unavailable: { label: 'Unavailable', tone: 'neutral' },
  pending_verification: { label: 'Pending verification', tone: 'amber' },
};

export const REQUEST_STATUS: Record<RequestStatus, { label: string; tone: Tone }> = {
  open: { label: 'Open', tone: 'neutral' },
  matching: { label: 'Matching', tone: 'neutral' },
  quoted: { label: 'Quotations received', tone: 'green' },
  accepted: { label: 'Accepted', tone: 'green' },
  fulfilment: { label: 'In fulfilment', tone: 'green' },
  completed: { label: 'Completed', tone: 'ink' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
  expired: { label: 'Expired', tone: 'amber' },
};

export const QUOTATION_STATUS: Record<QuotationStatus, { label: string; tone: Tone }> = {
  submitted: { label: 'Awaiting decision', tone: 'neutral' },
  accepted: { label: 'Accepted', tone: 'green' },
  rejected: { label: 'Declined', tone: 'neutral' },
  withdrawn: { label: 'Withdrawn', tone: 'neutral' },
  expired: { label: 'Expired', tone: 'amber' },
};

export const PROCUREMENT_STATUS: Record<ProcurementStatus, { label: string; tone: Tone }> = {
  confirmed: { label: 'Confirmed', tone: 'green' },
  in_fulfilment: { label: 'Dispatched / ready', tone: 'green' },
  delivered: { label: 'Delivered', tone: 'green' },
  completed: { label: 'Completed', tone: 'ink' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};

export const TIER: Record<MatchTier, { label: string; description: string }> = {
  exact: { label: 'Exact match', description: 'Same manufacturer part number; no stated specification conflicts.' },
  specification: { label: 'Spec match', description: 'Different or unknown part number, but every required specification is stated and satisfied. Not a verified equivalent.' },
  alternative: { label: 'Potential alternative', description: 'Nothing conflicts, but compatibility is not established. Verify with the supplier before buying.' },
  text: { label: 'Similar listing', description: 'Description or category similarity only. Compatibility not assessed.' },
};

export const REQUEST_FLOW: { status: RequestStatus[]; label: string }[] = [
  { status: ['open'], label: 'Open' },
  { status: ['matching'], label: 'Matching' },
  { status: ['quoted'], label: 'Quotations' },
  { status: ['accepted'], label: 'Accepted' },
  { status: ['fulfilment'], label: 'Fulfilment' },
  { status: ['completed'], label: 'Completed' },
];

export const AUDIT_LABEL: Record<string, string> = {
  'request.created': 'Request created',
  'request.matching': 'Matching listings found',
  'request.quoted': 'First quotation received',
  'request.accepted': 'Quotation accepted',
  'request.fulfilment': 'Fulfilment started',
  'request.completed': 'Request completed',
  'request.cancelled': 'Request cancelled',
  'request.expired': 'Request expired',
  'quotation.submitted': 'Quotation submitted',
  'quotation.accepted': 'Quotation accepted',
  'quotation.rejected': 'Quotation declined',
  'quotation.withdrawn': 'Quotation withdrawn',
  'procurement.confirmed': 'Procurement confirmed',
  'procurement.in_fulfilment': 'Dispatched / ready for pickup',
  'procurement.delivered': 'Delivered',
  'procurement.completed': 'Receipt confirmed',
  'procurement.cancelled': 'Procurement cancelled',
};
