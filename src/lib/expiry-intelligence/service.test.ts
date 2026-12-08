import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedStockoutForecastDashboard } from "../forecasting/service";
import { getAuthenticatedStockoutForecastDashboard } from "../forecasting/service";
import type { PersistedFixtureVerificationReport } from "../synthetic-fixtures/verify-persisted";
import { analyzeExpiryRisk } from "./analyze";
import type { ExpiryAnalysisResult } from "./analyze";
import { getAuthenticatedExpiryIntelligenceDashboard } from "./service";

vi.mock("server-only", () => ({}));

vi.mock("../forecasting/service", () => ({
  getAuthenticatedStockoutForecastDashboard: vi.fn(),
}));

vi.mock("./analyze", () => ({
  analyzeExpiryRisk: vi.fn(),
}));

const evaluationDate = "2026-12-05";
const facilities = Array.from({ length: 8 }, (_, index) => ({
  id: `00000001-0000-4000-8000-${(index + 1).toString(16).padStart(12, "0")}`,
  facility_code: `FAC-${index + 1}`,
  name: `Facility ${index + 1}`,
}));
const medicines = Array.from({ length: 20 }, (_, index) => ({
  id: `00000002-0000-4000-8000-${(index + 1).toString(16).padStart(12, "0")}`,
  generic_name: `Medicine ${index + 1}`,
  brand_name: null,
  strength: "10 mg",
  dosage_form: "tablet",
  unit_of_measure: "tablet",
}));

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

function makeVerifiedDashboard(): AuthenticatedStockoutForecastDashboard {
  const results: AuthenticatedStockoutForecastDashboard["results"] = [];
  for (const facility of facilities) {
    for (const medicine of medicines) {
      results.push({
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
          explanation: "Synthetic test forecast.",
          limitations: [],
        },
        inventoryContext: {
          batches: [],
          reportedQuantityOnHandTotal: 0,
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
      });
    }
  }
  results[0].inventoryContext.batches = Array.from({ length: 163 }, (_, index) => ({
    id: `00000004-0000-4000-8000-${(index + 1).toString(16).padStart(12, "0")}`,
    batch_number: `LOT-${index + 1}`,
    expires_on: "2027-01-10",
    quantity_on_hand: 10,
    received_at: "2026-11-15T09:00:00.000Z",
  }));
  return {
    mode: "synthetic_demo",
    label: "SIMULATED DEMO FORECASTS",
    evaluationDate,
    fixtureVerification: makeReport(),
    facilities,
    medicines,
    results,
  };
}

const emptyAnalysis: ExpiryAnalysisResult = {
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

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(analyzeExpiryRisk).mockReturnValue(emptyAnalysis);
  vi.mocked(getAuthenticatedStockoutForecastDashboard).mockResolvedValue(
    makeVerifiedDashboard(),
  );
});

describe("authenticated expiry intelligence service", () => {
  it("uses only the complete verified synthetic dashboard for projections", async () => {
    const result = await getAuthenticatedExpiryIntelligenceDashboard(
      evaluationDate,
      "synthetic_demo",
    );

    expect(getAuthenticatedStockoutForecastDashboard).toHaveBeenCalledWith(
      evaluationDate,
      "synthetic_demo",
    );
    expect(result).toMatchObject({
      mode: "synthetic_demo",
      label: "SIMULATED DEMO ANALYSIS",
      status: "verified",
      analysis: emptyAnalysis,
    });
    expect(analyzeExpiryRisk).toHaveBeenCalledTimes(1);
    expect(vi.mocked(analyzeExpiryRisk).mock.calls[0][0].batches).toHaveLength(163);
    expect(vi.mocked(analyzeExpiryRisk).mock.calls[0][0].forecasts).toHaveLength(160);
  });

  it.each(["failed", "access_incomplete", "query_incomplete"] as const)(
    "withholds expiry projections when fixture verification is %s",
    async (verificationStatus) => {
    const dashboard = makeVerifiedDashboard();
    dashboard.fixtureVerification = makeReport(verificationStatus);
    dashboard.results = [];
    vi.mocked(getAuthenticatedStockoutForecastDashboard).mockResolvedValue(
      dashboard,
    );

    const result = await getAuthenticatedExpiryIntelligenceDashboard(
      evaluationDate,
      "synthetic_demo",
    );

    expect(result.status).toBe("withheld");
    expect(result.analysis).toBeNull();
    expect(result.withheldReason).toContain("complete persisted synthetic fixture");
    expect(analyzeExpiryRisk).not.toHaveBeenCalled();
    },
  );

  it("does not inherit synthetic evidence in real-world mode", async () => {
    const dashboard = makeVerifiedDashboard();
    dashboard.mode = "real_world";
    dashboard.label = "REAL-WORLD FORECASTS";
    dashboard.fixtureVerification = null;
    vi.mocked(getAuthenticatedStockoutForecastDashboard).mockResolvedValue(
      dashboard,
    );

    const result = await getAuthenticatedExpiryIntelligenceDashboard(
      evaluationDate,
      "real_world",
    );

    expect(getAuthenticatedStockoutForecastDashboard).toHaveBeenCalledWith(
      evaluationDate,
      "real_world",
    );
    expect(result.status).toBe("withheld");
    expect(result.analysis).toBeNull();
    expect(result.fixtureVerification).toBeNull();
    expect(result.withheldReason).toContain("physical inventory freshness");
    expect(analyzeExpiryRisk).not.toHaveBeenCalled();
  });
});
