"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  Boxes,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Database,
  Network,
  ShieldAlert,
  Truck,
} from "lucide-react";
import {
  buildIntegratedDashboardOverview,
  type DashboardSection,
  type IntegratedDashboardData,
} from "@/lib/integrated-dashboard/aggregate";

const riskStyles: Record<string, string> = {
  Critical: "bg-[#fff0ef] text-[#b63d36]",
  High: "bg-[#fff4e5] text-[#9a5c08]",
  Medium: "bg-[#fff8e6] text-[#927318]",
  Low: "bg-[#eaf7f0] text-[#26714b]",
  Urgent: "bg-[#fff0ef] text-[#b63d36]",
  Unavailable: "bg-[#eef2f5] text-[#536575]",
};

function formatQuantity(quantity: number, unit: string): string {
  return `${quantity.toLocaleString()} ${unit}${quantity === 1 ? "" : "s"}`;
}

function formatDaysOfCover(days: number): string {
  const formattedDays = new Intl.NumberFormat("en", {
    maximumFractionDigits: 1,
  }).format(days);
  return `${formattedDays} days of cover`;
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
    <article className="min-w-0 rounded-xl border border-[var(--border)] bg-white p-4 shadow-[0_1px_2px_rgba(16,43,70,0.03)] sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[11px] font-semibold leading-4 text-[var(--muted-foreground)]">
          {label}
        </p>
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--mist)] text-[#188494]">
          <Icon aria-hidden="true" size={16} />
        </span>
      </div>
      <p className="mt-3 font-[family-name:var(--font-mono)] text-2xl font-semibold tracking-[-0.04em] text-[var(--navy)]">
        {value}
      </p>
      <p className="mt-1 min-h-8 text-[10px] leading-4 text-[var(--muted-foreground)]">
        {detail}
      </p>
    </article>
  );
}

function StatusBadge({ value }: { value: string }) {
  return (
    <span
      className={`inline-flex shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ${riskStyles[value] ?? "bg-[#eef2f5] text-[#536575]"}`}
    >
      {value}
    </span>
  );
}

function SectionFrame({
  title,
  description,
  href,
  linkLabel,
  icon: Icon,
  children,
}: {
  title: string;
  description: string;
  href: string;
  linkLabel: string;
  icon: typeof Database;
  children: React.ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-2xl border border-[var(--border)] bg-white p-4 shadow-[0_1px_2px_rgba(16,43,70,0.03)] sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--mist)] text-[#188494]">
            <Icon aria-hidden="true" size={17} />
          </span>
          <div className="min-w-0">
            <h2 className="font-[family-name:var(--font-heading)] text-sm font-bold text-[var(--navy)]">
              {title}
            </h2>
            <p className="mt-1 text-[11px] leading-4 text-[var(--muted-foreground)]">
              {description}
            </p>
          </div>
        </div>
        <Link
          href={href}
          className="inline-flex min-h-8 shrink-0 items-center gap-1 text-[11px] font-semibold text-[#167985] hover:text-[var(--navy)] focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--teal)]"
        >
          {linkLabel}
          <ArrowRight aria-hidden="true" size={13} />
        </Link>
      </div>
      {children}
    </section>
  );
}

function SectionMessage<T>({
  section,
  emptyMessage,
}: {
  section: DashboardSection<T>;
  emptyMessage: string;
}) {
  if (section.status === "error") {
    return (
      <div role="alert" className="rounded-lg border border-[#f1d0cd] bg-[#fff8f7] p-3">
        <p className="text-xs font-semibold text-[#9f342e]">This section could not be loaded</p>
        <p className="mt-1 text-[11px] leading-4 text-[#76504d]">{section.message}</p>
      </div>
    );
  }
  if (section.status === "withheld") {
    return (
      <div className="rounded-lg border border-[#e4e9ed] bg-[#f7f9fa] p-3">
        <p className="text-xs font-semibold text-[var(--navy)]">Results withheld</p>
        <p className="mt-1 text-[11px] leading-4 text-[var(--muted-foreground)]">
          {section.reason}
        </p>
      </div>
    );
  }
  return (
    <p className="rounded-lg border border-dashed border-[var(--border)] bg-[#fbfdfe] p-4 text-xs leading-5 text-[var(--muted-foreground)]">
      {emptyMessage}
    </p>
  );
}

function formatDate(date: string): string {
  return new Date(`${date}T00:00:00.000Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatEvaluationDate(date: string): string {
  return new Date(`${date}T00:00:00.000Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function expiryExposureText(
  exposures: ReturnType<typeof buildIntegratedDashboardOverview>["metrics"]["expiryExposure"],
): { value: string; detail: string } {
  if (exposures === null) {
    return { value: "—", detail: "Expiry exposure could not be loaded." };
  }
  if (exposures.length === 0) {
    return { value: "0", detail: "No positive projected or expired quantity at risk." };
  }
  const detail = exposures
    .slice(0, 2)
    .map(
      ({ medicineName, quantity, unitOfMeasure }) =>
        `${medicineName}: ${formatQuantity(quantity, unitOfMeasure)}`,
    )
    .join(" · ");
  return {
    value:
      exposures.length === 1
        ? formatQuantity(exposures[0].quantity, exposures[0].unitOfMeasure)
        : `${exposures.length} separate amounts`,
    detail:
      exposures.length > 2
        ? `${detail} · See expiry overview for other medicine-specific amounts.`
        : detail,
  };
}

export function IntegratedDashboard({
  data,
  initialFacilityId,
}: {
  data: IntegratedDashboardData;
  initialFacilityId?: string;
}) {
  const [selectedFacilityId, setSelectedFacilityId] = useState(
    initialFacilityId ?? "",
  );
  const selectedIsValid = data.facilities?.some(
    ({ id }) => id === selectedFacilityId,
  );
  const facilityFilter = selectedIsValid ? selectedFacilityId : undefined;
  const overview = useMemo(
    () => buildIntegratedDashboardOverview(data, facilityFilter),
    [data, facilityFilter],
  );
  const metrics = overview.metrics;
  const expiryExposure = expiryExposureText(metrics.expiryExposure);
  const verification = data.fixtureVerification;

  const value = (quantity: number | null) =>
    quantity === null ? "—" : quantity.toLocaleString();
  const sectionState = <T,>(
    section: DashboardSection<T>,
    emptyMessage: string,
  ) => (
    <SectionMessage section={section} emptyMessage={emptyMessage} />
  );

  return (
    <div className="space-y-6 sm:space-y-7">
      <header className="flex flex-col justify-between gap-4 xl:flex-row xl:items-end">
        <div className="max-w-3xl">
          <p className="mb-2 inline-flex items-center gap-2 text-[10px] font-bold tracking-[0.14em] text-[#7042a1]">
            <span className="size-1.5 rounded-full bg-[#8b63bd]" aria-hidden="true" />
            SIMULATED SUPPLY INTELLIGENCE
          </p>
          <h1 className="font-[family-name:var(--font-heading)] text-[28px] font-bold tracking-[-0.045em] text-[var(--navy)] sm:text-[34px]">
            Supply intelligence overview
          </h1>
          <p className="mt-2 text-sm leading-6 text-[var(--muted-foreground)]">
            Integrated, human-reviewed signals from the verified demo fixture.
            Evaluation date:{" "}
            <strong className="font-semibold text-[var(--navy)]">
              {formatEvaluationDate(data.evaluationDate)}
            </strong>.
          </p>
        </div>
        <label className="flex w-full flex-col gap-1.5 text-[11px] font-semibold text-[var(--muted-foreground)] sm:w-72">
          Facility view
          <select
            value={selectedFacilityId}
            onChange={(event) => setSelectedFacilityId(event.currentTarget.value)}
            disabled={!data.facilities || overview.verificationStatus !== "verified"}
            className="h-10 rounded-lg border border-[var(--border)] bg-white px-3 text-xs font-medium text-[var(--navy)] outline-none focus-visible:border-[var(--teal)] focus-visible:ring-2 focus-visible:ring-[var(--teal)]/20 disabled:cursor-not-allowed disabled:bg-[#f5f7f8]"
          >
            <option value="">All facilities</option>
            {(data.facilities ?? []).map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </header>

      <section
        aria-label="Synthetic demo notice"
        className="flex items-start gap-3 rounded-xl border border-[#e1d8ef] bg-[#faf7ff] p-4"
      >
        {overview.verificationStatus === "verified" ? (
          <CheckCircle2 aria-hidden="true" className="mt-0.5 shrink-0 text-[#7042a1]" size={17} />
        ) : (
          <ShieldAlert aria-hidden="true" className="mt-0.5 shrink-0 text-[#9a5c08]" size={17} />
        )}
        <div className="min-w-0">
          <p className="text-xs font-bold text-[var(--navy)]">
            {overview.verificationStatus === "verified"
              ? "Persisted synthetic fixture verification passed"
              : "Integrated overview withheld"}
          </p>
          <p className="mt-1 text-[11px] leading-5 text-[var(--muted-foreground)]">
            {overview.verificationStatus === "verified"
              ? `Authenticated, RLS-scoped verification retrieved ${verification?.retrievedCounts.facilities?.toLocaleString() ?? "—"} facilities, ${verification?.retrievedCounts.medicines?.toLocaleString() ?? "—"} medicines, ${verification?.retrievedCounts.inventoryBatches?.toLocaleString() ?? "—"} batches, and ${verification?.retrievedCounts.consumptionRecords?.toLocaleString() ?? "—"} consumption records across ${verification?.retrievedDistinctDates?.toLocaleString() ?? "—"} dates.`
              : (overview.withheldReason ??
                "The complete persisted fixture could not be verified. No synthetic overview metrics are shown.")}
          </p>
          <p className="mt-1 text-[10px] leading-4 text-[#62546f]">
            These are simulations and planning suggestions, not live clinical,
            inventory-count, transfer, or procurement decisions. Human review is required.
          </p>
        </div>
      </section>

      {verification && overview.verificationStatus === "withheld" && (
        <section className="rounded-xl border border-[var(--border)] bg-white p-4">
          <p className="text-xs font-semibold text-[var(--navy)]">
            Verification status: {verification.status.replaceAll("_", " ")}
          </p>
          <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">
            Retrieved {verification.retrievedCounts.facilities ?? "—"} of{" "}
            {verification.expectedCounts.facilities} facilities,{" "}
            {verification.retrievedCounts.medicines ?? "—"} of{" "}
            {verification.expectedCounts.medicines} medicines,{" "}
            {verification.retrievedCounts.inventoryBatches ?? "—"} of{" "}
            {verification.expectedCounts.inventoryBatches} batches, and{" "}
            {verification.retrievedCounts.consumptionRecords ?? "—"} of{" "}
            {verification.expectedCounts.consumptionRecords} consumption records.
            {verification.failureCount > 0
              ? ` ${verification.failureCount} integrity mismatch(es).`
              : ""}
            {verification.queryFailureCount > 0
              ? ` ${verification.queryFailureCount} query failure(s).`
              : ""}
          </p>
        </section>
      )}

      <section
        aria-label="Supply intelligence summary"
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        <MetricCard
          label="Active facilities"
          value={value(metrics.activeFacilities)}
          detail={selectedIsValid ? "Selected facility" : "Verified facilities in view"}
          icon={Database}
        />
        <MetricCard
          label="Medicines monitored"
          value={value(metrics.medicinesMonitored)}
          detail="Distinct medicines with facility forecast records"
          icon={ClipboardList}
        />
        <MetricCard
          label="Forecasts available"
          value={value(metrics.forecastsAvailable)}
          detail="Available forecasts in the current facility view"
          icon={Boxes}
        />
        <MetricCard
          label="Critical / high stockout risks"
          value={value(metrics.criticalHighRisks)}
          detail="Available forecasts classified Critical or High"
          icon={AlertTriangle}
        />
        <MetricCard
          label="Expired / approaching expiry"
          value={value(metrics.expiryReviewBatches)}
          detail="Expired or expiring within 30 days"
          icon={CalendarClock}
        />
        <MetricCard
          label="Estimated expiry exposure"
          value={expiryExposure.value}
          detail={expiryExposure.detail}
          icon={ShieldAlert}
        />
        <MetricCard
          label="Redistribution opportunities"
          value={value(metrics.redistributionOpportunities)}
          detail="Verified suggestions involving the selected facility"
          icon={Network}
        />
        <MetricCard
          label="Procurement requirements"
          value={value(metrics.procurementRequirements)}
          detail="Residual needs after proposed redistribution"
          icon={Truck}
        />
      </section>

      {overview.verificationStatus === "verified" && (
        <div className="grid gap-4 xl:grid-cols-2">
          <SectionFrame
            title="Stockout risk overview"
            description="Highest-priority available forecast risks."
            href="/predictions"
            linkLabel="Predictions"
            icon={AlertTriangle}
          >
            {overview.stockoutHighlights === null ? (
              sectionState(data.forecasts, "No stockout risks are available.")
            ) : overview.stockoutHighlights.length === 0 ? (
              sectionState(
                data.forecasts,
                "No available forecast risks were identified for this facility view.",
              )
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {overview.stockoutHighlights.map((item) => (
                  <li
                    key={`${item.facilityId}:${item.medicineId}`}
                    className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--navy)]">
                        {item.medicineName}
                      </p>
                      <p className="mt-1 text-[10px] text-[var(--muted-foreground)]">
                        {item.facilityName} · {formatQuantity(item.usableStock, item.unitOfMeasure)} usable
                        {item.daysUntilStockout === null
                          ? " · Days of cover unavailable"
                          : ` · ${formatDaysOfCover(item.daysUntilStockout)}`}
                      </p>
                    </div>
                    <StatusBadge value={item.riskCategory ?? "Unavailable"} />
                  </li>
                ))}
              </ul>
            )}
          </SectionFrame>

          <SectionFrame
            title="Expiry priority review"
            description="Expired or approaching-expiry batches with exposure evidence."
            href="/expiry-intelligence"
            linkLabel="Expiry Intelligence"
            icon={CalendarClock}
          >
            {overview.expiryHighlights === null ? (
              sectionState(data.expiry, "Expiry review is unavailable.")
            ) : overview.expiryHighlights.length === 0 ? (
              sectionState(
                data.expiry,
                "No batches require priority expiry review in this facility view.",
              )
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {overview.expiryHighlights.map((batch) => (
                  <li key={batch.batchId} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--navy)]">
                        {batch.medicineName}
                      </p>
                      <p className="mt-1 text-[10px] leading-4 text-[var(--muted-foreground)]">
                        {batch.facilityName} · Expires {formatDate(batch.expiresOn)}
                      </p>
                      <p className="mt-1 text-[10px] text-[var(--muted-foreground)]">
                        Projected remaining:{" "}
                        {batch.estimatedRemainingQuantity === null
                          ? "Unavailable"
                          : formatQuantity(
                              batch.estimatedRemainingQuantity,
                              batch.unitOfMeasure,
                            )}
                      </p>
                    </div>
                    <StatusBadge value={batch.riskLevel} />
                  </li>
                ))}
              </ul>
            )}
          </SectionFrame>

          <SectionFrame
            title="Redistribution opportunities"
            description="Verified simulated suggestions; no transfer is executed."
            href="/redistribution"
            linkLabel="Redistribution"
            icon={Network}
          >
            {overview.redistributionHighlights === null ? (
              sectionState(data.redistribution, "Redistribution opportunities are unavailable.")
            ) : overview.redistributionHighlights.length === 0 ? (
              sectionState(
                data.redistribution,
                "No verified redistribution opportunity involves this facility.",
              )
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {overview.redistributionHighlights.map((item) => (
                  <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-xs font-semibold text-[var(--navy)]">
                        {item.medicineName} · {formatQuantity(item.suggestedQuantity, item.unitOfMeasure)}
                      </p>
                      <StatusBadge value={item.priority} />
                    </div>
                    <p className="mt-1 text-[10px] leading-4 text-[var(--muted-foreground)]">
                      {item.donorFacilityName} <ArrowDownRight className="inline" aria-hidden="true" size={12} />{" "}
                      {item.recipientFacilityName}
                    </p>
                    <p className="mt-1 line-clamp-2 text-[10px] leading-4 text-[var(--muted-foreground)]">
                      {item.explanation}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </SectionFrame>

          <SectionFrame
            title="Residual procurement requirements"
            description="Whole-unit needs remaining after proposed redistribution."
            href="/procurement"
            linkLabel="Procurement"
            icon={Truck}
          >
            {overview.procurementHighlights === null ? (
              sectionState(data.procurement, "Procurement requirements are unavailable.")
            ) : overview.procurementHighlights.length === 0 ? (
              sectionState(
                data.procurement,
                "No residual procurement need was identified under the current simulation assumptions.",
              )
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {overview.procurementHighlights.map((item) => (
                  <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--navy)]">
                          {item.medicineName} · {item.facilityName}
                        </p>
                        <p className="mt-1 text-[10px] text-[var(--muted-foreground)]">
                          Suggested: {formatQuantity(item.suggestedQuantity, item.unitOfMeasure)} · Residual need:{" "}
                          {formatQuantity(
                            item.residualNeedAfterRedistribution,
                            item.unitOfMeasure,
                          )}
                        </p>
                      </div>
                      <StatusBadge value={item.priority} />
                    </div>
                    <p className="mt-1 line-clamp-2 text-[10px] leading-4 text-[var(--muted-foreground)]">
                      {item.explanation}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </SectionFrame>
        </div>
      )}

      <p className="text-center text-[10px] leading-4 text-[var(--muted-foreground)]">
        Synthetic simulation only · No live physical stock count, transfer, purchase order,
        or clinical recommendation is represented.
      </p>
    </div>
  );
}
