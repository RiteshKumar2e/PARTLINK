import { sql } from 'drizzle-orm';
import { sqliteTable, text, integer, real, blob, index, uniqueIndex, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core';

/* ------------------------------------------------------------------ */
/* Enumerations (kept as const tuples so API validation can reuse them) */
/* ------------------------------------------------------------------ */

export const ORG_TYPES = ['factory', 'supplier', 'repair_shop', 'platform'] as const;
export const VERIFICATION_STATUSES = ['unverified', 'pending', 'verified', 'rejected'] as const;
export const MEMBER_ROLES = ['admin', 'member'] as const;
export const CONDITIONS = ['new', 'used', 'refurbished'] as const;
export const STOCK_STATUSES = ['available', 'reserved', 'unavailable', 'pending_verification'] as const;
export const VISIBILITIES = ['network', 'private'] as const;
export const URGENCIES = ['critical', 'high', 'normal', 'low'] as const;
export const FULFILMENT_METHODS = ['pickup', 'delivery', 'either'] as const;
export const REQUEST_STATUSES = [
  'open',
  'matching',
  'quoted',
  'accepted',
  'fulfilment',
  'completed',
  'cancelled',
  'expired',
] as const;
export const QUOTATION_STATUSES = ['submitted', 'accepted', 'rejected', 'withdrawn', 'expired'] as const;
export const PROCUREMENT_STATUSES = ['confirmed', 'in_fulfilment', 'delivered', 'completed', 'cancelled'] as const;
export const REPORT_STATUSES = ['open', 'resolved', 'dismissed'] as const;
export const TOKEN_PURPOSES = ['verify_email', 'reset_password'] as const;

export type OrgType = (typeof ORG_TYPES)[number];
export type Condition = (typeof CONDITIONS)[number];
export type StockStatus = (typeof STOCK_STATUSES)[number];
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
export type QuotationStatus = (typeof QUOTATION_STATUSES)[number];
export type ProcurementStatus = (typeof PROCUREMENT_STATUSES)[number];
export type Urgency = (typeof URGENCIES)[number];

const id = () => text('id').primaryKey();
const createdAt = () =>
  integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(sql`(unixepoch() * 1000)`);
const updatedAt = () =>
  integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(sql`(unixepoch() * 1000)`);

/* ----------------------------- Identity ----------------------------- */

export const organizations = sqliteTable(
  'organizations',
  {
    id: id(),
    name: text('name').notNull(),
    type: text('type', { enum: ORG_TYPES }).notNull(),
    verificationStatus: text('verification_status', { enum: VERIFICATION_STATUSES }).notNull().default('unverified'),
    verificationNote: text('verification_note'),
    description: text('description'),
    contactEmail: text('contact_email'),
    phone: text('phone'),
    website: text('website'),
    registrationNumber: text('registration_number'),
    addressLine: text('address_line'),
    city: text('city'),
    region: text('region'),
    country: text('country'),
    postalCode: text('postal_code'),
    latitude: real('latitude'),
    longitude: real('longitude'),
    /** Industrial area the business sits in (e.g. "MIDC Hingna, Nagpur"): how PARTLINK grows cluster by cluster. */
    industrialArea: text('industrial_area'),
    /** The business whose invitation brought this one onto PARTLINK. */
    referredByOrgId: text('referred_by_org_id'),
    isDemo: integer('is_demo', { mode: 'boolean' }).notNull().default(false),
    suspendedAt: integer('suspended_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('org_type_idx').on(t.type),
    index('org_geo_idx').on(t.latitude, t.longitude),
    index('org_area_idx').on(t.industrialArea),
  ],
);

export const users = sqliteTable(
  'users',
  {
    id: id(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    fullName: text('full_name').notNull(),
    jobTitle: text('job_title'),
    memberRole: text('member_role', { enum: MEMBER_ROLES }).notNull().default('member'),
    emailVerifiedAt: integer('email_verified_at', { mode: 'timestamp_ms' }),
    lastLoginAt: integer('last_login_at', { mode: 'timestamp_ms' }),
    disabledAt: integer('disabled_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('users_email_uq').on(t.email), index('users_org_idx').on(t.organizationId)],
);

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(), // sha256 of the opaque cookie token
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    userAgent: text('user_agent'),
    ip: text('ip'),
    createdAt: createdAt(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

export const authTokens = sqliteTable(
  'auth_tokens',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    purpose: text('purpose', { enum: TOKEN_PURPOSES }).notNull(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    usedAt: integer('used_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('auth_tokens_hash_uq').on(t.tokenHash)],
);

/* ----------------------------- Inventory ---------------------------- */

export const inventoryItems = sqliteTable(
  'inventory_items',
  {
    id: id(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    manufacturer: text('manufacturer'),
    manufacturerNormalized: text('manufacturer_normalized'),
    partNumber: text('part_number'),
    partNumberNormalized: text('part_number_normalized'),
    modelNumber: text('model_number'),
    sku: text('sku'),
    category: text('category').notNull(),
    description: text('description'),
    condition: text('condition', { enum: CONDITIONS }).notNull(),
    conditionNotes: text('condition_notes'),
    quantityAvailable: integer('quantity_available').notNull().default(0),
    quantityReserved: integer('quantity_reserved').notNull().default(0),
    minOrderQuantity: integer('min_order_quantity').notNull().default(1),
    unit: text('unit').notNull().default('pcs'),
    /** Price in minor units (e.g. paise / cents) to avoid floating point errors. */
    priceMinor: integer('price_minor'),
    currency: text('currency').notNull().default('INR'),
    status: text('status', { enum: STOCK_STATUSES }).notNull().default('pending_verification'),
    visibility: text('visibility', { enum: VISIBILITIES }).notNull().default('network'),
    storageLocation: text('storage_location'),
    /** Short public code printed on the part's QR label (e.g. PL-7KX4Q2A); scanning it opens /p/<code>. */
    code: text('code'),
    lastVerifiedAt: integer('last_verified_at', { mode: 'timestamp_ms' }),
    archivedAt: integer('archived_at', { mode: 'timestamp_ms' }),
    createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('inv_org_idx').on(t.organizationId),
    index('inv_pn_idx').on(t.partNumberNormalized),
    index('inv_category_idx').on(t.category, t.status),
    index('inv_visibility_idx').on(t.visibility, t.archivedAt),
    uniqueIndex('inv_code_uq').on(t.code),
  ],
);

export const inventorySpecs = sqliteTable(
  'inventory_specs',
  {
    id: id(),
    itemId: text('item_id')
      .notNull()
      .references(() => inventoryItems.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    label: text('label').notNull(),
    valueText: text('value_text').notNull(),
    valueNum: real('value_num'),
    unit: text('unit'),
    /** Value converted to the canonical unit for its quantity (mm, W, bar, V …) when known. */
    canonicalValue: real('canonical_value'),
    canonicalUnit: text('canonical_unit'),
  },
  (t) => [index('inv_specs_item_idx').on(t.itemId), index('inv_specs_key_idx').on(t.key, t.canonicalValue)],
);

export const inventoryImages = sqliteTable(
  'inventory_images',
  {
    id: id(),
    itemId: text('item_id')
      .notNull()
      .references(() => inventoryItems.id, { onDelete: 'cascade' }),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    /** The image itself, kept in Turso so photos survive hosting without a persistent disk (Vercel). */
    data: blob('data', { mode: 'buffer' }),
    createdAt: createdAt(),
  },
  (t) => [index('inv_images_item_idx').on(t.itemId), index('inv_images_file_idx').on(t.fileName)],
);

/* ------------------------------ Requests ---------------------------- */

export const partRequests = sqliteTable(
  'part_requests',
  {
    id: id(),
    reference: text('reference').notNull(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    partName: text('part_name').notNull(),
    manufacturer: text('manufacturer'),
    partNumber: text('part_number'),
    partNumberNormalized: text('part_number_normalized'),
    category: text('category').notNull(),
    quantity: integer('quantity').notNull(),
    urgency: text('urgency', { enum: URGENCIES }).notNull().default('normal'),
    requiredBy: integer('required_by', { mode: 'timestamp_ms' }).notNull(),
    machineInfo: text('machine_info'),
    fulfilmentPreference: text('fulfilment_preference', { enum: FULFILMENT_METHODS }).notNull().default('either'),
    acceptableConditions: text('acceptable_conditions', { mode: 'json' }).$type<Condition[]>().notNull(),
    maxDistanceKm: integer('max_distance_km'),
    notes: text('notes'),
    status: text('status', { enum: REQUEST_STATUSES }).notNull().default('open'),
    matchCount: integer('match_count').notNull().default(0),
    /** Urgent requests without quotations are escalated: wider radius, reminders, alternatives (0 = never). */
    escalationLevel: integer('escalation_level').notNull().default(0),
    lastEscalatedAt: integer('last_escalated_at', { mode: 'timestamp_ms' }),
    acceptedQuotationId: text('accepted_quotation_id').references((): AnySQLiteColumn => quotations.id, {
      onDelete: 'set null',
    }),
    closedAt: integer('closed_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('req_reference_uq').on(t.reference),
    index('req_org_idx').on(t.organizationId, t.status),
    index('req_status_idx').on(t.status, t.requiredBy),
    index('req_pn_idx').on(t.partNumberNormalized),
  ],
);

export const requestSpecs = sqliteTable(
  'request_specs',
  {
    id: id(),
    requestId: text('request_id')
      .notNull()
      .references(() => partRequests.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    label: text('label').notNull(),
    valueText: text('value_text').notNull(),
    valueNum: real('value_num'),
    unit: text('unit'),
    canonicalValue: real('canonical_value'),
    canonicalUnit: text('canonical_unit'),
    /** Accepted ± deviation in the same unit as the value. 0 = must match exactly. */
    tolerance: real('tolerance'),
  },
  (t) => [index('req_specs_request_idx').on(t.requestId)],
);

/** Listings the matching engine linked to a request when it was created (used to route it to suppliers). */
export const requestMatches = sqliteTable(
  'request_matches',
  {
    id: id(),
    requestId: text('request_id')
      .notNull()
      .references(() => partRequests.id, { onDelete: 'cascade' }),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    inventoryItemId: text('inventory_item_id')
      .notNull()
      .references(() => inventoryItems.id, { onDelete: 'cascade' }),
    tier: text('tier', { enum: ['exact', 'specification', 'alternative', 'text'] }).notNull(),
    distanceKm: real('distance_km'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('req_match_uq').on(t.requestId, t.inventoryItemId),
    index('req_match_org_idx').on(t.organizationId, t.createdAt),
  ],
);

/* ----------------------------- Quotations --------------------------- */

export const quotations = sqliteTable(
  'quotations',
  {
    id: id(),
    requestId: text('request_id')
      .notNull()
      .references(() => partRequests.id, { onDelete: 'cascade' }),
    supplierOrgId: text('supplier_org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    inventoryItemId: text('inventory_item_id').references(() => inventoryItems.id, { onDelete: 'set null' }),
    submittedBy: text('submitted_by').references(() => users.id, { onDelete: 'set null' }),
    partDescription: text('part_description').notNull(),
    manufacturer: text('manufacturer'),
    partNumber: text('part_number'),
    condition: text('condition', { enum: CONDITIONS }).notNull(),
    quantity: integer('quantity').notNull(),
    unitPriceMinor: integer('unit_price_minor').notNull(),
    currency: text('currency').notNull().default('INR'),
    availabilityConfirmedAt: integer('availability_confirmed_at', { mode: 'timestamp_ms' }),
    fulfilmentMethod: text('fulfilment_method', { enum: FULFILMENT_METHODS }).notNull(),
    /** Supplier-stated lead time; PARTLINK does not compute or guarantee delivery estimates. */
    leadTimeNote: text('lead_time_note'),
    terms: text('terms'),
    validUntil: integer('valid_until', { mode: 'timestamp_ms' }).notNull(),
    status: text('status', { enum: QUOTATION_STATUSES }).notNull().default('submitted'),
    respondedAt: integer('responded_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // One live quotation per supplier per request, enforced by the database.
    uniqueIndex('quote_active_uq')
      .on(t.requestId, t.supplierOrgId)
      .where(sql`status = 'submitted'`),
    index('quote_request_idx').on(t.requestId, t.status),
    index('quote_supplier_idx').on(t.supplierOrgId, t.status),
  ],
);

/* ---------------------------- Procurement --------------------------- */

export const procurements = sqliteTable(
  'procurements',
  {
    id: id(),
    reference: text('reference').notNull(),
    requestId: text('request_id')
      .notNull()
      .references(() => partRequests.id, { onDelete: 'cascade' }),
    quotationId: text('quotation_id')
      .notNull()
      .references(() => quotations.id, { onDelete: 'cascade' }),
    buyerOrgId: text('buyer_org_id')
      .notNull()
      .references(() => organizations.id),
    supplierOrgId: text('supplier_org_id')
      .notNull()
      .references(() => organizations.id),
    inventoryItemId: text('inventory_item_id').references(() => inventoryItems.id, { onDelete: 'set null' }),
    quantity: integer('quantity').notNull(),
    unitPriceMinor: integer('unit_price_minor').notNull(),
    totalMinor: integer('total_minor').notNull(),
    currency: text('currency').notNull(),
    fulfilmentMethod: text('fulfilment_method', { enum: FULFILMENT_METHODS }).notNull(),
    status: text('status', { enum: PROCUREMENT_STATUSES }).notNull().default('confirmed'),
    completedAt: integer('completed_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('proc_reference_uq').on(t.reference),
    // A request can only ever produce one procurement: the database enforces it.
    uniqueIndex('proc_request_uq').on(t.requestId),
    uniqueIndex('proc_quotation_uq').on(t.quotationId),
    index('proc_buyer_idx').on(t.buyerOrgId, t.status),
    index('proc_supplier_idx').on(t.supplierOrgId, t.status),
  ],
);

/* ------------------------ Notifications & audit --------------------- */

export const notifications = sqliteTable(
  'notifications',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    title: text('title').notNull(),
    body: text('body'),
    link: text('link'),
    readAt: integer('read_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
  },
  (t) => [index('notif_user_idx').on(t.userId, t.readAt, t.createdAt)],
);

export const auditLogs = sqliteTable(
  'audit_logs',
  {
    id: id(),
    actorUserId: text('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    actorOrgId: text('actor_org_id').references(() => organizations.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    summary: text('summary'),
    metadata: text('metadata', { mode: 'json' }).$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [index('audit_entity_idx').on(t.entityType, t.entityId), index('audit_created_idx').on(t.createdAt)],
);

export const listingReports = sqliteTable(
  'listing_reports',
  {
    id: id(),
    inventoryItemId: text('inventory_item_id')
      .notNull()
      .references(() => inventoryItems.id, { onDelete: 'cascade' }),
    reporterOrgId: text('reporter_org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    reporterUserId: text('reporter_user_id').references(() => users.id, { onDelete: 'set null' }),
    reason: text('reason').notNull(),
    details: text('details'),
    status: text('status', { enum: REPORT_STATUSES }).notNull().default('open'),
    resolutionNote: text('resolution_note'),
    resolvedBy: text('resolved_by').references(() => users.id, { onDelete: 'set null' }),
    resolvedAt: integer('resolved_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
  },
  (t) => [index('reports_status_idx').on(t.status)],
);

export type Organization = typeof organizations.$inferSelect;
export type User = typeof users.$inferSelect;
export type InventoryItem = typeof inventoryItems.$inferSelect;
export type InventorySpec = typeof inventorySpecs.$inferSelect;
export type PartRequest = typeof partRequests.$inferSelect;
export type RequestSpec = typeof requestSpecs.$inferSelect;
export type Quotation = typeof quotations.$inferSelect;
export type Procurement = typeof procurements.$inferSelect;
