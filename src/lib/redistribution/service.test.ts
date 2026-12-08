import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedStockoutForecastDashboard } from "../forecasting/service";
import { getAuthenticatedStockoutForecastDashboard } from "../forecasting/service";
import { isCompleteVerifiedSyntheticForecastDashboard } from "../expiry-intelligence/service";
import { analyzeExpiryRisk } from "../expiry-intelligence/analyze";
import type { PersistedFixtureVerificationReport } from "../synthetic-fixtures/verify-persisted";
import {
  analyzeRedistribution,
  DEFAULT_REDISTRIBUTION_CONFIG,
} from "./analyze";
import {
  getAuthenticatedRedistributionDashboard,
} from "./service";

vi.mock("server-only", () => ({}));

vi.mock("../forecasting/service", () => ({
  getAuthenticatedStockoutForecastDashboard: vi.fn(),
}));

vi.mock("../expiry-intelligence/service", () => ({
  isCompleteVerifiedSyntheticForecastDashboard: vi.fn(),
}));

vi.mock("../expiry-intelligence/analyze", () => ({
  analyzeExpiryRisk: vi.fn(),
}));

vi.mock("./analyze", () => ({
  analyzeRedistribution: vi.fn(),
  DEFAULT_REDISTRIBUTION_CONFIG: Object.freeze({
    donorSafetyStockDays: 7,
    recipientTargetCoverageDays: 14,
    urgentStockoutDays: 7,
  }),
}));

const evaluationDate = "2026-12-05";
const facility = {
  id: "00000001-0000-4000-8000-000000000001",
  facility_code: "FAC-1",
  name: "Facility One",
};
const medicine = {
  id: "00000002-0000-4000-8000-000000000001",
  generic_name: "Medicine One",
  brand_name: null,
  strength: "10 mg",
  dosage_form: "capsule",
  unit_of_measure: "capsule",
};
const batch = {
  batchId: "00000004-0000-4000-8000-000000000001",
  facilityId: facility.id,
  facilityName: facility.name,
  medicineId: medicine.id,
  medicineName: medicine.generic_name,
  medicineStrength: medicine.strength,
  unitOfMeasure: medicine.unit_of_measure,
  batchNumber: "LOT-1",
  expiresOn: "2027-01-10",
  daysToExpiry: 36,
  expired: false,
  expiringWithinDays: null,
  reportedQuantity: 10,
  availableQuantity: 10,
  estimatedRemainingQuantity: 0,
  quantityAtRisk: 0,
  riskLevel: "Low" as const,
  priorityReview: false,
  projectedConsumedBeforeExpiry: true,
  explanation: "Synthetic FEFO projection.",
  redistributionReview: {
    transferRecommended: false as const,
    note: "No transfer is recommended.",
    potentialRecipientFacilities: [],
  },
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

function makeDashboard(): AuthenticatedStockoutForecastDashboard {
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
          averageDailyConsumption: 1,
          recent14Total: 14,
          prior14Total: 14,
          demandTrend: "stable",
          demandTrendPercent: 0,
          trendAdjustedDailyConsumption: 1,
          usableStock: 10,
          daysUntilStockout: 10,
          projectedStockoutDate: "2026-12-15",
          riskCategory: "High",
          status: "available",
          explanation: "Synthetic test forecast.",
          limitations: [],
        },
        inventoryContext: {
          batches: [
            {
              id: batch.batchId,
              batch_number: batch.batchNumber,
              expires_on: batch.expiresOn,
              quantity_on_hand: batch.availableQuantity,
              received_at: "2026-11-15T09:00:00.000Z",
            },
          ],
          reportedQuantityOnHandTotal: batch.availableQuantity,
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

const analysis = {
  evaluationDate,
  recommendations: [],
  suggestedQuantitiesByMedicine: [],
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getAuthenticatedStockoutForecastDashboard).mockResolvedValue(
    makeDashboard(),
  );
  vi.mocked(isCompleteVerifiedSyntheticForecastDashboard).mockReturnValue(true);
  vi.mocked(analyzeExpiryRisk).mockReturnValue({
    evaluationDate,
    batches: Array.from({ length: 163 }, (_, index) => ({
      ...batch,
      batchId: `00000004-0000-4000-8000-${(index + 1).toString(16).padStart(12, "0")}`,
    })),
    summary: {
      expiredBatchCount: 0,
      expiryWindowCounts: [
        { windowDays: 7, batchCount: 0 },
        { windowDays: 14, batchCount: 0 },
        { windowDays: 30, batchCount: 0 },
      ],
      quantityAtRiskByFacilityMedicine: [],
    },
  });
  vi.mocked(analyzeRedistribution).mockReturnValue(analysis);
});

describe("authenticated redistribution service", () => {
  it("uses the verified fixture, expiry analysis and forecasts without writes", async () => {
    const result = await getAuthenticatedRedistributionDashboard(
      evaluationDate,
      "synthetic_demo",
    );

    expect(getAuthenticatedStockoutForecastDashboard).toHaveBeenCalledWith(
      evaluationDate,
      "synthetic_demo",
    );
    expect(isCompleteVerifiedSyntheticForecastDashboard).toHaveBeenCalledOnce();
    expect(analyzeExpiryRisk).toHaveBeenCalledOnce();
    expect(analyzeRedistribution).toHaveBeenCalledOnce();
    expect(result).toMatchObject({
      mode: "synthetic_demo",
      label: "SIMULATED REDISTRIBUTION RECOMMENDATIONS",
      status: "verified",
      analysis,
      assumptions: DEFAULT_REDISTRIBUTION_CONFIG,
    });
    expect(result.fixtureVerification).not.toHaveProperty("verifiedFixture");
  });

  it.each(["failed", "access_incomplete", "query_incomplete"] as const)(
    "withholds all recommendations when fixture verification is %s",
    async (verificationStatus) => {
      const dashboard = makeDashboard();
      dashboard.fixtureVerification = makeReport(verificationStatus);
      vi.mocked(getAuthenticatedStockoutForecastDashboard).mockResolvedValue(
        dashboard,
      );
      vi.mocked(
        isCompleteVerifiedSyntheticForecastDashboard,
      ).mockReturnValue(false);

      const result = await getAuthenticatedRedistributionDashboard(
        evaluationDate,
        "synthetic_demo",
      );

      expect(result.status).toBe("withheld");
      expect(result.analysis).toBeNull();
      expect(result.withheldReason).toContain("complete persisted synthetic fixture");
      expect(analyzeExpiryRisk).not.toHaveBeenCalled();
      expect(analyzeRedistribution).not.toHaveBeenCalled();
    },
  );

  it("withholds recommendations when expiry analysis is incomplete", async () => {
    vi.mocked(analyzeExpiryRisk).mockReturnValue({
      evaluationDate,
      batches: [batch],
      summary: {
        expiredBatchCount: 0,
        expiryWindowCounts: [],
        quantityAtRiskByFacilityMedicine: [],
      },
    });

    const result = await getAuthenticatedRedistributionDashboard(
      evaluationDate,
      "synthetic_demo",
    );

    expect(result.status).toBe("withheld");
    expect(result.analysis).toBeNull();
    expect(analyzeRedistribution).not.toHaveBeenCalled();
  });

  it("does not inherit synthetic evidence in real-world mode", async () => {
    const result = await getAuthenticatedRedistributionDashboard(
      evaluationDate,
      "real_world",
    );

    expect(result.status).toBe("withheld");
    expect(result.analysis).toBeNull();
    expect(result.fixtureVerification).toBeNull();
    expect(result.withheldReason).toContain("physical inventory freshness");
    expect(getAuthenticatedStockoutForecastDashboard).not.toHaveBeenCalled();
    expect(isCompleteVerifiedSyntheticForecastDashboard).not.toHaveBeenCalled();
    expect(analyzeExpiryRisk).not.toHaveBeenCalled();
    expect(analyzeRedistribution).not.toHaveBeenCalled();
  });
});
