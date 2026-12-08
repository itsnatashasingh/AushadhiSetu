import { describe, expect, it } from "vitest";
import type { RedistributionAnalysisInput, RedistributionBatchEvidence, RedistributionForecastEvidence } from "./analyze";
import {
  analyzeRedistribution,
  DEFAULT_REDISTRIBUTION_CONFIG,
} from "./analyze";

const evaluationDate = "2026-12-05";
const donorId = "00000001-0000-4000-8000-000000000001";
const recipientId = "00000001-0000-4000-8000-000000000002";
const secondDonorId = "00000001-0000-4000-8000-000000000003";
const medicineId = "00000002-0000-4000-8000-000000000001";
const otherMedicineId = "00000002-0000-4000-8000-000000000002";

function makeBatch(
  batchId: string,
  facilityId: string,
  quantity: number,
  values: Partial<RedistributionBatchEvidence> = {},
): RedistributionBatchEvidence {
  const isDonor = facilityId === donorId;
  return {
    batchId,
    facilityId,
    facilityName: isDonor ? "Donor Facility" : "Recipient Facility",
    medicineId,
    medicineName: "Medicine One",
    unitOfMeasure: "capsule",
    batchNumber: `LOT-${batchId}`,
    expiresOn: "2027-01-10",
    availableQuantity: quantity,
    expired: false,
    ...values,
  };
}

function makeForecast(
  facilityId: string,
  values: Partial<RedistributionForecastEvidence> = {},
): RedistributionForecastEvidence {
  const isDonor = facilityId === donorId;
  return {
    facilityId,
    medicineId,
    unitOfMeasure: "capsule",
    status: "available",
    usableStock: isDonor ? 30 : 10,
    trendAdjustedDailyConsumption: isDonor ? 1 : 2,
    daysUntilStockout: isDonor ? 30 : 5,
    projectedStockoutDate: isDonor ? "2027-01-04" : "2026-12-10",
    historyCompleteness: "verified_fixture_window",
    inventoryFreshness: "verified_synthetic_snapshot",
    ...values,
  };
}

function makeInput(
  batches: readonly RedistributionBatchEvidence[] = [
    makeBatch("donor-lot", donorId, 30),
    makeBatch("recipient-lot", recipientId, 10),
  ],
  forecasts: readonly RedistributionForecastEvidence[] = [
    makeForecast(donorId),
    makeForecast(recipientId),
  ],
  extra: Partial<RedistributionAnalysisInput> = {},
): RedistributionAnalysisInput {
  return {
    evaluationDate,
    facilities: [
      { id: donorId, name: "Donor Facility" },
      { id: recipientId, name: "Recipient Facility" },
      { id: secondDonorId, name: "Second Donor Facility" },
    ],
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
    forecasts,
    batches,
    ...extra,
  };
}

describe("synthetic redistribution analysis", () => {
  it("only transfers donor surplus after retaining the configured safety stock", () => {
    const batches = [
      makeBatch("donor-lot", donorId, 25),
      makeBatch("recipient-lot", recipientId, 0, { availableQuantity: 0 }),
    ];
    const forecasts = [
      makeForecast(donorId, {
        usableStock: 25,
        trendAdjustedDailyConsumption: 2,
        daysUntilStockout: 20,
      }),
      makeForecast(recipientId, {
        usableStock: 0,
        trendAdjustedDailyConsumption: 10,
        daysUntilStockout: 0,
        projectedStockoutDate: evaluationDate,
      }),
    ];

    const [recommendation] = analyzeRedistribution(
      makeInput(batches, forecasts),
    ).recommendations;

    expect(recommendation).toMatchObject({
      suggestedQuantity: 11,
      donorStockBeforeTransfer: 25,
      donorStockAfterTransfer: 14,
      donorSafetyStockRequirement: 14,
    });
  });

  it("caps a transfer at the recipient's projected 14-day coverage deficit", () => {
    const [recommendation] = analyzeRedistribution(
      makeInput(
        [
          makeBatch("donor-lot", donorId, 100),
          makeBatch("recipient-lot", recipientId, 10),
        ],
        [
          makeForecast(donorId, {
            usableStock: 100,
            trendAdjustedDailyConsumption: 1,
            daysUntilStockout: 100,
          }),
          makeForecast(recipientId),
        ],
      ),
    ).recommendations;

    expect(recommendation.suggestedQuantity).toBe(18);
    expect(recommendation.recipientStockAfterTransfer).toBe(28);
    expect(recommendation.recipientTargetCoverageQuantity).toBe(28);
  });

  it("does not exceed a recipient deficit across multiple donors", () => {
    const result = analyzeRedistribution(
      makeInput(
        [
          makeBatch("donor-one-lot", donorId, 100, {
            expiresOn: "2026-12-10",
          }),
          makeBatch("donor-two-lot", secondDonorId, 100, {
            facilityName: "Second Donor Facility",
          }),
          makeBatch("recipient-lot", recipientId, 10),
        ],
        [
          makeForecast(donorId, {
            usableStock: 100,
            trendAdjustedDailyConsumption: 1,
            daysUntilStockout: 100,
          }),
          makeForecast(secondDonorId, {
            usableStock: 100,
            trendAdjustedDailyConsumption: 1,
            daysUntilStockout: 100,
          }),
          makeForecast(recipientId),
        ],
      ),
    );

    expect(result.recommendations).toHaveLength(2);
    expect(
      result.recommendations.reduce(
        (total, recommendation) => total + recommendation.suggestedQuantity,
        0,
      ),
    ).toBe(18);
    expect(result.recommendations[0].suggestedQuantity).toBe(2);
    expect(result.recommendations[1]).toMatchObject({
      recipientStockBeforeTransfer: 10,
      recipientStockAfterTransfer: 28,
      recipientDeficitBeforeTransfer: 18,
    });
  });

  it("excludes expired batches from donor stock", () => {
    const result = analyzeRedistribution(
      makeInput(
        [
          makeBatch("expired-donor", donorId, 0, {
            expiresOn: "2026-12-04",
            availableQuantity: 0,
            expired: true,
          }),
          makeBatch("recipient-lot", recipientId, 10),
        ],
        [
          makeForecast(donorId, {
            usableStock: 0,
            daysUntilStockout: 0,
            projectedStockoutDate: evaluationDate,
          }),
          makeForecast(recipientId),
        ],
      ),
    );

    expect(result.recommendations).toEqual([]);
  });

  it("allocates eligible donor batches earliest-expiry-first", () => {
    const result = analyzeRedistribution(
      makeInput(
        [
          makeBatch("donor-late", donorId, 25, {
            expiresOn: "2026-12-30",
          }),
          makeBatch("donor-early", donorId, 5, {
            expiresOn: "2026-12-10",
          }),
          makeBatch("recipient-lot", recipientId, 0, {
            availableQuantity: 0,
          }),
        ],
        [
          makeForecast(donorId, {
            usableStock: 30,
            trendAdjustedDailyConsumption: 1,
            daysUntilStockout: 30,
          }),
          makeForecast(recipientId, {
            usableStock: 0,
          }),
        ],
      ),
    );

    expect(result.recommendations[0].sourceBatches).toEqual([
      {
        batchId: "donor-early",
        batchNumber: "LOT-donor-early",
        quantity: 5,
        expiresOn: "2026-12-10",
      },
      {
        batchId: "donor-late",
        batchNumber: "LOT-donor-late",
        quantity: 18,
        expiresOn: "2026-12-30",
      },
    ]);
    expect(result.recommendations[0].earliestExpiryDate).toBe("2026-12-10");
  });

  it("allocates globally by expiry when a donor's earliest lot cannot be used", () => {
    const result = analyzeRedistribution(
      makeInput(
        [
          makeBatch("donor-one-too-early", donorId, 5, {
            expiresOn: "2026-12-06",
          }),
          makeBatch("donor-one-late", donorId, 25, {
            expiresOn: "2026-12-30",
          }),
          makeBatch("donor-two-middle", secondDonorId, 10, {
            facilityName: "Second Donor Facility",
            expiresOn: "2026-12-10",
          }),
          makeBatch("recipient-lot", recipientId, 10),
        ],
        [
          makeForecast(donorId, {
            usableStock: 30,
            trendAdjustedDailyConsumption: 1,
            daysUntilStockout: 30,
          }),
          makeForecast(secondDonorId, {
            usableStock: 10,
            trendAdjustedDailyConsumption: 1,
            daysUntilStockout: 30,
          }),
          makeForecast(recipientId),
        ],
      ),
    );

    expect(
      result.recommendations.map((recommendation) => ({
        donorFacilityId: recommendation.donorFacilityId,
        quantity: recommendation.suggestedQuantity,
        sourceBatches: recommendation.sourceBatches.map(
          (batch) => batch.batchId,
        ),
      })),
    ).toEqual([
      {
        donorFacilityId: donorId,
        quantity: 16,
        sourceBatches: ["donor-one-late"],
      },
      {
        donorFacilityId: secondDonorId,
        quantity: 2,
        sourceBatches: ["donor-two-middle"],
      },
    ]);
  });

  it("caps source quantity to what the recipient can consume before expiry", () => {
    const [recommendation] = analyzeRedistribution(
      makeInput(
        [
          makeBatch("donor-near-expiry", donorId, 30, {
            expiresOn: "2026-12-15",
          }),
          makeBatch("recipient-lot", recipientId, 10),
        ],
        [
          makeForecast(donorId, {
            usableStock: 30,
            trendAdjustedDailyConsumption: 1,
            daysUntilStockout: 30,
          }),
          makeForecast(recipientId),
        ],
      ),
    ).recommendations;

    expect(recommendation.suggestedQuantity).toBe(12);
    expect(recommendation.earliestExpiryDate).toBe("2026-12-15");
  });

  it("uses whole inventory units and removes floating-point artifacts", () => {
    const [recommendation] = analyzeRedistribution(
      makeInput(
        [
          makeBatch("donor-lot", donorId, 100),
          makeBatch("recipient-lot", recipientId, 0, {
            availableQuantity: 0,
          }),
        ],
        [
          makeForecast(donorId, {
            usableStock: 100,
            trendAdjustedDailyConsumption: 0.5,
            daysUntilStockout: 200,
          }),
          makeForecast(recipientId, {
            usableStock: 0,
            trendAdjustedDailyConsumption: 0.3333333333333333,
            daysUntilStockout: 0,
            projectedStockoutDate: evaluationDate,
          }),
        ],
      ),
    ).recommendations;

    expect(recommendation.suggestedQuantity).toBe(5);
    expect(Number.isInteger(recommendation.suggestedQuantity)).toBe(true);
    expect(recommendation.donorSafetyStockRequirement).toBe(4);
    expect(recommendation.recipientTargetCoverageQuantity).toBe(5);
  });

  it("does not match incompatible medicine units", () => {
    const result = analyzeRedistribution(
      makeInput(
        [
          makeBatch("donor-lot", donorId, 30),
          makeBatch("recipient-lot", recipientId, 10),
        ],
        [
          makeForecast(donorId),
          makeForecast(recipientId, { unitOfMeasure: "tablet" }),
        ],
      ),
    );

    expect(result.recommendations).toEqual([]);
  });

  it("does not transfer between different medicine identities", () => {
    const result = analyzeRedistribution(
      makeInput(
        [
          makeBatch("donor-other-medicine", donorId, 30, {
            medicineId: otherMedicineId,
            medicineName: "Medicine Two",
            unitOfMeasure: "tablet",
          }),
          makeBatch("recipient-medicine-one", recipientId, 10),
        ],
        [
          makeForecast(donorId, {
            medicineId: otherMedicineId,
            unitOfMeasure: "tablet",
          }),
          makeForecast(recipientId),
        ],
      ),
    );

    expect(result.recommendations).toEqual([]);
  });

  it("does not generate a recommendation without verified forecast evidence", () => {
    const result = analyzeRedistribution(
      makeInput(
        undefined,
        [
          makeForecast(donorId),
          makeForecast(recipientId, {
            historyCompleteness: "unverified",
          }),
        ],
      ),
    );

    expect(result.recommendations).toEqual([]);
  });

  it("does not generate a recommendation when either facility forecast is missing", () => {
    const result = analyzeRedistribution(
      makeInput(undefined, [makeForecast(donorId)]),
    );

    expect(result.recommendations).toEqual([]);
  });

  it("keeps quantity summaries separated by medicine and unit", () => {
    const secondMedicine = otherMedicineId;
    const result = analyzeRedistribution(
      makeInput(
        [
          makeBatch("donor-capsule", donorId, 30),
          makeBatch("recipient-capsule", recipientId, 10),
          makeBatch("donor-tablet", donorId, 30, {
            medicineId: secondMedicine,
            medicineName: "Medicine Two",
            unitOfMeasure: "tablet",
          }),
          makeBatch("recipient-tablet", recipientId, 10, {
            medicineId: secondMedicine,
            medicineName: "Medicine Two",
            unitOfMeasure: "tablet",
          }),
        ],
        [
          makeForecast(donorId),
          makeForecast(recipientId),
          makeForecast(donorId, {
            medicineId: secondMedicine,
            unitOfMeasure: "tablet",
          }),
          makeForecast(recipientId, {
            medicineId: secondMedicine,
            unitOfMeasure: "tablet",
          }),
        ],
      ),
    );

    expect(result.suggestedQuantitiesByMedicine).toHaveLength(2);
    expect(result.suggestedQuantitiesByMedicine.map(({ unitOfMeasure }) =>
      unitOfMeasure,
    )).toEqual(["capsule", "tablet"]);
  });

  it("rejects invalid date and safety-stock assumptions", () => {
    expect(() =>
      analyzeRedistribution(makeInput(undefined, undefined, {
        evaluationDate: "2026-02-30",
      })),
    ).toThrow(/valid calendar date/);
    expect(() =>
      analyzeRedistribution(makeInput(), {
        ...DEFAULT_REDISTRIBUTION_CONFIG,
        donorSafetyStockDays: 14,
        recipientTargetCoverageDays: 7,
      }),
    ).toThrow(/assumptions/);
  });
});
