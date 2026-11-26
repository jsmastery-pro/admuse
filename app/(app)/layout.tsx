/** Every signed-in screen: header, then the page. On desktop it fills the window. */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return <div className="mx-auto flex w-full max-w-360 flex-1 flex-col gap-6 p-4 md:p-6 lg:h-dvh lg:flex-none">{children}</div>;
}
