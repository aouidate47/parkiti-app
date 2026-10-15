// ─────────────────────────────────────────────
//  api.js — Parkiti backend config
//  Base URL for the Express backend deployed on Railway
//  (repo: parkiti-backend)
// ─────────────────────────────────────────────

const pilotHost = process.env.EXPO_PUBLIC_PILOT_HOST;
if (pilotHost && !__DEV__) throw new Error('Local pilot is only available in development.');
export const API_BASE_URL = (pilotHost ? `http://${pilotHost}:3001` :
  process.env.EXPO_PUBLIC_API_BASE_URL || "https://parkiti-backend-production.up.railway.app").replace(/\/$/, '');
