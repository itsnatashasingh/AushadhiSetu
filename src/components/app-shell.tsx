"use client";

import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Menu, ShieldCheck } from "lucide-react";
import { AppSidebar } from "@/components/app-sidebar";
import { AccountControls } from "@/components/account-controls";
import { getMobileFocusTargetIndex } from "@/lib/mobile-navigation";

function SidebarFallback({
  isOpen,
  isDesktop,
  onClose,
}: {
  isOpen: boolean;
  isDesktop: boolean;
  onClose: () => void;
}) {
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
    <aside
      inert={!isDesktop && !isOpen}
      className={`fixed inset-y-0 left-0 z-50 flex w-[264px] shrink-0 flex-col border-r border-[var(--sidebar-border)] bg-[var(--sidebar)] text-[var(--sidebar-foreground)] transition-transform duration-200 lg:static lg:translate-x-0 ${
        isOpen ? "translate-x-0" : "-translate-x-full"
      }`}
    >
      <div className="flex h-[76px] items-center justify-between border-b border-[var(--sidebar-border)] px-5">
        <Link href="/" className="font-[family-name:var(--font-heading)] text-lg font-bold text-white">
          AushadhiSetu
        </Link>
        <button
          type="button"
          data-mobile-navigation-close
          aria-label="Close navigation"
          onClick={onClose}
          className="rounded-md p-2 text-[var(--sidebar-muted)] hover:bg-[var(--sidebar-active)] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cyan)] lg:hidden"
        >
          Close
        </button>
      </div>
      <nav aria-label="Main navigation" className="flex-1 space-y-1 px-3 py-7">
        {links.map(([label, href]) => (
          <Link
            key={href}
            href={href}
            onClick={onClose}
            className="flex min-h-10 items-center rounded-lg px-3 text-[13px] font-medium text-[var(--sidebar-muted)] hover:bg-[var(--sidebar-active)] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cyan)]"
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
  const [isDesktop, setIsDesktop] = useState(false);
  const mobileNavigationButtonRef = useRef<HTMLButtonElement>(null);
  const mobileNavigationDialogRef = useRef<HTMLDivElement>(null);
  const wasMobileDialogOpenRef = useRef(false);
  const isMobileDialogOpen = isMobileNavOpen && !isDesktop;

  useEffect(() => {
    const desktopQuery = window.matchMedia("(min-width: 64rem)");
    const updateViewport = () => {
      setIsDesktop(desktopQuery.matches);
      if (desktopQuery.matches) setIsMobileNavOpen(false);
    };

    updateViewport();
    desktopQuery.addEventListener("change", updateViewport);
    return () => desktopQuery.removeEventListener("change", updateViewport);
  }, []);

  useEffect(() => {
    if (!isMobileDialogOpen) {
      if (wasMobileDialogOpenRef.current) {
        wasMobileDialogOpenRef.current = false;
        const focusTarget = isDesktop
          ? mobileNavigationDialogRef.current?.querySelector<HTMLElement>(
              "nav a[href]",
            )
          : mobileNavigationButtonRef.current;
        focusTarget?.focus();
      }
      return;
    }

    wasMobileDialogOpenRef.current = true;
    mobileNavigationDialogRef.current
      ?.querySelector<HTMLElement>("[data-mobile-navigation-close]")
      ?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setIsMobileNavOpen(false);
        return;
      }
      if (event.key !== "Tab") return;

      const dialog = mobileNavigationDialogRef.current;
      if (!dialog) return;
      const focusableElements = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      const currentIndex = focusableElements.findIndex(
        (element) => element === document.activeElement,
      );
      const targetIndex = getMobileFocusTargetIndex(
        event.shiftKey,
        currentIndex,
        focusableElements.length,
      );
      if (targetIndex === null) return;

      event.preventDefault();
      focusableElements[targetIndex]?.focus();
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isDesktop, isMobileDialogOpen]);

  return (
    <div className="min-h-screen lg:flex">
      <div
        ref={mobileNavigationDialogRef}
        id="mobile-navigation-dialog"
        role={isMobileDialogOpen ? "dialog" : undefined}
        aria-modal={isMobileDialogOpen ? true : undefined}
        aria-label={isMobileDialogOpen ? "Main navigation" : undefined}
        className={
          isMobileDialogOpen
            ? "fixed inset-0 z-40 lg:static lg:contents"
            : "contents"
        }
      >
        {isMobileDialogOpen && (
          <button
            type="button"
            tabIndex={-1}
            aria-label="Close navigation"
            onClick={() => setIsMobileNavOpen(false)}
            className="fixed inset-0 z-40 bg-[var(--navy)]/45 lg:hidden"
          />
        )}
        <Suspense
          fallback={
            <SidebarFallback
              isOpen={isMobileNavOpen}
              isDesktop={isDesktop}
              onClose={() => setIsMobileNavOpen(false)}
            />
          }
        >
          <AppSidebar
            isOpen={isMobileNavOpen}
            isDesktop={isDesktop}
            onClose={() => setIsMobileNavOpen(false)}
          />
        </Suspense>
      </div>

      <div
        inert={isMobileDialogOpen}
        className="flex min-h-screen min-w-0 flex-1 flex-col"
      >
        <header className="sticky top-0 z-30 flex h-[68px] items-center justify-between border-b border-[var(--border)] bg-white/95 px-4 backdrop-blur-sm sm:px-7 lg:px-9">
          <div className="flex items-center gap-3">
            <button
              type="button"
              ref={mobileNavigationButtonRef}
              aria-label="Open navigation"
              aria-controls="mobile-navigation-dialog"
              aria-expanded={isMobileDialogOpen}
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
