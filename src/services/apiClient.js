import { auth } from '../config/firebase';
import { API_BASE_URL } from '../config/api';
// DEMO-ONLY
import { isDemoMode } from '../demo/isDemoMode';
import { mockApiResponse } from '../demo/mockServer';
// END DEMO-ONLY
export async function apiRequest(path, body, authenticated = true) {
  // DEMO-ONLY
  if (isDemoMode()) return mockApiResponse(path, body);
  // END DEMO-ONLY
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (authenticated) {
      if (!auth.currentUser) throw new Error('Connexion requise.');
      headers.Authorization = 'Bearer ' + await auth.currentUser.getIdToken();
    }
    const response = await fetch(API_BASE_URL + path, { method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || data.message || 'Service indisponible.');
    return data;
  } finally { clearTimeout(timeout); }
}
