import { sendDemoOtp, verifyDemoOtp } from "./demoAuth";
import { createDemoReservation, demoReservationAction } from "./demoReservations";

const wait = (ms = 180) => new Promise((resolve) => setTimeout(resolve, ms));

export async function mockApiResponse(path, body = {}) {
  await wait();

  if (path === "/send-otp") return sendDemoOtp(body.phone);
  if (path === "/verify-otp") return verifyDemoOtp(body.phone, body.challengeId, body.code);
  if (path === "/register") return { success: true, demo: true };
  if (path === "/api/reservations") return createDemoReservation(body);
  if (path === "/api/reservations/action") {
    return demoReservationAction(body.reservationId, body.action);
  }
  if (path === "/api/assistant") {
    return {
      text: "Mode démo : l'assistant ne contacte pas le serveur. La carte et les parkings restent disponibles.",
      demo: true,
    };
  }
  if (path.startsWith("/payments/")) {
    return {
      success: true,
      demo: true,
      message: "Paiement de démonstration simulé.",
    };
  }

  return { success: true, demo: true };
}
