/**
 * Ad names, in one place (plan 10): "Ad 2 · V3" in the studio, and the downloaded file's
 * name on the server, so a file is always called what the screen calls it.
 *
 * Names are derived, never stored (data model §5): originals are numbered in chat order
 * ("Ad 1", "Ad 2", …); an ad with edits is a family (its original and every version made
 * from it, at any depth, through `parentId`), and each member is "V1", "V2", … oldest first.
 * A failed edit made no image, so it isn't a version.
 *
 * No imports, so the studio (browser), the server and `node --test` all load it.
 */

export type Nameable = {
  id: string;
  /** The ad this one was made from, or null for an original. */
  parentId: string | null;
  status: "queued" | "running" | "succeeded" | "failed";
};

export type AdName = {
  /** The family's number: "Ad 2". */
  ad: number;
  /** "V3", or null when the family has one member (or for a failed edit). */
  version: number | null;
  failedEdit: boolean;
};

export type AdNames<T extends Nameable> = {
  nameOf: (id: string) => AdName | null;
  /** "Ad 2", "Ad 2 · V3", "Ad 2 · failed edit", or "Ad ?" for an id it doesn't know. */
  labelFor: (id: string) => string;
  /** The ad's family, oldest first (failed edits left out), or [] for an unknown id. */
  familyOf: (id: string) => T[];
};

/** Name every ad of one chat. `ads` must be in chat order: messages, then jobs, oldest first. */
export function nameAds<T extends Nameable>(ads: readonly T[]): AdNames<T> {
  const byId = new Map(ads.map((ad) => [ad.id, ad]));
  const rootOf = (ad: T): T => {
    let current = ad;
    for (let hops = 0; current.parentId && byId.has(current.parentId) && hops < ads.length; hops++) {
      current = byId.get(current.parentId)!;
    }
    return current;
  };
  const isFailedEdit = (ad: T) => ad.status === "failed" && ad.parentId !== null;

  const families = new Map<string, T[]>();
  for (const ad of ads) {
    if (isFailedEdit(ad)) continue;
    const root = rootOf(ad).id;
    families.set(root, [...(families.get(root) ?? []), ad]);
  }
  const roots = ads.filter((ad) => rootOf(ad).id === ad.id);
  const numbers = new Map(roots.map((ad, i) => [ad.id, i + 1]));

  const familyOf = (id: string): T[] => {
    const ad = byId.get(id);
    return ad ? (families.get(rootOf(ad).id) ?? [ad]) : [];
  };

  const nameOf = (id: string): AdName | null => {
    const ad = byId.get(id);
    if (!ad) return null;
    const number = numbers.get(rootOf(ad).id);
    if (number === undefined) return null;
    if (isFailedEdit(ad)) return { ad: number, version: null, failedEdit: true };
    const family = familyOf(id);
    return { ad: number, version: family.length > 1 ? family.indexOf(ad) + 1 : null, failedEdit: false };
  };

  return {
    nameOf,
    familyOf,
    labelFor: (id) => {
      const name = nameOf(id);
      if (!name) return "Ad ?";
      if (name.failedEdit) return `Ad ${name.ad} · failed edit`;
      return name.version ? `Ad ${name.ad} · V${name.version}` : `Ad ${name.ad}`;
    },
  };
}

const SLUG_MAX = 50;

/**
 * A chat title as a file-name part: lowercase ASCII letters, digits and hyphens, accents
 * folded ("Café" → "cafe"), cut at a word boundary within 50 characters. "admuse" when
 * nothing is left.
 */
export function slug(title: string): string {
  const words = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (words.length <= SLUG_MAX) return words || "admuse";
  const cut = words.slice(0, SLUG_MAX + 1);
  const hyphen = cut.lastIndexOf("-");
  return (hyphen > 0 ? cut.slice(0, hyphen) : words.slice(0, SLUG_MAX)) || "admuse";
}

/**
 * The downloaded file's name, without its extension: `<title>-ad-2-v3-4x5`. Only
 * `a-z0-9-`, so it is safe in a URL path and in `fl_attachment:<name>`.
 */
export function downloadName(title: string, name: AdName, format: "1:1" | "4:5" | "16:9"): string {
  const version = name.version ? `-v${name.version}` : "";
  return `${slug(title)}-ad-${name.ad}${version}-${format.replace(":", "x")}`;
}
