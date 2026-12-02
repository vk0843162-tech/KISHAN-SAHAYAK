import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  ShoppingCart,
  Tractor,
  Trash2,
  Wheat,
} from 'lucide-react';
import { AGRI_INPUT_CATALOG } from '../data/agriData';
import { haversineKm } from '../hooks/useGpsLocation';
import {
  cleanText,
  FIELD_LIMITS,
  loadEquipmentRentals,
  loadLocalOrders,
  loadMarketplaceListings,
  makeSafeDocId,
  saveEquipmentRentals,
  saveLocalOrders,
  saveMarketplaceListings,
} from '../lib/localStore';
import {
  AuthUser,
  DistrictOption,
  EquipmentRentalDoc,
  GpsState,
  Lang,
  MarketplaceListingDoc,
  OrderDeliveryType,
  OrderRecord,
} from '../types';
import { AgriMapPanel } from './AgriMapPanel';

interface Props {
  lang: Lang;
  district: DistrictOption;
  gps?: GpsState;
  onLocateGps?: () => void;
  onToggleLiveGps?: () => void;
  authUser?: AuthUser | null;
}

export const MarketplaceView: React.FC<Props> = ({
  lang,
  district,
  gps,
  onLocateGps,
  onToggleLiveGps,
  authUser,
}) => {
  const [tab, setTab] = useState<'sell' | 'inputs' | 'rentals' | 'orders'>('inputs');

  // Direct Selling local state
  const [listings, setListings] = useState<MarketplaceListingDoc[]>(() => loadMarketplaceListings());
  const [cropFilter, setCropFilter] = useState('');
  const [sellerNameInput, setSellerNameInput] = useState('');
  const [cropName, setCropName] = useState('Wheat');
  const [qty, setQty] = useState('15');
  const [price, setPrice] = useState('2450');
  const [desc, setDesc] = useState('');
  const [postingListing, setPostingListing] = useState(false);

  // Agri Inputs Cart & Checkout Form state (connected to Supabase via /api/orders)
  const [cart, setCart] = useState<Record<string, number>>({});
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [streetAddress, setStreetAddress] = useState('');
  const [city, setCity] = useState(district.district);
  const [zipCode, setZipCode] = useState('');
  const [deliveryType, setDeliveryType] = useState<OrderDeliveryType>('home_delivery');
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [lastPlacedOrder, setLastPlacedOrder] = useState<OrderRecord | null>(null);
  const [lastOrderSavedLocallyOnly, setLastOrderSavedLocallyOnly] = useState<string | null>(null);

  // Order Database state (Supabase + unsynced local fallback)
  const [remoteOrders, setRemoteOrders] = useState<OrderRecord[]>([]);
  const [localOrders, setLocalOrders] = useState<OrderRecord[]>(() => loadLocalOrders());
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [ordersFetchNotice, setOrdersFetchNotice] = useState<string | null>(null);
  const [orderSearch, setOrderSearch] = useState('');
  const [syncingOrderId, setSyncingOrderId] = useState<string | number | null>(null);

  // Equipment Rentals local state
  const [rentals, setRentals] = useState<EquipmentRentalDoc[]>(() => loadEquipmentRentals());
  const [ownerNameInput, setOwnerNameInput] = useState('');
  const [eqType, setEqType] = useState<EquipmentRentalDoc['equipmentType']>('Tractor');
  const [eqModel, setEqModel] = useState('');
  const [rateHour, setRateHour] = useState('750');
  const [rateDay, setRateDay] = useState('4500');
  const [postingRental, setPostingRental] = useState(false);
  const [bookedIds, setBookedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setCity(district.district);
  }, [district.district]);

  // Auto-prefill checkout & listing fields when farmer signs in via Auth Drawer
  useEffect(() => {
    if (!authUser) return;
    if (authUser.fullName) {
      const parts = authUser.fullName.trim().split(/\s+/);
      if (!firstName && parts[0]) setFirstName(parts[0]);
      if (!lastName && parts.length > 1) setLastName(parts.slice(1).join(' '));
      if (!sellerNameInput) setSellerNameInput(authUser.fullName);
      if (!ownerNameInput) setOwnerNameInput(authUser.fullName);
    }
    if (authUser.email && !customerEmail) {
      setCustomerEmail(authUser.email);
    }
  }, [authUser, firstName, lastName, customerEmail, sellerNameInput, ownerNameInput]);

  const sortedRentalsWithDistance = useMemo(() => {
    const originLat = gps?.position?.lat ?? district.lat;
    const originLng = gps?.position?.lng ?? district.lng;
    return rentals
      .map((r) => ({
        rental: r,
        distanceKm: haversineKm(originLat, originLng, r.lat, r.lng),
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }, [rentals, gps?.position?.lat, gps?.position?.lng, district.lat, district.lng]);

  const fetchOrdersFromSupabase = useCallback(async () => {
    setLoadingOrders(true);
    setOrdersFetchNotice(null);
    try {
      const resp = await fetch('/api/orders?limit=40');
      const data = (await resp.json()) as { orders?: OrderRecord[]; error?: string; code?: string };
      if (!resp.ok) {
        setOrdersFetchNotice(data.error || 'Could not load orders from Supabase.');
        return;
      }
      const fetched = Array.isArray(data.orders)
        ? data.orders.map((o) => ({ ...o, synced: true }))
        : [];
      setRemoteOrders(fetched);
    } catch {
      setOrdersFetchNotice(
        lang === 'hi'
          ? 'सुपरबेस से ऑर्डर लोड नहीं हो सके। स्थानीय ऑर्डर दिखाए जा रहे हैं।'
          : 'Could not reach Supabase right now. Showing locally saved orders.'
      );
    } finally {
      setLoadingOrders(false);
    }
  }, [lang]);

  useEffect(() => {
    if (tab === 'orders') {
      void fetchOrdersFromSupabase();
    }
  }, [tab, fetchOrdersFromSupabase]);

  const handlePostListing = (e: React.FormEvent) => {
    e.preventDefault();
    const qNum = Number(qty);
    const pNum = Number(price);
    if (!Number.isFinite(qNum) || qNum <= 0 || !Number.isFinite(pNum) || pNum <= 0) return;

    setPostingListing(true);
    const id = makeSafeDocId('lot');
    const newListing: MarketplaceListingDoc = {
      id,
      sellerId: 'local_farmer',
      sellerName: cleanText(sellerNameInput, FIELD_LIMITS.sellerName) || (lang === 'hi' ? 'किसान विक्रेता' : 'Local Farmer'),
      crop: cleanText(cropName, FIELD_LIMITS.crop) || 'Wheat',
      quantityQuintals: qNum,
      pricePerQuintal: pNum,
      district: cleanText(district.district, FIELD_LIMITS.district) || 'Patna',
      state: cleanText(district.state, FIELD_LIMITS.state) || 'Bihar',
      description: cleanText(desc || `Fresh harvest lot in ${district.district}`, FIELD_LIMITS.description),
      status: 'available',
      visibility: 'public',
    };
    const updated = [newListing, ...listings];
    setListings(updated);
    saveMarketplaceListings(updated);
    setDesc('');
    setPostingListing(false);
  };

  const handleMarkSold = (id: string) => {
    const updated: MarketplaceListingDoc[] = listings.map((l) => (l.id === id ? { ...l, status: 'sold' } : l));
    setListings(updated);
    saveMarketplaceListings(updated);
  };

  const handleDeleteListing = (id: string) => {
    const updated = listings.filter((l) => l.id !== id);
    setListings(updated);
    saveMarketplaceListings(updated);
  };

  const handlePostRental = (e: React.FormEvent) => {
    e.preventDefault();
    const h = Number(rateHour);
    const d = Number(rateDay);
    if (!eqModel.trim() || !Number.isFinite(h) || h <= 0 || !Number.isFinite(d) || d <= 0) return;

    setPostingRental(true);
    const id = makeSafeDocId('rent');
    const latOffset = (Math.random() - 0.5) * 0.06;
    const lngOffset = (Math.random() - 0.5) * 0.06;
    const newRental: EquipmentRentalDoc = {
      id,
      ownerId: 'local_farmer',
      ownerName: cleanText(ownerNameInput, FIELD_LIMITS.sellerName) || (lang === 'hi' ? 'उपकरण मालिक' : 'Equipment Owner'),
      equipmentType: eqType,
      modelName: cleanText(eqModel, FIELD_LIMITS.modelName),
      ratePerHour: h,
      ratePerDay: d,
      district: cleanText(district.district, FIELD_LIMITS.district) || 'Patna',
      lat: Number((district.lat + latOffset).toFixed(5)),
      lng: Number((district.lng + lngOffset).toFixed(5)),
      available: true,
      visibility: 'public',
    };
    const updated = [newRental, ...rentals];
    setRentals(updated);
    saveEquipmentRentals(updated);
    setEqModel('');
    setPostingRental(false);
  };

  const handleDeleteRental = (id: string) => {
    const updated = rentals.filter((r) => r.id !== id);
    setRentals(updated);
    saveEquipmentRentals(updated);
  };

  const cartItems = AGRI_INPUT_CATALOG.filter((p) => (cart[p.id] || 0) > 0);
  const cartSubtotal = cartItems.reduce((sum, p) => sum + p.price * (cart[p.id] || 0), 0);
  const deliveryFee = deliveryType === 'home_delivery' && cartSubtotal > 0 && cartSubtotal < 1500 ? 60 : 0;
  const cartTotal = cartSubtotal + deliveryFee;

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError(null);
    setLastOrderSavedLocallyOnly(null);

    if (cartItems.length === 0) {
      setCheckoutError(lang === 'hi' ? 'कृपया पहले कार्ट में उत्पाद जोड़ें।' : 'Please add at least one product to your cart.');
      return;
    }

    const cleanFirst = cleanText(firstName, 60);
    const cleanLast = cleanText(lastName, 60);
    const cleanEmail = cleanText(customerEmail, 120).toLowerCase();
    const cleanStreet = cleanText(streetAddress, 240);
    const cleanCity = cleanText(city, 80);
    const cleanZip = zipCode.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 10);

    if (cleanFirst.length < 1 || cleanLast.length < 1) {
      setCheckoutError(lang === 'hi' ? 'कृपया पहला और अंतिम नाम दर्ज करें।' : 'Please enter both first name and last name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setCheckoutError(lang === 'hi' ? 'कृपया सही ईमेल पता दर्ज करें।' : 'Please enter a valid email address.');
      return;
    }
    if (cleanStreet.length < 3) {
      setCheckoutError(lang === 'hi' ? 'कृपया गली / गाँव का पता दर्ज करें।' : 'Please enter your street address.');
      return;
    }
    if (cleanCity.length < 2) {
      setCheckoutError(lang === 'hi' ? 'कृपया शहर / ज़िला दर्ज करें।' : 'Please enter your city.');
      return;
    }
    if (cleanZip.length < 4) {
      setCheckoutError(lang === 'hi' ? 'कृपया सही ज़िप / पिन कोड दर्ज करें।' : 'Please enter a valid ZIP / PIN code.');
      return;
    }

    setSubmittingOrder(true);

    const structuredItems = cartItems.map((p) => ({
      product_id: p.id,
      name: p.name,
      category: p.category,
      unit: p.unit,
      shop_name: p.shopName,
      license_no: p.licenseNo,
      unit_price: p.price,
      quantity: cart[p.id] || 1,
      line_total: p.price * (cart[p.id] || 1),
    }));
    const productNameSummary = structuredItems.map((i) => `${i.name} × ${i.quantity}`).join(', ');

    const payload = {
      first_name: cleanFirst,
      last_name: cleanLast,
      email: cleanEmail,
      street_address: cleanStreet,
      city: cleanCity,
      zip_code: cleanZip,
      delivery_type: deliveryType,
      items: structuredItems.map((i) => ({ product_id: i.product_id, quantity: i.quantity })),
    };

    const buildLocalFallbackOrder = (): OrderRecord => ({
      id: makeSafeDocId('ord'),
      first_name: cleanFirst,
      last_name: cleanLast,
      email: cleanEmail,
      street_address: cleanStreet,
      city: cleanCity,
      zip_code: cleanZip,
      product_name: productNameSummary,
      total_amount: cartTotal,
      created_at: new Date().toISOString(),
      items: structuredItems,
      synced: false,
    });

    try {
      const resp = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await resp.json()) as { order?: OrderRecord; error?: string; code?: string };

      if (resp.ok && data.order) {
        const saved: OrderRecord = { ...data.order, synced: true };
        setRemoteOrders((prev) => [saved, ...prev.filter((o) => String(o.id) !== String(saved.id))]);
        setLastPlacedOrder(saved);
        setCart({});
      } else if (
        data.code === 'SUPABASE_NOT_CONFIGURED' ||
        data.code === 'SUPABASE_TABLE_MISSING' ||
        data.code === 'SUPABASE_RLS_BLOCKED' ||
        resp.status >= 500
      ) {
        const fallbackOrder = buildLocalFallbackOrder();
        const nextLocal = [fallbackOrder, ...localOrders];
        setLocalOrders(nextLocal);
        saveLocalOrders(nextLocal);
        setLastPlacedOrder(fallbackOrder);
        setLastOrderSavedLocallyOnly(data.error || 'Saved locally while waiting for Supabase connection.');
        setCart({});
      } else {
        setCheckoutError(data.error || 'Failed to place order. Please check your details.');
      }
    } catch {
      const fallbackOrder = buildLocalFallbackOrder();
      const nextLocal = [fallbackOrder, ...localOrders];
      setLocalOrders(nextLocal);
      saveLocalOrders(nextLocal);
      setLastPlacedOrder(fallbackOrder);
      setLastOrderSavedLocallyOnly(
        lang === 'hi'
          ? 'इंटरनेट अनुपलब्ध है — ऑर्डर फ़ोन में सुरक्षित है, बाद में सिंक करें।'
          : 'Network unavailable — order saved locally and ready to sync to Supabase.'
      );
      setCart({});
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleSyncLocalOrder = async (order: OrderRecord) => {
    if (!order.items || order.items.length === 0) return;
    setSyncingOrderId(order.id);
    setOrdersFetchNotice(null);
    try {
      const resp = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          first_name: order.first_name,
          last_name: order.last_name,
          email: order.email,
          street_address: order.street_address,
          city: order.city,
          zip_code: order.zip_code,
          delivery_type: 'home_delivery',
          items: order.items.map((i) => ({ product_id: i.product_id, quantity: i.quantity })),
        }),
      });
      const data = (await resp.json()) as { order?: OrderRecord; error?: string };
      if (resp.ok && data.order) {
        const remainingLocal = localOrders.filter((o) => o.id !== order.id);
        setLocalOrders(remainingLocal);
        saveLocalOrders(remainingLocal);
        setRemoteOrders((prev) => [{ ...data.order!, synced: true }, ...prev.filter((o) => String(o.id) !== String(data.order!.id))]);
      } else {
        setOrdersFetchNotice(data.error || 'Could not sync order to Supabase yet.');
      }
    } catch {
      setOrdersFetchNotice('Network error while syncing order to Supabase.');
    } finally {
      setSyncingOrderId(null);
    }
  };

  const combinedOrders: OrderRecord[] = [...localOrders, ...remoteOrders].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  const visibleOrders = combinedOrders.filter((o) => {
    const q = orderSearch.trim().toLowerCase();
    if (!q) return true;
    const fullName = `${o.first_name || ''} ${o.last_name || ''}`.toLowerCase();
    return (
      String(o.id).toLowerCase().includes(q) ||
      fullName.includes(q) ||
      (o.email || '').toLowerCase().includes(q) ||
      (o.city || '').toLowerCase().includes(q) ||
      (o.product_name || '').toLowerCase().includes(q)
    );
  });

  const visibleListings = listings.filter((l) =>
    cropFilter.trim() === ''
      ? true
      : l.crop.toLowerCase().includes(cropFilter.toLowerCase()) ||
        l.district.toLowerCase().includes(cropFilter.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Segmented Marketplace Tabs */}
      <div className="rounded-2xl bg-white border border-[#DCE4DA] p-5 lg:p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-[#111B14]">
            {lang === 'hi' ? 'कृषि बाज़ार व ऑर्डर केंद्र' : 'Farmer Marketplace & Order Hub'}
          </h2>
          <p className="text-sm text-[#4A5D50] mt-1">
            {lang === 'hi'
              ? 'प्रमाणित बीज-खाद ऑर्डर करें, ऑर्डर इतिहास देखें, फसल सीधी बेचें या मशीनरी किराए पर लें।'
              : 'Order certified seeds & fertilizers with live checkout, track orders, sell harvest directly, or rent machinery.'}
          </p>
        </div>

        <div className="w-full lg:w-auto overflow-x-auto pb-0.5">
          <div className="inline-flex p-1 rounded-xl bg-[#EEF3EC] gap-1 min-w-max">
            <button
              type="button"
              onClick={() => setTab('inputs')}
              className={`inline-flex items-center gap-1.5 min-h-[44px] px-3.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap ${
                tab === 'inputs' ? 'bg-white text-[#111B14] shadow-sm' : 'text-[#4A5D50]'
              }`}
            >
              <ShoppingCart className="w-4 h-4" />
              {lang === 'hi' ? 'बीज व खाद' : 'Seeds & Inputs'}
            </button>
            <button
              type="button"
              onClick={() => setTab('orders')}
              className={`inline-flex items-center gap-1.5 min-h-[44px] px-3.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap ${
                tab === 'orders' ? 'bg-white text-[#111B14] shadow-sm' : 'text-[#4A5D50]'
              }`}
            >
              <ClipboardList className="w-4 h-4" />
              {lang === 'hi' ? 'मेरे ऑर्डर' : 'Orders'}
              {combinedOrders.length > 0 && (
                <span className="ml-1 font-mono text-xs text-[#15663A] font-bold">({combinedOrders.length})</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setTab('sell')}
              className={`inline-flex items-center gap-1.5 min-h-[44px] px-3.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap ${
                tab === 'sell' ? 'bg-white text-[#111B14] shadow-sm' : 'text-[#4A5D50]'
              }`}
            >
              <Wheat className="w-4 h-4" />
              {lang === 'hi' ? 'सीधी बिक्री' : 'Direct Selling'}
            </button>
            <button
              type="button"
              onClick={() => setTab('rentals')}
              className={`inline-flex items-center gap-1.5 min-h-[44px] px-3.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap ${
                tab === 'rentals' ? 'bg-white text-[#111B14] shadow-sm' : 'text-[#4A5D50]'
              }`}
            >
              <Tractor className="w-4 h-4" />
              {lang === 'hi' ? 'मशीनरी किराया' : 'Equipment Rental'}
            </button>
          </div>
        </div>
      </div>

      {/* TAB 1: DIRECT SELLING */}
      {tab === 'sell' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 rounded-2xl bg-white border border-[#DCE4DA] p-6 space-y-4">
            <h3 className="text-lg font-bold text-[#111B14]">
              {lang === 'hi' ? 'अपनी फसल बेचने के लिए डालें' : 'Post Harvest Lot'}
            </h3>
            <form onSubmit={handlePostListing} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#546659] mb-1">
                  {lang === 'hi' ? 'फसल का नाम' : 'Crop'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={cropName}
                  onChange={(e) => setCropName(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#CBD6C8] text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#546659] mb-1">
                    {lang === 'hi' ? 'मात्रा (क्विंटल)' : 'Quantity (Qtl)'}
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={qty}
                    onChange={(e) => setQty(e.target.value)}
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#CBD6C8] font-mono tabular-nums text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#546659] mb-1">
                    {lang === 'hi' ? 'दाम (₹/क्विं)' : 'Price (₹/Qtl)'}
                  </label>
                  <input
                    type="number"
                    required
                    min={100}
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#CBD6C8] font-mono tabular-nums text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#546659] mb-1">
                  {lang === 'hi' ? 'गुणवत्ता व विवरण' : 'Grade & Details'}
                </label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  placeholder={lang === 'hi' ? 'जैसे: साफ़ सुखाया हुआ गेहूँ, नमी 12%' : 'e.g., Sun-dried Grade A wheat, ready for pickup'}
                  className="w-full p-3 rounded-xl border border-[#CBD6C8] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#35463B] mb-1">
                  {lang === 'hi' ? 'आपका नाम (वैकल्पिक)' : 'Your Name (Optional)'}
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={sellerNameInput}
                  onChange={(e) => setSellerNameInput(e.target.value)}
                  placeholder={lang === 'hi' ? 'जैसे: राम प्रसाद' : 'e.g., Ram Prasad'}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#CBD6C8] text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={postingListing}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] rounded-xl bg-[#15663A] text-white text-sm font-semibold hover:bg-[#11522E] disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                {lang === 'hi' ? 'बाज़ार में प्रकाशित करें' : 'Publish Harvest Lot'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-8 space-y-4">
            <input
              type="text"
              value={cropFilter}
              onChange={(e) => setCropFilter(e.target.value)}
              placeholder={lang === 'hi' ? 'फसल या ज़िला खोजें...' : 'Filter harvest lots by crop or district...'}
              className="w-full min-h-[48px] px-4 rounded-xl bg-white border border-[#DCE4DA] text-sm"
            />

            {visibleListings.length === 0 ? (
              <div className="rounded-2xl bg-white border border-[#DCE4DA] p-8 text-center text-sm text-[#546659]">
                {lang === 'hi'
                  ? 'अभी कोई फसल पोस्ट नहीं है। पहली फसल लिस्टिंग ऊपर बाएँ फॉर्म से डालें।'
                  : 'No direct harvest listings yet. Farmers can publish their first lot using the form.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {visibleListings.map((lot) => (
                  <div key={lot.id} className="rounded-2xl bg-white border border-[#DCE4DA] p-5 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs text-[#546659]">
                            {lot.district}, {lot.state} · {lot.sellerName}
                          </p>
                          <h4 className="text-lg font-bold text-[#111B14] mt-0.5">{lot.crop}</h4>
                        </div>
                        <span
                          className={`text-xs font-semibold ${
                            lot.status === 'available' ? 'text-[#15663A]' : 'text-[#6B7D70]'
                          }`}
                        >
                          {lot.status === 'available' ? (lang === 'hi' ? 'उपलब्ध' : 'Available') : lang === 'hi' ? 'बिक गया' : 'Sold'}
                        </span>
                      </div>
                      <p className="mt-2.5 text-2xl font-bold font-mono tabular-nums text-[#15663A]">
                        ₹{lot.pricePerQuintal.toLocaleString('en-IN')}
                        <span className="text-xs font-sans font-normal text-[#546659]"> / quintal</span>
                      </p>
                      <p className="text-xs font-mono tabular-nums text-[#35463B] mt-1">
                        {lang === 'hi' ? 'कुल मात्रा: ' : 'Lot Volume: '}
                        {lot.quantityQuintals} quintals
                      </p>
                      <p className="mt-2 text-sm text-[#4A5D50] leading-relaxed">{lot.description}</p>
                    </div>

                    <div className="flex items-center gap-2 pt-3 border-t border-[#ECF1EB]">
                      {lot.status === 'available' && (
                        <button
                          type="button"
                          onClick={() => handleMarkSold(lot.id)}
                          className="flex-1 min-h-[44px] rounded-xl bg-[#EEF5EF] text-[#15663A] text-xs font-semibold hover:bg-[#E1EFE4]"
                        >
                          {lang === 'hi' ? 'बिक गया चिह्नित करें' : 'Mark Sold'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteListing(lot.id)}
                        aria-label="Delete listing"
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#6B7D70] hover:text-[#B91C1C] hover:bg-[#FEF2F2]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: VERIFIED SEEDS, FERTILIZERS & SUPABASE CHECKOUT FORM */}
      {tab === 'inputs' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {AGRI_INPUT_CATALOG.map((item) => {
                const count = cart[item.id] || 0;
                return (
                  <div key={item.id} className="rounded-2xl bg-white border border-[#DCE4DA] p-5 flex flex-col justify-between gap-4">
                    <div>
                      <p className="text-xs text-[#546659]">
                        {item.category} · {item.shopName}
                      </p>
                      <h4 className="text-base font-bold text-[#111B14] mt-1">
                        {lang === 'hi' ? item.nameHi : item.name}
                      </h4>
                      <p className="text-xs font-mono text-[#546659] mt-1">
                        License: {item.licenseNo} · {item.district}
                      </p>
                      <p className="mt-3 text-xl font-bold font-mono tabular-nums text-[#15663A]">
                        ₹{item.price.toLocaleString('en-IN')}{' '}
                        <span className="text-xs font-sans font-normal text-[#546659]">/ {item.unit}</span>
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      {count === 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setLastPlacedOrder(null);
                            setCheckoutError(null);
                            setCart((prev) => ({ ...prev, [item.id]: 1 }));
                          }}
                          className="w-full min-h-[48px] rounded-xl bg-[#EEF5EF] text-[#15663A] text-sm font-semibold hover:bg-[#E0EFE3]"
                        >
                          {lang === 'hi' ? 'कार्ट में जोड़ें' : 'Add to Cart'}
                        </button>
                      ) : (
                        <div className="flex items-center justify-between w-full rounded-xl border border-[#15663A] overflow-hidden">
                          <button
                            type="button"
                            onClick={() =>
                              setCart((prev) => ({ ...prev, [item.id]: Math.max(0, (prev[item.id] || 0) - 1) }))
                            }
                            className="min-h-[48px] w-12 font-bold text-lg text-[#15663A] hover:bg-[#EEF5EF]"
                          >
                            −
                          </button>
                          <span className="font-mono tabular-nums font-bold text-sm text-[#111B14]">{count}</span>
                          <button
                            type="button"
                            onClick={() => setCart((prev) => ({ ...prev, [item.id]: (prev[item.id] || 0) + 1 }))}
                            className="min-h-[48px] w-12 font-bold text-lg text-[#15663A] hover:bg-[#EEF5EF]"
                          >
                            +
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Full Checkout Form connected to Supabase */}
            <div className="lg:col-span-5 rounded-2xl bg-white border border-[#DCE4DA] p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-bold text-[#111B14] flex items-center gap-2">
                  <ShoppingCart className="w-5 h-5 text-[#15663A]" />
                  {lang === 'hi' ? 'ऑर्डर चेकआउट फॉर्म' : 'Order Checkout'}
                </h3>
                <button
                  type="button"
                  onClick={() => setTab('orders')}
                  className="text-xs font-semibold text-[#15663A] hover:underline"
                >
                  {lang === 'hi' ? 'सभी ऑर्डर देखें' : 'View All Orders'}
                </button>
              </div>

              {cartItems.length === 0 ? (
                <div className="p-4 rounded-xl bg-[#F6F9F5] border border-[#E2EAE0] text-sm text-[#4A5D50]">
                  {lang === 'hi'
                    ? 'कार्ट खाली है। ऑर्डर करने के लिए बाएँ से बीज या खाद जोड़ें।'
                    : 'Your cart is empty. Add certified seeds, fertilizers, or bio-pesticides to unlock checkout.'}
                </div>
              ) : (
                <form onSubmit={handleCheckoutSubmit} className="space-y-4">
                  {/* Cart Itemized Summary */}
                  <div className="rounded-xl bg-[#F6F9F5] border border-[#E2EAE0] p-3.5 space-y-2">
                    <div className="divide-y divide-[#E2EAE0] text-sm">
                      {cartItems.map((p) => (
                        <div key={p.id} className="py-2 first:pt-0 last:pb-0 flex justify-between gap-2">
                          <span className="text-[#28382D]">
                            {lang === 'hi' ? p.nameHi : p.name} × {cart[p.id]}
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-[#111B14] shrink-0">
                            ₹{(p.price * (cart[p.id] || 0)).toLocaleString('en-IN')}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="pt-2 border-t border-[#DCE4DA] space-y-1 text-xs text-[#4A5D50]">
                      <div className="flex justify-between">
                        <span>{lang === 'hi' ? 'उप-योग' : 'Subtotal'}</span>
                        <span className="font-mono tabular-nums">₹{cartSubtotal.toLocaleString('en-IN')}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>{lang === 'hi' ? 'डिलीवरी शुल्क' : 'Delivery Fee'}</span>
                        <span className="font-mono tabular-nums">
                          {deliveryFee === 0 ? (lang === 'hi' ? 'मुफ़्त' : 'FREE') : `₹${deliveryFee}`}
                        </span>
                      </div>
                      <div className="flex justify-between items-center pt-1.5 text-sm font-bold text-[#111B14]">
                        <span>{lang === 'hi' ? 'कुल देय राशि' : 'Order Total'}</span>
                        <span className="text-lg font-mono tabular-nums text-[#15663A]">
                          ₹{cartTotal.toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Customer & Delivery Fields */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#35463B] mb-1">
                        {lang === 'hi' ? 'पहला नाम *' : 'First Name *'}
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={60}
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        placeholder={lang === 'hi' ? 'जैसे: राजेश' : 'e.g., Rajesh'}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-[#CBD6C8] text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#35463B] mb-1">
                        {lang === 'hi' ? 'अंतिम नाम *' : 'Last Name *'}
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={60}
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        placeholder={lang === 'hi' ? 'जैसे: कुमार' : 'e.g., Kumar'}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-[#CBD6C8] text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#35463B] mb-1">
                      {lang === 'hi' ? 'ईमेल पता *' : 'Email Address *'}
                    </label>
                    <input
                      type="email"
                      required
                      maxLength={120}
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="farmer@example.com"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-[#CBD6C8] text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#35463B] mb-1">
                      {lang === 'hi' ? 'गली / गाँव का पता *' : 'Street Address *'}
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={240}
                      value={streetAddress}
                      onChange={(e) => setStreetAddress(e.target.value)}
                      placeholder={lang === 'hi' ? 'गाँव, गली, पोस्ट या नज़दीकी चौक' : 'Street address, village, or landmark'}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-[#CBD6C8] text-sm"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#35463B] mb-1">
                        {lang === 'hi' ? 'शहर *' : 'City *'}
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-[#CBD6C8] text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#35463B] mb-1">
                        {lang === 'hi' ? 'ज़िप / पिन कोड *' : 'Zip Code *'}
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={10}
                        value={zipCode}
                        onChange={(e) => setZipCode(e.target.value.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 10))}
                        placeholder="800001"
                        className="w-full min-h-[44px] px-3 rounded-xl border border-[#CBD6C8] font-mono tabular-nums text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#35463B] mb-1">
                      {lang === 'hi' ? 'डिलीवरी विकल्प' : 'Delivery Option'}
                    </label>
                    <select
                      value={deliveryType}
                      onChange={(e) => setDeliveryType(e.target.value as OrderDeliveryType)}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-[#CBD6C8] bg-white text-sm"
                    >
                      <option value="home_delivery">
                        {lang === 'hi' ? 'खेत / घर डिलीवरी (₹1500+ मुफ़्त)' : 'Farm / Home Delivery (Free ₹1500+)'}
                      </option>
                      <option value="shop_pickup">
                        {lang === 'hi' ? 'दुकान से खुद लें (₹0)' : 'Shop Pickup (₹0)'}
                      </option>
                    </select>
                  </div>

                  {checkoutError && (
                    <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs font-semibold text-[#991B1B] flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{checkoutError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submittingOrder}
                    className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] rounded-xl bg-[#15663A] text-white text-sm font-semibold hover:bg-[#11522E] disabled:opacity-60"
                  >
                    {submittingOrder ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        {lang === 'hi' ? 'ऑर्डर भेजा जा रहा है...' : 'Submitting Order...'}
                      </>
                    ) : (
                      <>
                        <Package className="w-4 h-4" />
                        {lang === 'hi'
                          ? `ऑर्डर कन्फर्म करें · ₹${cartTotal.toLocaleString('en-IN')}`
                          : `Place Order · ₹${cartTotal.toLocaleString('en-IN')}`}
                      </>
                    )}
                  </button>
                </form>
              )}

              {lastPlacedOrder && (
                <div className="p-4 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] space-y-2">
                  <div className="flex items-start gap-2 text-xs font-semibold text-[#065F46]">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p>
                        {lang === 'hi'
                          ? `ऑर्डर #${lastPlacedOrder.id} दर्ज हो गया है!`
                          : `Order #${lastPlacedOrder.id} placed successfully!`}
                      </p>
                      <p className="font-normal mt-0.5">
                        {lastPlacedOrder.first_name} {lastPlacedOrder.last_name} ({lastPlacedOrder.email}) · ₹
                        {Number(lastPlacedOrder.total_amount).toLocaleString('en-IN')} ·{' '}
                        {lastPlacedOrder.synced
                          ? lang === 'hi'
                            ? 'Supabase डेटाबेस में सेव हो गया'
                            : 'Saved to Supabase order database'
                          : lang === 'hi'
                            ? 'डिवाइस में सुरक्षित (सिंक बाकी)'
                            : 'Saved locally (pending Supabase sync)'}
                      </p>
                    </div>
                  </div>
                  {lastOrderSavedLocallyOnly && (
                    <p className="text-xs text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg p-2.5">
                      {lastOrderSavedLocallyOnly}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => setTab('orders')}
                    className="text-xs font-semibold text-[#15663A] hover:underline"
                  >
                    {lang === 'hi' ? 'ऑर्डर इतिहास में देखें →' : 'Open Order Database →'}
                  </button>
                </div>
              )}
            </div>
          </div>

          <AgriMapPanel
            center={{ lat: district.lat, lng: district.lng }}
            district={district.district}
            stateName={district.state}
            mode="agro_shop"
            lang={lang}
            userGps={gps?.position ?? null}
            gpsStatus={gps?.status}
            isWatchingGps={gps?.isWatching}
            onLocateGps={onLocateGps}
            onToggleLiveGps={onToggleLiveGps}
          />
        </div>
      )}

      {/* TAB 3: ORDER DATABASE (SUPABASE) */}
      {tab === 'orders' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white border border-[#DCE4DA] p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex-1 min-w-[220px]">
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder={
                  lang === 'hi'
                    ? 'ऑर्डर कोड, ग्राहक नाम, मोबाइल या ज़िला खोजें...'
                    : 'Search by order code, customer name, phone, or district...'
                }
                className="w-full min-h-[44px] px-4 rounded-xl border border-[#CBD6C8] text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() => void fetchOrdersFromSupabase()}
              disabled={loadingOrders}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#EEF5EF] text-[#15663A] text-sm font-semibold hover:bg-[#E1EFE4] disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${loadingOrders ? 'animate-spin' : ''}`} />
              {lang === 'hi' ? 'रीफ्रेश करें' : 'Refresh Orders'}
            </button>
          </div>

          {ordersFetchNotice && (
            <div className="p-4 rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] text-sm text-[#92400E] flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">{ordersFetchNotice}</p>
              </div>
            </div>
          )}

          {loadingOrders && combinedOrders.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#DCE4DA] p-10 flex items-center justify-center gap-2 text-sm text-[#4A5D50]">
              <Loader2 className="w-4 h-4 animate-spin text-[#15663A]" />
              {lang === 'hi' ? 'ऑर्डर लोड हो रहे हैं...' : 'Loading orders from Supabase...'}
            </div>
          ) : visibleOrders.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#DCE4DA] p-10 text-center space-y-3">
              <p className="text-sm text-[#546659]">
                {lang === 'hi'
                  ? 'अभी कोई ऑर्डर दर्ज नहीं है। "बीज व खाद" टैब से अपना पहला ऑर्डर बुक करें।'
                  : 'No orders recorded yet. Add items in Seeds & Inputs and submit the checkout form.'}
              </p>
              <button
                type="button"
                onClick={() => setTab('inputs')}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-[#15663A] text-white text-sm font-semibold hover:bg-[#11522E]"
              >
                <ShoppingCart className="w-4 h-4" />
                {lang === 'hi' ? 'बीज व खाद खरीदें' : 'Go to Checkout'}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {visibleOrders.map((order) => (
                <div
                  key={order.id}
                  className="rounded-2xl bg-white border border-[#DCE4DA] p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs font-bold text-[#15663A]">Order #{order.id}</p>
                        <h4 className="text-base font-bold text-[#111B14] mt-0.5">
                          {order.first_name} {order.last_name}
                        </h4>
                        <p className="text-xs text-[#546659]">
                          {order.email} ·{' '}
                          {new Date(order.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                        </p>
                      </div>
                      <span className="text-lg font-bold font-mono tabular-nums text-[#15663A]">
                        ₹{Number(order.total_amount).toLocaleString('en-IN')}
                      </span>
                    </div>

                    <div className="text-xs text-[#35463B] space-y-1 bg-[#F6F9F5] rounded-xl p-3 border border-[#E6ECE5]">
                      <p className="font-semibold text-[#111B14]">{order.product_name}</p>
                      <p>
                        {order.street_address}, {order.city} – {order.zip_code}
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#ECF1EB] flex items-center justify-between gap-2">
                    {!order.synced ? (
                      <button
                        type="button"
                        onClick={() => void handleSyncLocalOrder(order)}
                        disabled={syncingOrderId === order.id}
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-[#FEF3C7] text-[#92400E] text-xs font-semibold hover:bg-[#FDE68A] disabled:opacity-60"
                      >
                        {syncingOrderId === order.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        {lang === 'hi' ? 'Supabase में सिंक करें' : 'Sync to Supabase'}
                      </button>
                    ) : (
                      <span className="text-xs font-medium text-[#15663A]">
                        {lang === 'hi' ? 'Supabase में सेव है' : 'Synced with Supabase'}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: EQUIPMENT RENTAL + GOOGLE MAP */}
      {tab === 'rentals' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 rounded-2xl bg-white border border-[#DCE4DA] overflow-hidden">
              <div className="h-44 w-full bg-[#E8EEE6]">
                <img
                  src="/src/assets/images/tractor_equipment_rental_1796100350024.jpg"
                  alt="Farm tractor with rotavator available for rental"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <form onSubmit={handlePostRental} className="p-6 space-y-3.5">
                <h3 className="text-lg font-bold text-[#111B14]">
                  {lang === 'hi' ? 'अपनी मशीन किराए पर लगाएं' : 'List Farm Equipment for Rent'}
                </h3>
                <div>
                  <label className="block text-xs font-semibold text-[#546659] mb-1">
                    {lang === 'hi' ? 'मशीन का प्रकार' : 'Equipment Type'}
                  </label>
                  <select
                    value={eqType}
                    onChange={(e) => setEqType(e.target.value as EquipmentRentalDoc['equipmentType'])}
                    className="w-full min-h-[48px] px-3 rounded-xl border border-[#CBD6C8] bg-white text-sm"
                  >
                    {['Tractor', 'Rotavator', 'Harvester', 'Sprayer', 'Seed Drill', 'Thresher'].map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#546659] mb-1">
                    {lang === 'hi' ? 'मॉडल व विवरण' : 'Model & Power'}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={eqModel}
                    onChange={(e) => setEqModel(e.target.value)}
                    placeholder={lang === 'hi' ? 'जैसे: महिंद्रा 575 DI + 6 फीट रोटावेटर' : 'e.g., 50 HP Tractor + 6ft Rotavator'}
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#CBD6C8] text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#546659] mb-1">
                      {lang === 'hi' ? 'प्रति घंटा (₹)' : 'Rate / Hour (₹)'}
                    </label>
                    <input
                      type="number"
                      required
                      min={50}
                      value={rateHour}
                      onChange={(e) => setRateHour(e.target.value)}
                      className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#CBD6C8] font-mono tabular-nums text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#546659] mb-1">
                      {lang === 'hi' ? 'प्रति दिन (₹)' : 'Rate / Day (₹)'}
                    </label>
                    <input
                      type="number"
                      required
                      min={200}
                      value={rateDay}
                      onChange={(e) => setRateDay(e.target.value)}
                      className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#CBD6C8] font-mono tabular-nums text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#35463B] mb-1">
                    {lang === 'hi' ? 'मालिक का नाम (वैकल्पिक)' : 'Owner Name (Optional)'}
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={ownerNameInput}
                    onChange={(e) => setOwnerNameInput(e.target.value)}
                    placeholder={lang === 'hi' ? 'जैसे: सुरेश यादव' : 'e.g., Suresh Yadav'}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#CBD6C8] text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={postingRental}
                  className="w-full min-h-[48px] rounded-xl bg-[#15663A] text-white text-sm font-semibold hover:bg-[#11522E] disabled:opacity-60"
                >
                  {lang === 'hi' ? 'मशीन सूचीबद्ध करें' : 'Publish Rental'}
                </button>
              </form>
            </div>

            <div className="lg:col-span-7 space-y-6">
              <AgriMapPanel
                center={{ lat: district.lat, lng: district.lng }}
                district={district.district}
                stateName={district.state}
                mode="equipment"
                lang={lang}
                userGps={gps?.position ?? null}
                gpsStatus={gps?.status}
                isWatchingGps={gps?.isWatching}
                onLocateGps={onLocateGps}
                onToggleLiveGps={onToggleLiveGps}
                equipmentItems={rentals}
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {sortedRentalsWithDistance.length === 0 ? (
                  <div className="md:col-span-2 rounded-2xl bg-white border border-[#DCE4DA] p-6 text-center text-sm text-[#546659]">
                    {lang === 'hi'
                      ? 'अभी कोई मशीनरी लिस्ट नहीं है। बाएँ फॉर्म से ट्रैक्टर या रोटावेटर जोड़ें।'
                      : 'No equipment rentals posted yet. Add a tractor or implement to see it pinned on the map.'}
                  </div>
                ) : (
                  sortedRentalsWithDistance.map(({ rental: r, distanceKm }) => (
                    <div key={r.id} className="rounded-2xl bg-white border border-[#DCE4DA] p-5 flex flex-col justify-between gap-4">
                      <div>
                        <p className="text-xs text-[#546659]">
                          {r.equipmentType} · {r.district} · {r.ownerName}
                        </p>
                        <h4 className="text-base font-bold text-[#111B14] mt-1">{r.modelName}</h4>
                        <p className="mt-2 text-lg font-bold font-mono tabular-nums text-[#15663A]">
                          ₹{r.ratePerHour}/hr{' '}
                          <span className="text-xs font-normal text-[#546659]">
                            · ₹{r.ratePerDay}/day · {distanceKm.toFixed(1)} km
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setBookedIds((prev) => ({ ...prev, [r.id]: true }))}
                          className={`flex-1 min-h-[44px] rounded-xl text-xs font-semibold transition-colors ${
                            bookedIds[r.id]
                              ? 'bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]'
                              : 'bg-[#15663A] text-white hover:bg-[#11522E]'
                          }`}
                        >
                          {bookedIds[r.id]
                            ? lang === 'hi'
                              ? 'बुकिंग अनुरोध भेजा गया'
                              : 'Booking Requested'
                            : lang === 'hi'
                              ? 'किराए के लिए बुक करें'
                              : 'Request Booking'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRental(r.id)}
                          aria-label="Delete rental"
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#6B7D70] hover:text-[#B91C1C] hover:bg-[#FEF2F2]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
