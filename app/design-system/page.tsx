import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  Bell,
  Box,
  Download,
  Heart,
  House,
  ImageIcon,
  LogOut,
  Mail,
  Pencil,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
  Zap,
} from "lucide-react";

import { ActionCard } from "@/components/ui/action-card";
import { AppHeader } from "@/components/ui/app-header";
import { Avatar } from "@/components/ui/avatar";
import { Barcode } from "@/components/ui/barcode";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoicePills } from "@/components/ui/choice-pills";
import { CornerFrame } from "@/components/ui/corner-frame";
import { Glow } from "@/components/ui/glow";
import { IconButton } from "@/components/ui/icon-button";
import { ImageTile } from "@/components/ui/image-tile";
import { Input } from "@/components/ui/input";
import { NavItem } from "@/components/ui/nav-item";
import { Panel } from "@/components/ui/panel";
import { PasswordInput } from "@/components/ui/password-input";
import { Tag } from "@/components/ui/tag";
import { focusRing } from "@/components/ui/styles";

import { photos } from "./_specimens/photos";
import { SpacingScale } from "./_specimens/spacing-scale";
import { StateRow } from "./_specimens/state-row";
import { Swatch } from "./_specimens/swatch";
import { TypeScale } from "./_specimens/type-scale";

export const metadata: Metadata = {
  title: "Design system · AdMuse",
  robots: { index: false, follow: false },
};

const PALETTE = [
  { name: "Cream", hex: "#FAF6ED", fill: "bg-cream" },
  { name: "Ink", hex: "#0B0F1A", fill: "bg-ink" },
  { name: "Mint", hex: "#CDEFE4", fill: "bg-mint" },
  { name: "Teal", hex: "#6ECFC0", fill: "bg-teal" },
  { name: "Yellow", hex: "#FFD45C", fill: "bg-yellow" },
];

const RATIOS = [
  { value: "1:1", label: "1:1" },
  { value: "4:5", label: "4:5" },
  { value: "16:9", label: "16:9" },
];

const SECTIONS = [
  { href: "#components", label: "Components" },
  { href: "#tokens", label: "Tokens" },
  { href: "#patterns", label: "Patterns" },
  { href: "#spacing", label: "Guidelines" },
];

/** Every token and component in one place. Development only: 404 in production. */
export default function DesignSystemPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <main className="mx-auto flex w-full max-w-360 flex-col gap-6 px-4 py-4 md:px-6 md:py-6">
      <AppHeader
        actions={
          <>
            <IconButton icon={Bell} label="Notifications" bordered={false} size="lg" />
            <button type="button" aria-label="Account menu" className="group rounded-full outline-none">
              <Avatar src={photos.avatar.src} alt={photos.avatar.alt} withChevron />
            </button>
          </>
        }
      />

      {/* Hero */}
      <CornerFrame className="overflow-hidden px-6 py-6 md:px-10 lg:overflow-visible">
        <div className="grid items-center gap-8 lg:grid-cols-[1fr_28rem_13rem] lg:gap-12">
          <div className="relative isolate py-6 md:pl-20">
            <span
              aria-hidden
              className="absolute -left-4 top-1/2 -z-10 size-64 -translate-y-1/2 rounded-full border border-line-soft md:size-80"
            />
            <span aria-hidden className="absolute left-48 top-1/3 -z-10 h-px w-72 -rotate-50 bg-line-soft" />
            <Glow tone="teal" className="-z-10 -bottom-2 -left-2 rotate-35" />
            <Glow tone="teal" className="-z-10 right-4 top-2 h-32 rotate-35" />
            <h1 className="font-display text-hero-sm font-bold uppercase tracking-display md:text-hero">
              Design
              <br />
              System
            </h1>
            <p className="mt-6 font-display text-sm uppercase tracking-eyebrow md:text-nav lg:whitespace-nowrap">
              The visual language of AdMuse
            </p>
          </div>

          <ImageTile
            src={photos.hero.src}
            alt={photos.hero.alt}
            radius="media"
            priority
            sizes="(min-width: 1024px) 448px, 100vw"
            className="aspect-video w-full"
          />

          <div className="flex flex-wrap items-center justify-between gap-6 lg:flex-nowrap">
            <nav aria-label="Sections">
              <ul className="grid grid-cols-[auto_auto] gap-x-6 gap-y-3 lg:flex lg:flex-col lg:gap-4">
                {SECTIONS.map((section) => (
                  <li key={section.href}>
                    <a
                      href={section.href}
                      className={`rounded-check font-display text-nav uppercase tracking-label decoration-teal decoration-2 underline-offset-4 hover:underline ${focusRing}`}
                    >
                      {section.label}
                    </a>
                  </li>
                ))}
              </ul>
              <span aria-hidden className="mt-6 block h-1 w-20 rounded-full bg-teal" />
            </nav>
            <Barcode orientation="vertical" className="hidden lg:block" />
            <Barcode className="lg:hidden" />
          </div>
        </div>
      </CornerFrame>

      {/* Tokens */}
      <div id="tokens" className="grid scroll-mt-6 gap-6 lg:grid-cols-[5fr_7fr]">
        <Panel title="Color palette">
          <div className="grid grid-cols-3 gap-4 sm:grid-cols-5">
            {PALETTE.map((color) => (
              <Swatch key={color.name} {...color} />
            ))}
          </div>
        </Panel>
        <Panel title="Typography">
          <TypeScale />
        </Panel>
      </div>

      {/* Components */}
      <div id="components" className="grid scroll-mt-6 gap-6 md:grid-cols-2 xl:grid-cols-[1.25fr_1fr_1fr_1fr]">
        <Panel title="Buttons">
          <div className="grid grid-cols-2 gap-3">
            <Button variant="primary" icon={Sparkles} className="w-full">Primary</Button>
            <Button variant="action" icon={Zap} className="w-full">Action</Button>
            <Button variant="secondary" className="w-full">Secondary</Button>
            <Button variant="secondary" icon={Download} className="w-full">Export</Button>
            <Button variant="ghost" className="w-full">Ghost</Button>
            <Button variant="secondary" icon={Plus} className="w-full">Add</Button>
          </div>
        </Panel>

        <Panel title="Pills / Tags">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-3">
              <Tag tone="mint" icon={Zap}>Pro</Tag>
              <Tag tone="sand">Free</Tag>
              <Tag tone="outline">New</Tag>
            </div>
            <div className="flex flex-wrap gap-2">
              <Tag tone="soft" size="sm" dot>AI enhanced</Tag>
              <Tag tone="soft" size="sm" icon={Box}>Generated</Tag>
            </div>
            <ChoicePills name="ratio" legend="Aspect ratio" options={RATIOS} defaultValue="1:1" />
          </div>
        </Panel>

        <Panel title="Form elements">
          <div className="flex flex-col gap-4">
            <Input label="Email address" icon={Mail} type="email" placeholder="Email address" />
            <PasswordInput label="Password" placeholder="Password" defaultValue="admuse26" autoComplete="off" />
            <Checkbox label="Remember me" defaultChecked />
            {/* The sign-in and sign-up pages' sizes (plan 04). */}
            <Tag tone="mint" size="lg" className="self-start">Sign in</Tag>
            <Input label="Full name" icon={UserRound} size="field" placeholder="Full name" />
            <PasswordInput label="Password" size="field-xl" face="display" placeholder="Password" autoComplete="off" />
            <Checkbox size="lg" label="Remember me" defaultChecked />
            <Button variant="primary" size="xl" className="w-full">Sign In</Button>
          </div>
        </Panel>

        <Panel title="Cards / Containers">
          <ActionCard
            href="/"
            icon={ImageIcon}
            title="Generate Ad"
            description="Create product ads with AI."
          />
        </Panel>
      </div>

      {/* Patterns */}
      <div id="patterns" className="grid scroll-mt-6 gap-6 md:grid-cols-2 xl:grid-cols-[1.3fr_0.9fr_1fr_1fr]">
        <Panel title="Image styles">
          <div className="grid grid-cols-3 gap-3">
            {[photos.perfume, photos.lily, photos.silk].map((photo) => (
              <ImageTile
                key={photo.src}
                src={photo.src}
                alt={photo.alt}
                sizes="(min-width: 1280px) 132px, 33vw"
                className="aspect-square"
              />
            ))}
          </div>
        </Panel>

        <Panel title="Navigation">
          <nav aria-label="Navigation example" className="flex flex-col gap-2">
            <NavItem icon={House} label="Home" href="/" active />
            <NavItem icon={Zap} label="Plan & Billing" href="/pricing" />
            <NavItem icon={SlidersHorizontal} label="Preferences" href="/profile" />
            <NavItem icon={LogOut} label="Sign Out" />
          </nav>
        </Panel>

        <Panel title="Other elements">
          <div className="flex flex-wrap justify-between gap-2">
            <IconButton icon={Upload} label="Upload" />
            <IconButton icon={Download} label="Download" />
            <IconButton icon={Pencil} label="Edit" />
            <IconButton icon={Trash2} label="Delete" />
            <IconButton icon={Heart} label="Favorite" />
          </div>
          <hr className="my-6 border-line-soft" />
          <div className="flex items-center justify-between gap-6">
            <CornerFrame size="sm" className="size-20" />
            <Barcode size="h-12 w-36" />
          </div>
        </Panel>

        <Panel id="spacing" title="Spacing" aside="(8pt system)">
          <SpacingScale />
        </Panel>
      </div>

      {/* States: not in the image; every state of every interactive component at once. */}
      <Panel id="states" title="States">
        <p className="mb-4 text-sm text-ink-muted">Hover and focus are live: point at or Tab to any control.</p>
        <StateRow
          component="Button"
          states={[
            { caption: "Default", node: <Button variant="primary" icon={Sparkles}>Primary</Button> },
            { caption: "Disabled", node: <Button variant="primary" icon={Sparkles} disabled>Primary</Button> },
            { caption: "Pending", node: <Button variant="action" icon={Zap} pending pendingText="Generating 2 ads">Generate</Button> },
            { caption: "Disabled", node: <Button variant="secondary" disabled>Secondary</Button> },
            { caption: "Disabled", node: <Button variant="ghost" disabled>Ghost</Button> },
          ]}
        />
        <StateRow
          component="Icon button"
          states={[
            { caption: "Default", node: <IconButton icon={Heart} label="Favorite" /> },
            { caption: "Pressed", node: <IconButton icon={Heart} label="Favorite" pressed /> },
            { caption: "Disabled", node: <IconButton icon={Trash2} label="Delete" disabled /> },
            { caption: "Bare", node: <IconButton icon={Bell} label="Notifications" bordered={false} /> },
          ]}
        />
        <StateRow
          component="Choice pills"
          states={[
            {
              caption: "4:5 selected, 16:9 disabled",
              node: (
                <ChoicePills
                  name="ratio-states"
                  legend="Aspect ratio (states)"
                  defaultValue="4:5"
                  options={[
                    { value: "1:1", label: "1:1" },
                    { value: "4:5", label: "4:5" },
                    { value: "16:9", label: "16:9", disabled: true },
                  ]}
                />
              ),
            },
          ]}
        />
        <StateRow
          component="Input"
          states={[
            { caption: "Default", node: <Input label="Email (default)" icon={Mail} placeholder="Email address" className="w-64" /> },
            {
              caption: "Error",
              node: (
                <Input
                  label="Email (error)"
                  icon={Mail}
                  defaultValue="maya@"
                  error="Enter a full email address."
                  className="w-64"
                />
              ),
            },
            { caption: "Disabled", node: <Input label="Email (disabled)" icon={Mail} placeholder="Email address" disabled className="w-64" /> },
          ]}
        />
        <StateRow
          component="Checkbox"
          states={[
            { caption: "Unchecked", node: <Checkbox label="Remember me" /> },
            { caption: "Checked", node: <Checkbox label="Remember me" defaultChecked /> },
            { caption: "Disabled", node: <Checkbox label="Remember me" disabled /> },
          ]}
        />
        <StateRow
          component="Nav item"
          states={[
            { caption: "Active", node: <NavItem icon={House} label="Home" href="/" active className="w-52" /> },
            { caption: "Default", node: <NavItem icon={Zap} label="Plan & Billing" href="/pricing" className="w-52" /> },
            { caption: "Disabled", node: <NavItem icon={LogOut} label="Sign Out" disabled className="w-52" /> },
          ]}
        />
        <StateRow
          component="Tags"
          states={[
            { caption: "Mint", node: <Tag tone="mint" icon={Zap}>Pro</Tag> },
            { caption: "Sand", node: <Tag tone="sand">Free</Tag> },
            { caption: "Outline", node: <Tag>New</Tag> },
            { caption: "Soft, dot", node: <Tag tone="soft" size="sm" dot>AI enhanced</Tag> },
          ]}
        />
        <StateRow
          component="Header link"
          states={[{ caption: "Chat Studio active", node: <AppHeader active="studio" className="w-full" /> }]}
        />
      </Panel>
    </main>
  );
}
