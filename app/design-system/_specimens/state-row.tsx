type StateRowProps = {
  component: string;
  states: Array<{ caption: string; node: React.ReactNode }>;
};

/** One component, side by side in each of its states, each with a caption. */
export function StateRow({ component, states }: StateRowProps) {
  return (
    <div className="grid items-start gap-4 border-t border-line-soft py-4 md:grid-cols-[10rem_1fr]">
      <h3 className="font-display text-sm font-semibold uppercase tracking-label">{component}</h3>
      <div className="flex flex-wrap items-start gap-6">
        {states.map((state) => (
          <figure key={state.caption} className="flex flex-col items-start gap-2">
            {state.node}
            <figcaption className="text-xs text-ink-muted">{state.caption}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
