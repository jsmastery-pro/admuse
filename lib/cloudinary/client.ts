/**
 * The one configured Cloudinary SDK, plus the timeout every call goes through.
 * Server only: it holds the API secret. Only `lib/cloudinary/` imports it, and
 * only server code imports `lib/cloudinary/` (the SDK needs Node, so a client
 * import fails the build instead of leaking anything).
 *
 * Credentials come from `CLOUDINARY_URL` (cloudinary://<key>:<secret>@<cloud>),
 * which the SDK reads itself. Nothing Cloudinary-related is `NEXT_PUBLIC_`.
 */
import { v2 as cloudinary } from "cloudinary";

let configured = false;

/** The SDK, configured on first use, so importing this module never needs the env. */
export function sdk() {
  if (!configured) {
    if (!process.env.CLOUDINARY_URL) throw new Error("CLOUDINARY_URL is not set (see .env.example).");
    // `analytics: false`: no `?_a=` tracking parameter on the URLs we sign.
    cloudinary.config({ secure: true, analytics: false });
    configured = true;
  }
  return cloudinary;
}

/** Cloud name, API key and secret, for the code that signs requests itself. */
export function credentials(): { cloudName: string; apiKey: string; apiSecret: string } {
  const { cloud_name, api_key, api_secret } = sdk().config();
  if (!cloud_name || !api_key || !api_secret) throw new Error("CLOUDINARY_URL is incomplete.");
  return { cloudName: cloud_name, apiKey: api_key, apiSecret: api_secret };
}

export class CloudinaryTimeout extends Error {
  constructor(what: string, ms: number) {
    super(`${what} took longer than ${ms} ms`);
    this.name = "CloudinaryTimeout";
  }
}

/**
 * Invariant 10: every external call has a timeout. The SDK's own `timeout`
 * option never aborts (AGENTS.md gotcha), so we race the call against a timer.
 * The request may still finish in the background; callers only use calls that
 * are safe to abandon (reads, or uploads to a fixed public id).
 */
export async function withTimeout<T>(work: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new CloudinaryTimeout(what, ms)), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** The HTTP status in an SDK rejection (`{ error: { http_code } }`), if there is one. */
export function httpCode(error: unknown): number | undefined {
  const code = (error as { error?: { http_code?: unknown } } | null)?.error?.http_code;
  return typeof code === "number" ? code : undefined;
}

/** A short, secret-free description of an SDK rejection, for the server log. */
export function describe(error: unknown): string {
  if (error instanceof Error) return error.message;
  const inner = (error as { error?: { message?: unknown } } | null)?.error;
  return `${inner?.message ?? "unknown error"} (HTTP ${httpCode(error) ?? "?"})`;
}
