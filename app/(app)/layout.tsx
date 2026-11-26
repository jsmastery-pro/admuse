import { ForgetOnClose } from "@/components/auth/forget-on-close";

/** Every signed-in screen: header, then the page. On desktop it fills the window. */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="mx-auto flex w-full max-w-360 flex-1 flex-col gap-6 p-4 md:p-6 xl:h-dvh xl:flex-none">
      {/* Remember me unchecked: sign out once the browser has been closed (plan 04). */}
      <ForgetOnClose />
      {children}
    </div>
  );
}
