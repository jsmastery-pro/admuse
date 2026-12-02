import { ForgetOnClose } from "@/components/auth/forget-on-close";

/**
 * Every signed-in screen. Each section's layout draws its own page frame: the studio
 * fills the window from 1280 px, profile scrolls (plan 13).
 */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      {/* Remember me unchecked: sign out once the browser has been closed (plan 04). */}
      <ForgetOnClose />
      {children}
    </>
  );
}
