/**
 * npm run check:uploads (plan 06): prove, against the real Cloudinary account, that
 * only uploads the server signed are accepted, that one user can't use another's
 * path or file, and that private images only load through signed URLs.
 *
 * A setting is a claim until this proves it (AGENTS.md). It uses the same functions
 * the app does (`signUpload`, `confirmUpload`, `signedPhotoUrl`) for two made-up users,
 * `user_check_a` and `user_check_b`. It uploads a few tiny images (a few KB), asks for
 * a handful of URLs, spends no generations, and deletes everything it made.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { deflateSync, crc32 } from "node:zlib";
import { credentials, describe, sdk } from "@/lib/cloudinary/client";
import { confirmUpload, FOLDER_MODE, readFolderMode, signUpload, uploadFolder } from "@/lib/cloudinary/uploads";
import { signedPhotoUrl } from "@/lib/cloudinary/urls";

const A = "user_check_a";
const B = "user_check_b";
/** A team's workspace (plan 19): its photos live under `teams/<orgId>/uploads/`. */
const TEAM = "org_check_team";
const CHECK_PREFIX = "checks/";
const TIMEOUT_MS = 30_000;

let failures = 0;
function report(ok: boolean, label: string, detail: string) {
  if (!ok) failures++;
  console.log(`${ok ? "✅" : "❌"} ${label} — ${detail}`);
}

/* Tiny test images, made here so the script needs no fixtures. */

/** A solid-colour PNG of the given size. */
function png(width: number, height: number): Blob {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0x7f)]);
  const pixels = deflateSync(Buffer.concat(Array.from({ length: height }, () => row)));
  const bytes = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", pixels),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  return new Blob([bytes], { type: "image/png" });
}

const GIF = new Blob([Buffer.from("R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==", "base64")], {
  type: "image/gif",
});

/* Requests, made the way a browser would make them. */

type Answer = { status: number; body: Record<string, unknown>; error: string };

async function upload(url: string, fields: Record<string, string>, file: Blob, name: string): Promise<Answer> {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  form.append("file", file, name);
  const response = await fetch(url, { method: "POST", body: form, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const body = ((await response.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  // Cloudinary echoes the string it expected to sign; the first sentence is enough here.
  const error = ((body.error as { message?: string } | undefined)?.message ?? "").split(" String to sign")[0];
  return { status: response.status, body, error };
}

async function get(url: string): Promise<{ status: number; error: string }> {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  await response.arrayBuffer().catch(() => undefined);
  return { status: response.status, error: response.headers.get("x-cld-error") ?? "" };
}

const refusedUpload = (answer: Answer) => answer.status >= 400 && answer.status < 500;
const show = (answer: { status: number; error: string }) => `HTTP ${answer.status}${answer.error ? ` "${answer.error}"` : ""}`;

async function main() {
  const { cloudName } = credentials();
  const uploadUrl = `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`;
  console.log(`Cloud: ${cloudName}\n`);

  console.log("Account settings:");
  const mode = await readFolderMode();
  report(mode === FOLDER_MODE, "Folder mode matches the signing code", `account "${mode}", code "${FOLDER_MODE}"`);

  const presets = (await sdk().api.upload_presets({ max_results: 500 })) as { presets: { name: string; unsigned: boolean }[] };
  const unsigned = presets.presets.filter((p) => p.unsigned).map((p) => p.name);
  report(unsigned.length === 0, "No unsigned upload presets", unsigned.length ? `found: ${unsigned.join(", ")}` : "none");

  console.log("\nUploads:");
  const noSignature = await upload(uploadUrl, {}, png(1, 1), "a.png");
  report(refusedUpload(noSignature), "An upload with no signature is refused", show(noSignature));

  const signedA = signUpload(A);
  const ownA = await upload(signedA.url, signedA.fields, png(1, 1), "a.png");
  const photoA = String(ownA.body.public_id ?? "");
  report(
    ownA.status === 200 && ownA.body.type === "authenticated" && photoA.startsWith(`${uploadFolder(A)}/`),
    "user_check_a's signed upload is stored, private, in their folder",
    `${show(ownA)} ${ownA.body.type ?? ""} ${photoA}`,
  );

  const toB = await upload(
    signedA.url,
    { ...signedA.fields, public_id: `${uploadFolder(B)}/${randomUUID()}` },
    png(1, 1),
    "a.png",
  );
  report(refusedUpload(toB), "user_check_a's signature, retargeted at user_check_b's folder, is refused", show(toB));

  const madePublic = await upload(signedA.url, { ...signedA.fields, type: "upload" }, png(1, 1), "a.png");
  report(refusedUpload(madePublic), "The same signature with type=upload (public) is refused", show(madePublic));

  const overwrite = await upload(signedA.url, { ...signedA.fields, overwrite: "true" }, png(1, 1), "a.png");
  report(refusedUpload(overwrite), "The same signature with overwrite=true is refused", show(overwrite));

  const extra = await upload(signedA.url, { ...signedA.fields, tags: "extra" }, png(1, 1), "a.png");
  report(refusedUpload(extra), "The same signature with an extra parameter is refused", show(extra));

  const gif = signUpload(A);
  const gifAnswer = await upload(gif.url, gif.fields, GIF, "a.gif");
  report(refusedUpload(gifAnswer), "A GIF with a valid signature is refused (allowed_formats)", show(gifAnswer));

  const replay = await upload(signedA.url, signedA.fields, png(2, 1), "b.png");
  const afterReplay = await confirmUpload(A, photoA);
  report(
    afterReplay.ok && afterReplay.photo.width === 1,
    "Replaying the signature with another file doesn't replace the photo (overwrite=false)",
    `${show(replay)}, stored width ${afterReplay.ok ? afterReplay.photo.width : "?"} (the replay was 2)`,
  );

  console.log("\nConfirm on Generate (confirmUpload):");
  const stolen = await confirmUpload(B, photoA);
  report(!stolen.ok && stolen.reason === "not_found", "user_check_b confirming user_check_a's photo", `${JSON.stringify(stolen)}, refused before any Cloudinary call`);

  const missing = await confirmUpload(A, `${uploadFolder(A)}/${randomUUID()}`);
  report(!missing.ok && missing.reason === "not_found", "A photo that was never uploaded", JSON.stringify(missing));

  const publicAtA = `${uploadFolder(A)}/${randomUUID()}`;
  await sdk().uploader.upload(`data:image/png;base64,${Buffer.from(await png(1, 1).arrayBuffer()).toString("base64")}`, {
    public_id: publicAtA,
    type: "upload",
    resource_type: "image",
  });
  const publicFile = await confirmUpload(A, publicAtA);
  report(!publicFile.ok && publicFile.reason === "not_found", "A public (not authenticated) file at user_check_a's path", JSON.stringify(publicFile));

  // Plan 19: a team is its own workspace with its own folder. A team photo is not the
  // person's, and the person's photo is not the team's.
  const signedTeam = signUpload(TEAM);
  const teamUpload = await upload(signedTeam.url, signedTeam.fields, png(1, 1), "t.png");
  const teamPhoto = String(teamUpload.body.public_id ?? "");
  report(
    teamUpload.status === 200 && teamPhoto.startsWith("teams/org_check_team/uploads/"),
    "A team's signed upload is stored in the team's folder",
    `${show(teamUpload)} ${teamPhoto}`,
  );
  const teamFromPersonal = await confirmUpload(A, teamPhoto);
  const personalFromTeam = await confirmUpload(TEAM, photoA);
  const teamOwn = await confirmUpload(TEAM, teamPhoto);
  report(
    !teamFromPersonal.ok && !personalFromTeam.ok && teamOwn.ok,
    "A team photo can't be confirmed in Personal, nor a Personal photo in the team; the team's own can",
    `personal→team ${JSON.stringify(teamFromPersonal)}, team→personal ${JSON.stringify(personalFromTeam)}, team own ${teamOwn.ok}`,
  );

  const own = await confirmUpload(A, photoA);
  report(
    own.ok && own.photo.format === "png" && own.photo.width === 1 && own.photo.cloudinaryAssetId.length > 0,
    "user_check_a confirming their own photo",
    own.ok ? `${own.photo.format} ${own.photo.width}×${own.photo.height}, ${own.photo.bytes} bytes, asset ${own.photo.cloudinaryAssetId}` : JSON.stringify(own),
  );

  console.log("\nDelivery:");
  const signedUrl = signedPhotoUrl(photoA);
  const unsignedUrl = sdk().url(photoA, {
    type: "authenticated",
    secure: true,
    transformation: [{ crop: "limit", width: 800 }, { fetch_format: "auto", quality: "auto" }],
  });
  const tamperedUrl = signedUrl.replace("w_800", "w_801");

  const unsignedAnswer = await get(unsignedUrl);
  report(unsignedAnswer.status === 401, "The photo's URL without a signature", show(unsignedAnswer));
  const signedAnswer = await get(signedUrl);
  report(signedAnswer.status === 200, "The photo's signed URL", show(signedAnswer));
  const tamperedAnswer = await get(tamperedUrl);
  report(tamperedUrl !== signedUrl && tamperedAnswer.status === 401, "The signed URL with its transformation changed", show(tamperedAnswer));

  const strictId = `${CHECK_PREFIX}strict-${randomUUID()}`;
  await sdk().uploader.upload(`data:image/png;base64,${Buffer.from(await png(4, 4).arrayBuffer()).toString("base64")}`, {
    public_id: strictId,
    type: "upload",
    resource_type: "image",
  });
  const w123 = [{ width: 123, crop: "scale" }];
  const unsignedW123 = await get(sdk().url(strictId, { secure: true, transformation: w123 }));
  const signedW123 = await get(sdk().url(strictId, { secure: true, sign_url: true, transformation: w123 }));
  report(
    unsignedW123.status >= 400 && signedW123.status === 200,
    "Strict transformations: a public image's new transformation loads only when signed",
    `unsigned w_123 ${show(unsignedW123)}, signed w_123 ${show(signedW123)}`,
  );

  const fetched = await get(`https://res.cloudinary.com/${cloudName}/image/fetch/https://res.cloudinary.com/demo/image/upload/sample.jpg`);
  report(fetched.status >= 400, "Restricted fetch: an unsigned fetched URL is refused", show(fetched));
}

/** Delete everything this script could have made, then prove nothing is left. */
async function cleanup() {
  console.log("\nCleanup:");
  const sets = [
    { prefix: `users/${A}/`, type: "authenticated" },
    { prefix: `users/${A}/`, type: "upload" },
    { prefix: `users/${B}/`, type: "authenticated" },
    { prefix: `teams/${TEAM}/`, type: "authenticated" },
    { prefix: CHECK_PREFIX, type: "upload" },
  ];
  let left = 0;
  for (const { prefix, type } of sets) {
    try {
      await sdk().api.delete_resources_by_prefix(prefix, { type, resource_type: "image", invalidate: true });
      const rest = (await sdk().api.resources({ prefix, type, resource_type: "image", max_results: 10 })) as { resources: unknown[] };
      left += rest.resources.length;
    } catch (error) {
      console.error(`  ${type} ${prefix}: ${describe(error)}`);
      left++;
    }
  }
  report(left === 0, "Every check image deleted", `${left} left`);
}

main()
  .catch((error) => {
    console.error(describe(error));
    failures++;
  })
  .finally(async () => {
    await cleanup().catch((error) => console.error(describe(error)));
    console.log(failures === 0 ? "\nAll checks passed." : `\n${failures} check(s) failed.`);
    process.exitCode = failures === 0 ? 0 : 1;
  });
