/**
 * LOCAL DEVELOPMENT SEED — creates clearly labelled demo organizations ("Demo ·" prefix,
 * is_demo = true) with realistic but fictitious inventory. Never run against production.
 *
 *   npm run db:seed            create demo data if absent
 *   npm run db:seed -- --reset delete all demo organizations (cascades) and recreate
 */
import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { env, isProd } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { db, client } from './client.js';
import { runMigrations } from './migrate.js';
import { organizations, partRequests, procurements, quotations, users, inventoryItems, type OrgType } from './schema.js';
import { newId } from '../lib/ids.js';
import { daysAgo, addDays } from '../lib/time.js';
import { hashPassword } from '../modules/auth/auth.service.js';
import { createItem } from '../modules/inventory/inventory.service.js';
import { itemInputSchema } from '../modules/inventory/inventory.schemas.js';
import { createRequest } from '../modules/requests/requests.service.js';
import { createRequestSchema } from '../modules/requests/requests.schemas.js';
import { submitQuotation, acceptQuotation } from '../modules/quotations/quotations.service.js';
import { submitQuotationSchema } from '../modules/quotations/quotations.schemas.js';
import { updateProcurementStatus } from '../modules/procurements/procurements.service.js';

/**
 * Demo accounts get a random password on every seed run. It is printed once in the terminal and
 * never stored in source code or configuration.
 */
const DEMO_LOGIN_SECRET = `Demo-${randomBytes(6).toString('hex')}`;
function demoPassword(): string {
  return DEMO_LOGIN_SECRET;
}


interface DemoOrg {
  key: string;
  name: string;
  type: OrgType;
  email: string;
  person: string;
  city: string;
  area?: string;
  region: string;
  lat: number;
  lng: number;
  verified: boolean;
  description: string;
}

const ORGS: DemoOrg[] = [
  { key: 'admin', name: 'Demo · PARTLINK Operations', type: 'platform', email: 'admin@demo.partlink.local', person: 'Platform Administrator', city: 'Pune', region: 'Maharashtra', lat: 18.5204, lng: 73.8567, verified: true, description: 'Platform administration (demo).' },
  { key: 'factoryA', name: 'Demo · Deccan Auto Components', type: 'factory', email: 'factory-a@demo.partlink.local', person: 'Ananya Kulkarni', city: 'Chakan', region: 'Maharashtra', area: 'MIDC Chakan, Pune', lat: 18.7606, lng: 73.8636, verified: true, description: 'Tier-2 automotive stamping and machining plant (demo organization).' },
  { key: 'factoryB', name: 'Demo · Western Packaging Industries', type: 'factory', email: 'factory-b@demo.partlink.local', person: 'Rohit Deshmukh', city: 'Bhosari', region: 'Maharashtra', area: 'MIDC Bhosari, Pimpri-Chinchwad', lat: 18.6298, lng: 73.8478, verified: true, description: 'Corrugated packaging lines; holds surplus maintenance spares (demo organization).' },
  { key: 'supplier', name: 'Demo · Shree Bearings & Transmission', type: 'supplier', email: 'supplier@demo.partlink.local', person: 'Vikram Shah', city: 'Pimpri', region: 'Maharashtra', area: 'MIDC Bhosari, Pimpri-Chinchwad', lat: 18.6279, lng: 73.8009, verified: true, description: 'Authorised stockist of bearings, belts and power-transmission parts (demo organization).' },
  { key: 'supplier2', name: 'Demo · Konkan Industrial Supply', type: 'supplier', email: 'supplier2@demo.partlink.local', person: 'Farah Sayed', city: 'Thane', region: 'Maharashtra', area: 'Wagle Industrial Estate, Thane', lat: 19.2183, lng: 72.9781, verified: false, description: 'General MRO distributor (demo organization, verification pending).' },
  { key: 'pneumatic', name: 'Demo · Nashik Pneumatics & Controls', type: 'supplier', email: 'pneumatics@demo.partlink.local', person: 'Suresh Patil', city: 'Nashik', region: 'Maharashtra', area: 'MIDC Ambad, Nashik', lat: 19.9975, lng: 73.7898, verified: true, description: 'Pneumatic cylinders, valves and sensors (demo organization).' },
  { key: 'repair', name: 'Demo · Precision Motor Rewinding Works', type: 'repair_shop', email: 'repair@demo.partlink.local', person: 'Imran Qureshi', city: 'Hadapsar', region: 'Maharashtra', area: 'Hadapsar Industrial Estate, Pune', lat: 18.5089, lng: 73.926, verified: true, description: 'Motor rewinding and refurbishment; sells tested used and refurbished drives (demo organization).' },
];

type Spec = { label: string; value: string; unit?: string };
interface DemoItem {
  org: string;
  name: string;
  manufacturer?: string;
  partNumber?: string;
  category: string;
  condition: 'new' | 'used' | 'refurbished';
  conditionNotes?: string;
  qty: number;
  price?: number;
  moq?: number;
  verifiedDaysAgo: number | null;
  specs: Spec[];
}

const bearing = (bore: number, od: number, w: number, seal: string): Spec[] => [
  { label: 'Bore diameter', value: String(bore), unit: 'mm' },
  { label: 'Outer diameter', value: String(od), unit: 'mm' },
  { label: 'Width', value: String(w), unit: 'mm' },
  { label: 'Seal type', value: seal },
];

const ITEMS: DemoItem[] = [
  // Factory B — surplus maintenance spares (the "nearby factory has the part" scenario)
  { org: 'factoryB', name: 'Deep groove ball bearing', manufacturer: 'SKF', partNumber: '6205-2RS1', category: 'bearings', condition: 'new', qty: 12, price: 410, verifiedDaysAgo: 2, specs: bearing(25, 52, 15, '2RS') },
  { org: 'factoryB', name: 'Classical V-belt B52', manufacturer: 'Fenner', partNumber: 'B52', category: 'belts_chains', condition: 'new', qty: 8, price: 520, verifiedDaysAgo: 5, specs: [{ label: 'Belt profile', value: 'B' }, { label: 'Length', value: '1372', unit: 'mm' }] },
  { org: 'factoryB', name: 'Inductive proximity sensor M18', manufacturer: 'Omron', partNumber: 'E2E-X5ME1', category: 'sensors', condition: 'new', qty: 3, price: 2850, verifiedDaysAgo: 40, specs: [{ label: 'Sensing range', value: '5', unit: 'mm' }, { label: 'Supply voltage', value: '24', unit: 'VDC' }, { label: 'Thread', value: 'M18x1' }, { label: 'Output type', value: 'NPN NO' }] },
  // Supplier — stockist
  { org: 'supplier', name: 'Deep groove ball bearing', manufacturer: 'SKF', partNumber: '6205-2RS1', category: 'bearings', condition: 'new', qty: 140, price: 455, moq: 2, verifiedDaysAgo: 1, specs: bearing(25, 52, 15, '2RS') },
  { org: 'supplier', name: 'Deep groove ball bearing, metal shields', manufacturer: 'SKF', partNumber: '6205-2Z', category: 'bearings', condition: 'new', qty: 60, price: 395, verifiedDaysAgo: 3, specs: bearing(25, 52, 15, '2Z') },
  { org: 'supplier', name: 'Deep groove ball bearing', manufacturer: 'NSK', partNumber: '6205DDU', category: 'bearings', condition: 'new', qty: 45, price: 360, verifiedDaysAgo: 4, specs: bearing(25, 52, 15, '2RS') },
  { org: 'supplier', name: 'Deep groove ball bearing', manufacturer: 'SKF', partNumber: '6206-2RS1', category: 'bearings', condition: 'new', qty: 80, price: 540, verifiedDaysAgo: 2, specs: bearing(30, 62, 16, '2RS') },
  { org: 'supplier', name: 'Taper roller bearing', manufacturer: 'Timken', partNumber: '30205', category: 'bearings', condition: 'new', qty: 24, price: 890, verifiedDaysAgo: 6, specs: [{ label: 'Bore diameter', value: '25', unit: 'mm' }, { label: 'Outer diameter', value: '52', unit: 'mm' }, { label: 'Width', value: '16.25', unit: 'mm' }] },
  { org: 'supplier', name: 'Pillow block bearing unit', manufacturer: 'FYH', partNumber: 'UCP205', category: 'bearings', condition: 'new', qty: 18, price: 780, verifiedDaysAgo: 9, specs: [{ label: 'Shaft diameter', value: '25', unit: 'mm' }, { label: 'Mounting', value: 'Pillow block' }] },
  { org: 'supplier', name: 'Classical V-belt B52', manufacturer: 'Gates', partNumber: 'B52', category: 'belts_chains', condition: 'new', qty: 50, price: 480, verifiedDaysAgo: 3, specs: [{ label: 'Belt profile', value: 'B' }, { label: 'Length', value: '1372', unit: 'mm' }] },
  { org: 'supplier', name: 'Roller chain, simplex', manufacturer: 'Rolon', partNumber: '08B-1', category: 'belts_chains', condition: 'new', qty: 30, price: 1150, verifiedDaysAgo: 12, specs: [{ label: 'Pitch', value: '12.7', unit: 'mm' }] },
  { org: 'supplier', name: 'Jaw coupling spider', manufacturer: 'Lovejoy', partNumber: 'L-100', category: 'gears_couplings', condition: 'new', qty: 22, price: 240, verifiedDaysAgo: 30, specs: [{ label: 'Material', value: 'NBR' }] },
  // Konkan (unverified, stale data)
  { org: 'supplier2', name: 'Deep groove ball bearing (unbranded)', partNumber: '6205-2RS', category: 'bearings', condition: 'new', qty: 200, price: 160, verifiedDaysAgo: 45, specs: [{ label: 'Bore diameter', value: '25', unit: 'mm' }, { label: 'Outer diameter', value: '52', unit: 'mm' }] },
  { org: 'supplier2', name: 'Oil seal', partNumber: 'TC 25x52x7', category: 'seals_gaskets', condition: 'new', qty: 300, price: 45, verifiedDaysAgo: null, specs: [{ label: 'Inner diameter', value: '25', unit: 'mm' }, { label: 'Outer diameter', value: '52', unit: 'mm' }, { label: 'Width', value: '7', unit: 'mm' }, { label: 'Material', value: 'NBR' }] },
  { org: 'supplier2', name: 'Hydraulic return filter element', manufacturer: 'Parker', partNumber: '937399Q', category: 'filters', condition: 'new', qty: 14, price: 3200, verifiedDaysAgo: 20, specs: [] },
  // Pneumatics
  { org: 'pneumatic', name: 'ISO 15552 pneumatic cylinder', manufacturer: 'Festo', partNumber: 'DSBC-50-100-PPVA-N3', category: 'pneumatics', condition: 'new', qty: 6, price: 14800, verifiedDaysAgo: 2, specs: [{ label: 'Bore diameter', value: '50', unit: 'mm' }, { label: 'Stroke', value: '100', unit: 'mm' }, { label: 'Max pressure', value: '12', unit: 'bar' }] },
  { org: 'pneumatic', name: '5/2 solenoid valve', manufacturer: 'SMC', partNumber: 'SY5120-5LZD-01', category: 'valves', condition: 'new', qty: 15, price: 3900, verifiedDaysAgo: 4, specs: [{ label: 'Voltage', value: '24', unit: 'VDC' }, { label: 'Port size', value: '1/8"' }] },
  { org: 'pneumatic', name: 'Inductive proximity sensor M18', manufacturer: 'Omron', partNumber: 'E2E-X5ME1', category: 'sensors', condition: 'new', qty: 25, price: 2700, verifiedDaysAgo: 1, specs: [{ label: 'Sensing range', value: '5', unit: 'mm' }, { label: 'Supply voltage', value: '24', unit: 'VDC' }, { label: 'Thread', value: 'M18x1' }, { label: 'Output type', value: 'NPN NO' }] },
  { org: 'pneumatic', name: 'Inductive proximity sensor M12', manufacturer: 'Omron', partNumber: 'E2E-X2ME1', category: 'sensors', condition: 'new', qty: 20, price: 2100, verifiedDaysAgo: 1, specs: [{ label: 'Sensing range', value: '2', unit: 'mm' }, { label: 'Supply voltage', value: '24', unit: 'VDC' }, { label: 'Thread', value: 'M12x1' }, { label: 'Output type', value: 'NPN NO' }] },
  // Repair shop — used / refurbished
  { org: 'repair', name: 'Three-phase induction motor 5.5 kW', manufacturer: 'Crompton Greaves', partNumber: 'ND132S', category: 'motors_drives', condition: 'refurbished', conditionNotes: 'Rewound, new bearings, insulation tested (IR > 100 MΩ)', qty: 2, price: 18500, verifiedDaysAgo: 3, specs: [{ label: 'Power', value: '5.5', unit: 'kW' }, { label: 'Speed', value: '1440', unit: 'rpm' }, { label: 'Voltage', value: '415', unit: 'V' }, { label: 'Frame size', value: '132S' }, { label: 'Poles', value: '4' }] },
  { org: 'repair', name: 'Three-phase induction motor 7.5 hp', manufacturer: 'Siemens', partNumber: '1LE0102-1CB23', category: 'motors_drives', condition: 'used', conditionNotes: 'Removed from service in working order; minor paint wear', qty: 1, price: 14000, verifiedDaysAgo: 8, specs: [{ label: 'Power', value: '7.5', unit: 'hp' }, { label: 'Speed', value: '1460', unit: 'rpm' }, { label: 'Voltage', value: '415', unit: 'V' }, { label: 'Poles', value: '4' }] },
  { org: 'repair', name: 'Variable frequency drive 5.5 kW', manufacturer: 'ABB', partNumber: 'ACS580-01-12A7-4', category: 'motors_drives', condition: 'refurbished', conditionNotes: 'Capacitors replaced, load tested for 4 hours', qty: 1, price: 42000, verifiedDaysAgo: 5, specs: [{ label: 'Power', value: '5.5', unit: 'kW' }, { label: 'Voltage', value: '415', unit: 'V' }] },
  { org: 'repair', name: 'Deep groove ball bearing (pulled, inspected)', manufacturer: 'SKF', partNumber: '6205-2RS1', category: 'bearings', condition: 'used', conditionNotes: 'Removed from rewound motors; spins freely, no play', qty: 6, price: 150, verifiedDaysAgo: 2, specs: bearing(25, 52, 15, '2RS') },
];

async function reset(): Promise<void> {
  await db.delete(organizations).where(eq(organizations.isDemo, true));
}

export async function seed(opts: { reset?: boolean } = {}): Promise<void> {
  if (isProd) throw new Error('Refusing to seed demo data in production.');
  await runMigrations();
  if (opts.reset) await reset();
  const existing = await db.query.organizations.findFirst({ where: eq(organizations.isDemo, true) });
  if (existing) {
    logger.info('Demo data already present (use --reset to recreate).');
    return;
  }

  const passwordHash = await hashPassword(demoPassword());
  const ids: Record<string, { orgId: string; userId: string }> = {};
  for (const o of ORGS) {
    const orgId = newId();
    const userId = newId();
    await db.insert(organizations).values({
      id: orgId,
      name: o.name,
      type: o.type,
      verificationStatus: o.verified ? 'verified' : 'pending',
      description: o.description,
      contactEmail: o.email,
      phone: '+91 20 0000 0000',
      city: o.city,
      industrialArea: o.area ?? null,
      region: o.region,
      country: 'India',
      latitude: o.lat,
      longitude: o.lng,
      isDemo: true,
    });
    await db.insert(users).values({
      id: userId,
      organizationId: orgId,
      email: o.email,
      passwordHash,
      fullName: o.person,
      memberRole: 'admin',
      emailVerifiedAt: new Date(),
    });
    ids[o.key] = { orgId, userId };
  }

  const itemIds: Record<string, string> = {};
  for (const it of ITEMS) {
    const who = ids[it.org]!;
    const input = itemInputSchema.parse({
      name: it.name,
      manufacturer: it.manufacturer ?? null,
      partNumber: it.partNumber ?? null,
      category: it.category,
      condition: it.condition,
      conditionNotes: it.conditionNotes ?? null,
      quantityAvailable: it.qty,
      minOrderQuantity: it.moq ?? 1,
      price: it.price ?? null,
      currency: 'INR',
      specs: it.specs,
      confirmStock: it.verifiedDaysAgo !== null,
    });
    const created = await createItem(input, { userId: who.userId, orgId: who.orgId });
    if (it.verifiedDaysAgo !== null && it.verifiedDaysAgo > 0) {
      await db.update(inventoryItems).set({ lastVerifiedAt: daysAgo(it.verifiedDaysAgo) }).where(eq(inventoryItems.id, created.id));
    }
    itemIds[`${it.org}:${it.partNumber}`] = created.id;
  }

  const orgRow = async (key: string) => (await db.query.organizations.findFirst({ where: eq(organizations.id, ids[key]!.orgId) }))!;

  // Historical completed transaction (belts) so analytics have real records to compute from.
  const factoryA = await orgRow('factoryA');
  const supplier = await orgRow('supplier');
  const past = await createRequest(
    createRequestSchema.parse({
      title: 'Replacement V-belts for compressor drive',
      partName: 'Classical V-belt B52',
      partNumber: 'B52',
      category: 'belts_chains',
      quantity: 4,
      urgency: 'high',
      requiredBy: addDays(new Date(), 5).toISOString(),
      machineInfo: 'Atlas Copco GA22 compressor, belt drive',
      acceptableConditions: ['new'],
      specs: [{ label: 'Belt profile', value: 'B' }, { label: 'Length', value: '1372', unit: 'mm' }],
    }),
    { userId: ids.factoryA!.userId, org: factoryA },
  );
  const quote = await submitQuotation(
    past.id,
    submitQuotationSchema.parse({
      inventoryItemId: itemIds['supplier:B52'],
      partDescription: 'Gates B52 classical V-belt',
      manufacturer: 'Gates',
      partNumber: 'B52',
      condition: 'new',
      quantity: 4,
      unitPrice: 480,
      currency: 'INR',
      confirmAvailability: true,
      fulfilmentMethod: 'delivery',
      leadTimeNote: 'Same-day dispatch if confirmed before 2 pm',
      validUntil: addDays(new Date(), 3).toISOString(),
    }),
    { userId: ids.supplier!.userId, org: supplier },
  );
  const { procurementId } = await acceptQuotation(quote.id, { userId: ids.factoryA!.userId, org: factoryA });
  await updateProcurementStatus(procurementId, 'in_fulfilment', { userId: ids.supplier!.userId, org: supplier }, 'Dispatched with own vehicle');
  await updateProcurementStatus(procurementId, 'completed', { userId: ids.factoryA!.userId, org: factoryA }, 'Received and fitted');
  // Backdate the history so it reads as a past transaction (timeline order is preserved).
  const created = daysAgo(18);
  await db.update(partRequests).set({ createdAt: created, requiredBy: daysAgo(14), closedAt: daysAgo(17) }).where(eq(partRequests.id, past.id));
  await db.update(quotations).set({ createdAt: new Date(created.getTime() + 2.5 * 3_600_000) }).where(eq(quotations.id, quote.id));
  await db.update(procurements).set({ createdAt: new Date(created.getTime() + 4 * 3_600_000), completedAt: daysAgo(17) }).where(eq(procurements.id, procurementId));

  // A live, critical request: Factory A's line is down for a 6205 bearing.
  await createRequest(
    createRequestSchema.parse({
      title: 'Line 3 conveyor stopped — drive-end bearing failed',
      partName: 'Deep groove ball bearing',
      manufacturer: 'SKF',
      partNumber: '6205-2RS1',
      category: 'bearings',
      quantity: 4,
      urgency: 'critical',
      requiredBy: addDays(new Date(), 2).toISOString(),
      machineInfo: 'Belt conveyor, Line 3 — drive pulley',
      fulfilmentPreference: 'either',
      acceptableConditions: ['new', 'refurbished'],
      maxDistanceKm: 150,
      notes: 'Rubber-sealed both sides required (wash-down area).',
      specs: [
        { label: 'Bore diameter', value: '25', unit: 'mm' },
        { label: 'Outer diameter', value: '52', unit: 'mm' },
        { label: 'Width', value: '15', unit: 'mm' },
        { label: 'Seal type', value: '2RS' },
      ],
    }),
    { userId: ids.factoryA!.userId, org: factoryA },
  );

  logger.info(
    { accounts: ORGS.map((o) => `${o.email} (${o.type})`), database: env.TURSO_DATABASE_URL.replace(/^[a-z]+:\/\//, '').split('/')[0] },
    'Demo data created',
  );
  // Printed directly (not through the logger, which redacts secrets) so it can be used to sign in.
  process.stdout.write(`
Demo accounts password for this seed run: ${DEMO_LOGIN_SECRET}

`);
}

const isEntry = process.argv[1] && /seed\.(ts|js)$/.test(process.argv[1]);
if (isEntry) {
  seed({ reset: process.argv.includes('--reset') })
    .then(() => client.close())
    .catch((err: unknown) => {
      logger.error({ err }, 'Seed failed');
      process.exit(1);
    });
}
