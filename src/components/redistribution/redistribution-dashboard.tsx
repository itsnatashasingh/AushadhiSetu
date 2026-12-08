import Link from "next/link";
import {
  AlertCircle,
  ArrowRightLeft,
  Database,
  ShieldAlert,
} from "lucide-react";
import type { RedistributionDashboard } from "@/lib/redistribution/service";
import type {
  RedistributionPriority,
  RedistributionRecommendation,
} from "@/lib/redistribution/analyze";

type RedistributionDashboardProps = Pick<
  RedistributionDashboard,
  | "label"
  | "status"
  | "evaluationDate"
  | "withheldReason"
  | "fixtureVerification"
  | "facilities"
  | "medicines"
  | "assumptions"
  | "analysis"
> & {
  selectedFacilityId?: string;
  selectedMedicineId?: string;
  selectedPriority?: RedistributionPriority;
};

const priorities: RedistributionPriority[] = ["Urgent", "High"];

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

function VerificationNotice({
  dashboard,
}: {
  dashboard: RedistributionDashboardProps;
}) {
  if (dashboard.status === "verified") {
    return (
      <section
        aria-labelledby="redistribution-integrity-title"
        className="rounded-xl border border-[#d9c9ee] bg-[#faf7ff] p-5 sm:p-6"
      >
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#eee4fb] text-[#7042a1]">
            <ShieldAlert aria-hidden="true" size={18} />
          </span>
          <div>
            <p className="text-[10px] font-bold tracking-[0.12em] text-[#7042a1]">
              SIMULATED REDISTRIBUTION RECOMMENDATIONS · AS OF{" "}
              {dashboard.evaluationDate}
            </p>
            <h2
              id="redistribution-integrity-title"
              className="mt-1 font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]"
            >
              Persisted synthetic fixture verification passed
            </h2>
            <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">
              These are simulated suggestions for human review, not operational
              instructions. No transfer is created or executed.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const verification = dashboard.fixtureVerification;
  const failures = [
    ...(verification?.queryFailures.map(({ operation, message }) =>
      `${operation}: ${message}`,
    ) ?? []),
    ...(verification?.verification?.failures.map(({ message }) => message) ??
      []),
  ];

  return (
    <section
      role="alert"
      aria-labelledby="redistribution-integrity-title"
      className="rounded-xl border border-[#ead9b9] bg-[#fffaf0] p-5 sm:p-6"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#f7edd9] text-[#986317]">
          <AlertCircle aria-hidden="true" size={18} />
        </span>
        <div>
          <p className="text-[10px] font-bold tracking-[0.12em] text-[#8b5a11]">
            SIMULATED REDISTRIBUTION RECOMMENDATIONS · WITHHELD
          </p>
          <h2
            id="redistribution-integrity-title"
            className="mt-1 font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]"
          >
            No redistribution suggestions generated
          </h2>
          <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">
            {dashboard.withheldReason ??
              "The complete persisted fixture verification did not pass."}
            {verification ? ` Verification status: ${verification.status}.` : ""}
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

function RecommendationCard({
  recommendation,
}: {
  recommendation: RedistributionRecommendation;
}) {
  const priorityClass =
    recommendation.priority === "Urgent"
      ? "bg-[#fff0ef] text-[#a12a25]"
      : "bg-[#fff5e4] text-[#8b5a11]";

  return (
    <article className="overflow-hidden rounded-xl border border-[var(--border)] bg-white">
      <div className="flex flex-col gap-3 border-b border-[var(--border)] px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${priorityClass}`}
            >
              {recommendation.priority} priority
            </span>
            <span className="text-[10px] text-[var(--muted-foreground)]">
              Recipient stockout without transfer{" "}
              {recommendation.recipientProjectedStockoutDate}
            </span>
          </div>
          <h3 className="mt-2 font-[family-name:var(--font-heading)] text-base font-bold text-[var(--navy)]">
            {recommendation.medicineName}
            <span className="ml-1 text-xs font-medium text-[var(--muted-foreground)]">
              · {recommendation.unitOfMeasure}
            </span>
          </h3>
        </div>
        <p className="font-[family-name:var(--font-mono)] text-xl font-semibold text-[var(--navy)]">
          {formatQuantity(
            recommendation.suggestedQuantity,
            recommendation.unitOfMeasure,
          )}
        </p>
      </div>

      <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-4">
        <div className="rounded-lg bg-[#f7fafb] p-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.07em] text-[var(--muted-foreground)]">
            Donor → recipient
          </p>
          <p className="mt-1 text-xs font-semibold text-[var(--navy)]">
            {recommendation.donorFacilityName}
          </p>
          <p className="my-1 flex items-center gap-1 text-[10px] text-[#188494]">
            <ArrowRightLeft aria-hidden="true" size={12} />
            Proposed direction only
          </p>
          <p className="text-xs font-semibold text-[var(--navy)]">
            {recommendation.recipientFacilityName}
          </p>
        </div>

        <div className="rounded-lg bg-[#f7fafb] p-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.07em] text-[var(--muted-foreground)]">
            Donor stock
          </p>
          <p className="mt-1 text-xs text-[var(--navy)]">
            Before:{" "}
            <span className="font-[family-name:var(--font-mono)] font-semibold">
              {formatQuantity(
                recommendation.donorStockBeforeTransfer,
                recommendation.unitOfMeasure,
              )}
            </span>
          </p>
          <p className="mt-1 text-xs text-[var(--navy)]">
            After:{" "}
            <span className="font-[family-name:var(--font-mono)] font-semibold">
              {formatQuantity(
                recommendation.donorStockAfterTransfer,
                recommendation.unitOfMeasure,
              )}
            </span>
          </p>
          <p className="mt-1 text-[10px] text-[var(--muted-foreground)]">
            Retains a{" "}
            {formatQuantity(
              recommendation.donorSafetyStockRequirement,
              recommendation.unitOfMeasure,
            )}{" "}
            projected-demand reserve.
          </p>
        </div>

        <div className="rounded-lg bg-[#f7fafb] p-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.07em] text-[var(--muted-foreground)]">
            Recipient need
          </p>
          <p className="mt-1 text-xs text-[var(--navy)]">
            Stock before any suggestions:{" "}
            <span className="font-[family-name:var(--font-mono)] font-semibold">
              {formatQuantity(
                recommendation.recipientStockBeforeTransfer,
                recommendation.unitOfMeasure,
              )}
            </span>
          </p>
          <p className="mt-1 text-xs text-[var(--navy)]">
            After all suggestions:{" "}
            <span className="font-[family-name:var(--font-mono)] font-semibold">
              {formatQuantity(
                recommendation.recipientStockAfterTransfer,
                recommendation.unitOfMeasure,
              )}
            </span>
          </p>
          <p className="mt-1 text-xs text-[var(--navy)]">
            Projected deficit before suggestions:{" "}
            <span className="font-[family-name:var(--font-mono)] font-semibold">
              {formatQuantity(
                recommendation.recipientDeficitBeforeTransfer,
                recommendation.unitOfMeasure,
              )}
            </span>
          </p>
          <p className="mt-1 text-[10px] text-[var(--muted-foreground)]">
            Target:{" "}
            {formatQuantity(
              recommendation.recipientTargetCoverageQuantity,
              recommendation.unitOfMeasure,
            )}{" "}
            for the configured coverage period.
          </p>
        </div>

        <div className="rounded-lg bg-[#f7fafb] p-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.07em] text-[var(--muted-foreground)]">
            Earliest source expiry
          </p>
          <p className="mt-1 font-[family-name:var(--font-mono)] text-sm font-semibold text-[var(--navy)]">
            {recommendation.earliestExpiryDate}
          </p>
          <p className="mt-1 text-[10px] text-[var(--muted-foreground)]">
            Each source lot is checked against recipient demand through its own
            expiry date.
          </p>
        </div>
      </div>

      <div className="grid gap-4 border-t border-[var(--border)] px-4 py-4 sm:grid-cols-2 sm:px-5">
        <section>
          <h4 className="text-[10px] font-bold uppercase tracking-[0.07em] text-[var(--muted-foreground)]">
            Proposed source batches · FEFO
          </h4>
          <ul className="mt-2 space-y-1.5">
            {recommendation.sourceBatches.map((batch) => (
              <li
                key={batch.batchId}
                className="flex flex-wrap justify-between gap-x-3 text-xs text-[var(--navy)]"
              >
                <span className="font-[family-name:var(--font-mono)]">
                  {batch.batchNumber}
                </span>
                <span>
                  {formatQuantity(batch.quantity, recommendation.unitOfMeasure)}{" "}
                  · expires {batch.expiresOn}
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h4 className="text-[10px] font-bold uppercase tracking-[0.07em] text-[var(--muted-foreground)]">
            Why this may help
          </h4>
          <p className="mt-2 text-xs leading-5 text-[var(--muted-foreground)]">
            {recommendation.explanation}
          </p>
        </section>
      </div>
    </article>
  );
}

export function RedistributionDashboard({
  label,
  status,
  evaluationDate,
  withheldReason,
  fixtureVerification,
  facilities,
  medicines,
  assumptions,
  analysis,
  selectedFacilityId,
  selectedMedicineId,
  selectedPriority,
}: RedistributionDashboardProps) {
  const recommendations = analysis?.recommendations ?? [];
  const filteredRecommendations = recommendations.filter(
    (recommendation) =>
      (!selectedFacilityId ||
        recommendation.donorFacilityId === selectedFacilityId ||
        recommendation.recipientFacilityId === selectedFacilityId) &&
      (!selectedMedicineId ||
        recommendation.medicineId === selectedMedicineId) &&
      (!selectedPriority || recommendation.priority === selectedPriority),
  );

  return (
    <div className="space-y-7">
      <header>
        <p className="mb-2 text-[10px] font-bold tracking-[0.13em] text-[#7042a1]">
          {label} · EVALUATION DATE {evaluationDate}
        </p>
        <h1 className="font-[family-name:var(--font-heading)] text-[30px] font-bold tracking-[-0.04em] text-[var(--navy)]">
          Redistribution Intelligence
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--muted-foreground)]">
          Explainable, batch-aware transfer suggestions from the persisted
          synthetic fixture and verified forecasts. Suggestions require human
          review; no transfer is executed.
        </p>
      </header>

      <section
        aria-label="Redistribution summary"
        className="grid gap-3 sm:grid-cols-2"
      >
        <MetricCard
          label="Potential transfer opportunities"
          value={
            analysis?.recommendations.length.toLocaleString() ?? "—"
          }
          detail={
            status === "verified"
              ? "Only suggestions passing fixture, forecast, donor reserve, recipient need, and expiry checks."
              : "No suggestions are generated until verified synthetic evidence is available."
          }
          icon={ArrowRightLeft}
        />
        <article className="rounded-xl border border-[var(--border)] bg-white p-4 sm:p-5">
          <p className="text-[11px] font-medium text-[var(--muted-foreground)]">
            Suggested quantity by medicine and unit
          </p>
          {analysis?.suggestedQuantitiesByMedicine.length ? (
            <ul className="mt-2 space-y-1.5">
              {analysis.suggestedQuantitiesByMedicine.map((item) => (
                <li
                  key={item.medicineId}
                  className="flex justify-between gap-3 text-xs text-[var(--navy)]"
                >
                  <span>{item.medicineName}</span>
                  <span className="font-[family-name:var(--font-mono)] font-semibold">
                    {formatQuantity(item.quantity, item.unitOfMeasure)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 font-[family-name:var(--font-mono)] text-2xl font-semibold tracking-tight text-[var(--navy)]">
              {analysis ? "0" : "—"}
            </p>
          )}
          <p className="mt-2 text-[10px] leading-4 text-[var(--muted-foreground)]">
            Quantities are kept separate by medicine and unit; unlike units are
            never summed.
          </p>
        </article>
      </section>

      <VerificationNotice
        dashboard={{
          label,
          status,
          evaluationDate,
          withheldReason,
          fixtureVerification,
          facilities,
          medicines,
          assumptions,
          analysis,
        }}
      />

      <section className="rounded-xl border border-[#d8e8ec] bg-[#f5fafb] p-4 sm:p-5">
        <h2 className="font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]">
          Prototype assumptions and limitations
        </h2>
        <ul className="mt-2 list-inside list-disc space-y-1 text-xs leading-5 text-[var(--muted-foreground)]">
          <li>
            No configured facility safety-stock values exist. The demo retains
            {` ${assumptions.donorSafetyStockDays} days`} of donor forecast
            demand and targets {assumptions.recipientTargetCoverageDays} days of
            recipient cover. These are configurable prototype assumptions, not
            clinical or operational standards.
          </li>
          <li>
            Suggestions use whole inventory units. Donor reserves and recipient
            targets round up to a whole unit; transferable quantities round down
            to avoid exceeding available surplus, projected need, or expiry
            consumption capacity.
          </li>
          <li>
            Only complete verified synthetic history and the declared synthetic
            snapshot are used. No physical inventory-count evidence is inferred
            from batch receipt timestamps.
          </li>
          <li>
            The forecasting engine does not expose a numeric confidence score.
            Eligibility requires its verified evidence plus a usable forecast
            status and positive trend-adjusted demand; recipients additionally
            need a projected stockout within the configured coverage period.
          </li>
          <li>
            Transfer timing is assumed immediate. Distance, transport time,
            delivery date, handling constraints, and authorization workflows
            are not modeled.
          </li>
          <li>
            Recipient consumption is simulated using the existing
            trend-adjusted forecast; every source batch is allocated FEFO and
            capped by projected demand through its expiry.
          </li>
        </ul>
      </section>

      {status === "verified" && analysis ? (
        <>
          <section className="rounded-xl border border-[var(--border)] bg-white p-4 sm:p-5">
            <div className="mb-4">
              <h2 className="font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]">
                Filter recommendations
              </h2>
              <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">
                Facility matches either donor or recipient. Filters only change
                displayed suggestions.
              </p>
            </div>
            <form
              action="/redistribution"
              method="get"
              className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto_auto] sm:items-end"
            >
              <label className="block text-xs font-medium text-[var(--foreground)]">
                Facility
                <select
                  name="facilityId"
                  defaultValue={selectedFacilityId ?? ""}
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-[var(--border)] bg-white px-3 text-xs outline-none focus-visible:border-[var(--teal)] focus-visible:ring-2 focus-visible:ring-[var(--teal)]/20"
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
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-[var(--border)] bg-white px-3 text-xs outline-none focus-visible:border-[var(--teal)] focus-visible:ring-2 focus-visible:ring-[var(--teal)]/20"
                >
                  <option value="">All medicines</option>
                  {medicines.map((medicine) => (
                    <option key={medicine.id} value={medicine.id}>
                      {medicine.generic_name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-medium text-[var(--foreground)]">
                Priority
                <select
                  name="priority"
                  defaultValue={selectedPriority ?? ""}
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-[var(--border)] bg-white px-3 text-xs outline-none focus-visible:border-[var(--teal)] focus-visible:ring-2 focus-visible:ring-[var(--teal)]/20"
                >
                  <option value="">All priorities</option>
                  {priorities.map((priority) => (
                    <option key={priority} value={priority}>
                      {priority}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="submit"
                className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[var(--navy)] px-4 text-xs font-semibold text-white hover:bg-[#173c5c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--teal)]"
              >
                Apply filters
              </button>
              <Link
                href="/redistribution"
                className="inline-flex min-h-10 items-center justify-center rounded-lg border border-[var(--border)] px-4 text-xs font-semibold text-[var(--navy)] hover:bg-[var(--muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--teal)]"
              >
                Clear
              </Link>
            </form>
          </section>

          {filteredRecommendations.length ? (
            <section aria-label="Redistribution recommendations" className="space-y-3">
              <div>
                <h2 className="font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]">
                  Human-review suggestions
                </h2>
                <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">
                  Showing {filteredRecommendations.length} of{" "}
                  {recommendations.length} verified opportunities.
                </p>
              </div>
              {filteredRecommendations.map((recommendation) => (
                <RecommendationCard
                  key={recommendation.id}
                  recommendation={recommendation}
                />
              ))}
            </section>
          ) : (
            <section className="rounded-xl border border-dashed border-[var(--border)] bg-white p-8 text-center">
              <Database
                aria-hidden="true"
                className="mx-auto text-[var(--muted-foreground)]"
                size={22}
              />
              <h2 className="mt-3 font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]">
                {recommendations.length
                  ? "No recommendations match these filters"
                  : "No transfer opportunities meet the verified safety criteria"}
              </h2>
              <p className="mx-auto mt-1 max-w-lg text-xs leading-5 text-[var(--muted-foreground)]">
                {recommendations.length
                  ? "Clear or change the facility, medicine, or priority filter to inspect verified suggestions."
                  : "No donor–recipient pair has both a verified surplus and a projected need that can be safely covered before expiry."}
              </p>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}
