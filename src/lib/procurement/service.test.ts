import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  listSupplierMedicineAvailability,
  listSuppliers,
} from "../database/queries";
import type { AuthenticatedStockoutForecastDashboard } from "../forecasting/service";
import {
  getAuthenticatedRedistributionContext,
  type AuthenticatedRedistributionContext,
} from "../redistribution/service";
import {
  DEFAULT_REDISTRIBUTION_CONFIG,
} from "../redistribution/analyze";
import type { ExpiryAnalysisResult } from "../expiry-intelligence/analyze";
import { createSupabaseServerClient } from "../supabase/server";
import { analyzeProcurement } from "./analyze";
import {
  getAuthenticatedProcurementDashboard,
} from "./service";

vi.mock("server-only", () => ({}));

vi.mock("../database/queries", () => ({
  listSupplierMedicineAvailability: vi.fn(),
  listSuppliers: vi.fn(),
}));

vi.mock("../redistribution/service", () => ({
  getAuthenticatedRedistributionContext: vi.fn(),
}));

vi.mock("../supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: {
      getUser: async () => ({
        data: { user: { id: "authenticated-user" } },
        error: null,
      }),
    },
  })),
}));

vi.mock("./analyze", () => ({
  analyzeProcurement: vi.fn(),
  DEFAULT_PROCUREMENT_CONFIG: Object.freeze({
    coverageTargetDays: 14,
    urgentStockoutDays: 7,
    highPriorityStockoutDays: 14,
  }),
}));

const evaluationDate = "2026-12-05";
const facilityId = "00000001-0000-4000-8000-000000000001";
const medicineId = "00000002-0000-4000-8000-000000000001";
const supplierId = "00000003-0000-4000-8000-000000000001";
const facility = {
  id: facilityId,
  facility_code: "SYN-FAC-A",
  name: "Synthetic General Hospital",
};
const medicine = {
  id: medicineId,
  generic_name: "Medicine One",
  brand_name: null,
  strength: "10 mg",
  dosage_form: "capsule",
  unit_of_measure: "capsule",
};
const supplier = {
  id: supplierId,
  facility_id: facilityId,
  name: "Local Medical Supply",
  supplier_code: "SUP-A",
  contact_email: null,
  contact_phone: null,
  is_active: true,
};
const supplierLink = {
  facility_id: facilityId,
  supplier_id: supplierId,
  medicine_id: medicineId,
  lead_time_days: 10,
  unit_cost: 1.25,
};

function makeForecastDashboard(
  values: Partial<AuthenticatedStockoutForecastDashboard["results"][number]["forecast"]> = {},
): AuthenticatedStockoutForecastDashboard {
  return {
    mode: "synthetic_demo",
    label: "SIMULATED DEMO FORECASTS",
    evaluationDate,
    fixtureVerification: null,
    facilities: [facility],
    medicines: [medicine],
    results: [
      {
        mode: "synthetic_demo",
        label: "SIMULATED DEMO FORECAST",
        facility,
        medicine,
        forecast: {
          facilityId,
          medicineId,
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
          explanation: "Verified synthetic fixture.",
          limitations: [],
          ...values,
        },
        inventoryContext: {
          batches: [
            {
              id: "00000004-0000-4000-8000-000000000001",
              batch_number: "EXPIRED-LOT",
              expires_on: "2027-01-10",
              quantity_on_hand: 10,
              received_at: "2026-11-01T10:00:00.000Z",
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

function makeExpiryAnalysis(expired = false): ExpiryAnalysisResult {
  const firstBatch = {
    batchId: "00000004-0000-4000-8000-000000000001",
    facilityId,
    facilityName: facility.name,
    medicineId,
    medicineName: medicine.generic_name,
    medicineStrength: medicine.strength,
    unitOfMeasure: medicine.unit_of_measure,
    batchNumber: expired ? "EXPIRED-LOT" : "SYN-LOT-1",
    expiresOn: expired ? "2026-12-04" : "2027-01-10",
    daysToExpiry: expired ? -1 : 36,
    expired,
    expiringWithinDays: null,
    reportedQuantity: expired ? 20 : 10,
    availableQuantity: expired ? 0 : 10,
    estimatedRemainingQuantity: expired ? null : 0,
    quantityAtRisk: expired ? 20 : 0,
    riskLevel: expired ? ("Critical" as const) : ("Low" as const),
    priorityReview: expired,
    projectedConsumedBeforeExpiry: expired ? null : true,
    explanation: "Synthetic fixture test batch.",
    redistributionReview: {
      transferRecommended: false as const,
      note: "No transfer is recommended.",
      potentialRecipientFacilities: [],
    },
  };
  return {
    evaluationDate,
    batches: [
      firstBatch,
      ...Array.from({ length: 162 }, (_, index) => ({
        ...firstBatch,
        batchId: `00000004-0000-4000-8000-${(index + 2).toString(16).padStart(12, "0")}`,
      })),
    ],
    summary: {
      expiredBatchCount: expired ? 1 : 0,
      expiryWindowCounts: [
        { windowDays: 7, batchCount: 0 },
        { windowDays: 14, batchCount: 0 },
        { windowDays: 30, batchCount: 0 },
      ],
      quantityAtRiskByFacilityMedicine: [],
    },
  };
}

function makeRedistributionContext(
  values: Partial<AuthenticatedRedistributionContext> = {},
): AuthenticatedRedistributionContext {
  return {
    dashboard: {
      mode: "synthetic_demo",
      label: "SIMULATED REDISTRIBUTION RECOMMENDATIONS",
      status: "verified",
      evaluationDate,
      withheldReason: null,
      fixtureVerification: null,
      facilities: [facility],
      medicines: [medicine],
      assumptions: DEFAULT_REDISTRIBUTION_CONFIG,
      analysis: {
        evaluationDate,
        recommendations: [],
        suggestedQuantitiesByMedicine: [],
      },
    },
    forecastDashboard: makeForecastDashboard(),
    expiryAnalysis: makeExpiryAnalysis(),
    ...values,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAuthenticatedRedistributionContext).mockResolvedValue(
    makeRedistributionContext(),
  );
  vi.mocked(listSuppliers).mockResolvedValue([supplier]);
  vi.mocked(listSupplierMedicineAvailability).mockResolvedValue([
    supplierLink,
  ]);
  vi.mocked(analyzeProcurement).mockReturnValue({
    status: "verified",
    evaluationDate,
    withheldReason: null,
    withheldCombinationCount: 0,
    recommendations: [],
    suggestedQuantitiesByMedicine: [],
  });
});

describe("authenticated procurement service", () => {
  it("uses verified forecasts, redistribution, and authenticated supplier links read-only", async () => {
    const result = await getAuthenticatedProcurementDashboard(
      evaluationDate,
      "synthetic_demo",
    );

    expect(result).toMatchObject({
      mode: "synthetic_demo",
      label: "SIMULATED PROCUREMENT RECOMMENDATIONS",
      status: "verified",
      analysis: {
        recommendations: [],
      },
    });
    expect(result.assumptions.coverageTargetDays).toBe(14);
    expect(analyzeProcurement).toHaveBeenCalledWith(
      expect.objectContaining({
        fixtureVerified: true,
        expiryBatches: expect.arrayContaining([
          expect.objectContaining({
            batchId: "00000004-0000-4000-8000-000000000001",
            availableQuantity: 10,
            expired: false,
          }),
        ]),
        supplierLinks: [
          {
            facilityId,
            supplierId,
            medicineId,
            supplierName: "Local Medical Supply",
            supplierIsActive: true,
          },
        ],
      }),
    );
    expect(getAuthenticatedRedistributionContext).toHaveBeenCalledWith(
      evaluationDate,
      "synthetic_demo",
    );
    expect(createSupabaseServerClient).toHaveBeenCalledOnce();
    expect(listSuppliers).toHaveBeenCalledOnce();
    expect(listSupplierMedicineAvailability).toHaveBeenCalledOnce();
    expect(listSuppliers).toHaveBeenCalledWith(undefined, expect.anything());
    expect(listSupplierMedicineAvailability).toHaveBeenCalledWith(
      undefined,
      expect.anything(),
    );
  });

  it("uses forecast usable stock rather than counting expired received batches", async () => {
    vi.mocked(getAuthenticatedRedistributionContext).mockResolvedValue(
      makeRedistributionContext({
        forecastDashboard: makeForecastDashboard({
          usableStock: 0,
        }),
        expiryAnalysis: makeExpiryAnalysis(true),
      }),
    );

    const result = await getAuthenticatedProcurementDashboard(
      evaluationDate,
      "synthetic_demo",
    );

    expect(result.status).toBe("verified");
    expect(analyzeProcurement).toHaveBeenCalledWith(
      expect.objectContaining({
        forecasts: [expect.objectContaining({ usableStock: 0 })],
        expiryBatches: expect.arrayContaining([
          expect.objectContaining({
            expired: true,
            availableQuantity: 0,
          }),
        ]),
      }),
    );
  });

  it("withholds recommendations and skips supplier reads when fixture evidence is incomplete", async () => {
    vi.mocked(getAuthenticatedRedistributionContext).mockResolvedValue(
      makeRedistributionContext({
        dashboard: {
          ...makeRedistributionContext().dashboard,
          status: "withheld",
          analysis: null,
          withheldReason: "Fixture verification did not pass.",
        },
        forecastDashboard: null,
      }),
    );

    const result = await getAuthenticatedProcurementDashboard(
      evaluationDate,
      "synthetic_demo",
    );

    expect(result.status).toBe("withheld");
    expect(result.analysis).toBeNull();
    expect(result.withheldReason).toContain("Fixture verification");
    expect(listSuppliers).not.toHaveBeenCalled();
    expect(listSupplierMedicineAvailability).not.toHaveBeenCalled();
  });

  it("does not allow real-world mode to inherit synthetic fixture evidence", async () => {
    const result = await getAuthenticatedProcurementDashboard(
      evaluationDate,
      "real_world",
    );

    expect(result.status).toBe("withheld");
    expect(result.analysis).toBeNull();
    expect(result.fixtureVerification).toBeNull();
    expect(getAuthenticatedRedistributionContext).not.toHaveBeenCalled();
    expect(createSupabaseServerClient).not.toHaveBeenCalled();
    expect(listSuppliers).not.toHaveBeenCalled();
    expect(listSupplierMedicineAvailability).not.toHaveBeenCalled();
  });

  it("fails explicitly when a visible supplier link lacks its supplier row", async () => {
    vi.mocked(listSuppliers).mockResolvedValue([]);

    await expect(
      getAuthenticatedProcurementDashboard(
        evaluationDate,
        "synthetic_demo",
      ),
    ).rejects.toThrow(/relationship .* incomplete/);
  });

  it("withholds a non-fixture evaluation date without querying suppliers", async () => {
    const result = await getAuthenticatedProcurementDashboard(
      "2026-12-06",
      "synthetic_demo",
    );

    expect(result.status).toBe("withheld");
    expect(result.withheldReason).toContain("fixed to 2026-12-05");
    expect(getAuthenticatedRedistributionContext).not.toHaveBeenCalled();
    expect(listSuppliers).not.toHaveBeenCalled();
  });
});
