import { describe, expect, it } from "vitest";
import type { ExpiryAnalysisInput, ExpiryForecastEvidence, ExpiryInventoryBatch } from "./analyze";
import {
  analyzeExpiryRisk,
  DEFAULT_EXPIRY_ANALYSIS_CONFIG,
} from "./analyze";

const evaluationDate = "2026-12-05";
const facilityId = "00000001-0000-4000-8000-000000000001";
const otherFacilityId = "00000001-0000-4000-8000-000000000002";
const medicineId = "00000002-0000-4000-8000-000000000001";
const otherMedicineId = "00000002-0000-4000-8000-000000000002";

function makeBatch(
  id: string,
  values: Partial<ExpiryInventoryBatch> = {},
): ExpiryInventoryBatch {
  return {
    id,
    facility_id: facilityId,
    medicine_id: medicineId,
    batch_number: `LOT-${id}`,
    expires_on: "2026-12-20",
    quantity_on_hand: 10,
    ...values,
  };
}

function makeForecast(
  values: Partial<ExpiryForecastEvidence> = {},
): ExpiryForecastEvidence {
  return {
    facilityId,
    medicineId,
    status: "available",
    usableStock: 10,
    trendAdjustedDailyConsumption: 1,
    projectedStockoutDate: "2026-12-20",
    ...values,
  };
}

function makeInput(
  batches: readonly ExpiryInventoryBatch[],
  forecasts: readonly ExpiryForecastEvidence[] = [
    makeForecast({
      usableStock: batches
        .filter((batch) => batch.expires_on >= evaluationDate)
        .reduce((total, batch) => total + batch.quantity_on_hand, 0),
    }),
  ],
  extra: Partial<ExpiryAnalysisInput> = {},
): ExpiryAnalysisInput {
  return {
    evaluationDate,
    facilities: [
      { id: facilityId, name: "Facility One" },
      { id: otherFacilityId, name: "Facility Two" },
    ],
    medicines: [
      {
        id: medicineId,
        generic_name: "Medicine One",
        strength: "10 mg",
        unit_of_measure: "tablet",
      },
      {
        id: otherMedicineId,
        generic_name: "Medicine Two",
        strength: "1 mL",
        unit_of_measure: "vial",
      },
    ],
    batches,
    forecasts,
    ...extra,
  };
}

describe("synthetic expiry-risk analysis", () => {
  it("marks expired stock as critical and excludes it from available quantity", () => {
    const expiredBatch = makeBatch("expired", {
      expires_on: "2026-12-04",
      quantity_on_hand: 12,
    });
    const [result] = analyzeExpiryRisk(
      makeInput(
        [expiredBatch],
        [
          makeForecast({
            status: "stale_inputs",
            usableStock: 0,
            trendAdjustedDailyConsumption: null,
            projectedStockoutDate: null,
          }),
        ],
      ),
    ).batches;

    expect(result).toMatchObject({
      expired: true,
      availableQuantity: 0,
      reportedQuantity: 12,
      estimatedRemainingQuantity: null,
      quantityAtRisk: 12,
      riskLevel: "Critical",
      priorityReview: true,
      redistributionReview: {
        transferRecommended: false,
        potentialRecipientFacilities: [],
      },
    });
  });

  it("treats a batch expiring on the evaluation date as usable through that date", () => {
    const [result] = analyzeExpiryRisk(
      makeInput(
        [makeBatch("today", { expires_on: evaluationDate })],
        [
          makeForecast({
            trendAdjustedDailyConsumption: 5,
            projectedStockoutDate: "2026-12-06",
          }),
        ],
      ),
    ).batches;

    expect(result).toMatchObject({
      expired: false,
      daysToExpiry: 0,
      availableQuantity: 10,
      estimatedRemainingQuantity: 5,
      expiringWithinDays: 7,
    });
  });

  it("counts expiry after the evaluation date as usable until FEFO consumes it", () => {
    const [result] = analyzeExpiryRisk(
      makeInput(
        [makeBatch("tomorrow", { expires_on: "2026-12-06" })],
        [
          makeForecast({
            trendAdjustedDailyConsumption: 5,
            projectedStockoutDate: "2026-12-07",
          }),
        ],
      ),
    ).batches;

    expect(result).toMatchObject({
      expired: false,
      daysToExpiry: 1,
      availableQuantity: 10,
      estimatedRemainingQuantity: 0,
      riskLevel: "Low",
      projectedConsumedBeforeExpiry: true,
    });
  });

  it("counts the 7, 14 and 30-day windows inclusively", () => {
    const batches = [
      makeBatch("d7", { expires_on: "2026-12-12", quantity_on_hand: 1 }),
      makeBatch("d14", { expires_on: "2026-12-19", quantity_on_hand: 1 }),
      makeBatch("d30", { expires_on: "2027-01-04", quantity_on_hand: 1 }),
      makeBatch("d31", { expires_on: "2027-01-05", quantity_on_hand: 1 }),
    ];
    const summary = analyzeExpiryRisk(
      makeInput(batches, [
        makeForecast({
          usableStock: 4,
          trendAdjustedDailyConsumption: 1,
          projectedStockoutDate: "2027-01-10",
        }),
      ]),
    ).summary;

    expect(summary.expiryWindowCounts).toEqual([
      { windowDays: 7, batchCount: 1 },
      { windowDays: 14, batchCount: 2 },
      { windowDays: 30, batchCount: 3 },
    ]);
  });

  it("supports centrally configured review windows", () => {
    const batches = [
      makeBatch("d3", { expires_on: "2026-12-08", quantity_on_hand: 1 }),
      makeBatch("d7", { expires_on: "2026-12-12", quantity_on_hand: 1 }),
      makeBatch("d10", { expires_on: "2026-12-15", quantity_on_hand: 1 }),
    ];
    const analysis = analyzeExpiryRisk(
      makeInput(batches, [
        makeForecast({
          usableStock: 3,
          trendAdjustedDailyConsumption: 1,
          projectedStockoutDate: "2026-12-20",
        }),
      ]),
      {
        ...DEFAULT_EXPIRY_ANALYSIS_CONFIG,
        reviewWindowsDays: [3, 7, 10],
      },
    );

    expect(analysis.summary.expiryWindowCounts).toEqual([
      { windowDays: 3, batchCount: 1 },
      { windowDays: 7, batchCount: 2 },
      { windowDays: 10, batchCount: 3 },
    ]);
  });

  it("allocates each day's demand once across batches in FEFO order", () => {
    const first = makeBatch("first", {
      expires_on: "2026-12-07",
      quantity_on_hand: 4,
    });
    const second = makeBatch("second", {
      expires_on: "2026-12-10",
      quantity_on_hand: 20,
    });
    const results = analyzeExpiryRisk(
      makeInput([second, first], [
        makeForecast({
          usableStock: 24,
          trendAdjustedDailyConsumption: 3,
          projectedStockoutDate: "2026-12-20",
        }),
      ]),
    ).batches;

    expect(results.find(({ batchId }) => batchId === "first")?.estimatedRemainingQuantity)
      .toBe(0);
    expect(results.find(({ batchId }) => batchId === "second")?.estimatedRemainingQuantity)
      .toBe(6);
  });

  it("reports partial and complete consumption without going below zero", () => {
    const partial = makeBatch("partial", {
      expires_on: "2026-12-07",
      quantity_on_hand: 10,
    });
    const complete = makeBatch("complete", {
      expires_on: "2026-12-06",
      quantity_on_hand: 10,
    });
    const results = analyzeExpiryRisk(
      makeInput([partial, complete], [
        makeForecast({
          usableStock: 20,
          trendAdjustedDailyConsumption: 5,
          projectedStockoutDate: "2026-12-10",
        }),
      ]),
    ).batches;

    expect(results.find(({ batchId }) => batchId === "partial")?.estimatedRemainingQuantity)
      .toBe(5);
    expect(results.find(({ batchId }) => batchId === "complete")?.estimatedRemainingQuantity)
      .toBe(0);
    expect(results.every(({ estimatedRemainingQuantity }) =>
      estimatedRemainingQuantity === null || estimatedRemainingQuantity >= 0,
    )).toBe(true);
  });

  it("withholds remaining-quantity estimates for zero or unavailable forecasts", () => {
    const batch = makeBatch("unknown", {
      expires_on: "2026-12-10",
      quantity_on_hand: 10,
    });
    const zeroDemand = analyzeExpiryRisk(
      makeInput([batch], [
        makeForecast({
          status: "no_observed_demand",
          trendAdjustedDailyConsumption: 0,
          projectedStockoutDate: null,
        }),
      ]),
    ).batches[0];
    const unavailable = analyzeExpiryRisk(
      makeInput([batch], [
        makeForecast({
          status: "incomplete_history",
          trendAdjustedDailyConsumption: null,
          projectedStockoutDate: null,
        }),
      ]),
    ).batches[0];

    expect(zeroDemand).toMatchObject({
      estimatedRemainingQuantity: null,
      quantityAtRisk: null,
      riskLevel: "Unavailable",
      projectedConsumedBeforeExpiry: null,
    });
    expect(unavailable.estimatedRemainingQuantity).toBeNull();
  });

  it("keeps projections and quantity breakdowns separate by medicine and unit", () => {
    const tabletBatch = makeBatch("tablet", {
      quantity_on_hand: 100,
      expires_on: "2026-12-06",
    });
    const vialBatch = makeBatch("vial", {
      medicine_id: otherMedicineId,
      quantity_on_hand: 10,
      expires_on: "2026-12-06",
    });
    const analysis = analyzeExpiryRisk(
      makeInput(
        [tabletBatch, vialBatch],
        [
          makeForecast({
            usableStock: 100,
            trendAdjustedDailyConsumption: 5,
          }),
          makeForecast({
            medicineId: otherMedicineId,
            usableStock: 10,
            trendAdjustedDailyConsumption: 2,
          }),
        ],
      ),
    );

    expect(analysis.batches.map(({ unitOfMeasure, estimatedRemainingQuantity }) => [
      unitOfMeasure,
      estimatedRemainingQuantity,
    ])).toEqual([
      ["tablet", 90],
      ["vial", 6],
    ]);
    expect(analysis.summary.quantityAtRiskByFacilityMedicine).toMatchObject([
      {
        medicineId,
        unitOfMeasure: "tablet",
        totalQuantityAtRisk: 90,
      },
      {
        medicineId: otherMedicineId,
        unitOfMeasure: "vial",
        totalQuantityAtRisk: 6,
      },
    ]);
  });

  it("does not offer expired stock as a redistribution candidate", () => {
    const expiredBatch = makeBatch("expired-donor", {
      expires_on: "2026-12-04",
      quantity_on_hand: 12,
    });
    const result = analyzeExpiryRisk(
      makeInput(
        [expiredBatch],
        [
          makeForecast({
            status: "stale_inputs",
            usableStock: 0,
            trendAdjustedDailyConsumption: null,
            projectedStockoutDate: null,
          }),
          makeForecast({
            facilityId: otherFacilityId,
            status: "available",
            usableStock: 2,
            trendAdjustedDailyConsumption: 1,
            projectedStockoutDate: "2026-12-06",
          }),
        ],
      ),
    ).batches[0];

    expect(result.redistributionReview).toMatchObject({
      transferRecommended: false,
      potentialRecipientFacilities: [],
    });
    expect(result.redistributionReview.note).toContain(
      "excluded from redistribution",
    );
  });

  it("shows candidate need evidence without recommending a transfer", () => {
    const donorBatch = makeBatch("donor", {
      expires_on: "2026-12-10",
      quantity_on_hand: 10,
    });
    const [result] = analyzeExpiryRisk(
      makeInput(
        [donorBatch],
        [
          makeForecast({
            trendAdjustedDailyConsumption: 1,
            projectedStockoutDate: "2026-12-20",
          }),
          makeForecast({
            facilityId: otherFacilityId,
            usableStock: 1,
            trendAdjustedDailyConsumption: 1,
            projectedStockoutDate: "2026-12-08",
          }),
        ],
      ),
    ).batches;

    expect(result.estimatedRemainingQuantity).toBe(4);
    expect(result.redistributionReview).toMatchObject({
      transferRecommended: false,
      potentialRecipientFacilities: [
        {
          facilityId: otherFacilityId,
          facilityName: "Facility Two",
          projectedStockoutDate: "2026-12-08",
          safetyStockEvaluated: false,
        },
      ],
    });
    expect(result.redistributionReview.note).toContain(
      "no transfer is recommended",
    );
  });

  it("uses the documented critical and high percentage cutoffs", () => {
    const cases = [
      { id: "critical", expiry: "2026-12-06", demand: 37.5, expected: "Critical" },
      { id: "high", expiry: "2026-12-07", demand: 30, expected: "High" },
      { id: "medium", expiry: "2026-12-08", demand: 24.75, expected: "Medium" },
    ] as const;
    for (const testCase of cases) {
      const batch = makeBatch(testCase.id, {
        quantity_on_hand: 100,
        expires_on: testCase.expiry,
      });
      const [result] = analyzeExpiryRisk(
        makeInput(
          [batch],
          [
            makeForecast({
              usableStock: 100,
              trendAdjustedDailyConsumption: testCase.demand,
              projectedStockoutDate: "2026-12-20",
            }),
          ],
        ),
      ).batches;
      expect(result.riskLevel).toBe(testCase.expected);
    }
  });
});
