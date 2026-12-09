"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BrainCircuit,
  Boxes,
  CalendarClock,
  FileChartColumnIncreasing,
  FlaskConical,
  LayoutDashboard,
  Network,
  PackageSearch,
  PanelLeftClose,
  ShieldCheck,
  Truck,
  type LucideIcon,
} from "lucide-react";

type NavigationItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

const navigationSections: { label: string; items: NavigationItem[] }[] = [
  {
    label: "WORKSPACE",
    items: [
      { href: "/", label: "Dashboard", icon: LayoutDashboard },
      { href: "/inventory", label: "Inventory", icon: Boxes },
      { href: "/expiry-intelligence", label: "Expiry Intelligence", icon: CalendarClock },
      { href: "/predictions", label: "Predictions", icon: Activity },
      { href: "/redistribution", label: "Redistribution", icon: Network },
      { href: "/procurement", label: "Procurement", icon: Truck },
    ],
  },
  {
    label: "INTELLIGENCE",
    items: [
      { href: "/ai-intelligence", label: "AI Intelligence", icon: BrainCircuit },
      { href: "/scenario-simulator", label: "Scenario Simulator", icon: FlaskConical },
      { href: "/reports", label: "Reports", icon: FileChartColumnIncreasing },
    ],
  },
];

type AppSidebarProps = {
  isOpen: boolean;
  isDesktop: boolean;
  onClose: () => void;
};

export function AppSidebar({
  isOpen,
  isDesktop,
  onClose,
}: AppSidebarProps) {
  const pathname = usePathname();

  return (
    <aside
      inert={!isDesktop && !isOpen}
      aria-label="Main navigation"
      className={`fixed inset-y-0 left-0 z-50 flex w-[264px] flex-col border-r border-[var(--sidebar-border)] bg-[var(--sidebar)] text-[var(--sidebar-foreground)] transition-transform duration-200 lg:static lg:z-auto lg:translate-x-0 ${
        isOpen ? "translate-x-0" : "-translate-x-full"
      }`}
    >
      <div className="flex h-[76px] items-center justify-between border-b border-[var(--sidebar-border)] px-5">
        <Link
          href="/"
          onClick={onClose}
          className="flex items-center gap-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-[var(--cyan)]"
        >
          <span className="flex size-10 items-center justify-center rounded-xl bg-[var(--teal)] text-white">
            <PackageSearch aria-hidden="true" size={21} strokeWidth={2.2} />
          </span>
          <span className="min-w-0">
            <span className="block font-[family-name:var(--font-manrope)] text-[17px] font-bold tracking-[-0.04em] text-white">
              AushadhiSetu
            </span>
            <span className="mt-0.5 block text-[10px] font-medium tracking-[0.12em] text-[var(--sidebar-muted)]">
              SUPPLY INTELLIGENCE
            </span>
          </span>
        </Link>
        <button
          type="button"
          data-mobile-navigation-close
          aria-label="Close navigation"
          onClick={onClose}
          className="rounded-md p-2 text-[var(--sidebar-muted)] hover:bg-[var(--sidebar-active)] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cyan)] lg:hidden"
        >
          <PanelLeftClose aria-hidden="true" size={18} />
        </button>
      </div>

      <nav className="flex-1 space-y-8 overflow-y-auto px-3 py-7">
        {navigationSections.map((section) => (
          <div key={section.label}>
            <p className="mb-2 px-3 text-[10px] font-semibold tracking-[0.14em] text-[var(--sidebar-muted)]">
              {section.label}
            </p>
            <ul className="space-y-1">
              {section.items.map(({ href, label, icon: Icon }) => {
                const isActive = pathname === href;

                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={isActive ? "page" : undefined}
                      onClick={onClose}
                      className={`group flex min-h-10 items-center gap-3 rounded-lg px-3 text-[13px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[var(--cyan)] ${
                        isActive
                          ? "bg-[var(--sidebar-active)] text-white"
                          : "text-[var(--sidebar-muted)] hover:bg-[var(--sidebar-active)] hover:text-white"
                      }`}
                    >
                      <Icon
                        aria-hidden="true"
                        size={17}
                        strokeWidth={isActive ? 2 : 1.8}
                        className={isActive ? "text-[var(--cyan)]" : "text-current"}
                      />
                      <span className="flex-1">{label}</span>
                      {isActive && (
                        <span className="size-1.5 rounded-full bg-[var(--cyan)]" aria-hidden="true" />
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-[var(--sidebar-border)] p-4">
        <div className="rounded-xl border border-[var(--sidebar-border)] bg-white/[0.04] p-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <ShieldCheck aria-hidden="true" size={15} className="text-[var(--cyan)]" />
            Prototype workspace
          </div>
          <p className="mt-2 text-[11px] leading-5 text-[var(--sidebar-muted)]">
            Access is scoped to your active facility memberships.
          </p>
        </div>
        <p className="px-1 pt-4 text-[10px] text-[var(--sidebar-muted)]">
          Bridging Supply. Preventing Shortages.
        </p>
      </div>
    </aside>
  );
}
