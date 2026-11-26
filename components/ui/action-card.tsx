import Link from "next/link";
import { ArrowRight, type LucideIcon } from "lucide-react";
import { cx } from "@/lib/cx";
import { focusRing } from "./styles";

type ActionCardProps = {
  href: string;
  icon: LucideIcon;
  title: string;
  description: string;
  className?: string;
};

/** A whole-card link: mint icon tile, title, one line of description, arrow. */
export function ActionCard({ href, icon: Icon, title, description, className }: ActionCardProps) {
  return (
    <Link
      href={href}
      className={cx(
        "group flex items-center gap-4 rounded-panel border border-line p-4 transition hover:bg-sand",
        focusRing,
        className,
      )}
    >
      <span className="inline-flex size-14 shrink-0 items-center justify-center rounded-tile bg-mint">
        <Icon aria-hidden className="size-7" strokeWidth={1.5} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="block text-xs text-ink-muted">{description}</span>
      </span>
      <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-ink transition group-hover:translate-x-0.5">
        <ArrowRight aria-hidden className="size-5" strokeWidth={1.75} />
      </span>
    </Link>
  );
}
