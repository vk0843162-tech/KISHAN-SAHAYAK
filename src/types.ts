export type Lang = 'en' | 'hi';

export type SoilType = 'alluvial' | 'black' | 'red' | 'sandy';

export type Season = 'Rabi' | 'Kharif' | 'Zaid';

export type AppSection =
  | 'home'
  | 'mandi'
  | 'weather'
  | 'crops'
  | 'disease'
  | 'schemes'
  | 'ledger'
  | 'market'
  | 'community'
  | 'imageGenerator';

export interface FarmerProfile {
  uid: string;
  displayName: string;
  role: 'farmer' | 'buyer';
  district: string;
  state: string;
  landAcres: number;
  soilType: SoilType;
  preferredLang: Lang;
  phone?: string;
  email?: string;
}

export interface DistrictOption {
  district: string;
  state: string;
  lat: number;
  lng: number;
}

export interface MandiRecord {
  crop: string;
  mandi: string;
  district: string;
  state: string;
  min_price: number;
  max_price: number;
  modal_price: number;
  date: string;
  variety?: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface MandiResponse {
  crop: string;
  district: string;
  state: string;
  fetchedAt: string;
  summary: string;
  mspNote: string;
  records: MandiRecord[];
  sources: GroundingSource[];
  grounded?: boolean;
  searchQuotaLimited?: boolean;
}

export interface GovernmentVegetablePrice {
  id: string;
  commodity: string;
  variety: string;
  market: string;
  district: string;
  state: string;
  minPrice: number;
  maxPrice: number;
  modalPrice: number;
  arrivalDate: string;
  arrivalDateIso: string;
  retrievedAt: string;
}

export interface GovernmentVegetablePriceResponse {
  commodity: string;
  district: string;
  state: string;
  retrievedAt: string;
  source: string;
  sourceUrl: string;
  records: GovernmentVegetablePrice[];
  historyStorage: {
    status: 'saved' | 'not-configured' | 'failed';
    message: string;
  };
}

export interface GovernmentVegetableHistoryResponse {
  records: GovernmentVegetablePrice[];
  status: 'available' | 'not-configured' | 'failed';
  message?: string;
}

export interface PriceAlertDoc {
  id: string;
  ownerId: string;
  crop: string;
  district: string;
  targetPrice: number;
  active: boolean;
}

export interface WeatherDay {
  date: string;
  weatherCode: number;
  tempMax: number;
  tempMin: number;
  rainProb: number;
  rainMm: number;
  windMax: number;
}

export interface WeatherData {
  lat: number;
  lng: number;
  fetchedAt: string;
  current: {
    temp: number;
    feelsLike: number;
    humidity: number;
    windSpeed: number;
    precipitation: number;
    weatherCode: number;
  };
  daily: WeatherDay[];
  rainAlert: boolean;
  tomorrowRainProb: number;
}

export interface CropAdviceItem {
  id: string;
  crop: string;
  cropHi: string;
  season: Season;
  soils: SoilType[];
  sowingWindow: string;
  sowingWindowHi: string;
  waterPerWeek: string;
  waterPerWeekHi: string;
  fertilizerPlan: string;
  fertilizerPlanHi: string;
  expectedYield: string;
  idealPh: [number, number];
  idealN: [number, number];
  milestones: string[];
}

export interface CropScheduleDoc {
  id: string;
  ownerId: string;
  cropName: string;
  season: Season;
  soilType: SoilType;
  sowingDate: string;
  landAcres: number;
  milestones: string[];
  status: 'active' | 'harvested';
}

export interface DiseaseAnalysis {
  cropDetected: string;
  diseaseName: string;
  isHealthy: boolean;
  confidence: number;
  severity: string;
  symptoms: string[];
  organicRemedy: string;
  chemicalRemedy: string;
  dosage: string;
  preventiveSteps: string[];
  expertNote: string;
}

export interface GovernmentScheme {
  id: string;
  name: string;
  nameHi: string;
  category: 'Income Support' | 'Crop Insurance' | 'Credit & Loan' | 'Soil & Irrigation' | 'Equipment Subsidy';
  benefitSummary: string;
  benefitSummaryHi: string;
  maxLandAcres: number | null;
  eligibleStates: string[]; // empty = All India
  documentsNeeded: string[];
  steps: string[];
  officialLink: string;
  interestRate?: string;
}

export interface LedgerEntryDoc {
  id: string;
  ownerId: string;
  entryType: 'expense' | 'sale';
  cropName: string;
  category: string;
  amount: number;
  quantity?: number;
  rate?: number;
  notes?: string;
  entryDate: string;
  pendingSync?: boolean;
}

export interface MarketplaceListingDoc {
  id: string;
  sellerId: string;
  sellerName: string;
  crop: string;
  quantityQuintals: number;
  pricePerQuintal: number;
  district: string;
  state: string;
  description: string;
  status: 'available' | 'sold';
  visibility: 'public';
}

export interface EquipmentRentalDoc {
  id: string;
  ownerId: string;
  ownerName: string;
  equipmentType: 'Tractor' | 'Rotavator' | 'Harvester' | 'Sprayer' | 'Seed Drill' | 'Thresher';
  modelName: string;
  ratePerHour: number;
  ratePerDay: number;
  district: string;
  lat: number;
  lng: number;
  available: boolean;
  visibility: 'public';
}

export interface CommunityPostDoc {
  id: string;
  authorId: string;
  authorName: string;
  district: string;
  cropTag: string;
  content: string;
  likesCount: number;
  reported: boolean;
  visibility: 'public';
}

export interface AgriInputProduct {
  id: string;
  name: string;
  nameHi: string;
  category: 'Seeds' | 'Fertilizer' | 'Bio-Pesticide';
  unit: string;
  price: number;
  shopName: string;
  licenseNo: string;
  district: string;
}

export type OrderDeliveryType = 'shop_pickup' | 'home_delivery';
export type OrderPaymentMethod = 'cod' | 'upi_on_delivery' | 'kcc_card';
export type OrderStatus = 'pending' | 'confirmed' | 'dispatched' | 'delivered' | 'cancelled';

export interface OrderItem {
  product_id: string;
  name: string;
  category: string;
  unit: string;
  shop_name: string;
  license_no: string;
  unit_price: number;
  quantity: number;
  line_total: number;
}

export interface OrderRecord {
  id: string | number;
  first_name: string;
  last_name: string;
  email: string;
  street_address: string;
  city: string;
  zip_code: string;
  product_name: string;
  total_amount: number;
  created_at: string;
  items?: OrderItem[];
  synced?: boolean;
}

export interface GpsPosition {
  lat: number;
  lng: number;
  accuracyMeters: number | null;
  updatedAt: string;
}

export type GpsStatus = 'idle' | 'locating' | 'active' | 'watching' | 'error';

export type GpsErrorCode = 'unsupported' | 'permission_denied' | 'position_unavailable' | 'timeout' | 'unknown';

export interface GpsState {
  status: GpsStatus;
  position: GpsPosition | null;
  isWatching: boolean;
  errorCode: GpsErrorCode | null;
  errorMessage: string | null;
}

export interface AuthUser {
  id: string;
  email?: string | null;
  phone?: string | null;
  fullName?: string | null;
  phoneConfirmedAt?: string | null;
  emailConfirmedAt?: string | null;
  createdAt?: string | null;
}

export interface AuthSession {
  accessToken: string;
  tokenType: string;
  expiresIn?: number;
  user: AuthUser;
}


