import { apiRequest } from './apiClient';
export const askClaude = async (message) => {
  try { return (await apiRequest('/api/assistant', { message })).text; }
  catch (error) { console.warn('Assistant unavailable:', error.message); return null; }
};