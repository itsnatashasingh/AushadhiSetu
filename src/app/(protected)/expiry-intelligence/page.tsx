import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { AlertCircle } from "lucide-react";
import { ExpiryIntelligenceDashboard } from "@/components/expiry-intelligence/expiry-intelligence-dashboard";
import { getAuthenticatedExpiryIntelligenceDashboard } from "@/lib/expiry-intelligence/service";
import type { ExpiryRiskLevel } from "@/lib/expiry-intelligence/analyze";
import { SYNTHETIC_FIXTURE_V1 } from "@/lib/synthetic-fixtures/manifest-v1";

export const metadata: Metadata = {
  title: "Expiry Intelligence",
  description:
    "Authenticated, verified synthetic batch-level expiry exposure analysis.",
};

type ExpirySearchParams = Promise<{
  facilityId?: string | string[];
  medicineId?: string | string[];
  riskLevel?: string | string[];
}>;

function firstValue(value?: string | string[]): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function isExpiryRiskLevel(value: string): value is ExpiryRiskLevel {
  return ["Critical", "High", "Medium", "Low", "Unavailable"].includes(value);
}

function ExpiryLoading() {
  return (
    <div aria-label="Loading expiry intelligence" className="space-y-5">
      <div className="h-8 w-64 rounded bg-[var(--mist)]" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {Array.from({ length: 5 }, (_, index) => (
          <div
            key={index}
            className="h-28 rounded-xl border border-[var(--border)] bg-white"
          />
        ))}
      </div>
      <div className="h-64 rounded-xl border border-[var(--border)] bg-white" />
    </div>
  );
}

function ExpiryLoadError({ message }: { message: string }) {
  return (
    <section
      role="alert"
      className="rounded-xl border border-[var(--border)] bg-white p-6 sm:p-8"
    >
      <span className="mb-4 flex size-10 items-center justify-center rounded-xl bg-[var(--mist)] text-[#188494]">
        <AlertCircle aria-hidden="true" size={19} />
      </span>
      <h2 className="font-[family-name:var(--font-heading)] text-base font-bold text-[var(--navy)]">
        Expiry analysis could not be loaded
      </h2>
      <p className="mt-2 max-w-2xl whitespace-pre-line text-sm leading-6 text-[var(--muted-foreground)]">
        {message}
        {"\n"}Check Supabase connectivity, the authenticated session, and
        row-level access policies. No expiry projections were generated.
      </p>
    </section>
  );
}

export default function ExpiryIntelligencePage({
  searchParams,
}: {
  searchParams: ExpirySearchParams;
}) {
  return (
    <Suspense fallback={<ExpiryLoading />}>
      <ExpiryIntelligenceContent searchParams={searchParams} />
    </Suspense>
  );
}

async function ExpiryIntelligenceContent({
  searchParams,
}: {
  searchParams: ExpirySearchParams;
}) {
  await connection();
  const params = await searchParams;
  const riskLevel = firstValue(params.riskLevel);

  let dashboard;
  try {
    dashboard = await getAuthenticatedExpiryIntelligenceDashboard(
      SYNTHETIC_FIXTURE_V1.evaluationDate,
      "synthetic_demo",
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "The authenticated expiry query failed unexpectedly.";
    return <ExpiryLoadError message={message} />;
  }

  return (
    <ExpiryIntelligenceDashboard
      {...dashboard}
      selectedFacilityId={firstValue(params.facilityId)}
      selectedMedicineId={firstValue(params.medicineId)}
      selectedRiskLevel={
        riskLevel && isExpiryRiskLevel(riskLevel) ? riskLevel : undefined
      }
    />
  );
}
