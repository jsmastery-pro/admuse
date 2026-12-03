import type { Metadata } from "next";
import { Chakra_Petch, Inter } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { providerAppearance, providerLocalization } from "@/components/auth/appearance";
import "./globals.css";

// Display face: square, technical. Static font, so we load only the weights we use.
const chakraPetch = Chakra_Petch({
  variable: "--font-chakra-petch",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

// Body face: variable, every weight included.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "AdMuse",
  description: "AI product ad studio.",
};

/** Clerk owns identity (plan 03). The provider sits inside <body>, as the current SDK expects. */
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${chakraPetch.variable} ${inter.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <ClerkProvider appearance={providerAppearance} localization={providerLocalization} afterSignOutUrl="/sign-in">
          {children}
        </ClerkProvider>
      </body>
    </html>
  );
}
