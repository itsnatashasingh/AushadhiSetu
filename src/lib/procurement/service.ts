import "server-only";

import {
  listSupplierMedicineAvailability,
  listSuppliers,
} from "../database/queries";
import { createSupabaseServerClient } from "../supabase/server";
import { SYNTHETIC_FIXTURE_V1 } from "../synthetic-fixtures/manifest-v1";
import type { PersistedFixtureVerificationReport } from "../synthetic-fixtures/verify-persisted";
import type { ForecastMode } from "../forecasting/service";
import {
  getAuthenticatedRedistributionContext,
  type AuthenticatedRedistributionContext,
  type RedistributionDashboard,
} from "../redistribution/service";
import {
  analyzeProcurement,
  DEFAULT_PROCUREMENT_CONFIG,
  type ProcurementAnalysisResult,
} from "./analyze";

export type ProcurementDashboard = {
  mode: ForecastMode;
  label:
    | "SIMULATED PROCUREMENT RECOMMENDATIONS"
    | "REAL-WORLD PROCUREMENT WITHHELD";
  status: "verified" | "withheld";
  evaluationDate: string;
  withheldReason: string | null;
  fixtureVerification: PersistedFixtureVerificationReport | null;
  facilities: RedistributionDashboard["facilities"];
  medicines: RedistributionDashboard["medicines"];
  assumptions: typeof DEFAULT_PROCUREMENT_CONFIG;
  analysis: ProcurementAnalysisResult | null;
};

export class ProcurementAuthenticationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProcurementAuthenticationError";
  }
}

function makeWithheldDashboard(
  mode: ForecastMode,
  evaluationDate: string,
  reason: string,
  verification: PersistedFixtureVerificationReport | null,
): ProcurementDashboard {
  return {
    mode,
    label:
      mode === "synthetic_demo"
        ? "SIMULATED PROCUREMENT RECOMMENDATIONS"
        : "REAL-WORLD PROCUREMENT WITHHELD",
    status: "withheld",
    evaluationDate,
    withheldReason: reason,
    fixtureVerification: verification,
    facilities: [],
    medicines: [],
    assumptions: DEFAULT_PROCUREMENT_CONFIG,
    analysis: null,
  };
}

export async function getAuthenticatedProcurementDashboard(
  evaluationDate: string,
  mode: ForecastMode,
  providedContext?: AuthenticatedRedistributionContext,
): Promise<ProcurementDashboard> {
  if (mode !== "synthetic_demo") {
    return makeWithheldDashboard(
      mode,
      evaluationDate,
      "Real-world procurement recommendations require verified complete consumption history and physical inventory-count evidence. Those evidence types are not available.",
      null,
    );
  }
  if (evaluationDate !== SYNTHETIC_FIXTURE_V1.evaluationDate) {
    return makeWithheldDashboard(
      mode,
      evaluationDate,
      `Synthetic procurement recommendations are fixed to ${SYNTHETIC_FIXTURE_V1.evaluationDate}.`,
      null,
    );
  }

  const context =
    providedContext ??
    (await getAuthenticatedRedistributionContext(evaluationDate, mode));
  const redistribution = context.dashboard;
  const forecastDashboard = context.forecastDashboard;
  const expiryAnalysis = context.expiryAnalysis;
  if (
    redistribution.status !== "verified" ||
    !redistribution.analysis ||
    !forecastDashboard ||
    !expiryAnalysis ||
    expiryAnalysis.batches.length !==
      SYNTHETIC_FIXTURE_V1.expected.inventoryBatches ||
    forecastDashboard.mode !== "synthetic_demo" ||
    forecastDashboard.evaluationDate !== SYNTHETIC_FIXTURE_V1.evaluationDate
  ) {
    return makeWithheldDashboard(
      mode,
      evaluationDate,
      redistribution.withheldReason ??
        "Procurement recommendations are withheld until the persisted synthetic fixture, forecasts, expiry analysis, and redistribution analysis are completely verified.",
      redistribution.fixtureVerification,
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) {
    throw new ProcurementAuthenticationError(
      `Could not verify the authenticated Supabase user for supplier matching: ${authError.message}`,
    );
  }
  if (!authData.user) {
    throw new ProcurementAuthenticationError(
      "An authenticated Supabase session is required for supplier matching.",
    );
  }

  const [suppliers, supplierMedicineLinks] = await Promise.all([
    listSuppliers(undefined, supabase),
    listSupplierMedicineAvailability(undefined, supabase),
  ]);
  const facilityIds = new Set(
    forecastDashboard.facilities.map(({ id }) => id),
  );
  const supplierById = new Map(
    suppliers.map((supplier) => [supplier.id, supplier]),
  );
  if (supplierById.size !== suppliers.length) {
    throw new Error("Supplier query returned duplicate supplier identities.");
  }

  const supplierLinks = supplierMedicineLinks.map((link) => {
    const supplier = supplierById.get(link.supplier_id);
    if (
      !supplier ||
      supplier.facility_id !== link.facility_id ||
      !facilityIds.has(link.facility_id)
    ) {
      throw new Error(
        `Supplier-medicine relationship ${link.supplier_id}:${link.medicine_id} is incomplete or outside the verified facility set.`,
      );
    }
    return {
      facilityId: link.facility_id,
      supplierId: supplier.id,
      medicineId: link.medicine_id,
      supplierName: supplier.name,
      supplierIsActive: supplier.is_active,
    };
  });

  const analysis = analyzeProcurement({
    mode,
    fixtureVerified: true,
    evaluationDate,
    facilities: forecastDashboard.facilities,
    medicines: forecastDashboard.medicines,
    forecasts: forecastDashboard.results.map((result) => ({
      mode: result.mode,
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
    expiryBatches: expiryAnalysis.batches.map((batch) => ({
      batchId: batch.batchId,
      facilityId: batch.facilityId,
      medicineId: batch.medicineId,
      daysToExpiry: batch.daysToExpiry,
      expired: batch.expired,
      availableQuantity: batch.availableQuantity,
      estimatedRemainingQuantity: batch.estimatedRemainingQuantity,
    })),
    supplierLinks,
    redistributionRecommendations:
      redistribution.analysis.recommendations,
  });

  if (analysis.status !== "verified") {
    return makeWithheldDashboard(
      mode,
      evaluationDate,
      analysis.withheldReason ??
        "Procurement analysis was withheld because required evidence was incomplete.",
      redistribution.fixtureVerification,
    );
  }

  return {
    mode,
    label: "SIMULATED PROCUREMENT RECOMMENDATIONS",
    status: "verified",
    evaluationDate,
    withheldReason: null,
    fixtureVerification: redistribution.fixtureVerification,
    facilities: forecastDashboard.facilities,
    medicines: forecastDashboard.medicines,
    assumptions: DEFAULT_PROCUREMENT_CONFIG,
    analysis,
  };
}
