import { cx } from "@/lib/cx";

const ARM = {
  sm: "size-5",
  lg: "size-8",
} as const;

type CornerFrameProps = {
  size?: keyof typeof ARM;
  className?: string;
  children?: React.ReactNode;
};

/** Four decorative corner brackets around its children (or around an empty box). */
export function CornerFrame({ size = "lg", className, children }: CornerFrameProps) {
  const corner = cx("pointer-events-none absolute border-ink", ARM[size]);
  return (
    <div className={cx("relative", className)}>
      <span aria-hidden className={cx(corner, "left-0 top-0 rounded-tl-control border-l-2 border-t-2")} />
      <span aria-hidden className={cx(corner, "right-0 top-0 rounded-tr-control border-r-2 border-t-2")} />
      <span aria-hidden className={cx(corner, "bottom-0 left-0 rounded-bl-control border-b-2 border-l-2")} />
      <span aria-hidden className={cx(corner, "bottom-0 right-0 rounded-br-control border-b-2 border-r-2")} />
      {children}
    </div>
  );
}
