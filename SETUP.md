# Local Development Setup

## Prerequisites
- **Node.js 22 LTS** and npm
- **Firebase CLI** (`npx firebase-tools@latest`)
- **Java 17+** (optional, required only for running the local Firebase Emulator Suite)

## 1. Install Dependencies
```bash
npm install
cd functions && npm install && cd ..
```

## 2. Configure Environment Variables
Copy `.env.example` to `.env.local` and fill in your Firebase web configuration and LiveKit WebSocket URL:
```bash
cp .env.example .env.local
```

Never commit `.env.local` or any service account keys.

## 3. Run Locally
```bash
npm run dev
```

To connect to the local Firebase Emulator Suite instead of a live Firebase project, set `VITE_USE_FIREBASE_EMULATORS=true` in `.env.local` and run:
```bash
npx firebase-tools emulators:start
```

## 4. Build & Typecheck
```bash
npm run build
```
