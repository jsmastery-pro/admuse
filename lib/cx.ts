/** Join class names, skipping empty ones: cx("a", isOn && "b") → "a b". */
export function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}
