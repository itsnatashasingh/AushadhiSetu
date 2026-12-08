import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { AlertCircle } from "lucide-react";
import { ProcurementDashboard } from "@/components/procurement/procurement-dashboard";
import type { ProcurementPriority } from "@/lib/procurement/analyze";
import { getAuthenticatedProcurementDashboard } from "@/lib/procurement/service";
import { SYNTHETIC_FIXTURE_V1 } from "@/lib/synthetic-fixtures/manifest-v1";

export const metadata: Metadata = {
  title: "Procurement Intelligence",
  description:
    "Human-review procurement suggestions from verified synthetic supply evidence.",
};

type ProcurementSearchParams = Promise<{
  facilityId?: string | string[];
  medicineId?: string | string[];
  priority?: string | string[];
}>;

function firstValue(value?: string | string[]): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function isPriority(value: string): value is ProcurementPriority {
  return value === "Urgent" || value === "High" || value === "Medium";
}

function ProcurementLoading() {
  return (
    <div aria-label="Loading procurement intelligence" className="space-y-5">
      <div className="h-8 w-72 rounded bg-[var(--mist)]" />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="h-28 rounded-xl border border-[var(--border)] bg-white" />
        <div className="h-28 rounded-xl border border-[var(--border)] bg-white" />
      </div>
      <div className="h-64 rounded-xl border border-[var(--border)] bg-white" />
    </div>
  );
}

function ProcurementLoadError({ message }: { message: string }) {
  return (
    <section
      role="alert"
      className="rounded-xl border border-[var(--border)] bg-white p-6 sm:p-8"
    >
      <span className="mb-4 flex size-10 items-center justify-center rounded-xl bg-[var(--mist)] text-[#188494]">
        <AlertCircle aria-hidden="true" size={19} />
      </span>
      <h2 className="font-[family-name:var(--font-heading)] text-base font-bold text-[var(--navy)]">
        Procurement analysis could not be loaded
      </h2>
      <p className="mt-2 max-w-2xl whitespace-pre-line text-sm leading-6 text-[var(--muted-foreground)]">
        {message}
        {"\n"}Check Supabase connectivity, the authenticated session, and
        row-level access policies. No purchase suggestions were generated.
      </p>
    </section>
  );
}

export default function ProcurementPage({
  searchParams,
}: {
  searchParams: ProcurementSearchParams;
}) {
  return (
    <Suspense fallback={<ProcurementLoading />}>
      <ProcurementContent searchParams={searchParams} />
    </Suspense>
  );
}

async function ProcurementContent({
  searchParams,
}: {
  searchParams: ProcurementSearchParams;
}) {
  await connection();
  const params = await searchParams;
  const priority = firstValue(params.priority);

  let dashboard;
  try {
    dashboard = await getAuthenticatedProcurementDashboard(
      SYNTHETIC_FIXTURE_V1.evaluationDate,
      "synthetic_demo",
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "The authenticated procurement query failed unexpectedly.";
    return <ProcurementLoadError message={message} />;
  }

  return (
    <ProcurementDashboard
      {...dashboard}
      selectedFacilityId={firstValue(params.facilityId)}
      selectedMedicineId={firstValue(params.medicineId)}
      selectedPriority={priority && isPriority(priority) ? priority : undefined}
    />
  );
}
