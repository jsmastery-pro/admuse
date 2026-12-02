/**
 * Invariant 10 for calls outside Cloudinary (Clerk's Backend API, plan 13): race the
 * call against a timer. The request may still finish in the background, so use it only
 * for calls that are safe to abandon or repeat. (Cloudinary calls use
 * `lib/cloudinary/client.ts`'s own `withTimeout`, which names Cloudinary in its error.)
 */
export class Timeout extends Error {
  constructor(what: string, ms: number) {
    super(`${what} took longer than ${ms} ms`);
    this.name = "Timeout";
  }
}

export async function withTimeout<T>(work: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Timeout(what, ms)), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
