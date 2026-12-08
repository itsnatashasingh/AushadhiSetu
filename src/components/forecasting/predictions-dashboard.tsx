import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Boxes,
  CalendarDays,
  CircleHelp,
  ClipboardList,
  Database,
  ShieldAlert,
} from "lucide-react";
import type {
  AuthenticatedFacilityMedicineForecast,
  AuthenticatedStockoutForecastDashboard,
} from "@/lib/forecasting/service";

type PredictionsDashboardProps = Pick<
  AuthenticatedStockoutForecastDashboard,
  | "mode"
  | "label"
  | "evaluationDate"
  | "fixtureVerification"
  | "facilities"
  | "medicines"
  | "results"
> & {
  selectedFacilityId?: string;
  selectedMedicineId?: string;
};

function formatQuantity(quantity: number, unit: string): string {
  return `${quantity.toLocaleString(undefined, {
    maximumFractionDigits: 3,
  })} ${unit}`;
}

function MetricCard({
  label,
  value,
  detail,
  icon: Icon,
}: {
  label: string;
  value: string;
  detail: string;
  icon: typeof Database;
}) {
  return (
    <article className="rounded-xl border border-[var(--border)] bg-white p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium text-[var(--muted-foreground)]">
            {label}
          </p>
          <p className="mt-2 font-[family-name:var(--font-mono)] text-2xl font-semibold tracking-tight text-[var(--navy)]">
            {value}
          </p>
        </div>
        <span className="flex size-9 items-center justify-center rounded-lg bg-[var(--mist)] text-[#188494]">
          <Icon aria-hidden="true" size={17} />
        </span>
      </div>
      <p className="mt-2 text-[10px] leading-4 text-[var(--muted-foreground)]">
        {detail}
      </p>
    </article>
  );
}

function DataQualityNotice({
  mode,
  evaluationDate,
  fixtureVerification,
}: Pick<
  AuthenticatedStockoutForecastDashboard,
  "mode" | "evaluationDate" | "fixtureVerification"
>) {
  if (mode === "synthetic_demo") {
    if (
      fixtureVerification?.status === "verified" &&
      fixtureVerification.readsComplete &&
      fixtureVerification.verification?.status === "verified"
    ) {
      return (
        <section
          aria-labelledby="data-readiness-title"
          className="rounded-xl border border-[#d9c9ee] bg-[#faf7ff] p-5 sm:p-6"
        >
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#eee4fb] text-[#7042a1]">
              <ShieldAlert aria-hidden="true" size={18} />
            </span>
            <div>
              <p className="text-[10px] font-bold tracking-[0.12em] text-[#7042a1]">
                SIMULATED DEMO FORECASTS · HISTORICAL AS OF {evaluationDate}
              </p>
              <h2
                id="data-readiness-title"
                className="mt-1 font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]"
              >
                Persisted synthetic fixture verification passed
              </h2>
              <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">
                All expected fixture records were checked against v1 before
                forecasting. These results are simulated and are not current
                real-world predictions or clinically validated guidance.
              </p>
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-[#e7dcf3] bg-white/80 p-3">
              <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#7042a1]">
                Inventory freshness
              </p>
              <p className="mt-1 text-xs font-semibold text-[var(--navy)]">
                Synthetic snapshot · {fixtureVerification.expectedCounts.inventoryBatches} batches
              </p>
              <p className="mt-1 text-[10px] leading-4 text-[var(--muted-foreground)]">
                Snapshot reference date: {evaluationDate}; not a physical stock count.
              </p>
            </div>
            <div className="rounded-lg border border-[#e7dcf3] bg-white/80 p-3">
              <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#7042a1]">
                Consumption history
              </p>
              <p className="mt-1 text-xs font-semibold text-[var(--navy)]">
                Verified · {fixtureVerification.dateCoverage.expectedStart} to{" "}
                {fixtureVerification.dateCoverage.expectedEnd}
              </p>
              <p className="mt-1 text-[10px] leading-4 text-[var(--muted-foreground)]">
                Forecast window: November 8–December 5, 2026.
              </p>
            </div>
          </div>
        </section>
      );
    }

    const failures = [
      ...(fixtureVerification?.queryFailures.map(
        ({ operation, message }) => `${operation}: ${message}`,
      ) ?? []),
      ...(fixtureVerification?.verification?.failures.map(
        ({ message }) => message,
      ) ?? []),
    ];
    const inaccessibleFacilities =
      fixtureVerification?.access.inaccessibleOrUnavailableFacilityIds ?? [];

    return (
      <section
        role="alert"
        aria-labelledby="data-readiness-title"
        className="rounded-xl border border-[#ead9b9] bg-[#fffaf0] p-5 sm:p-6"
      >
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#f7edd9] text-[#986317]">
            <ShieldAlert aria-hidden="true" size={18} />
          </span>
          <div>
            <p className="text-[10px] font-bold tracking-[0.12em] text-[#8b5a11]">
              SIMULATED DEMO FORECASTS · NOT GENERATED
            </p>
            <h2
              id="data-readiness-title"
              className="mt-1 font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]"
            >
              Fixture verification is incomplete
            </h2>
            <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">
              No forecast or risk classification was generated. Inaccessible
              records and query failures are not treated as missing fixture data.
            </p>
            <p className="mt-2 text-[10px] font-semibold text-[#8b5a11]">
              Verification status: {fixtureVerification?.status ?? "unavailable"}
              {inaccessibleFacilities.length
                ? ` · ${inaccessibleFacilities.length} expected facilities are inaccessible`
                : ""}
            </p>
            {failures.length ? (
              <ul className="mt-2 list-inside list-disc space-y-1 text-[10px] leading-4 text-[var(--muted-foreground)]">
                {failures.slice(0, 4).map((failure) => (
                  <li key={failure}>{failure}</li>
                ))}
                {failures.length > 4 ? (
                  <li>{failures.length - 4} additional verification failures</li>
                ) : null}
              </ul>
            ) : null}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="data-readiness-title"
      className="rounded-xl border border-[#ead9b9] bg-[#fffaf0] p-5 sm:p-6"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#f7edd9] text-[#986317]">
          <ShieldAlert aria-hidden="true" size={18} />
        </span>
        <div>
          <h2
            id="data-readiness-title"
            className="font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]"
          >
            Forecasts are withheld until input evidence is available
          </h2>
          <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">
            The database does not establish that every day in the consumption
            window is complete, and it has no verified physical inventory count
            timestamp. Batch receipt time is not a stock-count time. No daily
            demand rate, stockout date, or risk category is presented.
          </p>
        </div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-[#efdfc3] bg-white/80 p-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#8b5a11]">
            Inventory freshness
          </p>
          <p className="mt-1 text-xs font-semibold text-[var(--navy)]">
            Unknown — no physical count timestamp
          </p>
        </div>
        <div className="rounded-lg border border-[#efdfc3] bg-white/80 p-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#8b5a11]">
            Consumption history
          </p>
          <p className="mt-1 text-xs font-semibold text-[var(--navy)]">
            Unverified — daily completeness is not established
          </p>
        </div>
      </div>
    </section>
  );
}

function ContextPanel({
  result,
}: {
  result: AuthenticatedFacilityMedicineForecast;
}) {
  const { inventoryContext, consumptionContext, medicine } = result;

  return (
    <section
      aria-labelledby="observed-context-title"
      className="space-y-5 rounded-xl border border-[var(--border)] bg-white p-5 sm:p-6"
    >
      <div>
        <p className="mb-1 text-[10px] font-bold tracking-[0.12em] text-[#167985]">
          {result.mode === "synthetic_demo"
            ? "VERIFIED PERSISTED FIXTURE VALUES"
            : "OBSERVED DATABASE VALUES"}
        </p>
        <h2
          id="observed-context-title"
          className="font-[family-name:var(--font-heading)] text-base font-bold text-[var(--navy)]"
        >
          Inventory and consumption context
        </h2>
        <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">
          {result.facility.name} · {medicine.generic_name}
          {medicine.strength ? ` · ${medicine.strength}` : ""}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg bg-[#f7fafb] p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--muted-foreground)]">
            Reported quantity_on_hand total
          </p>
          <p className="mt-2 font-[family-name:var(--font-mono)] text-lg font-semibold text-[var(--navy)]">
            {formatQuantity(
              inventoryContext.reportedQuantityOnHandTotal,
              medicine.unit_of_measure,
            )}
          </p>
          <p className="mt-1 text-[10px] leading-4 text-[var(--muted-foreground)]">
            Sum of {inventoryContext.batches.length} persisted batch rows;{" "}
            {result.mode === "synthetic_demo"
              ? "verified as synthetic fixture data, not a physical count."
              : "not freshness-verified or a forecast usable-stock value."}
          </p>
        </div>
        <div className="rounded-lg bg-[#f7fafb] p-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--muted-foreground)]">
            Recorded consumption in window
          </p>
          <p className="mt-2 font-[family-name:var(--font-mono)] text-lg font-semibold text-[var(--navy)]">
            {formatQuantity(
              consumptionContext.recordedQuantityTotal,
              medicine.unit_of_measure,
            )}
          </p>
          <p className="mt-1 text-[10px] leading-4 text-[var(--muted-foreground)]">
            Sum of {consumptionContext.records.length} returned records from{" "}
            {consumptionContext.windowStartDate} to{" "}
            {consumptionContext.windowEndDate}; this is not an average daily
            demand.
          </p>
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center gap-2">
          <Boxes aria-hidden="true" size={15} className="text-[#167985]" />
          <h3 className="text-xs font-bold text-[var(--navy)]">
            Inventory batches ({inventoryContext.batches.length})
          </h3>
        </div>
        {inventoryContext.batches.length ? (
          <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead className="bg-[#f7fafb] text-[10px] uppercase tracking-[0.07em] text-[var(--muted-foreground)]">
                <tr>
                  <th scope="col" className="px-3 py-2.5">Batch</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Reported qty</th>
                  <th scope="col" className="px-3 py-2.5">Expiry</th>
                  <th scope="col" className="px-3 py-2.5">Received at</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {inventoryContext.batches.map((batch) => (
                  <tr key={batch.id}>
                    <td className="px-3 py-2.5 font-medium text-[var(--foreground)]">
                      {batch.batch_number}
                    </td>
                    <td className="px-3 py-2.5 text-right font-[family-name:var(--font-mono)]">
                      {formatQuantity(batch.quantity_on_hand, medicine.unit_of_measure)}
                    </td>
                    <td className="px-3 py-2.5">{batch.expires_on}</td>
                    <td className="px-3 py-2.5 font-[family-name:var(--font-mono)] text-[10px]">
                      {batch.received_at}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-[var(--border)] px-4 py-5 text-xs text-[var(--muted-foreground)]">
            No inventory batch rows were returned for this combination.
          </p>
        )}
        <p className="mt-2 text-[10px] leading-4 text-[var(--muted-foreground)]">
          received_at is a batch receipt timestamp only; it is not evidence of
          when the physical stock quantity was last counted.
        </p>
      </div>

      <div>
        <div className="mb-2 flex items-center gap-2">
          <CalendarDays aria-hidden="true" size={15} className="text-[#167985]" />
          <h3 className="text-xs font-bold text-[var(--navy)]">
            Recorded consumption ({consumptionContext.records.length})
          </h3>
        </div>
        {consumptionContext.records.length ? (
          <div className="max-h-72 overflow-auto rounded-lg border border-[var(--border)]">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#f7fafb] text-[10px] uppercase tracking-[0.07em] text-[var(--muted-foreground)]">
                <tr>
                  <th scope="col" className="px-3 py-2.5">Recorded on</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Quantity</th>
                  <th scope="col" className="px-3 py-2.5">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {consumptionContext.records.map((record) => (
                  <tr key={record.id}>
                    <td className="px-3 py-2.5">{record.recorded_on}</td>
                    <td className="px-3 py-2.5 text-right font-[family-name:var(--font-mono)]">
                      {formatQuantity(record.quantity, medicine.unit_of_measure)}
                    </td>
                    <td className="px-3 py-2.5 capitalize">{record.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-[var(--border)] px-4 py-5 text-xs text-[var(--muted-foreground)]">
            No consumption rows were returned in this window. Missing dates are
            unknown and are not treated as zero consumption.
          </p>
        )}
      </div>
    </section>
  );
}

export function PredictionsDashboard({
  mode,
  label,
  evaluationDate,
  fixtureVerification,
  facilities,
  medicines,
  results,
  selectedFacilityId,
  selectedMedicineId,
}: PredictionsDashboardProps) {
  const filteredResults = results.filter(
    ({ facility, medicine }) =>
      (!selectedFacilityId || facility.id === selectedFacilityId) &&
      (!selectedMedicineId || medicine.id === selectedMedicineId),
  );
  const selectedResult = filteredResults.find(
    ({ facility, medicine }) =>
      facility.id === selectedFacilityId && medicine.id === selectedMedicineId,
  );
  const availableCount = results.filter(
    ({ forecast }) => forecast.status === "available",
  ).length;
  const withheldCount = results.length - availableCount;
  const retrievedCounts = fixtureVerification?.retrievedCounts;
  const countValue = (actual: number | null | undefined, fallback: number) =>
    actual === null || actual === undefined
      ? mode === "synthetic_demo" && fixtureVerification?.status !== "verified"
        ? "—"
        : fallback.toLocaleString()
      : actual.toLocaleString();

  return (
    <div className="space-y-7">
      <header>
        <p className="mb-2 text-[10px] font-bold tracking-[0.13em] text-[#7042a1]">
          {label} · EVALUATION DATE {evaluationDate}
        </p>
        <h1 className="font-[family-name:var(--font-heading)] text-[30px] font-bold tracking-[-0.04em] text-[var(--navy)]">
          Predictions
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--muted-foreground)]">
          {mode === "synthetic_demo"
            ? "Historical simulation based only on the authenticated, persisted synthetic fixture. These results are not current real-world predictions."
            : "Review membership-scoped inventory and recorded consumption context. Forecast outputs remain gated on verified input completeness and inventory freshness."}
        </p>
      </header>

      <section
        aria-label="Prediction summary"
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        <MetricCard
          label="Active facilities"
          value={countValue(retrievedCounts?.facilities, facilities.length)}
          detail={
            mode === "synthetic_demo"
              ? "Persisted fixture facilities retrieved under RLS"
              : "Visible through the authenticated facility query"
          }
          icon={Database}
        />
        <MetricCard
          label="Medicines"
          value={countValue(retrievedCounts?.medicines, medicines.length)}
          detail="Distinct medicines retrieved for this result set"
          icon={ClipboardList}
        />
        <MetricCard
          label="Facility–medicine pairs"
          value={countValue(retrievedCounts?.combinations, results.length)}
          detail={
            mode === "synthetic_demo" && fixtureVerification?.status !== "verified"
              ? "Verified pair count unavailable"
              : "Independent combinations evaluated"
          }
          icon={Boxes}
        />
        <MetricCard
          label="Forecast availability"
          value={
            mode === "synthetic_demo" && fixtureVerification?.status !== "verified"
              ? "Not generated"
              : `${availableCount} available · ${withheldCount} withheld`
          }
          detail={
            mode === "synthetic_demo"
              ? "Only a fully verified fixture can enable simulation"
              : "Unavailable outputs receive no risk category"
          }
          icon={CircleHelp}
        />
      </section>

      <DataQualityNotice
        mode={mode}
        evaluationDate={evaluationDate}
        fixtureVerification={fixtureVerification}
      />

      {!results.length ? (
        <section className="rounded-xl border border-dashed border-[var(--border)] bg-white p-8 text-center">
          <Database
            aria-hidden="true"
            className="mx-auto text-[var(--muted-foreground)]"
            size={22}
          />
          <h2 className="mt-3 font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]">
            {mode === "synthetic_demo" &&
            fixtureVerification?.status !== "verified"
              ? "Synthetic forecasts are withheld"
              : "No facility–medicine combinations are available"}
          </h2>
          <p className="mx-auto mt-1 max-w-lg text-xs leading-5 text-[var(--muted-foreground)]">
            {mode === "synthetic_demo" &&
            fixtureVerification?.status !== "verified"
              ? "The persisted fixture must pass complete authenticated verification before any forecast results are returned."
              : "No active facilities or medicines were returned for this authenticated account. Confirm that facility memberships and catalog access are configured."}
          </p>
        </section>
      ) : (
        <>
          <section className="rounded-xl border border-[var(--border)] bg-white p-4 sm:p-5">
            <div className="mb-4">
              <h2 className="font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]">
                Filter facility and medicine
              </h2>
              <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">
                Filters change the displayed records only; access remains
                enforced by authenticated queries and RLS.
              </p>
            </div>
            <form
              action="/predictions"
              method="get"
              className="grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end"
            >
              <label className="block text-xs font-medium text-[var(--foreground)]">
                Facility
                <select
                  name="facilityId"
                  defaultValue={selectedFacilityId ?? ""}
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-[var(--border)] bg-white px-3 text-xs outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal)]"
                >
                  <option value="">All facilities</option>
                  {facilities.map((facility) => (
                    <option key={facility.id} value={facility.id}>
                      {facility.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-medium text-[var(--foreground)]">
                Medicine
                <select
                  name="medicineId"
                  defaultValue={selectedMedicineId ?? ""}
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-[var(--border)] bg-white px-3 text-xs outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal)]"
                >
                  <option value="">All medicines</option>
                  {medicines.map((medicine) => (
                    <option key={medicine.id} value={medicine.id}>
                      {medicine.generic_name}
                      {medicine.strength ? ` · ${medicine.strength}` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="submit"
                className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[var(--navy)] px-4 text-xs font-semibold text-white hover:bg-[#1b3d58] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--teal)]"
              >
                Apply filters
              </button>
              <Link
                href="/predictions"
                className="inline-flex min-h-10 items-center justify-center rounded-lg border border-[var(--border)] px-4 text-xs font-semibold text-[var(--navy)] hover:bg-[var(--muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--teal)]"
              >
                Clear
              </Link>
            </form>
          </section>

          <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-white">
            <div className="flex flex-col gap-2 border-b border-[var(--border)] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div>
                <h2 className="font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]">
                  Facility–medicine results
                </h2>
                <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">
                  {filteredResults.length} of {results.length} combinations
                </p>
              </div>
              <span
                className={`inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-semibold ${
                  availableCount
                    ? "bg-[#f3edfb] text-[#7042a1]"
                    : "bg-[#fff5e4] text-[#8b5a11]"
                }`}
              >
                {availableCount ? (
                  <CircleHelp aria-hidden="true" size={12} />
                ) : (
                  <AlertTriangle aria-hidden="true" size={12} />
                )}
                {availableCount
                  ? `${availableCount} ${mode === "synthetic_demo" ? "simulated" : "real-world"} forecast${availableCount === 1 ? "" : "s"} available`
                  : "Forecasts withheld"}
              </span>
            </div>
            {filteredResults.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead className="bg-[#f7fafb] text-[10px] font-semibold uppercase tracking-[0.07em] text-[var(--muted-foreground)]">
                    <tr>
                      <th scope="col" className="px-4 py-3 sm:px-5">Facility</th>
                      <th scope="col" className="px-4 py-3">Medicine</th>
                      <th scope="col" className="px-4 py-3">Freshness</th>
                      <th scope="col" className="px-4 py-3">History</th>
                      <th scope="col" className="px-4 py-3">Forecast</th>
                      <th scope="col" className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {filteredResults.map((item) => {
                      const href = `/predictions?facilityId=${encodeURIComponent(item.facility.id)}&medicineId=${encodeURIComponent(item.medicine.id)}`;
                      const isSelected =
                        item.facility.id === selectedFacilityId &&
                        item.medicine.id === selectedMedicineId;

                      return (
                        <tr
                          key={`${item.facility.id}:${item.medicine.id}`}
                          className={isSelected ? "bg-[#f1fafb]" : "hover:bg-[#f9fbfc]"}
                        >
                          <td className="px-4 py-3.5 font-medium text-[var(--foreground)] sm:px-5">
                            {item.facility.name}
                          </td>
                          <td className="px-4 py-3.5">
                            <span className="font-medium text-[var(--foreground)]">
                              {item.medicine.generic_name}
                            </span>
                            <span className="mt-0.5 block text-[10px] text-[var(--muted-foreground)]">
                              {[item.medicine.strength, item.medicine.dosage_form]
                                .filter(Boolean)
                                .join(" · ")}{" "}
                              · {item.medicine.unit_of_measure}
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <span className={`rounded-full px-2 py-1 text-[10px] font-medium ${
                              item.dataAvailability.inventoryFreshness === "unknown"
                                ? "bg-[#fff5e4] text-[#8b5a11]"
                                : "bg-[#f3edfb] text-[#7042a1]"
                            }`}>
                              {item.dataAvailability.inventoryFreshness === "unknown"
                                ? "Unknown"
                                : "Synthetic snapshot"}
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <span className={`rounded-full px-2 py-1 text-[10px] font-medium ${
                              item.dataAvailability.historyCompleteness === "unverified"
                                ? "bg-[#fff5e4] text-[#8b5a11]"
                                : "bg-[#f3edfb] text-[#7042a1]"
                            }`}>
                              {item.dataAvailability.historyCompleteness === "unverified"
                                ? "Unverified"
                                : "Verified"}
                            </span>
                          </td>
                          <td className={`px-4 py-3.5 font-medium ${
                            item.forecast.status === "available"
                              ? "text-[#7042a1]"
                              : "text-[#8b5a11]"
                          }`}>
                            {item.forecast.status === "available"
                              ? item.forecast.riskCategory ?? "Available"
                              : item.forecast.status.replaceAll("_", " ")}
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <Link
                              href={href}
                              aria-label={`Inspect ${item.medicine.generic_name} at ${item.facility.name}`}
                              className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 font-semibold text-[#167985] hover:bg-[var(--mist)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--teal)]"
                            >
                              Inspect
                              <ArrowUpRight aria-hidden="true" size={13} />
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="px-5 py-8 text-center text-xs text-[var(--muted-foreground)]">
                No combinations match these filters.
              </p>
            )}
          </section>

          {selectedResult ? (
            <div className="space-y-4">
              {selectedResult.forecast.status === "available" ? (
                <section
                  aria-labelledby="forecast-state-title"
                  className="space-y-4 rounded-xl border border-[#d9c9ee] bg-[#faf7ff] p-5 sm:p-6"
                >
                  <div>
                    <p className="text-[10px] font-bold tracking-[0.12em] text-[#7042a1]">
                      SIMULATED DEMO FORECAST · HISTORICAL AS OF {evaluationDate}
                    </p>
                    <h2
                      id="forecast-state-title"
                      className="mt-1 font-[family-name:var(--font-heading)] text-base font-bold text-[var(--navy)]"
                    >
                      Forecast estimate
                    </h2>
                    <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">
                      {selectedResult.forecast.explanation}
                    </p>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                    <MetricCard
                      label="Estimated average daily consumption"
                      value={
                        selectedResult.forecast.averageDailyConsumption === null
                          ? "Unavailable"
                          : formatQuantity(
                              selectedResult.forecast.averageDailyConsumption,
                              selectedResult.medicine.unit_of_measure,
                            )
                      }
                      detail="Calculated from the verified 28-day synthetic history window"
                      icon={CalendarDays}
                    />
                    <MetricCard
                      label="Available usable stock"
                      value={formatQuantity(
                        selectedResult.forecast.usableStock,
                        selectedResult.medicine.unit_of_measure,
                      )}
                      detail="Calculated from unexpired batches at the synthetic as-of date"
                      icon={Boxes}
                    />
                    <MetricCard
                      label="Estimated days remaining"
                      value={
                        selectedResult.forecast.daysUntilStockout === null
                          ? "Unavailable"
                          : selectedResult.forecast.daysUntilStockout.toFixed(1)
                      }
                      detail="Trend-adjusted estimate; not a guarantee"
                      icon={CalendarDays}
                    />
                    <MetricCard
                      label="Projected stockout date"
                      value={selectedResult.forecast.projectedStockoutDate ?? "Unavailable"}
                      detail="Historical model projection from December 5, 2026"
                      icon={CalendarDays}
                    />
                    <MetricCard
                      label="Risk classification"
                      value={selectedResult.forecast.riskCategory ?? "Unavailable"}
                      detail="Existing engine thresholds; simulation only"
                      icon={AlertTriangle}
                    />
                  </div>
                  <div className="rounded-lg border border-[#e7dcf3] bg-white/80 p-4">
                    <h3 className="text-xs font-bold text-[var(--navy)]">
                      Batch expiry and FEFO assumptions
                    </h3>
                    <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">
                      The engine simulates consumption in first-expiry-first-out
                      order. Batch expiry dates shown below inform the projected
                      stockout calculation; the inventory snapshot is synthetic,
                      not a physical count.
                    </p>
                    <ul className="mt-2 space-y-1 text-[10px] leading-4 text-[var(--muted-foreground)]">
                      {selectedResult.forecast.limitations.map((limitation) => (
                        <li key={limitation}>• {limitation}</li>
                      ))}
                    </ul>
                  </div>
                </section>
              ) : (
                <section
                  aria-labelledby="forecast-state-title"
                  className="rounded-xl border border-[#ead9b9] bg-[#fffaf0] p-5"
                >
                  <div className="flex items-start gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#f7edd9] text-[#986317]">
                      <AlertTriangle aria-hidden="true" size={17} />
                    </span>
                    <div>
                      <h2
                        id="forecast-state-title"
                        className="font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]"
                      >
                        Forecast unavailable — {selectedResult.forecast.status.replaceAll("_", " ")}
                      </h2>
                      <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">
                        {selectedResult.forecast.explanation}
                      </p>
                      <p className="mt-2 text-[11px] font-semibold text-[#8b5a11]">
                        No daily demand rate, projected stockout date, or risk
                        classification is presented for this result.
                      </p>
                    </div>
                  </div>
                </section>
              )}
              <ContextPanel result={selectedResult} />
            </div>
          ) : null}
        </>
      )}

      <p className="flex items-start gap-2 text-[10px] leading-5 text-[var(--muted-foreground)]">
        <ClipboardList
          aria-hidden="true"
          size={13}
          className="mt-0.5 shrink-0"
        />
        Persisted fixture values are shown separately from calculated forecast
        fields. SIMULATED DEMO FORECASTS are historical as of {evaluationDate},
        not current operational predictions; this hackathon prototype is not
        clinically validated.
      </p>
    </div>
  );
}
