import {
  CommunityPostDoc,
  CropScheduleDoc,
  EquipmentRentalDoc,
  Lang,
  LedgerEntryDoc,
  MarketplaceListingDoc,
  OrderRecord,
  PriceAlertDoc,
  SoilType,
} from '../types';

export const FIELD_LIMITS = {
  id: 128,
  displayName: 100,
  sellerName: 80,
  crop: 60,
  district: 80,
  state: 80,
  category: 60,
  notes: 240,
  description: 300,
  modelName: 100,
  cropTag: 40,
  postContent: 600,
  milestone: 160,
  maxMilestones: 12,
} as const;

export function cleanText(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function makeSafeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

export interface LocalPreferences {
  district: string;
  state: string;
  preferredLang: Lang;
  landAcres: number;
  soilType: SoilType;
  farmerName: string;
}

const KEYS = {
  prefs: 'kisan_local_prefs_v1',
  priceAlerts: 'kisan_local_price_alerts_v1',
  cropSchedules: 'kisan_local_crop_schedules_v1',
  ledgerEntries: 'kisan_local_ledger_entries_v1',
  marketplaceListings: 'kisan_local_marketplace_listings_v1',
  equipmentRentals: 'kisan_local_equipment_rentals_v1',
  communityPosts: 'kisan_local_community_posts_v1',
  communityLikes: 'kisan_local_community_likes_v1',
  orders: 'kisan_local_orders_v1',
} as const;

export const LOCAL_STORE_EVENT = 'kisan-local-store-updated';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent(LOCAL_STORE_EVENT, { detail: { key } }));
  } catch {
    // Storage quota full or unavailable
  }
}

export function subscribeLocalStore(callback: () => void): () => void {
  const onUpdate = () => callback();
  window.addEventListener(LOCAL_STORE_EVENT, onUpdate);
  window.addEventListener('storage', onUpdate);
  return () => {
    window.removeEventListener(LOCAL_STORE_EVENT, onUpdate);
    window.removeEventListener('storage', onUpdate);
  };
}

export function loadLocalPrefs(): LocalPreferences | null {
  return readJson<LocalPreferences | null>(KEYS.prefs, null);
}

export function saveLocalPrefs(prefs: LocalPreferences): void {
  writeJson(KEYS.prefs, prefs);
}

export function loadPriceAlerts(): PriceAlertDoc[] {
  return readJson<PriceAlertDoc[]>(KEYS.priceAlerts, []);
}

export function savePriceAlerts(items: PriceAlertDoc[]): void {
  writeJson(KEYS.priceAlerts, items);
}

export function loadCropSchedules(): CropScheduleDoc[] {
  return readJson<CropScheduleDoc[]>(KEYS.cropSchedules, []);
}

export function saveCropSchedules(items: CropScheduleDoc[]): void {
  writeJson(KEYS.cropSchedules, items);
}

export function loadLedgerEntries(): LedgerEntryDoc[] {
  // Also migrate any previously queued offline ledger entries seamlessly
  const current = readJson<LedgerEntryDoc[]>(KEYS.ledgerEntries, []);
  if (current.length > 0) return current;
  try {
    const legacyRaw = localStorage.getItem('kisan_offline_ledger_queue');
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as LedgerEntryDoc[];
      if (Array.isArray(legacy) && legacy.length > 0) {
        const cleaned = legacy.map((item) => ({ ...item, pendingSync: false }));
        writeJson(KEYS.ledgerEntries, cleaned);
        localStorage.removeItem('kisan_offline_ledger_queue');
        return cleaned;
      }
    }
  } catch {
    // Ignore malformed legacy queue
  }
  return [];
}

export function saveLedgerEntries(items: LedgerEntryDoc[]): void {
  writeJson(KEYS.ledgerEntries, items);
}

export function loadMarketplaceListings(): MarketplaceListingDoc[] {
  return readJson<MarketplaceListingDoc[]>(KEYS.marketplaceListings, []);
}

export function saveMarketplaceListings(items: MarketplaceListingDoc[]): void {
  writeJson(KEYS.marketplaceListings, items);
}

export function loadEquipmentRentals(): EquipmentRentalDoc[] {
  return readJson<EquipmentRentalDoc[]>(KEYS.equipmentRentals, []);
}

export function saveEquipmentRentals(items: EquipmentRentalDoc[]): void {
  writeJson(KEYS.equipmentRentals, items);
}

export function loadCommunityPosts(): CommunityPostDoc[] {
  return readJson<CommunityPostDoc[]>(KEYS.communityPosts, []);
}

export function saveCommunityPosts(items: CommunityPostDoc[]): void {
  writeJson(KEYS.communityPosts, items);
}

export function loadCommunityLikes(): Record<string, boolean> {
  return readJson<Record<string, boolean>>(KEYS.communityLikes, {});
}

export function saveCommunityLikes(likes: Record<string, boolean>): void {
  writeJson(KEYS.communityLikes, likes);
}

export function loadLocalOrders(): OrderRecord[] {
  return readJson<OrderRecord[]>(KEYS.orders, []);
}

export function saveLocalOrders(orders: OrderRecord[]): void {
  writeJson(KEYS.orders, orders);
}

