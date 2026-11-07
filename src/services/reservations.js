import { apiRequest } from './apiClient';
// DEMO-ONLY
import { isDemoMode } from '../demo/isDemoMode';
import { createDemoReservation, demoReservationAction } from '../demo/demoReservations';
// END DEMO-ONLY
export const createReservation = (data) => {
  // DEMO-ONLY
  if (isDemoMode()) return createDemoReservation(data);
  // END DEMO-ONLY
  return apiRequest('/api/reservations', data);
};
export const reservationAction = async (reservationId, action) => {
  // DEMO-ONLY
  if (isDemoMode()) return demoReservationAction(reservationId, action);
  // END DEMO-ONLY
  return apiRequest('/api/reservations/action', { reservationId, action });
};
