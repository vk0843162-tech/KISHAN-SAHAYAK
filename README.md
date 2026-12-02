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
2. Set `OPENAI_API_KEY` in [.env.local](.env.local) to enable AI Image Studio and crop disease diagnosis. Keep it server-side; do not prefix it with `VITE_`. Other Gemini-powered features still require `GEMINI_API_KEY`.
3. Run the app:
   `npm run dev`
