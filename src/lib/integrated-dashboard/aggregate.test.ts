import { describe, expect, it } from "vitest";
import {
  buildIntegratedDashboardOverview,
  type IntegratedDashboardData,
  type OverviewExpiryBatch,
  type OverviewForecast,
  type OverviewProcurement,
  type OverviewRedistribution,
} from "./aggregate";

const facilities = [
  { id: "facility-a", name: "Facility A" },
  { id: "facility-b", name: "Facility B" },
];

function forecast(
  overrides: Partial<OverviewForecast> = {},
): OverviewForecast {
  return {
    facilityId: "facility-a",
    facilityName: "Facility A",
    medicineId: "medicine-a",
    medicineName: "Medicine A",
    unitOfMeasure: "tablet",
    usableStock: 12,
    daysUntilStockout: 5,
    projectedStockoutDate: "2026-12-10",
    riskCategory: "High",
    status: "available",
    ...overrides,
  };
}

function expiryBatch(
  overrides: Partial<OverviewExpiryBatch> = {},
): OverviewExpiryBatch {
  return {
    batchId: "batch-a",
    facilityId: "facility-a",
    facilityName: "Facility A",
    medicineId: "medicine-a",
    medicineName: "Medicine A",
    unitOfMeasure: "tablet",
    expiresOn: "2026-12-20",
    daysToExpiry: 15,
    expired: false,
    estimatedRemainingQuantity: 4,
    quantityAtRisk: 4,
    riskLevel: "High",
    priorityReview: true,
    ...overrides,
  };
}

function redistribution(
  overrides: Partial<OverviewRedistribution> = {},
): OverviewRedistribution {
  return {
    id: "transfer-a",
    donorFacilityId: "facility-a",
    donorFacilityName: "Facility A",
    recipientFacilityId: "facility-b",
    recipientFacilityName: "Facility B",
    medicineId: "medicine-a",
    medicineName: "Medicine A",
    unitOfMeasure: "tablet",
    suggestedQuantity: 5,
    priority: "High",
    explanation: "Verified surplus and recipient need.",
    ...overrides,
  };
}

function procurement(
  overrides: Partial<OverviewProcurement> = {},
): OverviewProcurement {
  return {
    id: "facility-b:medicine-a",
    facilityId: "facility-b",
    facilityName: "Facility B",
    medicineId: "medicine-a",
    medicineName: "Medicine A",
    unitOfMeasure: "tablet",
    priority: "Urgent",
    suggestedQuantity: 3,
    residualNeedAfterRedistribution: 3,
    explanation: "Residual target gap after proposed transfer.",
    ...overrides,
  };
}

function makeData(
  overrides: Partial<IntegratedDashboardData> = {},
): IntegratedDashboardData {
  return {
    mode: "synthetic_demo",
    evaluationDate: "2026-12-05",
    verificationStatus: "verified",
    withheldReason: null,
    fixtureVerification: null,
    facilities,
    forecasts: { status: "available", data: [] },
    expiry: { status: "available", data: [] },
    redistribution: { status: "available", data: [] },
    procurement: { status: "available", data: [] },
    ...overrides,
  };
}

describe("integrated dashboard aggregation", () => {
  it("aggregates service results without combining different medicines or units", () => {
    const data = makeData({
      forecasts: {
        status: "available",
        data: [
          forecast(),
          forecast({
            facilityId: "facility-b",
            facilityName: "Facility B",
            medicineId: "medicine-b",
            medicineName: "Medicine B",
            unitOfMeasure: "capsule",
            riskCategory: "Critical",
            daysUntilStockout: 2,
          }),
          forecast({
            facilityId: "facility-b",
            facilityName: "Facility B",
            medicineId: "medicine-c",
            medicineName: "Medicine C",
            riskCategory: null,
            status: "insufficient_history",
          }),
        ],
      },
      expiry: {
        status: "available",
        data: [
          expiryBatch(),
          expiryBatch({
            batchId: "batch-b",
            facilityId: "facility-b",
            facilityName: "Facility B",
            quantityAtRisk: 2,
          }),
          expiryBatch({
            batchId: "batch-c",
            medicineId: "medicine-b",
            medicineName: "Medicine B",
            unitOfMeasure: "capsule",
            quantityAtRisk: 7,
          }),
          expiryBatch({
            batchId: "batch-outside",
            daysToExpiry: 45,
            expiresOn: "2027-01-19",
            priorityReview: false,
            quantityAtRisk: null,
          }),
        ],
      },
      redistribution: {
        status: "available",
        data: [redistribution(), redistribution()],
      },
      procurement: {
        status: "available",
        data: [procurement()],
      },
    });

    const overview = buildIntegratedDashboardOverview(data);

    expect(overview.metrics).toMatchObject({
      activeFacilities: 2,
      medicinesMonitored: 3,
      forecastsAvailable: 2,
      criticalHighRisks: 2,
      expiryReviewBatches: 3,
      redistributionOpportunities: 1,
      procurementRequirements: 1,
    });
    expect(overview.metrics.expiryExposure).toEqual([
      {
        medicineId: "medicine-b",
        medicineName: "Medicine B",
        unitOfMeasure: "capsule",
        quantity: 7,
      },
      {
        medicineId: "medicine-a",
        medicineName: "Medicine A",
        unitOfMeasure: "tablet",
        quantity: 6,
      },
    ]);
    expect(overview.redistributionHighlights).toHaveLength(1);
    expect(overview.procurementHighlights?.[0].residualNeedAfterRedistribution).toBe(3);
  });

  it("filters every section consistently when a facility is selected", () => {
    const data = makeData({
      forecasts: {
        status: "available",
        data: [forecast(), forecast({ facilityId: "facility-b", facilityName: "Facility B" })],
      },
      expiry: {
        status: "available",
        data: [
          expiryBatch(),
          expiryBatch({
            batchId: "batch-b",
            facilityId: "facility-b",
            facilityName: "Facility B",
          }),
        ],
      },
      redistribution: {
        status: "available",
        data: [
          redistribution(),
          redistribution({
            id: "transfer-c",
            donorFacilityId: "facility-b",
            donorFacilityName: "Facility B",
            recipientFacilityId: "facility-a",
            recipientFacilityName: "Facility A",
          }),
        ],
      },
      procurement: {
        status: "available",
        data: [
          procurement(),
          procurement({
            id: "facility-a:medicine-b",
            facilityId: "facility-a",
            facilityName: "Facility A",
            medicineId: "medicine-b",
            medicineName: "Medicine B",
          }),
        ],
      },
    });

    const overview = buildIntegratedDashboardOverview(data, "facility-b");

    expect(overview.metrics).toMatchObject({
      activeFacilities: 1,
      medicinesMonitored: 1,
      forecastsAvailable: 1,
      expiryReviewBatches: 1,
      redistributionOpportunities: 2,
      procurementRequirements: 1,
    });
    expect(overview.stockoutHighlights?.every((row) => row.facilityId === "facility-b")).toBe(true);
    expect(overview.expiryHighlights?.every((row) => row.facilityId === "facility-b")).toBe(true);
    expect(
      overview.redistributionHighlights?.every(
        (row) =>
          row.donorFacilityId === "facility-b" ||
          row.recipientFacilityId === "facility-b",
      ),
    ).toBe(true);
    expect(overview.procurementHighlights?.every((row) => row.facilityId === "facility-b")).toBe(true);
  });

  it("returns zero counts for valid empty service results", () => {
    const overview = buildIntegratedDashboardOverview(makeData());

    expect(overview.metrics).toMatchObject({
      activeFacilities: 2,
      medicinesMonitored: 0,
      forecastsAvailable: 0,
      criticalHighRisks: 0,
      expiryReviewBatches: 0,
      expiryExposure: [],
      redistributionOpportunities: 0,
      procurementRequirements: 0,
    });
    expect(overview.stockoutHighlights).toEqual([]);
    expect(overview.expiryHighlights).toEqual([]);
  });

  it("keeps failed service metrics unavailable while retaining successful sections", () => {
    const overview = buildIntegratedDashboardOverview(
      makeData({
        forecasts: { status: "available", data: [forecast()] },
        expiry: { status: "error", message: "Expiry query failed." },
        redistribution: {
          status: "withheld",
          reason: "Expiry evidence unavailable.",
        },
        procurement: { status: "error", message: "Supplier query failed." },
      }),
    );

    expect(overview.metrics.forecastsAvailable).toBe(1);
    expect(overview.metrics.expiryReviewBatches).toBeNull();
    expect(overview.metrics.redistributionOpportunities).toBeNull();
    expect(overview.metrics.procurementRequirements).toBeNull();
    expect(overview.expiryHighlights).toBeNull();
  });

  it("withholds every metric when fixture verification fails", () => {
    const overview = buildIntegratedDashboardOverview(
      makeData({
        verificationStatus: "withheld",
        withheldReason: "Fixture verification failed.",
      }),
    );

    expect(Object.values(overview.metrics).every((metric) => metric === null)).toBe(true);
    expect(overview.stockoutHighlights).toBeNull();
    expect(overview.withheldReason).toBe("Fixture verification failed.");
  });

  it("does not allow real-world mode to inherit synthetic dashboard evidence", () => {
    const overview = buildIntegratedDashboardOverview(
      makeData({ mode: "real_world" }),
    );

    expect(overview.verificationStatus).toBe("withheld");
    expect(overview.metrics.forecastsAvailable).toBeNull();
  });
});
