/** The typography card: a big "Aa", the two faces, and the heading scale at true size. */
export function TypeScale() {
  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-center">
      <p aria-hidden className="font-display text-specimen font-bold tracking-display">
        Aa
      </p>

      <div className="flex flex-col gap-6 lg:min-w-0 lg:flex-1 lg:border-l lg:border-line lg:pl-6">
        <div>
          <p>
            <span className="font-display text-body font-bold">Chakra Petch</span> (Display)
          </p>
          <p className="text-xs text-ink-muted">Bold for headlines and key sections</p>
        </div>
        <div>
          <p>
            <span className="font-semibold">Inter</span> (Body)
          </p>
          <p className="text-xs text-ink-muted">Clean, readable, and versatile for UI and content</p>
        </div>
      </div>

      <dl className="flex flex-col gap-3 lg:border-l lg:border-line lg:pl-6">
        <div>
          <dt className="font-display text-h1 font-bold uppercase tracking-display whitespace-nowrap">H1 Headline</dt>
          <dd className="text-xs text-ink-muted">48 / Bold</dd>
        </div>
        <div>
          <dt className="font-display text-h2 font-semibold uppercase">H2 Subhead</dt>
          <dd className="text-xs text-ink-muted">24 / Semibold</dd>
        </div>
        <div>
          <dt className="text-body">Body Text</dt>
          <dd className="text-xs text-ink-muted">16 / Regular</dd>
        </div>
      </dl>
    </div>
  );
}
