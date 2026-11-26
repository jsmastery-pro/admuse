import { SsoCallback } from "@/components/auth/sso-callback";

/** Google's return trip. Public: it sits under an allow-listed path (proxy.ts). */
export default function SsoCallbackPage() {
  return <SsoCallback />;
}
