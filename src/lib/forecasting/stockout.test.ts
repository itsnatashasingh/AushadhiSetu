import { describe, expect, it } from "vitest";
import {
  calculateStockoutForecast,
  StockoutForecastInputError,
  type ConsumptionObservation,
  type InventoryBatchObservation,
  type StockoutForecastInput,
} from "./stockout";

const facilityId = "00000001-0000-4000-8000-000000000001";
const otherFacilityId = "00000001-0000-4000-8000-000000000002";
const medicineId = "00000002-0000-4000-8000-000000000001";
const otherMedicineId = "00000002-0000-4000-8000-000000000002";
const asOfDate = "2026-12-05";
const dayMilliseconds = 86_400_000;

function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) + days * dayMilliseconds)
    .toISOString()
    .slice(0, 10);
}

function makeConsumption(
  dayOffset: number,
  quantity: number,
  overrides: Partial<ConsumptionObservation> = {},
): ConsumptionObservation {
  return {
    id: `00000005-0000-4000-8000-${(dayOffset + 1).toString(16).padStart(12, "0")}`,
    facility_id: facilityId,
    medicine_id: medicineId,
    recorded_on: shiftDate(shiftDate(asOfDate, -27), dayOffset),
    quantity,
    ...overrides,
  };
}

function makeDailyConsumption(
  priorQuantity = 1,
  recentQuantity = 1,
  endDate = asOfDate,
): ConsumptionObservation[] {
  const firstDate = shiftDate(endDate, -27);
  return Array.from({ length: 28 }, (_, dayOffset) =>
    makeConsumption(
      dayOffset,
      dayOffset < 14 ? priorQuantity : recentQuantity,
      { recorded_on: shiftDate(firstDate, dayOffset) },
    ),
  );
}

function makeBatch(
  idIndex: number,
  quantity: number,
  expiresOn = "2027-12-31",
  receivedAt = "2026-11-15T09:00:00.000Z",
  overrides: Partial<InventoryBatchObservation> = {},
): InventoryBatchObservation {
  return {
    id: `00000004-0000-4000-8000-${idIndex.toString(16).padStart(12, "0")}`,
    facility_id: facilityId,
    medicine_id: medicineId,
    expires_on: expiresOn,
    received_at: receivedAt,
    quantity_on_hand: quantity,
    ...overrides,
  };
}

function makeInput(
  overrides: Partial<StockoutForecastInput> = {},
): StockoutForecastInput {
  const forecastDate = overrides.asOfDate ?? asOfDate;
  return {
    facilityId,
    medicineId,
    medicineName: "Paracetamol",
    unitOfMeasure: "tablet",
    asOfDate: forecastDate,
    freshnessEvidence: {
      kind: "observed",
      observedAt: `${forecastDate}T12:00:00.000Z`,
      evaluatedAt: `${forecastDate}T12:00:00.000Z`,
      maxAgeMilliseconds: 60_000,
    },
    historyCompleteness: {
      kind: "confirmed_range",
      startDate: shiftDate(forecastDate, -27),
      endDate: forecastDate,
    },
    consumptionRecords: makeDailyConsumption(1, 1, forecastDate),
    inventoryBatches: [makeBatch(1, 100)],
    ...overrides,
  };
}

describe("stockout consumption analysis", () => {
  it.each(["2024-03-01", "2026-03-01", "2027-01-03"])(
    "uses the correct 28-day UTC window across calendar boundaries ending %s",
    (forecastDate) => {
      const forecast = calculateStockoutForecast(
        makeInput({
          asOfDate: forecastDate,
          consumptionRecords: makeDailyConsumption(1, 1, forecastDate),
        }),
      );

      expect(forecast.status).toBe("available");
      expect(forecast.prior14Total).toBe(14);
      expect(forecast.recent14Total).toBe(14);
      expect(forecast.averageDailyConsumption).toBe(1);
    },
  );

  it("includes leap day in the verified date window", () => {
    const records = makeDailyConsumption(1, 1, "2024-03-01");
    expect(records.some((record) => record.recorded_on === "2024-02-29")).toBe(
      true,
    );
    expect(
      calculateStockoutForecast(
        makeInput({
          asOfDate: "2024-03-01",
          consumptionRecords: records,
        }),
      ).status,
    ).toBe("available");
  });

  it("calculates ADC28 and the corrected trend-adjusted daily rate from period totals", () => {
    const forecast = calculateStockoutForecast(
      makeInput({ consumptionRecords: makeDailyConsumption(1, 3) }),
    );

    expect(forecast.prior14Total).toBe(14);
    expect(forecast.recent14Total).toBe(42);
    expect(forecast.averageDailyConsumption).toBe(2);
    expect(forecast.trendAdjustedDailyConsumption).toBe(98 / 42);
    expect(forecast.demandTrend).toBe("increasing");
    expect(forecast.demandTrendPercent).toBe(200);
  });

  it.each([
    [1, 2, "increasing", 100],
    [2, 1, "decreasing", -50],
    [2, 2, "stable", 0],
  ] as const)(
    "classifies %s-to-%s unit daily demand as %s",
    (priorQuantity, recentQuantity, trend, trendPercent) => {
      const forecast = calculateStockoutForecast(
        makeInput({
          consumptionRecords: makeDailyConsumption(priorQuantity, recentQuantity),
        }),
      );

      expect(forecast.demandTrend).toBe(trend);
      expect(forecast.demandTrendPercent).toBe(trendPercent);
    },
  );

  it("handles zero previous demand without division by zero", () => {
    const records = Array.from({ length: 14 }, (_, dayOffset) =>
      makeConsumption(dayOffset + 14, 2),
    );
    const forecast = calculateStockoutForecast(
      makeInput({ consumptionRecords: records }),
    );

    expect(forecast.prior14Total).toBe(0);
    expect(forecast.recent14Total).toBe(28);
    expect(forecast.demandTrend).toBe("new_demand");
    expect(forecast.demandTrendPercent).toBeNull();
    expect(forecast.trendAdjustedDailyConsumption).toBe(56 / 42);
  });

  it("aggregates legitimate multiple observations on one day", () => {
    const records = makeDailyConsumption();
    records.push(
      makeConsumption(27, 0.5, {
        id: "00000005-0000-4000-8000-000000000029",
      }),
    );
    const forecast = calculateStockoutForecast(
      makeInput({ consumptionRecords: records }),
    );

    expect(forecast.recent14Total).toBe(14.5);
    expect(forecast.averageDailyConsumption).toBe(28.5 / 28);
    expect(forecast.trendAdjustedDailyConsumption).toBe(43 / 42);
  });

  it("does not combine records from other facilities or medicines", () => {
    const records = [
      ...makeDailyConsumption(),
      ...makeDailyConsumption(100, 100).map((record) => ({
        ...record,
        id: `00000005-0000-4000-8001-${(record.id.slice(-12))}`,
        facility_id: otherFacilityId,
      })),
      ...makeDailyConsumption(100, 100).map((record) => ({
        ...record,
        id: `00000005-0000-4000-8002-${(record.id.slice(-12))}`,
        medicine_id: otherMedicineId,
      })),
    ];
    const forecast = calculateStockoutForecast(
      makeInput({ consumptionRecords: records }),
    );

    expect(forecast.prior14Total).toBe(14);
    expect(forecast.recent14Total).toBe(14);
    expect(forecast.averageDailyConsumption).toBe(1);
  });

  it("returns no_observed_demand and no risk when verified days have zero use", () => {
    const forecast = calculateStockoutForecast(
      makeInput({ consumptionRecords: [] }),
    );

    expect(forecast.status).toBe("no_observed_demand");
    expect(forecast.averageDailyConsumption).toBe(0);
    expect(forecast.trendAdjustedDailyConsumption).toBe(0);
    expect(forecast.daysUntilStockout).toBeNull();
    expect(forecast.projectedStockoutDate).toBeNull();
    expect(forecast.riskCategory).toBeNull();
  });
});

describe("stockout input completeness and freshness", () => {
  it("withholds a forecast when history completeness is unverified", () => {
    const forecast = calculateStockoutForecast(
      makeInput({
        historyCompleteness: { kind: "unverified" },
      }),
    );

    expect(forecast.status).toBe("incomplete_history");
    expect(forecast.averageDailyConsumption).toBeNull();
    expect(forecast.daysUntilStockout).toBeNull();
    expect(forecast.riskCategory).toBeNull();
  });

  it("does not treat a missing date in a confirmed list as zero", () => {
    const completeDates = Array.from({ length: 28 }, (_, offset) =>
      shiftDate(shiftDate(asOfDate, -27), offset),
    ).filter((date) => date !== "2026-11-20");
    const forecast = calculateStockoutForecast(
      makeInput({
        historyCompleteness: {
          kind: "confirmed_dates",
          dates: completeDates,
        },
      }),
    );

    expect(forecast.status).toBe("incomplete_history");
    expect(forecast.averageDailyConsumption).toBeNull();
    expect(forecast.riskCategory).toBeNull();
  });

  it("classifies a missing first day as incomplete when earlier history confirms the period exists", () => {
    const firstWindowDay = shiftDate(asOfDate, -27);
    const completeDates = Array.from({ length: 29 }, (_, offset) =>
      shiftDate(firstWindowDay, offset - 1),
    ).filter((date) => date !== firstWindowDay);
    const forecast = calculateStockoutForecast(
      makeInput({
        historyCompleteness: {
          kind: "confirmed_dates",
          dates: completeDates,
        },
      }),
    );

    expect(forecast.status).toBe("incomplete_history");
    expect(forecast.daysUntilStockout).toBeNull();
    expect(forecast.riskCategory).toBeNull();
  });

  it("classifies confirmed dates that begin inside the required window as insufficient", () => {
    const firstWindowDay = shiftDate(asOfDate, -27);
    const completeDates = Array.from({ length: 27 }, (_, offset) =>
      shiftDate(firstWindowDay, offset + 1),
    );
    const forecast = calculateStockoutForecast(
      makeInput({
        historyCompleteness: {
          kind: "confirmed_dates",
          dates: completeDates,
        },
      }),
    );

    expect(forecast.status).toBe("insufficient_history");
    expect(forecast.daysUntilStockout).toBeNull();
    expect(forecast.riskCategory).toBeNull();
  });

  it("reports insufficient_history when confirmed coverage starts inside the window", () => {
    const forecast = calculateStockoutForecast(
      makeInput({
        historyCompleteness: {
          kind: "confirmed_range",
          startDate: "2026-11-20",
          endDate: asOfDate,
        },
      }),
    );

    expect(forecast.status).toBe("insufficient_history");
    expect(forecast.trendAdjustedDailyConsumption).toBeNull();
  });

  it("accepts freshness only when explicit snapshot evidence is within its age limit", () => {
    const forecast = calculateStockoutForecast(
      makeInput({
        freshnessEvidence: {
          kind: "observed",
          observedAt: "2026-12-05T11:00:00.000Z",
          evaluatedAt: "2026-12-05T12:00:00.000Z",
          maxAgeMilliseconds: 3_600_000,
        },
      }),
    );

    expect(forecast.status).toBe("available");
  });

  it("explains the forecast's demand, supply, and expiry assumptions", () => {
    const forecast = calculateStockoutForecast(makeInput());

    expect(forecast.explanation).toContain(
      "constant trend-adjusted daily consumption rate",
    );
    expect(forecast.explanation).toContain(
      "future demand may differ from historical demand",
    );
    expect(forecast.explanation).toContain(
      "Historical consumption may understate actual demand during stockouts",
    );
    expect(forecast.explanation).toContain(
      "Incoming procurement and transfers are not included",
    );
    expect(forecast.explanation).toContain(
      "batch expiry can reduce future usable inventory",
    );
  });

  it.each([
    {
      name: "stale",
      evidence: {
        kind: "observed" as const,
        observedAt: "2026-12-05T10:59:59.999Z",
        evaluatedAt: "2026-12-05T12:00:00.000Z",
        maxAgeMilliseconds: 3_600_000,
      },
    },
    { name: "unknown", evidence: { kind: "unknown" as const } },
  ])("withholds inventory projections when freshness is $name", ({ evidence }) => {
      const forecast = calculateStockoutForecast(
        makeInput({ freshnessEvidence: evidence }),
      );

      expect(forecast.status).toBe("stale_inputs");
      expect(forecast.usableStock).toBe(100);
      expect(forecast.daysUntilStockout).toBeNull();
      expect(forecast.riskCategory).toBeNull();
  });

  it("rejects freshness evidence evaluated before its observation time", () => {
    expect(() =>
      calculateStockoutForecast(
        makeInput({
          freshnessEvidence: {
            kind: "observed",
            observedAt: "2026-12-05T12:00:00.000Z",
            evaluatedAt: "2026-12-05T11:59:59.999Z",
            maxAgeMilliseconds: 60_000,
          },
        }),
      ),
    ).toThrow(/must not be before observedAt/);
  });

  it("rejects invalid freshness age limits", () => {
    expect(() =>
      calculateStockoutForecast(
        makeInput({
          freshnessEvidence: {
            kind: "observed",
            observedAt: "2026-12-05T12:00:00.000Z",
            evaluatedAt: "2026-12-05T12:00:00.000Z",
            maxAgeMilliseconds: -1,
          },
        }),
      ),
    ).toThrow(/maxAgeMilliseconds must be finite and non-negative/);
  });
});

describe("inventory availability and FEFO stockout simulation", () => {
  it("returns an immediate critical stockout when usable stock is zero and demand is positive", () => {
    const forecast = calculateStockoutForecast(
      makeInput({ inventoryBatches: [] }),
    );

    expect(forecast.status).toBe("available");
    expect(forecast.usableStock).toBe(0);
    expect(forecast.daysUntilStockout).toBe(0);
    expect(forecast.projectedStockoutDate).toBe(asOfDate);
    expect(forecast.riskCategory).toBe("Critical");
  });

  it("excludes batches expired before the as-of date", () => {
    const forecast = calculateStockoutForecast(
      makeInput({
        inventoryBatches: [makeBatch(1, 10, "2026-12-04")],
      }),
    );

    expect(forecast.usableStock).toBe(0);
    expect(forecast.riskCategory).toBe("Critical");
  });

  it("includes batches expiring on the as-of date", () => {
    const forecast = calculateStockoutForecast(
      makeInput({
        inventoryBatches: [makeBatch(1, 1, asOfDate)],
      }),
    );

    expect(forecast.usableStock).toBe(1);
    expect(forecast.daysUntilStockout).toBe(1);
    expect(forecast.projectedStockoutDate).toBe("2026-12-06");
  });

  it("allows demand to consume a batch on its exact expiry date", () => {
    const forecast = calculateStockoutForecast(
      makeInput({
        inventoryBatches: [makeBatch(1, 2, "2026-12-06")],
      }),
    );

    expect(forecast.usableStock).toBe(2);
    expect(forecast.daysUntilStockout).toBe(2);
    expect(forecast.projectedStockoutDate).toBe("2026-12-07");
  });

  it("normalizes receipt timestamps around the UTC end-of-day boundary", () => {
    const eligible = calculateStockoutForecast(
      makeInput({
        inventoryBatches: [
          makeBatch(
            1,
            1,
            "2027-12-31",
            "2026-12-06T00:59:59.999+01:00",
          ),
        ],
      }),
    );
    const receivedAfterBoundary = calculateStockoutForecast(
      makeInput({
        inventoryBatches: [
          makeBatch(1, 1, "2027-12-31", "2026-12-06T01:00:00+01:00"),
        ],
      }),
    );

    expect(eligible.usableStock).toBe(1);
    expect(receivedAfterBoundary.usableStock).toBe(0);
  });

  it("excludes batches received after the as-of date", () => {
    const forecast = calculateStockoutForecast(
      makeInput({
        inventoryBatches: [
          makeBatch(1, 10, "2027-12-31", "2026-12-06T00:00:00.000Z"),
        ],
      }),
    );

    expect(forecast.usableStock).toBe(0);
    expect(forecast.riskCategory).toBe("Critical");
  });

  it("uses FEFO order when earlier-expiring stock would otherwise be lost", () => {
    const forecast = calculateStockoutForecast(
      makeInput({
        inventoryBatches: [
          makeBatch(1, 10, "2026-12-06"),
          makeBatch(2, 1, "2027-12-31"),
        ],
      }),
    );

    expect(forecast.usableStock).toBe(11);
    expect(forecast.daysUntilStockout).toBe(3);
    expect(forecast.projectedStockoutDate).toBe("2026-12-08");
  });

  it("preserves fractional inventory quantities in stock and depletion estimates", () => {
    const forecast = calculateStockoutForecast(
      makeInput({
        inventoryBatches: [makeBatch(1, 0.25), makeBatch(2, 0.5)],
      }),
    );

    expect(forecast.usableStock).toBe(0.75);
    expect(forecast.daysUntilStockout).toBe(0.75);
    expect(forecast.projectedStockoutDate).toBe(asOfDate);
  });

  it("rejects duplicate batch IDs instead of double-counting them", () => {
    expect(() =>
      calculateStockoutForecast(
        makeInput({
          inventoryBatches: [makeBatch(1, 10), makeBatch(1, 10)],
        }),
      ),
    ).toThrow(StockoutForecastInputError);
  });

  it("classifies exact risk boundaries deterministically", () => {
    const cases = [
      { stock: 3, risk: "Critical" },
      { stock: 7, risk: "High" },
      { stock: 14, risk: "Medium" },
      { stock: 15, risk: "Low" },
    ] as const;

    for (const { stock, risk } of cases) {
      const forecast = calculateStockoutForecast(
        makeInput({ inventoryBatches: [makeBatch(1, stock)] }),
      );
      expect(forecast.daysUntilStockout).toBe(stock);
      expect(forecast.riskCategory).toBe(risk);
    }
  });

  it("withholds risk when stockout is beyond the explicit simulation horizon", () => {
    const forecast = calculateStockoutForecast(
      makeInput({
        inventoryBatches: [makeBatch(1, 500)],
      }),
    );

    expect(forecast.status).toBe("limited_horizon");
    expect(forecast.daysUntilStockout).toBeNull();
    expect(forecast.projectedStockoutDate).toBeNull();
    expect(forecast.riskCategory).toBeNull();
    expect(forecast.explanation).toContain("365-day projection horizon");
  });

  it("returns an exact stockout at the maximum horizon rather than limiting it", () => {
    const forecast = calculateStockoutForecast(
      makeInput({
        inventoryBatches: [makeBatch(1, 365)],
      }),
    );

    expect(forecast.status).toBe("available");
    expect(forecast.daysUntilStockout).toBe(365);
    expect(forecast.riskCategory).toBe("Low");
  });
});

describe("stockout input validation", () => {
  it.each([
    ["asOfDate", { asOfDate: "2026-02-30" }],
    ["recorded_on", {
      consumptionRecords: [
        makeConsumption(0, 1, { recorded_on: "2026-02-30" }),
      ],
    }],
    ["expires_on", {
      inventoryBatches: [makeBatch(1, 10, "2026-02-30")],
    }],
    ["received_at", {
      inventoryBatches: [
        makeBatch(1, 10, "2027-12-31", "2026-02-30T09:00:00.000Z"),
      ],
    }],
  ])("rejects an invalid %s", (_field, overrides) => {
    expect(() =>
      calculateStockoutForecast(makeInput(overrides)),
    ).toThrow(StockoutForecastInputError);
  });

  it("rejects malformed identifiers and non-positive consumption quantities", () => {
    expect(() =>
      calculateStockoutForecast(makeInput({ facilityId: "facility-a" })),
    ).toThrow(/facilityId must be a UUID/);

    expect(() =>
      calculateStockoutForecast(
        makeInput({
          consumptionRecords: [makeConsumption(0, 0)],
        }),
      ),
    ).toThrow(/consumption quantity must be a finite positive quantity/);
  });

  it("rejects negative or non-finite batch quantities", () => {
    expect(() =>
      calculateStockoutForecast(
        makeInput({
          inventoryBatches: [makeBatch(1, -1)],
        }),
      ),
    ).toThrow(/quantity_on_hand must be a finite non-negative quantity/);

    expect(() =>
      calculateStockoutForecast(
        makeInput({
          inventoryBatches: [makeBatch(1, Number.POSITIVE_INFINITY)],
        }),
      ),
    ).toThrow(StockoutForecastInputError);
  });

  it("rejects duplicate consumption record IDs", () => {
    expect(() =>
      calculateStockoutForecast(
        makeInput({
          consumptionRecords: [
            makeConsumption(0, 1),
            makeConsumption(1, 1, {
              id: "00000005-0000-4000-8000-000000000001",
            }),
          ],
        }),
      ),
    ).toThrow(/Duplicate consumption record id/);
  });

  it("rejects consumption records dated after the as-of date", () => {
    expect(() =>
      calculateStockoutForecast(
        makeInput({
          consumptionRecords: [
            makeConsumption(27, 1, { recorded_on: "2026-12-06" }),
          ],
        }),
      ),
    ).toThrow(/cannot be after asOfDate/);
  });
});
