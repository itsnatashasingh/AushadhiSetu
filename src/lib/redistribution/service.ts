import "server-only";

import {
  analyzeExpiryRisk,
  type ExpiryAnalysisResult,
  type ExpiryInventoryBatch,
} from "../expiry-intelligence/analyze";
import { isCompleteVerifiedSyntheticForecastDashboard } from "../expiry-intelligence/service";
import {
  getAuthenticatedStockoutForecastDashboard,
  type AuthenticatedStockoutForecastDashboard,
  type ForecastMode,
} from "../forecasting/service";
import type { ExpiryIntelligenceDashboard } from "../expiry-intelligence/service";
import { SYNTHETIC_FIXTURE_V1 } from "../synthetic-fixtures/manifest-v1";
import type { PersistedFixtureVerificationReport } from "../synthetic-fixtures/verify-persisted";
import {
  analyzeRedistribution,
  DEFAULT_REDISTRIBUTION_CONFIG,
  type RedistributionAnalysisResult,
} from "./analyze";

export type RedistributionDashboard = {
  mode: ForecastMode;
  label:
    | "SIMULATED REDISTRIBUTION RECOMMENDATIONS"
    | "REAL-WORLD REDISTRIBUTION WITHHELD";
  status: "verified" | "withheld";
  evaluationDate: string;
  withheldReason: string | null;
  fixtureVerification: PersistedFixtureVerificationReport | null;
  facilities: AuthenticatedStockoutForecastDashboard["facilities"];
  medicines: AuthenticatedStockoutForecastDashboard["medicines"];
  assumptions: typeof DEFAULT_REDISTRIBUTION_CONFIG;
  analysis: RedistributionAnalysisResult | null;
};

export type AuthenticatedRedistributionContext = {
  dashboard: RedistributionDashboard;
  forecastDashboard: AuthenticatedStockoutForecastDashboard | null;
  expiryAnalysis: ExpiryAnalysisResult | null;
};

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
): RedistributionDashboard {
  return {
    mode,
    label:
      mode === "synthetic_demo"
        ? "SIMULATED REDISTRIBUTION RECOMMENDATIONS"
        : "REAL-WORLD REDISTRIBUTION WITHHELD",
    status: "withheld",
    evaluationDate,
    withheldReason: reason,
    fixtureVerification: safeVerificationReport(verification),
    facilities: [],
    medicines: [],
    assumptions: DEFAULT_REDISTRIBUTION_CONFIG,
    analysis: null,
  };
}

function toExpiryBatches(
  dashboard: AuthenticatedStockoutForecastDashboard,
): ExpiryInventoryBatch[] {
  return dashboard.results.flatMap((result) =>
    result.inventoryContext.batches.map((batch) => ({
      id: batch.id,
      facility_id: result.facility.id,
      medicine_id: result.medicine.id,
      batch_number: batch.batch_number,
      expires_on: batch.expires_on,
      quantity_on_hand: batch.quantity_on_hand,
    })),
  );
}

export async function getAuthenticatedRedistributionContext(
  evaluationDate: string,
  mode: ForecastMode,
  providedForecastDashboard?: AuthenticatedStockoutForecastDashboard,
  providedExpiryDashboard?: ExpiryIntelligenceDashboard,
): Promise<AuthenticatedRedistributionContext> {
  if (mode !== "synthetic_demo") {
    return {
      dashboard: makeWithheldDashboard(
        mode,
        evaluationDate,
        "Real-world redistribution requires verified physical inventory freshness and complete consumption history. Those evidence types are not available, so no suggestions were generated.",
        null,
      ),
      forecastDashboard: null,
      expiryAnalysis: null,
    };
  }

  const dashboard =
    providedForecastDashboard ??
    (await getAuthenticatedStockoutForecastDashboard(evaluationDate, mode));
  if (!isCompleteVerifiedSyntheticForecastDashboard(dashboard)) {
    return {
      dashboard: makeWithheldDashboard(
        mode,
        evaluationDate,
        "Redistribution suggestions are withheld until the complete persisted synthetic fixture and all facility–medicine evidence pass verification.",
        dashboard.fixtureVerification,
      ),
      forecastDashboard: null,
      expiryAnalysis: null,
    };
  }

  const expiryAnalysis = providedExpiryDashboard
    ? providedExpiryDashboard.status === "verified" &&
      providedExpiryDashboard.evaluationDate === evaluationDate
      ? providedExpiryDashboard.analysis
      : null
    : analyzeExpiryRisk({
        evaluationDate,
        facilities: dashboard.facilities,
        medicines: dashboard.medicines,
        batches: toExpiryBatches(dashboard),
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

  if (!expiryAnalysis) {
    return {
      dashboard: makeWithheldDashboard(
        mode,
        evaluationDate,
        providedExpiryDashboard?.withheldReason ??
          "Redistribution suggestions are withheld because complete verified expiry analysis is unavailable.",
        dashboard.fixtureVerification,
      ),
      forecastDashboard: null,
      expiryAnalysis: null,
    };
  }

  if (
    expiryAnalysis.evaluationDate !== SYNTHETIC_FIXTURE_V1.evaluationDate ||
    expiryAnalysis.batches.length !==
      SYNTHETIC_FIXTURE_V1.expected.inventoryBatches
  ) {
    return {
      dashboard: makeWithheldDashboard(
        mode,
        evaluationDate,
        "Redistribution suggestions are withheld because batch expiry analysis did not cover the complete verified inventory fixture.",
        dashboard.fixtureVerification,
      ),
      forecastDashboard: null,
      expiryAnalysis: null,
    };
  }

  const analysis = analyzeRedistribution({
    evaluationDate,
    facilities: dashboard.facilities,
    medicines: dashboard.medicines,
    forecasts: dashboard.results.map((result) => ({
      facilityId: result.facility.id,
      medicineId: result.medicine.id,
      unitOfMeasure: result.medicine.unit_of_measure,
      status: result.forecast.status,
      usableStock: result.forecast.usableStock,
      trendAdjustedDailyConsumption:
        result.forecast.trendAdjustedDailyConsumption,
      daysUntilStockout: result.forecast.daysUntilStockout,
      projectedStockoutDate: result.forecast.projectedStockoutDate,
      historyCompleteness: result.dataAvailability.historyCompleteness,
      inventoryFreshness: result.dataAvailability.inventoryFreshness,
    })),
    batches: expiryAnalysis.batches.map((batch) => ({
      batchId: batch.batchId,
      facilityId: batch.facilityId,
      facilityName: batch.facilityName,
      medicineId: batch.medicineId,
      medicineName: batch.medicineName,
      unitOfMeasure: batch.unitOfMeasure,
      batchNumber: batch.batchNumber,
      expiresOn: batch.expiresOn,
      availableQuantity: batch.availableQuantity,
      expired: batch.expired,
    })),
  });

  return {
    dashboard: {
      mode,
      label: "SIMULATED REDISTRIBUTION RECOMMENDATIONS",
      status: "verified",
      evaluationDate,
      withheldReason: null,
      fixtureVerification: safeVerificationReport(
        dashboard.fixtureVerification,
      ),
      facilities: dashboard.facilities,
      medicines: dashboard.medicines,
      assumptions: DEFAULT_REDISTRIBUTION_CONFIG,
      analysis,
    },
    forecastDashboard: dashboard,
    expiryAnalysis,
  };
}

export async function getAuthenticatedRedistributionDashboard(
  evaluationDate: string,
  mode: ForecastMode,
): Promise<RedistributionDashboard> {
  const context = await getAuthenticatedRedistributionContext(
    evaluationDate,
    mode,
  );
  return context.dashboard;
}
