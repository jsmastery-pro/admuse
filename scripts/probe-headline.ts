/**
 * npm run probe:headline (plan 10, step 1): how Cloudinary signs and renders a headline
 * text layer on this account, before the studio relies on it. Free: text layers are
 * ordinary transformations (about 1 each), no AI.
 *
 * A text layer's words must be URL-encoded, with `,` `/` `%` encoded twice (docs: "Text
 * layer options"). Plan 09 found Cloudinary checks a signature against the *decoded*
 * transformation, while the SDK signs what it writes in the URL. So for each headline the
 * probe tries three ways of signing and reports which ones Cloudinary accepts and renders:
 *
 *   sdk      the SDK's own text layer (`overlay: { text }`): it encodes and signs the encoded form
 *   raw      our encoded layer through `raw_transformation`: the SDK signs it as written
 *   decoded  our encoded layer in the URL, signed over the form Cloudinary decodes it to
 *
 * It uploads one private check image, saves each rendered headline to `--out` (default: the
 * system temp folder) for a person to look at, and deletes the image at the end.
 */
import "dotenv/config";
import { createHash, randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { credentials, sdk, withTimeout } from "@/lib/cloudinary/client";
import { signedRenditionUrl } from "@/lib/cloudinary/urls";

const PRODUCT_URL = "https://images.unsplash.com/photo-1458538977777-0549b2370168?w=1000&q=80";
const FONT = "Chakra Petch@google";
const outArg = process.argv.indexOf("--out");
const OUT = outArg > 0 ? process.argv[outArg + 1] : tmpdir();

const HEADLINES = [
  "Cold brew, reimagined",
  "Mix 50/50 for 100% joy",
  "Why wait? It's here.",
  "Rock & roll – ‘fresh’ (now)",
  "Café crème über Straße",
  "#1 for $20, €18 or £16",
  '"Quoted" + plus: semi; done',
  "Eighty characters exactly: a headline that wraps onto three lines at seventy px",
  "Wow! “Smart” quotes",
  "Привет мир",
  "日本語の広告",
  "สวัสดี Việt Nam",
  "Hello 👋",
];

/** The docs' rule: `,` `/` `%` are encoded twice, everything else once. */
function encodeText(text: string): string {
  return encodeURIComponent(text.replace(/[,/%]/g, (c) => encodeURIComponent(c)))
    .replace(/\(/g, "%28")
    .replace(/\)/g, "%29");
}

function layer(encodedText: string, width: number): string {
  const font = `${FONT.replace(/ /g, "%20")}_70_700_center`;
  return [
    `co_rgb:0b0f1a,b_rgb:faf6ed,c_fit,w_${width},l_text:${font}:${encodedText}`,
    "bo_24px_solid_rgb:faf6ed",
    "bo_3px_solid_rgb:0b0f1a",
    "fl_layer_apply,g_north,y_81",
  ].join("/");
}

const BASE = "c_fill,g_auto,w_1080,h_1350";

function sdkUrl(publicId: string, text: string): string {
  return sdk().url(publicId, {
    type: "authenticated",
    sign_url: true,
    secure: true,
    format: "jpg",
    transformation: [
      { crop: "fill", gravity: "auto", width: 1080, height: 1350 },
      {
        overlay: { font_family: FONT, font_size: 70, font_weight: "700", text_align: "center", text },
        color: "rgb:0b0f1a",
        background: "rgb:faf6ed",
        crop: "fit",
        width: 907,
      },
      { border: "24px_solid_rgb:faf6ed" },
      { border: "3px_solid_rgb:0b0f1a" },
      { flags: "layer_apply", gravity: "north", y: 81 },
    ],
  });
}

function rawUrl(publicId: string, text: string): string {
  return sdk().url(publicId, {
    type: "authenticated",
    sign_url: true,
    secure: true,
    format: "jpg",
    raw_transformation: `${BASE}/${layer(encodeText(text), 907)}`,
  });
}

/** What the SDK does, but signing the transformation as Cloudinary decodes it. */
function decodedUrl(publicId: string, text: string): string {
  const { cloudName, apiSecret } = credentials();
  const transformation = `${BASE}/${layer(encodeText(text), 907)}`;
  const toSign = `${decodeURIComponent(transformation)}/${publicId}.jpg`;
  const hash = createHash("sha1").update(toSign + apiSecret).digest("base64");
  const signature = hash.slice(0, 8).replace(/\//g, "_").replace(/\+/g, "-");
  return `https://res.cloudinary.com/${cloudName}/image/authenticated/s--${signature}--/${transformation}/${publicId}.jpg`;
}

async function look(url: string): Promise<{ ok: boolean; detail: string; body?: ArrayBuffer }> {
  try {
    const answer = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    const type = answer.headers.get("content-type") ?? "";
    const error = answer.headers.get("x-cld-error");
    const ok = answer.status === 200 && type.startsWith("image/") && !error;
    return { ok, detail: ok ? "200 image" : `${answer.status} ${error ?? type}`, body: ok ? await answer.arrayBuffer() : undefined };
  } catch (error) {
    return { ok: false, detail: error instanceof Error ? error.name : "network error" };
  }
}

async function main() {
  const photoId = `checks/headline/${randomUUID()}`;
  await withTimeout(
    sdk().uploader.upload(PRODUCT_URL, { public_id: photoId, type: "authenticated", overwrite: false, resource_type: "image" }),
    30_000,
    "upload check photo",
  );
  console.log(`Uploaded ${photoId}\n`);
  const samples: string[] = [];
  try {
    for (const text of HEADLINES) {
      console.log(text);
      for (const [name, build] of [
        ["sdk", sdkUrl],
        ["raw", rawUrl],
        ["decoded", decodedUrl],
      ] as const) {
        const result = await look(build(photoId, text));
        console.log(`  ${result.ok ? "✅" : "❌"} ${name.padEnd(7)} ${result.detail}`);
        if (result.ok && result.body && name === "decoded") {
          const file = join(OUT, `headline-${HEADLINES.indexOf(text) + 1}.jpg`);
          await writeFile(file, Buffer.from(result.body));
          samples.push(file);
        }
      }
    }

    // The app's own URLs (lib/cloudinary/urls.ts): every format, both headline spaces, and a download.
    console.log("\nThe app's signedRenditionUrl");
    const SIZES = { "1:1": [1080, 1080], "4:5": [1080, 1350], "16:9": [1920, 1080] } as const;
    for (const [format, [width, height]] of Object.entries(SIZES)) {
      for (const space of ["top", "left"] as const) {
        const url = signedRenditionUrl(photoId, { width, height, headline: { text: "Cold brew, reimagined", space } });
        const result = await look(url);
        console.log(`  ${result.ok ? "✅" : "❌"} ${format} ${space.padEnd(4)} ${result.detail}`);
        if (result.ok && result.body) {
          const file = join(OUT, `app-${format.replace(":", "x")}-${space}.jpg`);
          await writeFile(file, Buffer.from(result.body));
          samples.push(file);
        }
      }
    }
    const download = signedRenditionUrl(photoId, {
      width: 1080,
      height: 1350,
      headline: { text: "Cold brew, reimagined", space: "top" },
      download: "cold-brew-ad-2-v3-4x5",
    });
    const answer = await fetch(download, { method: "HEAD", signal: AbortSignal.timeout(30_000) });
    const disposition = answer.headers.get("content-disposition") ?? "";
    const named = answer.status === 200 && disposition.includes('filename="cold-brew-ad-2-v3-4x5.jpg"');
    console.log(`  ${named ? "✅" : "❌"} download  ${answer.status} ${disposition} ${answer.headers.get("content-type")}`);

    console.log(`\nSamples:\n  ${samples.join("\n  ")}`);
  } finally {
    await sdk().uploader.destroy(photoId, { type: "authenticated", invalidate: true }).catch(() => {});
    console.log(`Deleted ${photoId}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
