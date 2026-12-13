export type OrgType = 'factory' | 'supplier' | 'repair_shop' | 'platform';
export type Verification = 'unverified' | 'pending' | 'verified' | 'rejected';
export type Condition = 'new' | 'used' | 'refurbished';
export type StockStatus = 'available' | 'reserved' | 'unavailable' | 'pending_verification';
export type Urgency = 'critical' | 'high' | 'normal' | 'low';
export type Fulfilment = 'pickup' | 'delivery' | 'either';
export type RequestStatus = 'open' | 'matching' | 'quoted' | 'accepted' | 'fulfilment' | 'completed' | 'cancelled' | 'expired';
export type QuotationStatus = 'submitted' | 'accepted' | 'rejected' | 'withdrawn' | 'expired';
export type ProcurementStatus = 'confirmed' | 'in_fulfilment' | 'delivered' | 'completed' | 'cancelled';
export type MatchTier = 'exact' | 'specification' | 'alternative' | 'text';
export type Permission =
  | 'inventory.manage'
  | 'parts.search'
  | 'requests.create'
  | 'requests.respond'
  | 'quotations.submit'
  | 'network.view'
  | 'analytics.view'
  | 'listings.report'
  | 'admin.access';

export interface Me {
  user: { id: string; email: string; fullName: string; jobTitle: string | null; memberRole: 'admin' | 'member'; emailVerified: boolean };
  organization: {
    id: string;
    name: string;
    type: OrgType;
    verificationStatus: Verification;
    verificationNote: string | null;
    city: string | null;
    country: string | null;
    latitude: number | null;
    longitude: number | null;
    industrialArea: string | null;
    isDemo: boolean;
    suspended: boolean;
  };
  permissions: Permission[];
  devVerificationUrl?: string;
}

export interface StockConfidence {
  level: 'confirmed' | 'aging' | 'unconfirmed';
  label: string;
  daysSinceVerification: number | null;
}

export interface Spec {
  id?: string;
  key?: string;
  label: string;
  value: string;
  unit: string | null;
  tolerance?: number | null;
}

export interface InventoryItem {
  id: string;
  name: string;
  manufacturer: string | null;
  partNumber: string | null;
  modelNumber: string | null;
  sku?: string | null;
  category: string;
  description: string | null;
  condition: Condition;
  conditionNotes: string | null;
  quantityAvailable: number;
  quantityReserved?: number;
  quantityFree: number;
  minOrderQuantity: number;
  unit: string;
  priceMinor: number | null;
  currency: string;
  status: StockStatus;
  visibility: 'network' | 'private';
  storageLocation?: string | null;
  lastVerifiedAt: string | null;
  stockConfidence: StockConfidence;
  createdAt: string;
  updatedAt: string;
  specs: Spec[];
  images: { id: string; url: string }[];
  /** QR label code, e.g. PL-3FA92C1B. */
  code: string | null;
  isOwn?: boolean;
  supplier?: OrgSummary & { phone: string | null; contactEmail: string | null };
}

export interface OrgSummary {
  id: string;
  name: string;
  type: OrgType;
  verificationStatus: Verification;
  city: string | null;
  country: string | null;
  latitude?: number | null;
  longitude?: number | null;
  phone?: string | null;
  industrialArea?: string | null;
}

export interface SpecComparison {
  key: string;
  label: string;
  required: string;
  listed: string | null;
  result: 'match' | 'conflict' | 'unknown' | 'missing';
  note?: string;
}

export interface MatchResult {
  tier: MatchTier;
  score: number;
  distanceKm: number | null;
  stockConfidence: StockConfidence;
  reasons: { kind: 'match' | 'warning' | 'info'; text: string }[];
  specComparison: SpecComparison[];
  item: {
    id: string;
    name: string;
    manufacturer: string | null;
    partNumber: string | null;
    modelNumber: string | null;
    category: string;
    condition: Condition;
    conditionNotes: string | null;
    quantityFree: number;
    minOrderQuantity: number;
    unit: string;
    priceMinor: number | null;
    currency: string;
    status: StockStatus;
    lastVerifiedAt: string | null;
    imageFile: string | null;
    specs: { key: string; label: string; value: string; unit: string | null }[];
  };
  supplier: OrgSummary;
}

export interface MatchOutcome {
  results: MatchResult[];
  counts: Record<MatchTier, number>;
  excluded: { itemId: string; name: string; supplier: string; reason: string }[];
  excludedCount: number;
  candidatesConsidered: number;
  origin?: { lat: number; lng: number } | null;
  originLabel?: string;
}

export interface RequestCore {
  id: string;
  reference: string;
  title: string;
  partName: string;
  manufacturer: string | null;
  partNumber: string | null;
  category: string;
  quantity: number;
  urgency: Urgency;
  requiredBy: string;
  machineInfo: string | null;
  fulfilmentPreference: Fulfilment;
  acceptableConditions: Condition[];
  maxDistanceKm: number | null;
  notes: string | null;
  status: RequestStatus;
  matchCount: number;
  /** Times the search was widened because no quotation arrived (urgent requests only). */
  escalationLevel: number;
  lastEscalatedAt: string | null;
  /** When PARTLINK will next widen the search if there is still no quotation. */
  nextEscalationAt: string | null;
  acceptedQuotationId: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RequestListItem extends RequestCore {
  buyer: { name: string; verificationStatus: Verification; city: string | null };
  distanceKm: number | null;
  quotationCount: number;
  myMatchCount: number;
  myQuotationStatus: QuotationStatus | null;
}

export interface Quotation {
  id: string;
  requestId: string;
  supplierOrgId: string;
  inventoryItemId: string | null;
  partDescription: string;
  manufacturer: string | null;
  partNumber: string | null;
  condition: Condition;
  quantity: number;
  unitPriceMinor: number;
  totalMinor: number;
  currency: string;
  availabilityConfirmedAt: string | null;
  fulfilmentMethod: Fulfilment;
  leadTimeNote: string | null;
  terms: string | null;
  validUntil: string;
  status: QuotationStatus;
  respondedAt: string | null;
  createdAt: string;
}

export interface HistoryEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string | null;
  actorOrgName: string | null;
  createdAt: string;
}

export interface RequestDetail extends RequestCore {
  specs: Spec[];
  buyer: (OrgSummary & { latitude: number | null; longitude: number | null }) | null;
  distanceKm: number | null;
  viewer: { isOwner: boolean; canQuote: boolean; canCancel: boolean };
  quotations: (Quotation & { supplier: { id: string; name: string; type: OrgType; verificationStatus: Verification; city: string | null; distanceKm: number | null } })[];
  myMatches: {
    itemId: string;
    name: string;
    partNumber: string | null;
    manufacturer: string | null;
    condition: Condition;
    quantityFree: number;
    priceMinor: number | null;
    currency: string;
    lastVerifiedAt: string | null;
    tier: MatchTier;
  }[];
  procurement: { id: string; reference: string; status: ProcurementStatus } | null;
  history: HistoryEntry[];
}

export interface QuotationListItem extends Quotation {
  request: { id: string; reference: string; title: string; partName: string; quantity: number; urgency: Urgency; requiredBy: string; status: RequestStatus };
  counterparty: { name: string; verificationStatus: Verification };
}

export interface ProcurementListItem {
  id: string;
  reference: string;
  requestId: string;
  quantity: number;
  unitPriceMinor: number;
  totalMinor: number;
  currency: string;
  fulfilmentMethod: Fulfilment;
  status: ProcurementStatus;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  buyerName: string;
  supplierName: string;
  requestReference: string;
  partName: string;
  urgency: Urgency;
  myRole: 'buyer' | 'supplier' | 'observer';
}

interface Contact extends OrgSummary {
  addressLine: string | null;
  phone: string | null;
  contactEmail: string | null;
}

export interface ProcurementDetail extends ProcurementListItem {
  allowedTransitions: ProcurementStatus[];
  buyer: Contact;
  supplier: Contact;
  request: { id: string; reference: string; title: string; partName: string; quantity: number; urgency: Urgency; requiredBy: string; status: RequestStatus; machineInfo: string | null };
  quotation: Quotation;
  history: HistoryEntry[];
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface Metric {
  key: string;
  label: string;
  value: number | null;
  unit?: string;
  basis: 'measured' | 'estimated';
  method: string;
}

export interface OrgAnalytics {
  buyer: Metric[];
  supplier: Metric[];
  monthly: { month: string; requests: number; completed: number }[];
  generatedAt: string;
}

export interface OrgProfile {
  id: string;
  name: string;
  type: OrgType;
  verificationStatus: Verification;
  verificationNote: string | null;
  description: string | null;
  contactEmail: string | null;
  phone: string | null;
  website: string | null;
  registrationNumber: string | null;
  addressLine: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  postalCode: string | null;
  latitude: number | null;
  longitude: number | null;
  industrialArea: string | null;
  isDemo: boolean;
  members: { id: string; fullName: string; email: string; jobTitle: string | null; memberRole: 'admin' | 'member'; emailVerified: boolean; lastLoginAt: string | null; disabled: boolean }[];
}

export interface NetworkOrg extends Omit<OrgProfile, 'members'> {
  /** Null when the viewer has no location (the PARTLINK admin organization). */
  distanceKm: number | null;
  listings: number;
  unitsFree: number;
  lastStockVerifiedAt: string | null;
}

export interface PublicOrg extends Omit<OrgProfile, 'members' | 'registrationNumber' | 'verificationNote'> {
  distanceKm: number | null;
  listings: InventoryItem[];
}
