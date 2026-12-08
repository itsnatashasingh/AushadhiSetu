import Link from "next/link";
import {
  AlertCircle,
  Database,
  ShoppingCart,
  Truck,
} from "lucide-react";
import type {
  ProcurementDashboard,
} from "@/lib/procurement/service";
import type {
  ProcurementPriority,
  ProcurementRecommendation,
} from "@/lib/procurement/analyze";

type ProcurementDashboardProps = Pick<
  ProcurementDashboard,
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
  selectedPriority?: ProcurementPriority;
};

const priorities: ProcurementPriority[] = ["Urgent", "High", "Medium"];

function formatQuantity(quantity: number, unit: string): string {
  return `${quantity.toLocaleString(undefined, {
    maximumFractionDigits: 3,
  })} ${unit}`;
}

function PriorityBadge({ priority }: { priority: ProcurementPriority }) {
  const styles =
    priority === "Urgent"
      ? "bg-[#fff0ee] text-[#a73b31]"
      : priority === "High"
        ? "bg-[#fff6e8] text-[#946118]"
        : "bg-[#eaf3f8] text-[#315b76]";
  return (
    <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${styles}`}>
      {priority}
    </span>
  );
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

function RecommendationCard({
  recommendation,
}: {
  recommendation: ProcurementRecommendation;
}) {
  return (
    <article className="overflow-hidden rounded-xl border border-[var(--border)] bg-white">
      <div className="flex flex-col gap-3 border-b border-[var(--border)] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="min-w-0">
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <PriorityBadge priority={recommendation.priority} />
            <span className="text-[10px] text-[var(--muted-foreground)]">
              SIMULATED · NO ORDER CREATED
            </span>
          </div>
          <h3 className="font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]">
            {recommendation.facilityName} · {recommendation.medicineName}
          </h3>
          <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
            {recommendation.unitOfMeasure}
          </p>
        </div>
        <div className="shrink-0 rounded-lg bg-[#f7fafb] px-4 py-2 text-right">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
            Suggested order quantity
          </p>
          <p className="font-[family-name:var(--font-mono)] text-lg font-bold text-[var(--navy)]">
            {formatQuantity(
              recommendation.suggestedQuantity,
              recommendation.unitOfMeasure,
            )}
          </p>
        </div>
      </div>

      <div className="grid gap-3 px-4 py-4 sm:grid-cols-3 sm:px-5">
        <div className="rounded-lg bg-[#f7fafb] p-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.07em] text-[var(--muted-foreground)]">
            Usable stock and target
          </p>
          <p className="mt-1 text-xs text-[var(--navy)]">
            Usable, unexpired:{" "}
            <span className="font-[family-name:var(--font-mono)] font-semibold">
              {formatQuantity(
                recommendation.usableStock,
                recommendation.unitOfMeasure,
              )}
            </span>
          </p>
          <p className="mt-1 text-xs text-[var(--navy)]">
            Target gap before redistribution (FEFO adjusted):{" "}
            <span className="font-[family-name:var(--font-mono)] font-semibold">
              {formatQuantity(
                recommendation.projectedShortageQuantity,
                recommendation.unitOfMeasure,
              )}
            </span>
          </p>
          <p className="mt-1 text-xs text-[var(--navy)]">
            Expected expiry exposure:{" "}
            <span className="font-[family-name:var(--font-mono)] font-semibold">
              {formatQuantity(
                recommendation.expiryQuantityAtRiskWithinTarget,
                recommendation.unitOfMeasure,
              )}
            </span>
          </p>
          <p className="mt-1 text-xs text-[var(--navy)]">
            {`Target (${recommendation.targetCoverageQuantity.toLocaleString()} ${recommendation.unitOfMeasure})`}
          </p>
        </div>

        <div className="rounded-lg bg-[#f7fafb] p-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.07em] text-[var(--muted-foreground)]">
            Redistribution considered
          </p>
          <p className="mt-1 text-xs text-[var(--navy)]">
            Suggested inbound:{" "}
            <span className="font-[family-name:var(--font-mono)] font-semibold">
              {formatQuantity(
                recommendation.redistributionInboundQuantity,
                recommendation.unitOfMeasure,
              )}
            </span>
          </p>
          <p className="mt-1 text-xs text-[var(--navy)]">
            Suggested outbound:{" "}
            <span className="font-[family-name:var(--font-mono)] font-semibold">
              {formatQuantity(
                recommendation.redistributionOutboundQuantity,
                recommendation.unitOfMeasure,
              )}
            </span>
          </p>
          <p className="mt-1 text-xs text-[var(--navy)]">
            Residual need:{" "}
            <span className="font-[family-name:var(--font-mono)] font-semibold">
              {formatQuantity(
                recommendation.residualNeedAfterRedistribution,
                recommendation.unitOfMeasure,
              )}
            </span>
          </p>
        </div>

        <div className="rounded-lg bg-[#f7fafb] p-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.07em] text-[var(--muted-foreground)]">
            Linked supplier options
          </p>
          {recommendation.supplierOptions.length ? (
            <ul className="mt-1 space-y-1">
              {recommendation.supplierOptions.map((supplier) => (
                <li
                  key={supplier.supplierId}
                  className="text-xs font-semibold text-[var(--navy)]"
                >
                  {supplier.supplierName}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-xs leading-5 text-[#946118]">
              {recommendation.inactiveSupplierCount
                ? `No active supplier is linked. ${recommendation.inactiveSupplierCount} inactive relationship${recommendation.inactiveSupplierCount === 1 ? " is" : "s are"} excluded.`
                : "Supplier matching is unavailable: no linked supplier is visible for this facility and medicine."}
            </p>
          )}
          <p className="mt-2 text-[10px] leading-4 text-[var(--muted-foreground)]">
            Links do not confirm stock availability. Lead times, prices, and
            delivery dates are not modeled here.
          </p>
        </div>
      </div>

      <div className="grid gap-4 border-t border-[var(--border)] px-4 py-4 sm:grid-cols-2 sm:px-5">
        <section>
          <h4 className="text-[10px] font-bold uppercase tracking-[0.07em] text-[var(--muted-foreground)]">
            Why procurement remains
          </h4>
          <p className="mt-2 text-xs leading-5 text-[var(--muted-foreground)]">
            {recommendation.explanation}
          </p>
        </section>
        <section>
          <h4 className="text-[10px] font-bold uppercase tracking-[0.07em] text-[var(--muted-foreground)]">
            Transfer assessment
          </h4>
          <p className="mt-2 text-xs leading-5 text-[var(--muted-foreground)]">
            {recommendation.redistributionExplanation}
          </p>
          {recommendation.redistributionConsidered.length ? (
            <ul className="mt-2 space-y-1">
              {recommendation.redistributionConsidered.map((transfer, index) => (
                <li
                  key={`${transfer.direction}:${transfer.facilityName}:${index}`}
                  className="text-[11px] text-[var(--navy)]"
                >
                  {transfer.direction === "inbound"
                    ? `Suggested from ${transfer.facilityName}: `
                    : `Suggested to ${transfer.facilityName}: `}
                  {formatQuantity(transfer.quantity, recommendation.unitOfMeasure)}
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      </div>
    </article>
  );
}

export function ProcurementDashboard({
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
}: ProcurementDashboardProps) {
  const recommendations = analysis?.recommendations ?? [];
  const filteredRecommendations = recommendations.filter(
    (recommendation) =>
      (!selectedFacilityId ||
        recommendation.facilityId === selectedFacilityId) &&
      (!selectedMedicineId ||
        recommendation.medicineId === selectedMedicineId) &&
      (!selectedPriority || recommendation.priority === selectedPriority),
  );
  const noSupplierMatchCount = recommendations.filter(
    ({ supplierMatchingStatus }) => supplierMatchingStatus === "no_active_match",
  ).length;

  return (
    <div className="space-y-7">
      <header>
        <p className="mb-2 text-[10px] font-bold tracking-[0.13em] text-[#7042a1]">
          {label} · EVALUATION DATE {evaluationDate}
        </p>
        <h1 className="font-[family-name:var(--font-heading)] text-[30px] font-bold tracking-[-0.04em] text-[var(--navy)]">
          Procurement Intelligence
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--muted-foreground)]">
          Human-review purchase suggestions after verified inventory, forecast,
          expiry, and eligible redistribution evidence. Nothing is ordered or
          submitted.
        </p>
      </header>

      <section
        aria-label="Procurement summary"
        className="grid gap-3 sm:grid-cols-2"
      >
        <MetricCard
          label="Procurement needs"
          value={
            status === "verified"
              ? recommendations.length.toLocaleString()
              : "—"
          }
          detail={
            status === "verified"
              ? "Residual whole-unit gaps after proposed redistribution."
              : "Needs are withheld until the persisted fixture and evidence are verified."
          }
          icon={ShoppingCart}
        />
        <article className="rounded-xl border border-[var(--border)] bg-white p-4 sm:p-5">
          <p className="text-[11px] font-medium text-[var(--muted-foreground)]">
            Suggested quantities by medicine and unit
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
            Unlike medicines and units are never totalled together.
          </p>
        </article>
      </section>

      {status === "verified" ? (
        <section
          aria-labelledby="procurement-integrity-title"
          className="rounded-xl border border-[#d9c9ee] bg-[#faf7ff] p-5 sm:p-6"
        >
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#eee4fb] text-[#7042a1]">
              <Truck aria-hidden="true" size={18} />
            </span>
            <div>
              <p className="text-[10px] font-bold tracking-[0.12em] text-[#7042a1]">
                SIMULATED PROCUREMENT RECOMMENDATIONS · AS OF {evaluationDate}
              </p>
              <h2
                id="procurement-integrity-title"
                className="mt-1 font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]"
              >
                Persisted synthetic fixture verification passed
              </h2>
              <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">
                Suggestions are not purchase orders. No purchase, supplier
                commitment, or database write is created.
              </p>
              {analysis && analysis.withheldCombinationCount > 0 ? (
                <p className="mt-2 text-xs text-[#946118]">
                  Forecast evidence was unavailable for{" "}
                  {analysis.withheldCombinationCount} facility–medicine
                  combination(s); those combinations were withheld.
                </p>
              ) : null}
              {fixtureVerification ? (
                <p className="mt-2 text-[10px] text-[var(--muted-foreground)]">
                  Verified counts: {fixtureVerification.retrievedCounts.facilities}{" "}
                  facilities · {fixtureVerification.retrievedCounts.medicines}{" "}
                  medicines · {fixtureVerification.retrievedCounts.inventoryBatches}{" "}
                  inventory batches · {fixtureVerification.retrievedCounts.consumptionRecords}{" "}
                  consumption records.
                </p>
              ) : null}
            </div>
          </div>
        </section>
      ) : (
        <section
          role="alert"
          aria-labelledby="procurement-withheld-title"
          className="rounded-xl border border-[#f1d8a9] bg-[#fffaf0] p-5 sm:p-6"
        >
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#fff0d4] text-[#946118]">
              <AlertCircle aria-hidden="true" size={18} />
            </span>
            <div>
              <h2
                id="procurement-withheld-title"
                className="font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]"
              >
                Procurement recommendations withheld
              </h2>
              <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">
                {withheldReason ??
                  "Complete verified synthetic fixture evidence is required."}
              </p>
            </div>
          </div>
        </section>
      )}

      <section className="rounded-xl border border-[#d8e8ec] bg-[#f5fafb] p-4 sm:p-5">
        <h2 className="font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]">
          Demo assumptions and limitations
        </h2>
        <ul className="mt-2 list-inside list-disc space-y-1 text-xs leading-5 text-[var(--muted-foreground)]">
          <li>
            Suggested order quantity fills the residual gap to a{" "}
            {assumptions.coverageTargetDays}-day trend-adjusted consumption
            target. This is a configurable demo heuristic, not an established
            procurement policy.
          </li>
          <li>
            Only verified synthetic forecasts and usable, unexpired stock are
            used. The declared inventory snapshot is simulated; received_at is
            not treated as a physical stock-count timestamp.
          </li>
          <li>
            Existing redistribution recommendations are treated as proposed
            movements: inbound quantities are added and outbound quantities are
            deducted once before residual need is calculated. No transfer is
            executed.
          </li>
          <li>
            Quantities are whole inventory units. No supplier stock availability,
            lead times, prices, budgets, delivery dates, or order statuses are
            inferred. Supplier relationships are read through authenticated RLS.
          </li>
          <li>
            {noSupplierMatchCount
              ? `${noSupplierMatchCount} current need(s) have no active linked supplier option. `
              : "Supplier options are linked records only, not confirmation of stock. "}
            No purchase order is created or submitted.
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
                Facility, medicine, and priority filters only change displayed
                suggestions.
              </p>
            </div>
            <form
              action="/procurement"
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
                href="/procurement"
                className="inline-flex min-h-10 items-center justify-center rounded-lg border border-[var(--border)] px-4 text-xs font-semibold text-[var(--navy)] hover:bg-[var(--muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--teal)]"
              >
                Clear
              </Link>
            </form>
          </section>

          {filteredRecommendations.length ? (
            <section aria-label="Procurement recommendations" className="space-y-3">
              <div>
                <h2 className="font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]">
                  Human-review suggestions
                </h2>
                <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">
                  Showing {filteredRecommendations.length} of{" "}
                  {recommendations.length} verified procurement needs.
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
                  ? "No needs match these filters"
                  : "No residual procurement needs"}
              </h2>
              <p className="mx-auto mt-1 max-w-xl text-xs leading-5 text-[var(--muted-foreground)]">
                {recommendations.length
                  ? "Clear or change the facility, medicine, or priority filter to inspect verified suggestions."
                  : "Verified usable stock and proposed redistribution meet the configured prototype coverage target for the available forecast evidence."}
              </p>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}
