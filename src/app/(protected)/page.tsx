import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { AlertCircle } from "lucide-react";
import { IntegratedDashboard } from "@/components/integrated-dashboard/integrated-dashboard";
import type { IntegratedDashboardData } from "@/lib/integrated-dashboard/aggregate";
import { getAuthenticatedIntegratedDashboard } from "@/lib/integrated-dashboard/service";
import { SYNTHETIC_FIXTURE_V1 } from "@/lib/synthetic-fixtures/manifest-v1";

export const metadata: Metadata = {
  title: "Supply Intelligence Dashboard",
  description:
    "Integrated, authenticated synthetic supply, expiry, redistribution, and procurement intelligence.",
};

type DashboardSearchParams = Promise<{
  facilityId?: string | string[];
}>;

function firstValue(value?: string | string[]): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function DashboardLoading() {
  return (
    <div aria-label="Loading supply intelligence" className="space-y-5">
      <div className="h-9 w-72 rounded bg-[var(--mist)]" />
      <div className="h-20 rounded-xl border border-[var(--border)] bg-white" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, index) => (
          <div
            key={index}
            className="h-28 rounded-xl border border-[var(--border)] bg-white"
          />
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <div className="h-64 rounded-xl border border-[var(--border)] bg-white" />
        <div className="h-64 rounded-xl border border-[var(--border)] bg-white" />
      </div>
    </div>
  );
}

function DashboardLoadError({ message }: { message: string }) {
  return (
    <section
      role="alert"
      className="rounded-xl border border-[#f1d0cd] bg-white p-6 sm:p-8"
    >
      <span className="mb-4 flex size-10 items-center justify-center rounded-xl bg-[#fff0ef] text-[#b63d36]">
        <AlertCircle aria-hidden="true" size={19} />
      </span>
      <h1 className="font-[family-name:var(--font-heading)] text-base font-bold text-[var(--navy)]">
        Supply intelligence could not be loaded
      </h1>
      <p className="mt-2 max-w-2xl whitespace-pre-line text-sm leading-6 text-[var(--muted-foreground)]">
        {message}
        {"\n"}Check Supabase connectivity, the authenticated session, and row-level access.
        No dashboard values were substituted.
      </p>
    </section>
  );
}

export default function Home({
  searchParams,
}: {
  searchParams: DashboardSearchParams;
}) {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <DashboardContent searchParams={searchParams} />
    </Suspense>
  );
}

async function DashboardContent({
  searchParams,
}: {
  searchParams: DashboardSearchParams;
}) {
  await connection();
  const params = await searchParams;

  let data: IntegratedDashboardData | null = null;
  let loadError: string | null = null;
  try {
    data = await getAuthenticatedIntegratedDashboard(
      SYNTHETIC_FIXTURE_V1.evaluationDate,
      "synthetic_demo",
    );
  } catch (error) {
    loadError =
      error instanceof Error
        ? error.message
        : "An unexpected authenticated dashboard service error occurred.";
  }
  if (!data) {
    return (
      <DashboardLoadError
        message={loadError ?? "Dashboard data was unavailable."}
      />
    );
  }
  return (
    <IntegratedDashboard
      data={data}
      initialFacilityId={firstValue(params.facilityId)}
    />
  );
}
