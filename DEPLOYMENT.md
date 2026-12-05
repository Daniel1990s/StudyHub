# Vercel Frontend & Serverless API Deployment Guide

StudyHub deploys both the **React + Vite frontend** and the **privileged backend endpoints (`/api/*`)** to **Vercel Hobby (free)**, while using **Firebase Spark (free)** for Auth, Firestore, and Storage.

## 1. Connect Repository to Vercel
1. Push your StudyHub repository to GitHub/GitLab/Bitbucket.
2. Import the project in the Vercel Dashboard.
3. Verify build settings (auto-detected from `vercel.json`):
   - **Framework Preset**: Vite
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`

## 2. Configure Vercel Environment Variables
Add these in **Vercel -> Project Settings -> Environment Variables**:

**Frontend (`VITE_*`):**
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_VAPID_KEY`
- `VITE_LIVEKIT_URL`
- `VITE_CLOUDINARY_CLOUD_NAME`
- `VITE_CLOUDINARY_UPLOAD_PRESET`
- `VITE_USE_FIREBASE_EMULATORS=false`

**Backend Secrets (NO `VITE_` prefix — never exposed to the browser):**
- `FIREBASE_SERVICE_ACCOUNT_KEY` (JSON string or base64 of your Firebase Admin service account key)
- `LIVEKIT_API_KEY`
- `LIVEKIT_API_SECRET`
- `CRON_SECRET` *(optional, for `/api/cron-reminders`)*

## 3. SPA Routing & Daily Cron
`vercel.json` excludes `/api/*` from the SPA rewrite and schedules `/api/cron-reminders` once daily at 08:00 UTC (supported on Vercel Hobby).

## 4. Custom Domain Setup
1. In Vercel -> Project Settings -> Domains, add your domain and configure DNS `A` / `CNAME` records.
2. Add the same custom domain to **Firebase Console -> Authentication -> Settings -> Authorized domains**.
