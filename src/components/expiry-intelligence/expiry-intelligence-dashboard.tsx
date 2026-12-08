import Link from "next/link";
import {
  AlertCircle,
  Boxes,
  CalendarClock,
  Database,
  ShieldAlert,
  type LucideIcon,
} from "lucide-react";
import type { ExpiryIntelligenceDashboard } from "@/lib/expiry-intelligence/service";
import type {
  ExpiryRiskBatch,
  ExpiryRiskLevel,
} from "@/lib/expiry-intelligence/analyze";

type ExpiryDashboardProps = Pick<
  ExpiryIntelligenceDashboard,
  "label" | "status" | "evaluationDate" | "withheldReason" | "fixtureVerification" | "facilities" | "medicines" | "analysis"
> & {
  selectedFacilityId?: string;
  selectedMedicineId?: string;
  selectedRiskLevel?: ExpiryRiskLevel;
};

const riskLevels: ExpiryRiskLevel[] = [
  "Critical",
  "High",
  "Medium",
  "Low",
  "Unavailable",
];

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
  icon: LucideIcon;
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

function riskClassName(level: ExpiryRiskLevel): string {
  switch (level) {
    case "Critical":
      return "bg-[#fff0ef] text-[#a12a25]";
    case "High":
      return "bg-[#fff5e4] text-[#8b5a11]";
    case "Medium":
      return "bg-[#fffbea] text-[#88700d]";
    case "Low":
      return "bg-[#eaf7f0] text-[#26714b]";
    case "Unavailable":
      return "bg-[#eef2f5] text-[#536575]";
  }
}

function SummaryMetrics({ dashboard }: { dashboard: ExpiryDashboardProps }) {
  const analysis = dashboard.analysis;
  const quantityBreakdowns =
    analysis?.summary.quantityAtRiskByFacilityMedicine ?? [];
  const quantityValue =
    quantityBreakdowns.length === 0
      ? "0"
      : quantityBreakdowns.length === 1
        ? formatQuantity(
            quantityBreakdowns[0].totalQuantityAtRisk,
            quantityBreakdowns[0].unitOfMeasure,
          )
        : `${quantityBreakdowns.length} separate amounts`;
  const quantityDetail =
    quantityBreakdowns.length === 0
      ? "No recorded expired stock or positive projected remainder in the verified fixture."
      : "See the facility–medicine breakdown below; quantities are never combined across medicines or units.";
  const countForWindow = (windowDays: number) =>
    analysis?.summary.expiryWindowCounts.find(
      ({ windowDays: configuredWindow }) => configuredWindow === windowDays,
    )?.batchCount.toLocaleString() ?? "—";

  return (
    <section
      aria-label="Expiry summary"
      className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"
    >
      <MetricCard
        label="Expired batches"
        value={analysis?.summary.expiredBatchCount.toLocaleString() ?? "—"}
        detail="Expired before the synthetic evaluation date; excluded from available stock."
        icon={AlertCircle}
      />
      <MetricCard
        label="Expiring within 7 days"
        value={countForWindow(7)}
        detail="Inclusive of batches expiring on the evaluation date."
        icon={CalendarClock}
      />
      <MetricCard
        label="Expiring within 14 days"
        value={countForWindow(14)}
        detail="Inclusive window from the synthetic evaluation date."
        icon={CalendarClock}
      />
      <MetricCard
        label="Expiring within 30 days"
        value={countForWindow(30)}
        detail="Inclusive window from the synthetic evaluation date."
        icon={Boxes}
      />
      <MetricCard
        label="Estimated quantity at risk"
        value={analysis ? quantityValue : "—"}
        detail={analysis ? quantityDetail : "Not calculated until fixture verification passes."}
        icon={Database}
      />
    </section>
  );
}

function VerificationNotice({ dashboard }: { dashboard: ExpiryDashboardProps }) {
  if (dashboard.status === "verified") {
    return (
      <section
        aria-labelledby="expiry-integrity-title"
        className="rounded-xl border border-[#d9c9ee] bg-[#faf7ff] p-5 sm:p-6"
      >
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#eee4fb] text-[#7042a1]">
            <ShieldAlert aria-hidden="true" size={18} />
          </span>
          <div>
            <p className="text-[10px] font-bold tracking-[0.12em] text-[#7042a1]">
              SIMULATED DEMO ANALYSIS · AS OF {dashboard.evaluationDate}
            </p>
            <h2
              id="expiry-integrity-title"
              className="mt-1 font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]"
            >
              Persisted synthetic fixture verification passed
            </h2>
            <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">
              This is a historical simulation, not current operational inventory
              guidance. The inventory date is a synthetic reference, not a
              physical count, and projected remainder is not guaranteed wastage.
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
    ...(verification?.verification?.failures.map(({ message }) => message) ?? []),
  ];

  return (
    <section
      role="alert"
      aria-labelledby="expiry-integrity-title"
      className="rounded-xl border border-[#ead9b9] bg-[#fffaf0] p-5 sm:p-6"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#f7edd9] text-[#986317]">
          <AlertCircle aria-hidden="true" size={18} />
        </span>
        <div>
          <p className="text-[10px] font-bold tracking-[0.12em] text-[#8b5a11]">
            SIMULATED DEMO ANALYSIS · WITHHELD
          </p>
          <h2
            id="expiry-integrity-title"
            className="mt-1 font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]"
          >
            Expiry projections are unavailable
          </h2>
          <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">
            {dashboard.withheldReason ??
              "The complete persisted fixture verification did not pass. No expiry exposure is inferred."}
            {verification
              ? ` Verification status: ${verification.status}.`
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

function QuantityBreakdown({
  dashboard,
}: {
  dashboard: ExpiryDashboardProps;
}) {
  const rows =
    dashboard.analysis?.summary.quantityAtRiskByFacilityMedicine ?? [];
  if (!rows.length) return null;

  return (
    <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-white">
      <div className="border-b border-[var(--border)] px-4 py-4 sm:px-5">
        <h2 className="font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]">
          Quantity at risk by facility and medicine
        </h2>
        <p className="mt-1 text-[11px] leading-5 text-[var(--muted-foreground)]">
          Each amount uses one medicine and unit at one facility. No totals are
          combined across different medicines, units, or facilities.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[700px] text-left text-xs">
          <thead className="bg-[#f7fafb] text-[10px] uppercase tracking-[0.07em] text-[var(--muted-foreground)]">
            <tr>
              <th scope="col" className="px-4 py-3">Facility</th>
              <th scope="col" className="px-4 py-3">Medicine</th>
              <th scope="col" className="px-4 py-3 text-right">Expired quantity</th>
              <th scope="col" className="px-4 py-3 text-right">Projected remaining</th>
              <th scope="col" className="px-4 py-3 text-right">Total at risk</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {rows.map((row) => (
              <tr key={`${row.facilityId}:${row.medicineId}`}>
                <td className="px-4 py-3.5">{row.facilityName}</td>
                <td className="px-4 py-3.5">
                  {row.medicineName}
                  <span className="ml-1 text-[10px] text-[var(--muted-foreground)]">
                    · {row.unitOfMeasure}
                  </span>
                </td>
                <td className="px-4 py-3.5 text-right font-[family-name:var(--font-mono)]">
                  {formatQuantity(row.expiredQuantity, row.unitOfMeasure)}
                </td>
                <td className="px-4 py-3.5 text-right font-[family-name:var(--font-mono)]">
                  {formatQuantity(row.projectedRemainingQuantity, row.unitOfMeasure)}
                </td>
                <td className="px-4 py-3.5 text-right font-[family-name:var(--font-mono)] font-semibold">
                  {formatQuantity(row.totalQuantityAtRisk, row.unitOfMeasure)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ExpiryBatchTable({
  rows,
}: {
  rows: readonly ExpiryRiskBatch[];
}) {
  if (!rows.length) {
    return (
      <section className="rounded-xl border border-dashed border-[var(--border)] bg-white p-8 text-center">
        <Database
          aria-hidden="true"
          className="mx-auto text-[var(--muted-foreground)]"
          size={22}
        />
        <h2 className="mt-3 font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]">
          No batches match these filters
        </h2>
        <p className="mx-auto mt-1 max-w-lg text-xs leading-5 text-[var(--muted-foreground)]">
          Clear or change the facility, medicine, or risk filter to inspect the verified batch set.
        </p>
      </section>
    );
  }

  return (
    <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-white">
      <div className="border-b border-[var(--border)] px-4 py-4 sm:px-5">
        <h2 className="font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]">
          Batch-level expiry analysis
        </h2>
        <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">
          {rows.length} verified batches · estimates use the forecasted medicine demand once per facility–medicine–day under FEFO.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1180px] text-left text-xs">
          <thead className="bg-[#f7fafb] text-[10px] uppercase tracking-[0.07em] text-[var(--muted-foreground)]">
            <tr>
              <th scope="col" className="px-4 py-3">Facility</th>
              <th scope="col" className="px-4 py-3">Medicine</th>
              <th scope="col" className="px-4 py-3">Batch</th>
              <th scope="col" className="px-4 py-3 text-right">Available quantity</th>
              <th scope="col" className="px-4 py-3">Expiry</th>
              <th scope="col" className="px-4 py-3 text-right">Days to expiry</th>
              <th scope="col" className="px-4 py-3 text-right">Estimated remaining</th>
              <th scope="col" className="px-4 py-3">Risk</th>
              <th scope="col" className="px-4 py-3">Explanation / review evidence</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {rows.map((row) => (
              <tr key={row.batchId} className="align-top hover:bg-[#f9fbfc]">
                <td className="px-4 py-3.5 font-medium">{row.facilityName}</td>
                <td className="px-4 py-3.5">
                  {row.medicineName}
                  {row.medicineStrength ? (
                    <span className="mt-0.5 block text-[10px] text-[var(--muted-foreground)]">
                      {row.medicineStrength} · {row.unitOfMeasure}
                    </span>
                  ) : null}
                </td>
                <td className="px-4 py-3.5 font-[family-name:var(--font-mono)] text-[11px]">
                  {row.batchNumber}
                </td>
                <td className="px-4 py-3.5 text-right font-[family-name:var(--font-mono)]">
                  {formatQuantity(row.availableQuantity, row.unitOfMeasure)}
                  {row.expired ? (
                    <span className="mt-1 block text-[10px] text-[#a12a25]">
                      {formatQuantity(row.reportedQuantity, row.unitOfMeasure)} reported expired
                    </span>
                  ) : null}
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap">{row.expiresOn}</td>
                <td className="px-4 py-3.5 text-right">
                  {row.expired
                    ? `Expired ${Math.abs(row.daysToExpiry)} days ago`
                    : row.daysToExpiry === 0
                      ? "Today"
                      : `${row.daysToExpiry} days`}
                </td>
                <td className="px-4 py-3.5 text-right font-[family-name:var(--font-mono)]">
                  {row.expired
                    ? "Not projected"
                    : row.estimatedRemainingQuantity === null
                      ? "Unavailable"
                      : formatQuantity(row.estimatedRemainingQuantity, row.unitOfMeasure)}
                </td>
                <td className="px-4 py-3.5">
                  <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${riskClassName(row.riskLevel)}`}>
                    {row.riskLevel}
                  </span>
                  {row.priorityReview ? (
                    <span className="mt-1 block text-[10px] font-semibold text-[#8b5a11]">
                      Priority review
                    </span>
                  ) : null}
                  {row.projectedConsumedBeforeExpiry ? (
                    <span className="mt-1 block text-[10px] text-[#26714b]">
                      May be consumed before expiry
                    </span>
                  ) : null}
                </td>
                <td className="max-w-[360px] px-4 py-3.5">
                  <p className="leading-5 text-[var(--muted-foreground)]">
                    {row.explanation}
                  </p>
                  {row.redistributionReview.potentialRecipientFacilities.length ? (
                    <div className="mt-2 rounded-md bg-[#f7fafb] p-2.5">
                      <p className="font-semibold text-[var(--navy)]">
                        Potential receiving-facility evidence only
                      </p>
                      {row.redistributionReview.potentialRecipientFacilities.map((candidate) => (
                        <p key={candidate.facilityId} className="mt-1">
                          {candidate.facilityName}: projected stockout{" "}
                          {candidate.projectedStockoutDate}; safety stock not evaluated.
                        </p>
                      ))}
                    </div>
                  ) : null}
                  <p className="mt-2 text-[10px] leading-4 text-[var(--muted-foreground)]">
                    {row.redistributionReview.note} No transfer is executed.
                  </p>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function ExpiryIntelligenceDashboard({
  label,
  status,
  evaluationDate,
  withheldReason,
  fixtureVerification,
  facilities,
  medicines,
  analysis,
  selectedFacilityId,
  selectedMedicineId,
  selectedRiskLevel,
}: ExpiryDashboardProps) {
  const allBatches = analysis?.batches ?? [];
  const filteredBatches = allBatches.filter(
    (batch) =>
      (!selectedFacilityId || batch.facilityId === selectedFacilityId) &&
      (!selectedMedicineId || batch.medicineId === selectedMedicineId) &&
      (!selectedRiskLevel || batch.riskLevel === selectedRiskLevel),
  );

  return (
    <div className="space-y-7">
      <header>
        <p className="mb-2 text-[10px] font-bold tracking-[0.13em] text-[#7042a1]">
          {label} · EVALUATION DATE {evaluationDate}
        </p>
        <h1 className="font-[family-name:var(--font-heading)] text-[30px] font-bold tracking-[-0.04em] text-[var(--navy)]">
          Expiry Intelligence
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--muted-foreground)]">
          Explainable batch-level expiry exposure based on verified synthetic
          inventory and trend-adjusted forecasts. Estimated remaining stock is
          simulated, not guaranteed wastage.
        </p>
      </header>

      <SummaryMetrics
        dashboard={{
          label,
          status,
          evaluationDate,
          withheldReason,
          fixtureVerification,
          facilities,
          medicines,
          analysis,
        }}
      />
      <VerificationNotice
        dashboard={{
          label,
          status,
          evaluationDate,
          withheldReason,
          fixtureVerification,
          facilities,
          medicines,
          analysis,
        }}
      />

      {status === "verified" && analysis ? (
        <>
          <section className="rounded-xl border border-[var(--border)] bg-white p-4 sm:p-5">
            <div className="mb-4">
              <h2 className="font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]">
                Filter batch analysis
              </h2>
              <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">
                Filters affect the displayed rows only. Data remains scoped by authenticated queries and RLS.
              </p>
            </div>
            <form
              action="/expiry-intelligence"
              method="get"
              className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto_auto] sm:items-end"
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
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-medium text-[var(--foreground)]">
                Risk level
                <select
                  name="riskLevel"
                  defaultValue={selectedRiskLevel ?? ""}
                  className="mt-1.5 min-h-10 w-full rounded-lg border border-[var(--border)] bg-white px-3 text-xs outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal)]"
                >
                  <option value="">All risk levels</option>
                  {riskLevels.map((riskLevel) => (
                    <option key={riskLevel} value={riskLevel}>
                      {riskLevel}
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
                href="/expiry-intelligence"
                className="inline-flex min-h-10 items-center justify-center rounded-lg border border-[var(--border)] px-4 text-xs font-semibold text-[var(--navy)] hover:bg-[var(--muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--teal)]"
              >
                Clear
              </Link>
            </form>
          </section>

          <QuantityBreakdown
            dashboard={{
              label,
              status,
              evaluationDate,
              withheldReason,
              fixtureVerification,
              facilities,
              medicines,
              analysis,
            }}
          />
          <ExpiryBatchTable rows={filteredBatches} />

          <section className="rounded-xl border border-[#d9c9ee] bg-[#faf7ff] p-4 sm:p-5">
            <h2 className="font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]">
              Prototype risk cutoffs and redistribution safeguards
            </h2>
            <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">
              Critical: expired stock or at least 25% of a batch projected to
              remain; High: at least 10% and less than 25%; Medium: above 0%
              and below 10%; Low: no projected remainder. These are configurable
              demo heuristics only, not clinical or regulatory thresholds.
              Window counts include expiry dates 0–7, 0–14 and 0–30 days from
              the evaluation date.
            </p>
            <p className="mt-2 text-xs leading-5 text-[var(--muted-foreground)]">
              Potential recipient evidence is not a transfer recommendation.
              No safety-stock value is configured; verify the recipient’s
              projected need and safety stock before considering any movement.
              Expired stock is never a candidate.
            </p>
          </section>
        </>
      ) : (
        <section
          role="status"
          className="rounded-xl border border-dashed border-[var(--border)] bg-white p-8 text-center"
        >
          <Database
            aria-hidden="true"
            className="mx-auto text-[var(--muted-foreground)]"
            size={22}
          />
          <h2 className="mt-3 font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]">
            Batch-level projections withheld
          </h2>
          <p className="mx-auto mt-1 max-w-xl text-xs leading-5 text-[var(--muted-foreground)]">
            {withheldReason ??
              "Expiry projections require the complete persisted synthetic fixture to pass verification."}
          </p>
        </section>
      )}

      <p className="flex items-start gap-2 text-[10px] leading-5 text-[var(--muted-foreground)]">
        <ShieldAlert aria-hidden="true" size={13} className="mt-0.5 shrink-0" />
        SIMULATED DEMO ANALYSIS only. Inventory quantities are fixture values,
        not a physical count; this prototype is not clinically validated.
      </p>
    </div>
  );
}

