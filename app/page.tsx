import Link from "next/link";

// Placeholder until the Studio is built.
export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="font-display text-h1 font-bold uppercase">AdMuse</h1>
      <p className="text-ink-muted">The studio comes next.</p>
      {process.env.NODE_ENV !== "production" && (
        <Link href="/design-system" className="text-sm underline underline-offset-4">
          Open the design system
        </Link>
      )}
    </main>
  );
}
