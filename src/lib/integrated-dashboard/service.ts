import "server-only";

import {
  getAuthenticatedStockoutForecastDashboard,
  type ForecastMode,
} from "../forecasting/service";
import { isCompleteVerifiedSyntheticForecastDashboard } from "../expiry-intelligence/service";
import { getAuthenticatedExpiryIntelligenceDashboard } from "../expiry-intelligence/service";
import { getAuthenticatedRedistributionContext } from "../redistribution/service";
import { getAuthenticatedProcurementDashboard } from "../procurement/service";
import type { PersistedFixtureVerificationReport } from "../synthetic-fixtures/verify-persisted";
import type {
  DashboardSection,
  FixtureVerificationSummary,
  IntegratedDashboardData,
  OverviewExpiryBatch,
  OverviewForecast,
  OverviewProcurement,
  OverviewRedistribution,
} from "./aggregate";

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function verificationSummary(
  report: PersistedFixtureVerificationReport | null,
): FixtureVerificationSummary | null {
  if (!report) return null;
  return {
    status: report.status,
    readsComplete: report.readsComplete,
    expectedCounts: report.expectedCounts,
    retrievedCounts: report.retrievedCounts,
    retrievedDistinctDates: report.dateCoverage.retrievedDistinctDates,
    failureCount: report.verification?.failures.length ?? 0,
    queryFailureCount: report.queryFailures.length,
  };
}

function withheldSection<T>(reason: string): DashboardSection<T> {
  return { status: "withheld", reason };
}

function errorSection<T>(message: string): DashboardSection<T> {
  return { status: "error", message };
}

function baseDashboard(
  evaluationDate: string,
  mode: ForecastMode,
  reason: string,
  verification: FixtureVerificationSummary | null = null,
): IntegratedDashboardData {
  return {
    mode,
    evaluationDate,
    verificationStatus: "withheld",
    withheldReason: reason,
    fixtureVerification: verification,
    facilities: null,
    forecasts: withheldSection(reason),
    expiry: withheldSection(reason),
    redistribution: withheldSection(reason),
    procurement: withheldSection(reason),
  };
}

export async function getAuthenticatedIntegratedDashboard(
  evaluationDate: string,
  mode: ForecastMode = "synthetic_demo",
): Promise<IntegratedDashboardData> {
  if (mode !== "synthetic_demo") {
    return baseDashboard(
      evaluationDate,
      mode,
      "The integrated demo overview is available only for the persisted synthetic fixture. Real-world data remains evidence-gated.",
    );
  }

  let forecastDashboard;
  try {
    forecastDashboard = await getAuthenticatedStockoutForecastDashboard(
      evaluationDate,
      mode,
    );
  } catch (error) {
    const message = errorMessage(
      error,
      "Authenticated forecasts and persisted fixture verification could not be loaded.",
    );
    return {
      ...baseDashboard(
        evaluationDate,
        mode,
        "The persisted fixture could not be verified, so the integrated overview is withheld.",
      ),
      forecasts: errorSection(message),
      expiry: withheldSection("Requires verified forecast and fixture evidence."),
      redistribution: withheldSection(
        "Requires verified forecast and expiry evidence.",
      ),
      procurement: withheldSection(
        "Requires verified forecast, expiry, and redistribution evidence.",
      ),
    };
  }

  const report = verificationSummary(forecastDashboard.fixtureVerification);
  if (!isCompleteVerifiedSyntheticForecastDashboard(forecastDashboard)) {
    const reason =
      "The persisted synthetic fixture verification is incomplete or failed; no integrated metrics or recommendations are displayed.";
    return {
      ...baseDashboard(evaluationDate, mode, reason, report),
      facilities: null,
    };
  }

  const forecastRows: OverviewForecast[] = forecastDashboard.results.map(
    ({ facility, medicine, forecast }) => ({
      facilityId: facility.id,
      facilityName: facility.name,
      medicineId: medicine.id,
      medicineName: medicine.generic_name,
      unitOfMeasure: medicine.unit_of_measure,
      usableStock: forecast.usableStock,
      daysUntilStockout: forecast.daysUntilStockout,
      projectedStockoutDate: forecast.projectedStockoutDate,
      riskCategory: forecast.riskCategory,
      status: forecast.status,
    }),
  );

  let expirySection: DashboardSection<OverviewExpiryBatch>;
  let expiryDashboard;
  try {
    expiryDashboard = await getAuthenticatedExpiryIntelligenceDashboard(
      evaluationDate,
      mode,
      forecastDashboard,
    );
    if (expiryDashboard.status !== "verified" || !expiryDashboard.analysis) {
      expirySection = withheldSection(
        expiryDashboard.withheldReason ??
          "Expiry analysis was withheld because its evidence was incomplete.",
      );
      expiryDashboard = undefined;
    } else {
      expirySection = {
        status: "available",
        data: expiryDashboard.analysis.batches.map(
          ({
            batchId,
            facilityId,
            facilityName,
            medicineId,
            medicineName,
            unitOfMeasure,
            expiresOn,
            daysToExpiry,
            expired,
            estimatedRemainingQuantity,
            quantityAtRisk,
            riskLevel,
            priorityReview,
          }) => ({
            batchId,
            facilityId,
            facilityName,
            medicineId,
            medicineName,
            unitOfMeasure,
            expiresOn,
            daysToExpiry,
            expired,
            estimatedRemainingQuantity,
            quantityAtRisk,
            riskLevel,
            priorityReview,
          }),
        ),
      };
    }
  } catch (error) {
    expiryDashboard = undefined;
    expirySection = errorSection(
      errorMessage(error, "Authenticated expiry analysis failed."),
    );
  }

  let redistributionSection: DashboardSection<OverviewRedistribution>;
  let redistributionContext;
  if (!expiryDashboard) {
    redistributionContext = undefined;
    redistributionSection = withheldSection(
      "Redistribution requires the complete verified expiry analysis; see its status above.",
    );
  } else {
    try {
      redistributionContext = await getAuthenticatedRedistributionContext(
        evaluationDate,
        mode,
        forecastDashboard,
        expiryDashboard,
      );
      const { dashboard } = redistributionContext;
      if (dashboard.status !== "verified" || !dashboard.analysis) {
        redistributionSection = withheldSection(
          dashboard.withheldReason ??
            "Redistribution analysis was withheld because required evidence was incomplete.",
        );
        redistributionContext = undefined;
      } else {
        redistributionSection = {
          status: "available",
          data: dashboard.analysis.recommendations.map(
            ({
              id,
              donorFacilityId,
              donorFacilityName,
              recipientFacilityId,
              recipientFacilityName,
              medicineId,
              medicineName,
              unitOfMeasure,
              suggestedQuantity,
              priority,
              explanation,
            }) => ({
              id,
              donorFacilityId,
              donorFacilityName,
              recipientFacilityId,
              recipientFacilityName,
              medicineId,
              medicineName,
              unitOfMeasure,
              suggestedQuantity,
              priority,
              explanation,
            }),
          ),
        };
      }
    } catch (error) {
      redistributionContext = undefined;
      redistributionSection = errorSection(
        errorMessage(error, "Authenticated redistribution analysis failed."),
      );
    }
  }

  let procurementSection: DashboardSection<OverviewProcurement>;
  if (!redistributionContext) {
    procurementSection = withheldSection(
      "Procurement needs require verified forecast, expiry, and redistribution results.",
    );
  } else {
    try {
      const procurementDashboard = await getAuthenticatedProcurementDashboard(
        evaluationDate,
        mode,
        redistributionContext,
      );
      if (
        procurementDashboard.status !== "verified" ||
        !procurementDashboard.analysis
      ) {
        procurementSection = withheldSection(
          procurementDashboard.withheldReason ??
            "Procurement analysis was withheld because required evidence was incomplete.",
        );
      } else {
        procurementSection = {
          status: "available",
          data: procurementDashboard.analysis.recommendations.map(
            ({
              id,
              facilityId,
              facilityName,
              medicineId,
              medicineName,
              unitOfMeasure,
              priority,
              suggestedQuantity,
              residualNeedAfterRedistribution,
              explanation,
            }) => ({
              id,
              facilityId,
              facilityName,
              medicineId,
              medicineName,
              unitOfMeasure,
              priority,
              suggestedQuantity,
              residualNeedAfterRedistribution,
              explanation,
            }),
          ),
        };
      }
    } catch (error) {
      procurementSection = errorSection(
        errorMessage(error, "Authenticated procurement analysis failed."),
      );
    }
  }

  return {
    mode,
    evaluationDate,
    verificationStatus: "verified",
    withheldReason: null,
    fixtureVerification: report,
    facilities: forecastDashboard.facilities.map(({ id, name }) => ({
      id,
      name,
    })),
    forecasts: { status: "available", data: forecastRows },
    expiry: expirySection,
    redistribution: redistributionSection,
    procurement: procurementSection,
  };
}
