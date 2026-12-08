import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { AlertCircle } from "lucide-react";
import { RedistributionDashboard } from "@/components/redistribution/redistribution-dashboard";
import { getAuthenticatedRedistributionDashboard } from "@/lib/redistribution/service";
import type { RedistributionPriority } from "@/lib/redistribution/analyze";
import { SYNTHETIC_FIXTURE_V1 } from "@/lib/synthetic-fixtures/manifest-v1";

export const metadata: Metadata = {
  title: "Redistribution Intelligence",
  description:
    "Human-review transfer suggestions from the authenticated, verified synthetic fixture.",
};

type RedistributionSearchParams = Promise<{
  facilityId?: string | string[];
  medicineId?: string | string[];
  priority?: string | string[];
}>;

function firstValue(value?: string | string[]): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function isPriority(value: string): value is RedistributionPriority {
  return value === "Urgent" || value === "High";
}

function RedistributionLoading() {
  return (
    <div aria-label="Loading redistribution intelligence" className="space-y-5">
      <div className="h-8 w-72 rounded bg-[var(--mist)]" />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="h-28 rounded-xl border border-[var(--border)] bg-white" />
        <div className="h-28 rounded-xl border border-[var(--border)] bg-white" />
      </div>
      <div className="h-64 rounded-xl border border-[var(--border)] bg-white" />
    </div>
  );
}

function RedistributionLoadError({ message }: { message: string }) {
  return (
    <section
      role="alert"
      className="rounded-xl border border-[var(--border)] bg-white p-6 sm:p-8"
    >
      <span className="mb-4 flex size-10 items-center justify-center rounded-xl bg-[var(--mist)] text-[#188494]">
        <AlertCircle aria-hidden="true" size={19} />
      </span>
      <h2 className="font-[family-name:var(--font-heading)] text-base font-bold text-[var(--navy)]">
        Redistribution analysis could not be loaded
      </h2>
      <p className="mt-2 max-w-2xl whitespace-pre-line text-sm leading-6 text-[var(--muted-foreground)]">
        {message}
        {"\n"}Check Supabase connectivity, the authenticated session, and
        row-level access policies. No transfer suggestions were generated.
      </p>
    </section>
  );
}

export default function RedistributionPage({
  searchParams,
}: {
  searchParams: RedistributionSearchParams;
}) {
  return (
    <Suspense fallback={<RedistributionLoading />}>
      <RedistributionContent searchParams={searchParams} />
    </Suspense>
  );
}

async function RedistributionContent({
  searchParams,
}: {
  searchParams: RedistributionSearchParams;
}) {
  await connection();
  const params = await searchParams;
  const priority = firstValue(params.priority);

  let dashboard;
  try {
    dashboard = await getAuthenticatedRedistributionDashboard(
      SYNTHETIC_FIXTURE_V1.evaluationDate,
      "synthetic_demo",
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "The authenticated redistribution query failed unexpectedly.";
    return <RedistributionLoadError message={message} />;
  }

  return (
    <RedistributionDashboard
      {...dashboard}
      selectedFacilityId={firstValue(params.facilityId)}
      selectedMedicineId={firstValue(params.medicineId)}
      selectedPriority={priority && isPriority(priority) ? priority : undefined}
    />
  );
}
