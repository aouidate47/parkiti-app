import { apiRequest } from './apiClient';
export const createReservation = data => apiRequest('/api/reservations', data);
export const reservationAction = async (reservationId, action) =>
  apiRequest('/api/reservations/action', { reservationId, action });
