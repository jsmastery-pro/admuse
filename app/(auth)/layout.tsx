import { AppHeader } from "@/components/ui/app-header";

/** Sign in and sign up: the signed-out header, then the page. Public (see proxy.ts). */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="mx-auto flex w-full max-w-360 flex-1 flex-col gap-6 p-4 md:p-6">
      <AppHeader variant="public" />
      {children}
    </div>
  );
}
