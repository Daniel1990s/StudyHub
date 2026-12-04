# LiveKit Voice & Video Setup

StudyHub uses **LiveKit** for real-time audio, video, and screen sharing, with short-lived access tokens minted securely by `/api/meetings` (`generateLiveKitToken`).

## 1. Create a LiveKit Cloud Project (or Self-Host)
1. Sign in to LiveKit Cloud (or your self-hosted LiveKit server).
2. Copy your WebSocket URL (e.g. `wss://your-project.livekit.cloud`).
3. Generate an **API Key** and **API Secret**.

## 2. Configure Vercel Environment Variables
1. Frontend (`.env.local` and Vercel):
   ```env
   VITE_LIVEKIT_URL=wss://your-project.livekit.cloud
   ```
2. Backend (Vercel Environment Variables — no `VITE_` prefix):
   - `LIVEKIT_API_KEY`
   - `LIVEKIT_API_SECRET`
