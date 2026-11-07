export const DEMO_OTP = "123456";

export function isDemoMode() {
  return process.env.EXPO_PUBLIC_DEMO_MODE === "true";
}
