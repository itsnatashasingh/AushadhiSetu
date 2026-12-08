import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getAuthenticatedStockoutForecastDashboard,
  type AuthenticatedStockoutForecastDashboard,
} from "../forecasting/service";
import { isCompleteVerifiedSyntheticForecastDashboard } from "../expiry-intelligence/service";
import {
  getAuthenticatedExpiryIntelligenceDashboard,
  type ExpiryIntelligenceDashboard,
} from "../expiry-intelligence/service";
import {
  getAuthenticatedRedistributionContext,
  type AuthenticatedRedistributionContext,
} from "../redistribution/service";
import {
  getAuthenticatedProcurementDashboard,
  type ProcurementDashboard,
} from "../procurement/service";
import { DEFAULT_REDISTRIBUTION_CONFIG } from "../redistribution/analyze";
import { DEFAULT_PROCUREMENT_CONFIG } from "../procurement/analyze";
import type { PersistedFixtureVerificationReport } from "../synthetic-fixtures/verify-persisted";
import { getAuthenticatedIntegratedDashboard } from "./service";

vi.mock("server-only", () => ({}));

vi.mock("../forecasting/service", () => ({
  getAuthenticatedStockoutForecastDashboard: vi.fn(),
}));

vi.mock("../expiry-intelligence/service", () => ({
  isCompleteVerifiedSyntheticForecastDashboard: vi.fn(),
  getAuthenticatedExpiryIntelligenceDashboard: vi.fn(),
}));

vi.mock("../redistribution/service", () => ({
  getAuthenticatedRedistributionContext: vi.fn(),
}));

vi.mock("../procurement/service", () => ({
  getAuthenticatedProcurementDashboard: vi.fn(),
}));

const evaluationDate = "2026-12-05";
const facility = {
  id: "00000001-0000-4000-8000-000000000001",
  facility_code: "FAC-A",
  name: "Facility A",
};
const medicine = {
  id: "00000002-0000-4000-8000-000000000001",
  generic_name: "Medicine A",
  brand_name: null,
  strength: "10 mg",
  dosage_form: "tablet",
  unit_of_measure: "tablet",
};

function makeReport(
  status: PersistedFixtureVerificationReport["status"] = "verified",
): PersistedFixtureVerificationReport {
  const counts = {
    facilities: 8,
    medicines: 20,
    combinations: 160,
    consumptionRecords: 14400,
    inventoryBatches: 163,
  };
  return {
    status,
    readOnly: true,
    expectedCounts: counts,
    retrievedCounts: counts,
    readsComplete: status === "verified",
    access: {
      expectedFacilities: 8,
      visibleExpectedFacilities: 8,
      inaccessibleOrUnavailableFacilityIds: [],
    },
    dateCoverage: {
      expectedStart: "2026-09-07",
      expectedEnd: evaluationDate,
      retrievedDistinctDates: 90,
      retrievedDates: [],
      missingExpectedDates: [],
      unexpectedDates: [],
    },
    verification:
      status === "verified"
        ? {
            status: "verified",
            fixtureId: "aushadhisetu-demo-2026-12",
            fixtureVersion: "1.0.0",
            expectedCounts: counts,
            actualCounts: counts,
            actualHashes: {
              facilitiesSha256: "verified",
              medicinesSha256: "verified",
              consumptionSha256: "verified",
              inventorySha256: "verified",
            },
            failures: [],
          }
        : null,
    queryFailures: [],
  };
}

function makeForecastDashboard(): AuthenticatedStockoutForecastDashboard {
  return {
    mode: "synthetic_demo",
    label: "SIMULATED DEMO FORECASTS",
    evaluationDate,
    fixtureVerification: makeReport(),
    facilities: [facility],
    medicines: [medicine],
    results: [
      {
        mode: "synthetic_demo",
        label: "SIMULATED DEMO FORECAST",
        facility,
        medicine,
        forecast: {
          facilityId: facility.id,
          medicineId: medicine.id,
          medicineName: medicine.generic_name,
          unitOfMeasure: medicine.unit_of_measure,
          averageDailyConsumption: 2,
          recent14Total: 28,
          prior14Total: 28,
          demandTrend: "stable",
          demandTrendPercent: 0,
          trendAdjustedDailyConsumption: 2,
          usableStock: 10,
          daysUntilStockout: 5,
          projectedStockoutDate: "2026-12-10",
          riskCategory: "High",
          status: "available",
          explanation: "Synthetic fixture test.",
          limitations: [],
        },
        inventoryContext: {
          batches: [
            {
              id: "00000004-0000-4000-8000-000000000001",
              batch_number: "LOT-A",
              expires_on: "2027-01-10",
              quantity_on_hand: 10,
              received_at: "2026-11-15T09:00:00.000Z",
            },
          ],
          reportedQuantityOnHandTotal: 10,
        },
        consumptionContext: {
          windowStartDate: "2026-11-08",
          windowEndDate: evaluationDate,
          records: [],
          recordedQuantityTotal: 0,
        },
        dataAvailability: {
          historyCompleteness: "verified_fixture_window",
          inventoryFreshness: "verified_synthetic_snapshot",
          blockers: [],
          reasons: [],
        },
      },
    ],
  };
}

const expiryAnalysis = {
  evaluationDate,
  batches: [],
  summary: {
    expiredBatchCount: 0,
    expiryWindowCounts: [
      { windowDays: 7, batchCount: 0 },
      { windowDays: 14, batchCount: 0 },
      { windowDays: 30, batchCount: 0 },
    ],
    quantityAtRiskByFacilityMedicine: [],
  },
};

function makeExpiryDashboard(): ExpiryIntelligenceDashboard {
  return {
    mode: "synthetic_demo",
    label: "SIMULATED DEMO ANALYSIS",
    status: "verified",
    evaluationDate,
    withheldReason: null,
    fixtureVerification: makeReport(),
    facilities: [facility],
    medicines: [medicine],
    analysis: expiryAnalysis,
  };
}

function makeRedistributionContext(
  forecastDashboard = makeForecastDashboard(),
): AuthenticatedRedistributionContext {
  return {
    dashboard: {
      mode: "synthetic_demo",
      label: "SIMULATED REDISTRIBUTION RECOMMENDATIONS",
      status: "verified",
      evaluationDate,
      withheldReason: null,
      fixtureVerification: makeReport(),
      facilities: [facility],
      medicines: [medicine],
      assumptions: DEFAULT_REDISTRIBUTION_CONFIG,
      analysis: {
        evaluationDate,
        recommendations: [],
        suggestedQuantitiesByMedicine: [],
      },
    },
    forecastDashboard,
    expiryAnalysis,
  };
}

function makeProcurementDashboard(): ProcurementDashboard {
  return {
    mode: "synthetic_demo",
    label: "SIMULATED PROCUREMENT RECOMMENDATIONS",
    status: "verified",
    evaluationDate,
    withheldReason: null,
    fixtureVerification: makeReport(),
    facilities: [facility],
    medicines: [medicine],
    assumptions: DEFAULT_PROCUREMENT_CONFIG,
    analysis: {
      status: "verified",
      evaluationDate,
      withheldReason: null,
      withheldCombinationCount: 0,
      recommendations: [],
      suggestedQuantitiesByMedicine: [],
    },
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getAuthenticatedStockoutForecastDashboard).mockResolvedValue(
    makeForecastDashboard(),
  );
  vi.mocked(isCompleteVerifiedSyntheticForecastDashboard).mockReturnValue(true);
  vi.mocked(getAuthenticatedExpiryIntelligenceDashboard).mockResolvedValue(
    makeExpiryDashboard(),
  );
  vi.mocked(getAuthenticatedRedistributionContext).mockResolvedValue(
    makeRedistributionContext(),
  );
  vi.mocked(getAuthenticatedProcurementDashboard).mockResolvedValue(
    makeProcurementDashboard(),
  );
});

describe("authenticated integrated dashboard service", () => {
  it("reuses one verified forecast result across every intelligence service", async () => {
    const forecastDashboard = makeForecastDashboard();
    vi.mocked(getAuthenticatedStockoutForecastDashboard).mockResolvedValue(
      forecastDashboard,
    );
    const expiryDashboard = makeExpiryDashboard();
    vi.mocked(getAuthenticatedExpiryIntelligenceDashboard).mockResolvedValue(
      expiryDashboard,
    );
    const redistributionContext = makeRedistributionContext(forecastDashboard);
    vi.mocked(getAuthenticatedRedistributionContext).mockResolvedValue(
      redistributionContext,
    );

    const result = await getAuthenticatedIntegratedDashboard(evaluationDate);

    expect(getAuthenticatedStockoutForecastDashboard).toHaveBeenCalledTimes(1);
    expect(getAuthenticatedExpiryIntelligenceDashboard).toHaveBeenCalledWith(
      evaluationDate,
      "synthetic_demo",
      forecastDashboard,
    );
    expect(getAuthenticatedRedistributionContext).toHaveBeenCalledWith(
      evaluationDate,
      "synthetic_demo",
      forecastDashboard,
      expiryDashboard,
    );
    expect(getAuthenticatedProcurementDashboard).toHaveBeenCalledWith(
      evaluationDate,
      "synthetic_demo",
      redistributionContext,
    );
    expect(result.verificationStatus).toBe("verified");
    expect(result.forecasts.status).toBe("available");
  });

  it("withholds the overview and skips downstream services on failed verification", async () => {
    const forecastDashboard = makeForecastDashboard();
    forecastDashboard.fixtureVerification = makeReport("failed");
    vi.mocked(getAuthenticatedStockoutForecastDashboard).mockResolvedValue(
      forecastDashboard,
    );
    vi.mocked(isCompleteVerifiedSyntheticForecastDashboard).mockReturnValue(false);

    const result = await getAuthenticatedIntegratedDashboard(evaluationDate);

    expect(result.verificationStatus).toBe("withheld");
    expect(result.fixtureVerification?.status).toBe("failed");
    expect(result.forecasts.status).toBe("withheld");
    expect(getAuthenticatedExpiryIntelligenceDashboard).not.toHaveBeenCalled();
    expect(getAuthenticatedRedistributionContext).not.toHaveBeenCalled();
    expect(getAuthenticatedProcurementDashboard).not.toHaveBeenCalled();
  });

  it("reports forecast service errors without substituting zero metrics", async () => {
    vi.mocked(getAuthenticatedStockoutForecastDashboard).mockRejectedValue(
      new Error("RLS query failed."),
    );

    const result = await getAuthenticatedIntegratedDashboard(evaluationDate);

    expect(result.verificationStatus).toBe("withheld");
    expect(result.forecasts).toEqual({
      status: "error",
      message: "RLS query failed.",
    });
    expect(result.withheldReason).toMatch(/could not be verified/);
  });

  it("keeps successful sections while reporting an individual service failure", async () => {
    vi.mocked(getAuthenticatedExpiryIntelligenceDashboard).mockRejectedValue(
      new Error("Expiry analysis failed."),
    );

    const result = await getAuthenticatedIntegratedDashboard(evaluationDate);

    expect(result.verificationStatus).toBe("verified");
    expect(result.forecasts.status).toBe("available");
    expect(result.expiry).toEqual({
      status: "error",
      message: "Expiry analysis failed.",
    });
    expect(result.redistribution.status).toBe("withheld");
    expect(result.procurement.status).toBe("withheld");
    expect(getAuthenticatedRedistributionContext).not.toHaveBeenCalled();
  });

  it("does not query or expose synthetic results in real-world mode", async () => {
    const result = await getAuthenticatedIntegratedDashboard(
      evaluationDate,
      "real_world",
    );

    expect(result.mode).toBe("real_world");
    expect(result.verificationStatus).toBe("withheld");
    expect(result.fixtureVerification).toBeNull();
    expect(getAuthenticatedStockoutForecastDashboard).not.toHaveBeenCalled();
  });
});
