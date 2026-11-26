// Written out in full so Tailwind sees each class. Squares are drawn at true size.
const STEPS = [
  { px: 8, size: "size-2" },
  { px: 16, size: "size-4" },
  { px: 24, size: "size-6" },
  { px: 32, size: "size-8" },
  { px: 48, size: "size-12" },
];

export function SpacingScale() {
  return (
    <ul className="flex items-end justify-around gap-4">
      {STEPS.map((step) => (
        <li key={step.px} className="flex flex-col items-center gap-2">
          <span aria-hidden className={`${step.size} rounded-check bg-mint`} />
          <span className="text-sm">{step.px}</span>
        </li>
      ))}
    </ul>
  );
}
