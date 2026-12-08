import { describe, expect, it } from "vitest";
import type {
  ProcurementAnalysisInput,
  ProcurementExpiryEvidence,
  ProcurementForecastEvidence,
  ProcurementTransferEvidence,
} from "./analyze";
import {
  analyzeProcurement,
  DEFAULT_PROCUREMENT_CONFIG,
} from "./analyze";

const evaluationDate = "2026-12-05";
const donorId = "00000001-0000-4000-8000-000000000001";
const recipientId = "00000001-0000-4000-8000-000000000002";
const secondRecipientId = "00000001-0000-4000-8000-000000000003";
const medicineId = "00000002-0000-4000-8000-000000000001";

function makeForecast(
  facilityId: string,
  values: Partial<ProcurementForecastEvidence> = {},
): ProcurementForecastEvidence {
  return {
    mode: "synthetic_demo",
    facilityId,
    medicineId,
    unitOfMeasure: "capsule",
    status: "available",
    usableStock: 10,
    trendAdjustedDailyConsumption: 2,
    daysUntilStockout: 5,
    projectedStockoutDate: "2026-12-10",
    historyCompleteness: "verified_fixture_window",
    inventoryFreshness: "verified_synthetic_snapshot",
    ...values,
  };
}

function makeTransfer(
  id: string,
  donorFacilityId: string,
  recipientFacilityId: string,
  suggestedQuantity: number,
  values: Partial<ProcurementTransferEvidence> = {},
): ProcurementTransferEvidence {
  return {
    id,
    donorFacilityId,
    donorFacilityName:
      donorFacilityId === donorId ? "Donor Facility" : "Other Facility",
    recipientFacilityId,
    recipientFacilityName:
      recipientFacilityId === recipientId
        ? "Recipient Facility"
        : "Second Recipient Facility",
    medicineId,
    unitOfMeasure: "capsule",
    suggestedQuantity,
    sourceBatches: [
      {
        batchId: `source-${id}`,
        batchNumber: `LOT-${id}`,
        quantity: suggestedQuantity,
        expiresOn: "2027-01-10",
      },
    ],
    ...values,
  };
}

function makeExpiryBatch(
  batchId: string,
  facilityId: string,
  availableQuantity: number,
  values: Partial<ProcurementExpiryEvidence> = {},
): ProcurementExpiryEvidence {
  return {
    batchId,
    facilityId,
    medicineId,
    daysToExpiry: 400,
    expired: false,
    availableQuantity,
    estimatedRemainingQuantity: 0,
    ...values,
  };
}

function makeInput(
  overrides: Partial<ProcurementAnalysisInput> = {},
): ProcurementAnalysisInput {
  return {
    mode: "synthetic_demo",
    fixtureVerified: true,
    evaluationDate,
    facilities: [{ id: recipientId, name: "Recipient Facility" }],
    medicines: [
      {
        id: medicineId,
        generic_name: "Medicine One",
        unit_of_measure: "capsule",
      },
    ],
    forecasts: [makeForecast(recipientId)],
    expiryBatches: [makeExpiryBatch("recipient-batch", recipientId, 10)],
    supplierLinks: [],
    redistributionRecommendations: [],
    ...overrides,
  };
}

describe("synthetic procurement analysis", () => {
  it("calculates residual need after eligible redistribution suggestions", () => {
    const result = analyzeProcurement(
      makeInput({
        facilities: [
          { id: donorId, name: "Donor Facility" },
          { id: recipientId, name: "Recipient Facility" },
        ],
        forecasts: [
          makeForecast(donorId, {
            usableStock: 30,
            trendAdjustedDailyConsumption: 1,
            daysUntilStockout: 30,
            projectedStockoutDate: "2027-01-04",
          }),
          makeForecast(recipientId),
        ],
        expiryBatches: [
          makeExpiryBatch("donor-batch", donorId, 30),
          makeExpiryBatch("recipient-batch", recipientId, 10),
        ],
        redistributionRecommendations: [
          makeTransfer("transfer-one", donorId, recipientId, 5, {
            sourceBatches: [
              {
                batchId: "donor-batch",
                batchNumber: "DONOR-LOT",
                quantity: 5,
                expiresOn: "2027-01-10",
              },
            ],
          }),
        ],
      }),
    );

    expect(result.status).toBe("verified");
    expect(result.recommendations).toHaveLength(1);
    expect(result.recommendations[0]).toMatchObject({
      projectedShortageQuantity: 18,
      redistributionInboundQuantity: 5,
      redistributionOutboundQuantity: 0,
      residualNeedAfterRedistribution: 13,
      suggestedQuantity: 13,
      priority: "Urgent",
    });
    expect(result.recommendations[0].redistributionExplanation).toContain(
      "5 capsule suggested inbound",
    );
  });

  it("rejects redistribution totals that double-count donor stock across recipients", () => {
    expect(() =>
      analyzeProcurement(
        makeInput({
          facilities: [
            { id: donorId, name: "Donor Facility" },
            { id: recipientId, name: "Recipient Facility" },
            {
              id: secondRecipientId,
              name: "Second Recipient Facility",
            },
          ],
          forecasts: [
            makeForecast(donorId, {
              usableStock: 15,
              trendAdjustedDailyConsumption: 1,
              daysUntilStockout: 15,
              projectedStockoutDate: "2026-12-20",
            }),
            makeForecast(recipientId),
            makeForecast(secondRecipientId),
          ],
          expiryBatches: [
            makeExpiryBatch("shared-donor-batch", donorId, 15),
            makeExpiryBatch("recipient-batch-one", recipientId, 10),
            makeExpiryBatch("recipient-batch-two", secondRecipientId, 10),
          ],
          redistributionRecommendations: [
            makeTransfer("transfer-one", donorId, recipientId, 8, {
              sourceBatches: [
                {
                  batchId: "shared-donor-batch",
                  batchNumber: "DONOR-LOT",
                  quantity: 8,
                  expiresOn: "2027-01-10",
                },
              ],
            }),
            makeTransfer(
              "transfer-two",
              donorId,
              secondRecipientId,
              8,
              {
                sourceBatches: [
                  {
                    batchId: "shared-donor-batch",
                    batchNumber: "DONOR-LOT",
                    quantity: 8,
                    expiresOn: "2027-01-10",
                  },
                ],
              },
            ),
          ],
        }),
      ),
    ).toThrow(/double-count source batch/);
  });

  it("uses only the forecast's usable stock, excluding expired batches upstream", () => {
    const [recommendation] = analyzeProcurement(
      makeInput({
        forecasts: [
          makeForecast(recipientId, {
            usableStock: 0,
            daysUntilStockout: 0,
            projectedStockoutDate: evaluationDate,
          }),
        ],
        expiryBatches: [
          makeExpiryBatch("expired-batch", recipientId, 0, {
            daysToExpiry: -1,
            expired: true,
            estimatedRemainingQuantity: null,
          }),
        ],
      }),
    ).recommendations;

    expect(recommendation.usableStock).toBe(0);
    expect(recommendation.suggestedQuantity).toBe(28);
  });

  it("accounts for FEFO-projected stock expected to remain at expiry", () => {
    const [recommendation] = analyzeProcurement(
      makeInput({
        expiryBatches: [
          makeExpiryBatch("near-expiry-batch", recipientId, 10, {
            daysToExpiry: 3,
            estimatedRemainingQuantity: 6,
          }),
        ],
      }),
    ).recommendations;

    expect(recommendation).toMatchObject({
      projectedShortageQuantity: 24,
      expiryQuantityAtRiskWithinTarget: 6,
      suggestedQuantity: 24,
    });
  });

  it("rounds target and suggested order quantities up to whole units", () => {
    const [recommendation] = analyzeProcurement(
      makeInput({
        forecasts: [
          makeForecast(recipientId, {
            usableStock: 0.25,
            trendAdjustedDailyConsumption: 0.1,
          }),
        ],
        expiryBatches: [
          makeExpiryBatch("fractional-batch", recipientId, 0.25),
        ],
      }),
    ).recommendations;

    expect(recommendation.targetCoverageQuantity).toBe(2);
    expect(recommendation.suggestedQuantity).toBe(2);
    expect(Number.isInteger(recommendation.suggestedQuantity)).toBe(true);
  });

  it("matches active suppliers only to the same facility and medicine", () => {
    const result = analyzeProcurement(
      makeInput({
        supplierLinks: [
          {
            facilityId: recipientId,
            supplierId: "00000003-0000-4000-8000-000000000001",
            medicineId,
            supplierName: "Local Medical Supply",
            supplierIsActive: true,
          },
          {
            facilityId: recipientId,
            supplierId: "00000003-0000-4000-8000-000000000002",
            medicineId,
            supplierName: "Inactive Supplier",
            supplierIsActive: false,
          },
        ],
      }),
    );

    expect(result.recommendations[0]).toMatchObject({
      supplierMatchingStatus: "matched",
      supplierOptions: [
        {
          supplierName: "Local Medical Supply",
        },
      ],
      inactiveSupplierCount: 1,
    });
  });

  it("reports supplier matching unavailable when no relationship exists", () => {
    const [recommendation] = analyzeProcurement(makeInput()).recommendations;

    expect(recommendation).toMatchObject({
      supplierMatchingStatus: "no_active_match",
      supplierOptions: [],
      inactiveSupplierCount: 0,
    });
    expect(recommendation.explanation).toContain(
      "Supplier matching is unavailable",
    );
  });

  it("withholds all needs when a facility–medicine forecast is missing", () => {
    const result = analyzeProcurement(
      makeInput({
        facilities: [
          { id: recipientId, name: "Recipient Facility" },
          { id: secondRecipientId, name: "Second Recipient Facility" },
        ],
      }),
    );

    expect(result.status).toBe("withheld");
    expect(result.recommendations).toEqual([]);
    expect(result.withheldReason).toContain("forecasts are missing");
  });

  it("withholds recommendations when the persisted fixture is unverified", () => {
    const result = analyzeProcurement(
      makeInput({ fixtureVerified: false }),
    );

    expect(result.status).toBe("withheld");
    expect(result.recommendations).toEqual([]);
    expect(result.withheldReason).toContain("successful verification");
  });

  it("does not allow real-world mode to inherit synthetic fixture evidence", () => {
    const result = analyzeProcurement(
      makeInput({ mode: "real_world" }),
    );

    expect(result.status).toBe("withheld");
    expect(result.recommendations).toEqual([]);
    expect(result.withheldReason).toContain("real-world");
  });

  it("withholds unverified synthetic forecast evidence", () => {
    const result = analyzeProcurement(
      makeInput({
        forecasts: [
          makeForecast(recipientId, {
            historyCompleteness: "unverified",
          }),
        ],
      }),
    );

    expect(result.status).toBe("withheld");
    expect(result.recommendations).toEqual([]);
  });

  it("keeps quantity totals separated by medicine and unit", () => {
    const otherMedicineId = "00000002-0000-4000-8000-000000000002";
    const result = analyzeProcurement(
      makeInput({
        medicines: [
          {
            id: medicineId,
            generic_name: "Medicine One",
            unit_of_measure: "capsule",
          },
          {
            id: otherMedicineId,
            generic_name: "Medicine Two",
            unit_of_measure: "tablet",
          },
        ],
        forecasts: [
          makeForecast(recipientId),
          makeForecast(recipientId, {
            medicineId: otherMedicineId,
            unitOfMeasure: "tablet",
          }),
        ],
        expiryBatches: [
          makeExpiryBatch("capsule-batch", recipientId, 10),
          makeExpiryBatch("tablet-batch", recipientId, 10, {
            medicineId: otherMedicineId,
          }),
        ],
      }),
    );

    expect(result.suggestedQuantitiesByMedicine).toHaveLength(2);
    expect(result.suggestedQuantitiesByMedicine.map((item) => item.unitOfMeasure))
      .toEqual(["capsule", "tablet"]);
  });

  it("keeps demo coverage assumptions centralized and configurable", () => {
    expect(DEFAULT_PROCUREMENT_CONFIG.coverageTargetDays).toBe(14);
    expect(() =>
      analyzeProcurement(makeInput(), {
        ...DEFAULT_PROCUREMENT_CONFIG,
        urgentStockoutDays: 15,
        highPriorityStockoutDays: 14,
      }),
    ).toThrow(/assumptions/);
  });
});
