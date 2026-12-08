import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { AlertCircle, Database } from "lucide-react";
import { PredictionsDashboard } from "@/components/forecasting/predictions-dashboard";
import { getAuthenticatedStockoutForecastDashboard } from "@/lib/forecasting/service";
import { SYNTHETIC_FIXTURE_V1 } from "@/lib/synthetic-fixtures/manifest-v1";

export const metadata: Metadata = {
  title: "Predictions",
  description:
    "Historical stockout simulations from the authenticated, verified synthetic demo fixture.",
};

type PredictionsSearchParams = Promise<{
  facilityId?: string | string[];
  medicineId?: string | string[];
}>;

function firstValue(value?: string | string[]): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function PredictionsLoading() {
  return (
    <div aria-label="Loading predictions" className="space-y-5">
      <div className="h-8 w-56 rounded bg-[var(--mist)]" />
      <div className="h-24 rounded-xl border border-[var(--border)] bg-white" />
      <div className="h-64 rounded-xl border border-[var(--border)] bg-white" />
    </div>
  );
}

function PredictionsNotice({
  title,
  description,
  isError = false,
}: {
  title: string;
  description: string;
  isError?: boolean;
}) {
  const Icon = isError ? AlertCircle : Database;

  return (
    <section
      role={isError ? "alert" : undefined}
      className="rounded-xl border border-[var(--border)] bg-white p-6 sm:p-8"
    >
      <span className="mb-4 flex size-10 items-center justify-center rounded-xl bg-[var(--mist)] text-[#188494]">
        <Icon aria-hidden="true" size={19} />
      </span>
      <h2 className="font-[family-name:var(--font-heading)] text-base font-bold text-[var(--navy)]">
        {title}
      </h2>
      <p className="mt-2 max-w-2xl whitespace-pre-line text-sm leading-6 text-[var(--muted-foreground)]">
        {description}
      </p>
    </section>
  );
}

export default function PredictionsPage({
  searchParams,
}: {
  searchParams: PredictionsSearchParams;
}) {
  return (
    <Suspense fallback={<PredictionsLoading />}>
      <PredictionsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function PredictionsContent({
  searchParams,
}: {
  searchParams: PredictionsSearchParams;
}) {
  await connection();
  const params = await searchParams;

  let dashboard;
  try {
    dashboard = await getAuthenticatedStockoutForecastDashboard(
      SYNTHETIC_FIXTURE_V1.evaluationDate,
      "synthetic_demo",
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "The authenticated forecast query failed unexpectedly.";
    return (
      <PredictionsNotice
        title="Predictions data could not be loaded"
        description={`${message}\nCheck Supabase connectivity, the authenticated session, and row-level access policies. No forecasts were generated.`}
        isError
      />
    );
  }

  return (
    <PredictionsDashboard
      {...dashboard}
      selectedFacilityId={firstValue(params.facilityId)}
      selectedMedicineId={firstValue(params.medicineId)}
    />
  );
}
