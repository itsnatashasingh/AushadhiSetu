"use client";

import { Suspense, useState, type ReactNode } from "react";
import Link from "next/link";
import { Menu, ShieldCheck } from "lucide-react";
import { AppSidebar } from "@/components/app-sidebar";
import { AccountControls } from "@/components/account-controls";

function SidebarFallback() {
  const links = [
    ["Dashboard", "/"],
    ["Inventory", "/inventory"],
    ["Expiry Intelligence", "/expiry-intelligence"],
    ["Predictions", "/predictions"],
    ["Redistribution", "/redistribution"],
    ["Procurement", "/procurement"],
    ["AI Intelligence", "/ai-intelligence"],
    ["Scenario Simulator", "/scenario-simulator"],
    ["Reports", "/reports"],
  ];

  return (
    <aside className="hidden w-[264px] shrink-0 flex-col border-r border-[var(--sidebar-border)] bg-[var(--sidebar)] text-[var(--sidebar-foreground)] lg:flex">
      <div className="flex h-[76px] items-center border-b border-[var(--sidebar-border)] px-5">
        <Link href="/" className="font-[family-name:var(--font-heading)] text-lg font-bold text-white">
          AushadhiSetu
        </Link>
      </div>
      <nav aria-label="Main navigation" className="flex-1 space-y-1 px-3 py-7">
        {links.map(([label, href]) => (
          <Link
            key={href}
            href={href}
            className="flex min-h-10 items-center rounded-lg px-3 text-[13px] font-medium text-[var(--sidebar-muted)] hover:bg-[var(--sidebar-active)] hover:text-white"
          >
            {label}
          </Link>
        ))}
      </nav>
    </aside>
  );
}

export function AppShell({
  children,
  userEmail,
}: {
  children: ReactNode;
  userEmail: string;
}) {
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);

  return (
    <div className="min-h-screen lg:flex">
      {isMobileNavOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setIsMobileNavOpen(false)}
          className="fixed inset-0 z-40 bg-[var(--navy)]/45 lg:hidden"
        />
      )}
      <Suspense fallback={<SidebarFallback />}>
        <AppSidebar isOpen={isMobileNavOpen} onClose={() => setIsMobileNavOpen(false)} />
      </Suspense>

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-[68px] items-center justify-between border-b border-[var(--border)] bg-white/95 px-4 backdrop-blur-sm sm:px-7 lg:px-9">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation"
              aria-expanded={isMobileNavOpen}
              onClick={() => setIsMobileNavOpen(true)}
              className="flex size-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--teal)] lg:hidden"
            >
              <Menu aria-hidden="true" size={18} />
            </button>
            <div className="hidden items-center gap-2 text-xs text-[var(--muted-foreground)] sm:flex">
              <span className="font-medium text-[var(--foreground)]">Supply network</span>
              <span aria-hidden="true">/</span>
              <span>Workspace</span>
            </div>
            <span className="text-sm font-semibold text-[var(--foreground)] sm:hidden">
              AushadhiSetu
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2 rounded-full border border-[#d6e8ed] bg-[#f1fafb] px-3 py-1.5 sm:flex">
              <ShieldCheck aria-hidden="true" size={14} className="text-[#16835d]" />
              <span className="text-[10px] font-semibold tracking-[0.04em] text-[#315d64] sm:text-[11px]">
                AUTHENTICATED WORKSPACE
              </span>
            </div>
            <AccountControls userEmail={userEmail} />
          </div>
        </header>

        <main className="w-full flex-1 px-4 py-7 sm:px-7 sm:py-9 lg:px-10 lg:py-10">
          <div className="mx-auto w-full max-w-[1440px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
