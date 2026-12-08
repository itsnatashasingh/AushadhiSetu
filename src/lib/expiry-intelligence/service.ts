import "server-only";

import {
  analyzeExpiryRisk,
  type ExpiryAnalysisResult,
  type ExpiryInventoryBatch,
} from "./analyze";
import {
  getAuthenticatedStockoutForecastDashboard,
  type AuthenticatedStockoutForecastDashboard,
  type ForecastMode,
} from "../forecasting/service";
import type { PersistedFixtureVerificationReport } from "../synthetic-fixtures/verify-persisted";
import { SYNTHETIC_FIXTURE_V1 } from "../synthetic-fixtures/manifest-v1";

export type ExpiryIntelligenceDashboard = {
  mode: ForecastMode;
  label: "SIMULATED DEMO ANALYSIS" | "REAL-WORLD ANALYSIS";
  status: "verified" | "withheld";
  evaluationDate: string;
  withheldReason: string | null;
  fixtureVerification: PersistedFixtureVerificationReport | null;
  facilities: AuthenticatedStockoutForecastDashboard["facilities"];
  medicines: AuthenticatedStockoutForecastDashboard["medicines"];
  analysis: ExpiryAnalysisResult | null;
};

export function isCompleteVerifiedSyntheticForecastDashboard(
  dashboard: AuthenticatedStockoutForecastDashboard,
): boolean {
  const report = dashboard.fixtureVerification;
  if (
    dashboard.mode !== "synthetic_demo" ||
    dashboard.evaluationDate !== SYNTHETIC_FIXTURE_V1.evaluationDate ||
    !report ||
    report.status !== "verified" ||
    !report.readsComplete ||
    report.verification?.status !== "verified" ||
    report.verification.failures.length > 0 ||
    report.queryFailures.length > 0 ||
    report.retrievedCounts.facilities !== SYNTHETIC_FIXTURE_V1.expected.facilityCount ||
    report.retrievedCounts.medicines !== SYNTHETIC_FIXTURE_V1.expected.medicineCount ||
    report.retrievedCounts.combinations !==
      SYNTHETIC_FIXTURE_V1.expected.facilityMedicineCombinations ||
    report.retrievedCounts.consumptionRecords !==
      SYNTHETIC_FIXTURE_V1.expected.consumptionRecords ||
    report.retrievedCounts.inventoryBatches !==
      SYNTHETIC_FIXTURE_V1.expected.inventoryBatches ||
    dashboard.results.length !==
      SYNTHETIC_FIXTURE_V1.expected.facilityMedicineCombinations ||
    dashboard.facilities.length !== SYNTHETIC_FIXTURE_V1.expected.facilityCount ||
    dashboard.medicines.length !== SYNTHETIC_FIXTURE_V1.expected.medicineCount
  ) {
    return false;
  }

  const batchIds = new Set<string>();
  const pairIds = new Set<string>();
  for (const result of dashboard.results) {
    if (
      result.mode !== "synthetic_demo" ||
      result.dataAvailability.historyCompleteness !== "verified_fixture_window" ||
      result.dataAvailability.inventoryFreshness !== "verified_synthetic_snapshot"
    ) {
      return false;
    }
    const pairId = `${result.facility.id}:${result.medicine.id}`;
    if (pairIds.has(pairId)) return false;
    pairIds.add(pairId);
    for (const batch of result.inventoryContext.batches) {
      if (batchIds.has(batch.id)) return false;
      batchIds.add(batch.id);
    }
  }
  return (
    pairIds.size === SYNTHETIC_FIXTURE_V1.expected.facilityMedicineCombinations &&
    batchIds.size === SYNTHETIC_FIXTURE_V1.expected.inventoryBatches
  );
}

function safeVerificationReport(
  report: PersistedFixtureVerificationReport | null,
): PersistedFixtureVerificationReport | null {
  if (!report) return null;
  const safeReport = { ...report };
  delete safeReport.verifiedFixture;
  return safeReport;
}

function makeWithheldDashboard(
  mode: ForecastMode,
  evaluationDate: string,
  reason: string,
  verification: PersistedFixtureVerificationReport | null,
): ExpiryIntelligenceDashboard {
  return {
    mode,
    label:
      mode === "synthetic_demo"
        ? "SIMULATED DEMO ANALYSIS"
        : "REAL-WORLD ANALYSIS",
    status: "withheld",
    evaluationDate,
    withheldReason: reason,
    fixtureVerification: safeVerificationReport(verification),
    facilities: [],
    medicines: [],
    analysis: null,
  };
}

export async function getAuthenticatedExpiryIntelligenceDashboard(
  evaluationDate: string,
  mode: ForecastMode,
  providedDashboard?: AuthenticatedStockoutForecastDashboard,
): Promise<ExpiryIntelligenceDashboard> {
  const dashboard =
    providedDashboard ??
    (await getAuthenticatedStockoutForecastDashboard(evaluationDate, mode));

  if (mode !== "synthetic_demo") {
    return makeWithheldDashboard(
      mode,
      evaluationDate,
      "Real-world expiry projections require verified physical inventory freshness and complete consumption history; those evidence types are not available.",
      null,
    );
  }

  if (!isCompleteVerifiedSyntheticForecastDashboard(dashboard)) {
    return makeWithheldDashboard(
      mode,
      evaluationDate,
      "Expiry exposure is withheld until the complete persisted synthetic fixture and all facility–medicine forecasts pass verification.",
      dashboard.fixtureVerification,
    );
  }

  const batches: ExpiryInventoryBatch[] = dashboard.results.flatMap((result) =>
    result.inventoryContext.batches.map((batch) => ({
      ...batch,
      facility_id: result.facility.id,
      medicine_id: result.medicine.id,
    })),
  );
  const analysis = analyzeExpiryRisk({
    evaluationDate,
    facilities: dashboard.facilities,
    medicines: dashboard.medicines,
    batches,
    forecasts: dashboard.results.map((result) => ({
      facilityId: result.facility.id,
      medicineId: result.medicine.id,
      status: result.forecast.status,
      usableStock: result.forecast.usableStock,
      trendAdjustedDailyConsumption:
        result.forecast.trendAdjustedDailyConsumption,
      projectedStockoutDate: result.forecast.projectedStockoutDate,
    })),
  });

  return {
    mode,
    label: "SIMULATED DEMO ANALYSIS",
    status: "verified",
    evaluationDate,
    withheldReason: null,
    fixtureVerification: safeVerificationReport(dashboard.fixtureVerification),
    facilities: dashboard.facilities,
    medicines: dashboard.medicines,
    analysis,
  };
}
