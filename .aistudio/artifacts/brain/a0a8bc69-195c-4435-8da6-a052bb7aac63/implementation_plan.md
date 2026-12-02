# Kisan Sahayak — Right-Side Auth & Mobile OTP Drawer, Live GPS Map Pin & Full Responsive Upgrade

## Summary

Upgrade **Kisan Sahayak** with three integrated, production-grade capabilities while preserving all existing farming tools (Mandi Rates, 7-Day Weather, Leaf Scanner, Crop Advisor, Farm Ledger, Marketplace & Supabase Orders, Government Schemes, and Community):

1. **Right-Side Slide-Over Login, Signup & Mobile OTP Drawer** launched from the top-right header action button, powered by **Supabase Auth** (Phone OTP SMS + Email/Password) proxied securely through the backend server.
2. **Full Working Live GPS Location & Map Integration** using the Browser Geolocation API (`getCurrentPosition` + optional revocable `watchPosition` live tracking) paired with a live blue GPS marker on the Google Map, real-time distance calculation (`km`) and closest-first sorting to nearby Mandis, agro-input shops, KVK centers, and equipment rentals, plus GPS-origin turn-by-turn directions.
3. **End-to-End Responsive Layout Polish** across compact mobile screens (`375px–430px`), tablets (`768px`), and wide desktops (`1440px+`), ensuring zero horizontal overflow, generous touch targets, and strict sticky-chrome viewport discipline.

---

## User Review & Critical Decisions

Confirmed product choices from requirements discovery:
- **Right-Side Auth Placement**: Right-side slide-over drawer triggered from the top-right header button (`Login / Sign Up` when signed out, or the farmer's name/phone badge when signed in).
- **Mobile OTP & Account Backend**: **Supabase Phone Auth OTP** alongside Email/Password Login & Signup on the connected `agriculture1` Supabase project.
- **Live GPS Behavior**: **Live GPS pin and distance to nearby Mandis and shops** — automatically plotting the farmer's live coordinates on the map, computing and sorting exact distances to every nearby Mandi, agro shop, KVK, and rental hub, and linking live GPS coordinates into weather and directions.

> [!IMPORTANT]
> **Supabase Phone OTP Prerequisite**: Because SMS delivery is powered by Supabase Phone Auth, live SMS OTP messages require two one-time configurations in your project:
> 1. `SUPABASE_API_KEY` set in **Settings → Secrets** (already used by the order database proxy).
> 2. An SMS provider (such as Twilio, MessageBird, Vonage, or Textlocal) enabled under **Supabase Dashboard → Authentication → Providers → Phone**. If Phone SMS is not yet configured in Supabase, the drawer will display a clear, actionable setup notice rather than failing silently, while Email/Password Login & Signup remain immediately usable.

---

## 1. Overview & Core Concept

Farmers frequently use **Kisan Sahayak** outdoors on mobile phones in bright sunlight and on desktop computers at home or KVK kiosks. Right now, the app lacks farmer authentication with mobile OTP verification, its GPS button silently fails on error without plotting the farmer's real live position or computing distances to nearby Mandis and agro-input shops, and several compact mobile views benefit from tighter responsive tuning.

This upgrade makes account access, real-time field positioning, and responsive ergonomics first-class:
- **Instant Right-Side Account Access**: From any screen in the app, tapping the top-right account button slides open a clean, full-height right-side drawer with dedicated tabs for **Mobile OTP**, **Login**, and **Sign Up**, plus a signed-in farmer profile card showing verified phone/email, farm district, and sign-out controls.
- **Field-Ready Live GPS**: One tap activates high-accuracy GPS (`Locate Me`) or continuous **Live GPS Tracking** (explicitly opt-in and revocable with one tap). The app shows clear status feedback (acquiring lock, live accuracy in `±m`, coordinates, or plain-language permission recovery steps), automatically syncs the nearest Indian district, drops a distinct pulsing blue GPS pin on the Google Map, and calculates & sorts live distances (`km`) to every nearby Mandi, seed/fertilizer shop, KVK center, and tractor rental hub.
- **Responsive Across Every Device**: Every view—from the Home dashboard and Mandi price table to the Marketplace checkout, Farm Ledger charts, and Auth Drawer—adapts fluidly from `375px` smartphones to `1440px` desktop monitors with zero horizontal clipping or crowded controls.

---

## 2. User Experience & Visual Design

### Visual System & Surface Hierarchy
- **Palette (60-30-10 Earth-Green Constitution)**: Preserves Kisan Sahayak's warm sunlit-paper canvas (`#F7F6F1`), crisp white primary cards (`#FFFFFF`) with hairline stone borders (`#E4E2D8`), deep forest-green brand primary (`#1B5E20`), harvest-amber accents (`#D97706`), and a high-visibility GPS locator blue (`#2563EB`) strictly reserved for the live user position pin and GPS active state.
- **Typography**: `Outfit` for headings and drawer titles, `Plus Jakarta Sans` for forms and body copy, and `JetBrains Mono` with `tabular-nums` for 6-digit OTP inputs, GPS coordinates/accuracy (`±12m`), distances (`3.4 km`), and INR rates.
- **Zero-Pill Discipline**: Metadata (coordinates, accuracy, distances, verification states) uses crisp inline typographic separators (`•`, tabular numerals, icon + label pairs) rather than decorative pill clusters.

### Top Bar & Right-Side Auth Drawer UX
- **Strict 3-Zone Top Bar Contract**:
  - **Zone 1 (Left)**: `Kisan Sahayak` brand wordmark & Home trigger.
  - **Zone 2 (Center, Desktop)**: Clean 5-link horizontal navigation (`Home`, `Mandi`, `Crop Care`, `Market`, `Ledger`).
  - **Zone 3 (Right)**: Single primary **Account / Login** button (compact icon + label on mobile; `Login / Sign Up` or verified farmer badge on desktop) that slides open the right-side **Auth Drawer**. *(Leaf Scan remains directly accessible on the Home dashboard, Crop Care nav, and mobile bottom bar.)*
- **Slide-Over Auth Drawer Interaction**:
  - **Sizing**: Full viewport width on narrow mobile (`100vw`, max `420px` on tablet/desktop), anchored to the right edge with backdrop dim, `Escape` key support, and smooth compositor-only `transform` slide animation (`cubic-bezier(0.16, 1, 0.3, 1)`).
  - **Mode Switcher**: Clean 3-segment control for **Mobile OTP**, **Login**, and **Sign Up**.
  - **Mobile OTP Flow**:
    1. Country code selector (default `+91` India) + 10-digit mobile number field (`inputMode="tel"`, `min-h-[48px]`).
    2. Primary **Send OTP** button with loading state and clear inline feedback.
    3. **6-Digit OTP Verification** view featuring 6 auto-advancing numeric boxes (`inputMode="numeric"`, `autocomplete="one-time-code"`, paste support), countdown resend timer (`30s`), and **Change Number** escape link.
  - **Login & Sign Up Flows**: Full name (on Sign Up), email address, optional mobile number, and password (`min 6 chars`) with visibility toggle, inline validation, and automatic prefill of the Marketplace Checkout form (`first_name`, `last_name`, `email`) when signed in.
  - **Signed-In Drawer View**: Displays verified farmer identity (phone and/or email), active GPS/district context, quick language switcher, and one-tap **Sign Out**.

### Live GPS & Map Panel UX
- **Explicit, Revocable GPS Controls**:
  - Top toolbar GPS control displays live state: idle (`Use GPS`), acquiring (`Locating...`), active lock (`GPS Active • ±18m`), or clear inline error banner (permission denied, signal unavailable, timeout) with a one-tap **Retry** button.
  - Optional **Live Tracking** toggle inside the GPS bar & map panel lets the farmer enable or pause continuous `watchPosition` updates at any time.
- **Interactive Map Enhancements**:
  - **Live Blue GPS Pin**: Distinct pulsing blue beacon marker (`AdvancedMarker`) at the farmer's exact live latitude/longitude—visually separate from the green Mandi/Shop/KVK markers—plus a **"My GPS"** re-center button overlaid cleanly inside the map frame.
  - **Live Distance Sorting**: Every Mandi, agro shop, KVK office, and equipment rental card displays its real-time Haversine distance (`e.g., 2.8 km from your GPS`) and automatically sorts closest-first.
  - **GPS-Origin Directions**: Tapping **Directions** opens Google Maps turn-by-turn routing with `origin={userLat},{userLng}` pre-filled so navigation starts right from the farmer's field.

### Mobile & Responsive Ergonomics
- **15% Sticky Chrome Cap**: Sticky header (`56px`) + compact mobile bottom tab bar (`56px`) stay comfortably under mobile viewport limits, leaving over 85% of screen height for active content.
- **Touch Targets & Zero Overflow**: All drawer inputs, OTP boxes, GPS toggles, and navigation items enforce `44px–48px` minimum tap targets, single-line `whitespace-nowrap` labels with safe truncation, horizontally scrollable filter bars where needed, and card-friendly layouts on narrow `375px` viewports.

---

## 3. Key Product Decisions & Trade-Offs

1. **Server-Proxied Supabase Auth vs. Direct Browser Supabase Calls**
   - *Decision*: Route all Supabase Auth requests (`/api/auth/*`) through the existing Express backend rather than calling Supabase directly from browser JavaScript.
   - *Trade-off*: Adds one lightweight local hop, but keeps `SUPABASE_API_KEY` completely off the client bundle, enforces consistent E.164 phone normalization and input validation server-side, and matches the established `/api/orders` proxy pattern.
2. **In-Memory Session Token vs. `localStorage` Persistence**
   - *Decision*: Keep the authenticated Supabase access token strictly in React application memory (verifying against `/api/auth/me` via `Authorization: Bearer`) and store only non-sensitive display profile preferences locally.
   - *Trade-off*: A full browser page reload requires signing back in, which eliminates client-side token-theft exposure from browser storage.
3. **Client-Side Haversine Distance + Google Maps Directions vs. Distance Matrix API**
   - *Decision*: Compute straight-line distances (`km`) locally from live GPS coordinates to sort nearby Places results instantaneously, and hand off turn-by-turn road routing to Google Maps Directions with live GPS origin.
   - *Trade-off*: Instant zero-latency distance sorting and zero extra API quota cost on every GPS movement, while preserving full road-accurate navigation on tap.
4. **High-Accuracy GPS with Graceful Low-Accuracy Fallback**
   - *Decision*: Attempt `enableHighAccuracy: true` first (`10s` timeout); if an indoor or desktop browser times out waiting for a hardware GPS fix, automatically fall back to network/Wi-Fi geolocation (`enableHighAccuracy: false`) before surfacing an error.
   - *Trade-off*: Maximizes field precision on smartphones while ensuring reliable location lock indoors and on laptops.

---

## 4. Technical Architecture & Data Strategy

### System Architecture

```
┌───────────────────────────────────────────────────────────────────────────┐
│                      Browser Client (React + Tailwind)                    │
│                                                                           │
│  ┌──────────────────────┐  ┌──────────────────────┐  ┌─────────────────┐ │
│  │ Right-Side Auth      │  │ Live GPS Controller  │  │ Responsive App  │ │
│  │ Drawer               │  │ (Geolocation API)    │  │ Shell & Views   │ │
│  │ • Mobile OTP (6-dig) │  │ • Locate Me (1-shot) │  │ • 3-Zone Header │ │
│  │ • Email Login/Signup │  │ • Live Watch toggle  │  │ • Mobile Nav    │ │
│  │ • In-Memory Session  │  │ • Accuracy & Errors  │  │ • Checkout Sync │ │
│  └──────────┬───────────┘  └──────────┬───────────┘  └────────┬────────┘ │
│             │                         │                       │          │
│             │ Bearer Token            │ {lat, lng, accuracy}  │          │
│             ▼                         ▼                       │          │
│  ┌──────────────────────┐  ┌──────────────────────────────────┴────────┐ │
│  │ Auth Client Helper   │  │ AgriMapPanel (@vis.gl/react-google-maps)  │ │
│  └──────────┬───────────┘  │ • AdvancedMarker (Live Blue GPS Pin)      │ │
│             │              │ • Place.searchByText (Mandis/Shops/KVK)   │ │
│             │              │ • Haversine Distance Sort & Directions    │ │
│             │              └───────────────────────────────────────────┘ │
└─────────────┼─────────────────────────────────────────────────────────────┘
              │ /api/auth/* & /api/orders (Same-Origin Express)
              ▼
┌───────────────────────────────────────────────────────────────────────────┐
│                     Express Server (Port 3000 Proxy)                      │
│                                                                           │
│  • POST /api/auth/otp/send      ──► Supabase Auth (/auth/v1/otp)          │
│  • POST /api/auth/otp/verify    ──► Supabase Auth (/auth/v1/verify)       │
│  • POST /api/auth/signup        ──► Supabase Auth (/auth/v1/signup)       │
│  • POST /api/auth/login         ──► Supabase Auth (/auth/v1/token)        │
│  • GET  /api/auth/me            ──► Supabase Auth (/auth/v1/user)         │
│  • POST /api/auth/logout        ──► Supabase Auth (/auth/v1/logout)       │
│  • Existing: /api/orders, /api/weather, /api/prices, /api/disease-detect  │
└───────────────────────────────────────┬───────────────────────────────────┘
                                        │ HTTPS (server-side SUPABASE_API_KEY)
                                        ▼
┌───────────────────────────────────────────────────────────────────────────┐
│                  Supabase Project: agriculture1                           │
│           • GoTrue Auth (Phone SMS OTP + Email/Password)                  │
│           • PostgREST Database (public.orders)                            │
└───────────────────────────────────────────────────────────────────────────┘
```

### Interactive State & Data Flow Mapping

| Capability | Trigger / Control | Client State & API Flow | Visible UI Result |
| :--- | :--- | :--- | :--- |
| **Open Auth Drawer** | Top-right `Login / Sign Up` or User badge | Sets `authDrawerOpen = true`; locks background scroll on mobile | Smooth slide-over drawer opens from right edge |
| **Send Mobile OTP** | Mobile OTP form submit | Validates E.164 (`+91...`) → `POST /api/auth/otp/send` → Supabase `/auth/v1/otp` | Transitions to 6-digit OTP entry screen with 30s resend timer |
| **Verify Mobile OTP** | 6-digit code entry submit | `POST /api/auth/otp/verify` → Supabase `/auth/v1/verify` (`type: "sms"`) | Stores session token in memory, updates top-right farmer badge, pre-fills profile |
| **Email Login / Signup** | Login / Sign Up tabs | `POST /api/auth/login` or `/api/auth/signup` → Supabase GoTrue | Authenticates farmer (or prompts email confirmation if required by Supabase settings) |
| **Sign Out** | Drawer Sign Out button | `POST /api/auth/logout` with Bearer token → clears in-memory session | Resets top-right button to `Login / Sign Up` |
| **Locate Me (One-Shot)** | Toolbar `Use GPS` or Map `My GPS` button | `navigator.geolocation.getCurrentPosition` (high-accuracy → fallback) | Drops live blue pin, pans map, matches nearest district, updates weather & distances |
| **Live GPS Tracking** | Explicit `Live GPS` toggle | `navigator.geolocation.watchPosition` (cleans up on toggle off or unmount) | Continuously updates blue pin, accuracy readout (`±m`), and closest-first list order |
| **Nearby Mandi / Shop Search** | Mandi, Market, Schemes, or Rentals view | Modern `Place.searchByText` anchored to live GPS (or district center) + Haversine km sort | Renders pins + sorted nearby list with exact `km` distance and GPS-origin Directions |

### Google Maps Platform & Compliance Alignment
- Uses exclusively `@vis.gl/react-google-maps` with `mapId="DEMO_MAP_ID"`, `AdvancedMarker`, and modern promise-based `Place.searchByText` (zero legacy `Marker`, `PlacesService`, or `DirectionsService`).
- Preserves the existing `internalUsageAttributionIds` attribution and Demo Key quota banner without re-running provisioning.
- Enforces explicit, revocable end-user consent before activating continuous GPS location tracking (`watchPosition`), and avoids shadowing JavaScript's built-in `Map` constructor inside map modules.

### Security & Validation Guardrails
- **Server-Side Credential Isolation**: All Supabase Auth and database calls remain strictly inside Express server routes using `process.env.SUPABASE_API_KEY` and strict `https://*.supabase.co` host validation; no private or project keys are exposed in browser bundles.
- **In-Memory Session Handling**: Active auth access tokens are held only in React memory and verified via `Authorization: Bearer` headers—never written to `localStorage` or `sessionStorage`.
- **Strict Input Normalization & Error Hygiene**: Mobile numbers are validated and normalized to strict E.164 format (`+[country][digits]`), OTP codes are restricted to 6 digits, email/password fields enforce length and format rules, and upstream Supabase errors are mapped into clean, farmer-friendly messages without leaking raw provider internals.
