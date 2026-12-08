import type { PersistedFixtureVerificationReport } from "../synthetic-fixtures/verify-persisted";
import type { ForecastMode } from "../forecasting/service";
import type { ForecastStatus, StockoutRiskCategory } from "../forecasting/stockout";
import type { ExpiryRiskBatch } from "../expiry-intelligence/analyze";
import type { RedistributionRecommendation } from "../redistribution/analyze";
import type { ProcurementRecommendation } from "../procurement/analyze";

export type DashboardSection<T> =
  | { status: "available"; data: readonly T[] }
  | { status: "withheld"; reason: string }
  | { status: "error"; message: string };

export type OverviewForecast = {
  facilityId: string;
  facilityName: string;
  medicineId: string;
  medicineName: string;
  unitOfMeasure: string;
  usableStock: number;
  daysUntilStockout: number | null;
  projectedStockoutDate: string | null;
  riskCategory: StockoutRiskCategory | null;
  status: ForecastStatus;
};

export type OverviewExpiryBatch = Pick<
  ExpiryRiskBatch,
  | "batchId"
  | "facilityId"
  | "facilityName"
  | "medicineId"
  | "medicineName"
  | "unitOfMeasure"
  | "expiresOn"
  | "daysToExpiry"
  | "expired"
  | "estimatedRemainingQuantity"
  | "quantityAtRisk"
  | "riskLevel"
  | "priorityReview"
>;

export type OverviewRedistribution = Pick<
  RedistributionRecommendation,
  | "id"
  | "donorFacilityId"
  | "donorFacilityName"
  | "recipientFacilityId"
  | "recipientFacilityName"
  | "medicineId"
  | "medicineName"
  | "unitOfMeasure"
  | "suggestedQuantity"
  | "priority"
  | "explanation"
>;

export type OverviewProcurement = Pick<
  ProcurementRecommendation,
  | "id"
  | "facilityId"
  | "facilityName"
  | "medicineId"
  | "medicineName"
  | "unitOfMeasure"
  | "priority"
  | "suggestedQuantity"
  | "residualNeedAfterRedistribution"
  | "explanation"
>;

export type FixtureVerificationSummary = {
  status: PersistedFixtureVerificationReport["status"];
  readsComplete: boolean;
  expectedCounts: PersistedFixtureVerificationReport["expectedCounts"];
  retrievedCounts: PersistedFixtureVerificationReport["retrievedCounts"];
  retrievedDistinctDates: number | null;
  failureCount: number;
  queryFailureCount: number;
};

export type IntegratedDashboardData = {
  mode: ForecastMode;
  evaluationDate: string;
  verificationStatus: "verified" | "withheld";
  withheldReason: string | null;
  fixtureVerification: FixtureVerificationSummary | null;
  facilities: readonly { id: string; name: string }[] | null;
  forecasts: DashboardSection<OverviewForecast>;
  expiry: DashboardSection<OverviewExpiryBatch>;
  redistribution: DashboardSection<OverviewRedistribution>;
  procurement: DashboardSection<OverviewProcurement>;
};

export type ExpiryExposureGroup = {
  medicineId: string;
  medicineName: string;
  unitOfMeasure: string;
  quantity: number;
};

export type IntegratedDashboardOverview = {
  verificationStatus: "verified" | "withheld";
  withheldReason: string | null;
  metrics: {
    activeFacilities: number | null;
    medicinesMonitored: number | null;
    forecastsAvailable: number | null;
    criticalHighRisks: number | null;
    expiryReviewBatches: number | null;
    expiryExposure: readonly ExpiryExposureGroup[] | null;
    redistributionOpportunities: number | null;
    procurementRequirements: number | null;
  };
  stockoutHighlights: readonly OverviewForecast[] | null;
  expiryHighlights: readonly OverviewExpiryBatch[] | null;
  redistributionHighlights: readonly OverviewRedistribution[] | null;
  procurementHighlights: readonly OverviewProcurement[] | null;
};

const riskRank: Record<StockoutRiskCategory, number> = {
  Critical: 0,
  High: 1,
  Medium: 2,
  Low: 3,
};

const priorityRank = { Urgent: 0, High: 1, Medium: 2 } as const;

function uniqueById<T extends { id: string }>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

function unavailableOverview(
  data: IntegratedDashboardData,
): IntegratedDashboardOverview {
  return {
    verificationStatus: "withheld",
    withheldReason:
      data.withheldReason ??
      "Integrated synthetic intelligence is withheld until persisted fixture verification succeeds.",
    metrics: {
      activeFacilities: null,
      medicinesMonitored: null,
      forecastsAvailable: null,
      criticalHighRisks: null,
      expiryReviewBatches: null,
      expiryExposure: null,
      redistributionOpportunities: null,
      procurementRequirements: null,
    },
    stockoutHighlights: null,
    expiryHighlights: null,
    redistributionHighlights: null,
    procurementHighlights: null,
  };
}

export function buildIntegratedDashboardOverview(
  data: IntegratedDashboardData,
  selectedFacilityId?: string,
): IntegratedDashboardOverview {
  if (
    data.mode !== "synthetic_demo" ||
    data.verificationStatus !== "verified"
  ) {
    return unavailableOverview(data);
  }

  const facilities = data.facilities ?? [];
  const isSelectedFacility = (facilityId: string) =>
    !selectedFacilityId || facilityId === selectedFacilityId;
  const forecasts =
    data.forecasts.status === "available"
      ? data.forecasts.data.filter(({ facilityId }) =>
          isSelectedFacility(facilityId),
        )
      : null;
  const expiry =
    data.expiry.status === "available"
      ? data.expiry.data.filter(({ facilityId }) =>
          isSelectedFacility(facilityId),
        )
      : null;
  const redistribution =
    data.redistribution.status === "available"
      ? uniqueById(
          data.redistribution.data.filter(
            ({ donorFacilityId, recipientFacilityId }) =>
              isSelectedFacility(donorFacilityId) ||
              isSelectedFacility(recipientFacilityId),
          ),
        )
      : null;
  const procurement =
    data.procurement.status === "available"
      ? uniqueById(
          data.procurement.data.filter(({ facilityId }) =>
            isSelectedFacility(facilityId),
          ),
        )
      : null;

  const exposureGroups = new Map<string, ExpiryExposureGroup>();
  for (const batch of expiry ?? []) {
    const quantity = batch.quantityAtRisk;
    if (quantity === null || quantity <= 0) continue;
    const key = `${batch.medicineId}:${batch.unitOfMeasure}`;
    const existing = exposureGroups.get(key);
    if (existing) existing.quantity += quantity;
    else {
      exposureGroups.set(key, {
        medicineId: batch.medicineId,
        medicineName: batch.medicineName,
        unitOfMeasure: batch.unitOfMeasure,
        quantity,
      });
    }
  }

  const forecastDataAvailable = forecasts !== null;
  const expiryDataAvailable = expiry !== null;
  const redistributionDataAvailable = redistribution !== null;
  const procurementDataAvailable = procurement !== null;
  const verifiedFacilities = facilities.filter(({ id }) =>
    isSelectedFacility(id),
  );
  const sortedStockouts = (forecasts ?? [])
    .filter(
      ({ status, riskCategory }) =>
        status === "available" && riskCategory !== null,
    )
    .sort(
      (left, right) =>
        riskRank[left.riskCategory!] - riskRank[right.riskCategory!] ||
        (left.daysUntilStockout ?? Number.POSITIVE_INFINITY) -
          (right.daysUntilStockout ?? Number.POSITIVE_INFINITY) ||
        left.facilityName.localeCompare(right.facilityName),
    );
  const sortedExpiry = (expiry ?? [])
    .filter(({ priorityReview }) => priorityReview)
    .sort(
      (left, right) =>
        left.daysToExpiry - right.daysToExpiry ||
        (right.quantityAtRisk ?? 0) - (left.quantityAtRisk ?? 0),
    );
  const sortedRedistribution = [...(redistribution ?? [])].sort(
    (left, right) =>
      priorityRank[left.priority] - priorityRank[right.priority] ||
      left.medicineName.localeCompare(right.medicineName),
  );
  const sortedProcurement = [...(procurement ?? [])].sort(
    (left, right) =>
      priorityRank[left.priority] - priorityRank[right.priority] ||
      left.medicineName.localeCompare(right.medicineName),
  );

  return {
    verificationStatus: "verified",
    withheldReason: null,
    metrics: {
      activeFacilities: forecastDataAvailable
        ? verifiedFacilities.length
        : null,
      medicinesMonitored: forecastDataAvailable
        ? new Set(forecasts.map(({ medicineId }) => medicineId)).size
        : null,
      forecastsAvailable: forecastDataAvailable
        ? forecasts.filter(({ status }) => status === "available").length
        : null,
      criticalHighRisks: forecastDataAvailable
        ? forecasts.filter(
            ({ status, riskCategory }) =>
              status === "available" &&
              (riskCategory === "Critical" || riskCategory === "High"),
          ).length
        : null,
      expiryReviewBatches: expiryDataAvailable
        ? new Set(
            expiry
              .filter(
                ({ expired, daysToExpiry }) =>
                  expired || (daysToExpiry >= 0 && daysToExpiry <= 30),
              )
              .map(({ batchId }) => batchId),
          ).size
        : null,
      expiryExposure: expiryDataAvailable
        ? [...exposureGroups.values()].sort(
            (left, right) =>
              right.quantity - left.quantity ||
              left.medicineName.localeCompare(right.medicineName),
          )
        : null,
      redistributionOpportunities: redistributionDataAvailable
        ? redistribution.length
        : null,
      procurementRequirements: procurementDataAvailable
        ? procurement.length
        : null,
    },
    stockoutHighlights: forecastDataAvailable
      ? sortedStockouts.slice(0, 5)
      : null,
    expiryHighlights: expiryDataAvailable ? sortedExpiry.slice(0, 5) : null,
    redistributionHighlights: redistributionDataAvailable
      ? sortedRedistribution.slice(0, 4)
      : null,
    procurementHighlights: procurementDataAvailable
      ? sortedProcurement.slice(0, 4)
      : null,
  };
}
