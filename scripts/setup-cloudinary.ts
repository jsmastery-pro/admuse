/**
 * npm run setup:cloudinary (plan 07): create or fix the signed upload preset every
 * AI result is stored with, so the account says what the code expects.
 *
 * Idempotent: it reads the preset, then creates it, fixes what differs, or says it's
 * already correct. Run it on every new Cloudinary account. Spends no generations.
 */
import "dotenv/config";
import { describe, httpCode, sdk, withTimeout } from "@/lib/cloudinary/client";
import { RESULTS_PRESET, RESULTS_PRESET_SETTINGS } from "@/lib/cloudinary/generation";

const TIMEOUT_MS = 15_000;

type Preset = { name: string; unsigned: boolean; settings: Record<string, unknown> };

/** Cloudinary may report tags as a list and booleans as strings; compare them as text. */
function normalize(value: unknown): string {
  if (Array.isArray(value)) return value.join(",");
  return String(value);
}

async function readPreset(): Promise<Preset | null> {
  try {
    return (await withTimeout(sdk().api.upload_preset(RESULTS_PRESET), TIMEOUT_MS, "read preset")) as Preset;
  } catch (error) {
    if (httpCode(error) === 404) return null;
    throw error;
  }
}

async function main() {
  const { unsigned, ...settings } = RESULTS_PRESET_SETTINGS;
  const existing = await readPreset();

  if (!existing) {
    await withTimeout(
      sdk().api.create_upload_preset({ name: RESULTS_PRESET, unsigned, ...settings }),
      TIMEOUT_MS,
      "create preset",
    );
    console.log(`✅ Created upload preset "${RESULTS_PRESET}".`);
  } else {
    const wrong = Object.entries(settings).filter(
      ([key, value]) => normalize(existing.settings[key]) !== normalize(value),
    );
    if (existing.unsigned !== unsigned) wrong.unshift(["unsigned", unsigned]);

    if (wrong.length === 0) {
      console.log(`✅ Upload preset "${RESULTS_PRESET}" is already correct.`);
    } else {
      for (const [key, value] of wrong) {
        const was = key === "unsigned" ? existing.unsigned : existing.settings[key];
        console.log(`   ${key}: ${normalize(was)} → ${normalize(value)}`);
      }
      await withTimeout(
        sdk().api.update_upload_preset(RESULTS_PRESET, { unsigned, ...settings }),
        TIMEOUT_MS,
        "update preset",
      );
      console.log(`✅ Fixed upload preset "${RESULTS_PRESET}".`);
    }
  }

  // Read it back: a setting is a claim until it's proven.
  const after = await readPreset();
  const ok =
    after !== null &&
    after.unsigned === unsigned &&
    Object.entries(settings).every(([key, value]) => normalize(after.settings[key]) === normalize(value));
  console.log(`${ok ? "✅" : "❌"} Read back: ${JSON.stringify(after?.settings ?? null)}, unsigned=${after?.unsigned}`);
  if (!ok) process.exit(1);
}

main().catch((error) => {
  console.error(`❌ ${describe(error)}`);
  process.exit(1);
});
