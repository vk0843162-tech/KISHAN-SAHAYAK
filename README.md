<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/a0a8bc69-195c-4435-8da6-a052bb7aac63

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set `GEMINI_API_KEY` in [.env.local](.env.local) for Gemini-powered features. Text requests use `gemini-3.5-flash-lite`; AI Image Studio uses `gemini-nano-banana-2.1` and requires an image-generation quota/billing-enabled project. Keep the key server-side; do not prefix it with `VITE_`.
3. To enable **Government Vegetable Mandi Prices**, copy `DATA_GOV_IN_API_KEY` from the Open Government Data Platform into `.env.local`. The app queries the official AGMARKNET mandi-price resource and does not substitute generated or sample prices. The key stays on the server. Without it, the page displays a setup message instead of rates.
4. To save and view price history, configure `MONGODB_URI` and optionally `MONGODB_DATABASE` in `.env.local`. If MongoDB is not configured, current official results can still be fetched, but history will be unavailable. History is recorded when official prices are queried; it is not an automatic all-India daily import.
5. Run the app:
   `npm run dev`

In the Mandi Prices screen, choose **Government vegetable prices** to search official records by vegetable, state, district, arrival date, and mandi. Results show the source arrival date separately from the server retrieval time. Historical prices are limited to official records saved in MongoDB.
