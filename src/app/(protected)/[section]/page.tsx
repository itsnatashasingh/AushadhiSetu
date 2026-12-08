import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Construction, Database } from "lucide-react";

const modules: Record<string, { title: string; description: string }> = {
  inventory: {
    title: "Inventory",
    description:
      "Facility stock, batch and expiry workflows will be available here after a data source is configured.",
  },
  "ai-intelligence": {
    title: "AI Intelligence",
    description:
      "AI-assisted supply insights are not enabled. No generated recommendations or analytics are displayed.",
  },
  "scenario-simulator": {
    title: "Scenario Simulator",
    description:
      "Scenario planning is not implemented. This area will require explicit synthetic inputs before simulation workflows are added.",
  },
  reports: {
    title: "Reports",
    description:
      "Reporting and export workflows are not implemented. No operational records are available in this workspace.",
  },
};

export function generateStaticParams() {
  return Object.keys(modules).map((section) => ({ section }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ section: string }>;
}): Promise<Metadata> {
  const { section } = await params;
  const pageConfig = modules[section];

  return pageConfig ? { title: pageConfig.title } : {};
}

function ModuleLoading() {
  return (
    <div aria-label="Loading workspace module" className="mx-auto max-w-3xl">
      <div className="mb-8 space-y-3">
        <div className="h-3 w-32 rounded bg-[var(--mist)]" />
        <div className="h-9 w-64 rounded bg-[var(--mist)]" />
        <div className="h-5 max-w-xl rounded bg-[var(--mist)]" />
      </div>
      <div className="h-64 rounded-2xl border border-[var(--border)] bg-white" />
    </div>
  );
}

export default function ModulePage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  return (
    <Suspense fallback={<ModuleLoading />}>
      <ModuleContent params={params} />
    </Suspense>
  );
}

async function ModuleContent({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  const pageConfig = modules[section];

  if (!pageConfig) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-8">
        <p className="mb-2 text-[10px] font-bold tracking-[0.13em] text-[#167985]">
          WORKSPACE MODULE
        </p>
        <h1 className="font-[family-name:var(--font-heading)] text-[30px] font-bold tracking-[-0.04em] text-[var(--navy)]">
          {pageConfig.title}
        </h1>
        <p className="mt-2 text-sm leading-6 text-[var(--muted-foreground)]">
          {pageConfig.description}
        </p>
      </div>

      <section className="rounded-2xl border border-[var(--border)] bg-white p-6 sm:p-8">
        <div className="mb-5 flex size-11 items-center justify-center rounded-xl bg-[#fff7e9] text-[#9b691e]">
          <Construction aria-hidden="true" size={20} />
        </div>
        <h2 className="font-[family-name:var(--font-heading)] text-lg font-bold text-[var(--navy)]">
          This module is not connected yet
        </h2>
        <p className="mt-2 max-w-xl text-sm leading-6 text-[var(--muted-foreground)]">
          AushadhiSetu is a hackathon prototype. Connect an authorized data source and implement
          this workflow before using it with supply operations. This is not a clinically validated
          system.
        </p>
        <div className="mt-6 flex items-start gap-3 rounded-lg border border-[var(--border)] bg-[#f7fafb] p-4">
          <Database
            aria-hidden="true"
            size={17}
            className="mt-0.5 shrink-0 text-[var(--muted-foreground)]"
          />
          <p className="text-xs leading-5 text-[var(--muted-foreground)]">
            No sample figures, facility records, patient data or synthetic analytics are shown here.
          </p>
        </div>
        <Link
          href="/"
          className="mt-6 inline-flex min-h-9 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-xs font-semibold text-[var(--navy)] hover:bg-[var(--muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--teal)]"
        >
          <ArrowLeft aria-hidden="true" size={14} />
          Return to overview
        </Link>
      </section>
    </div>
  );
}
