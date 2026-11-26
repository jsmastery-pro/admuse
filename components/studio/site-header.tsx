"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import { AppHeader, type HeaderSection } from "@/components/ui/app-header";

const SECTIONS: Record<string, HeaderSection> = { pricing: "pricing", profile: "profile" };

/** The app header, with the link for the current section marked active. */
export function SiteHeader({ actions }: { actions: React.ReactNode }) {
  const segment = useSelectedLayoutSegment();
  const active = (segment && SECTIONS[segment]) || "studio";
  return <AppHeader active={active} actions={actions} />;
}
