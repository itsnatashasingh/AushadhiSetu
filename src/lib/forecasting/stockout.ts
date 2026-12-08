const DAY_IN_MILLISECONDS = 86_400_000;
export const MAX_STOCKOUT_FORECAST_HORIZON_DAYS = 365;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIMESTAMP_PATTERN =
  /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

export type StockoutRiskCategory = "Critical" | "High" | "Medium" | "Low";

export type ForecastStatus =
  | "available"
  | "insufficient_history"
  | "incomplete_history"
  | "no_observed_demand"
  | "stale_inputs"
  | "limited_horizon";

export type DemandTrend =
  | "increasing"
  | "decreasing"
  | "stable"
  | "new_demand"
  | "no_demand"
  | "unavailable";

export type HistoryCompleteness =
  | { kind: "confirmed_dates"; dates: readonly string[] }
  | { kind: "confirmed_range"; startDate: string; endDate: string }
  | { kind: "unverified" };

export type FreshnessEvidence =
  | {
      kind: "observed";
      // Caller-supplied snapshot observation time; not an inventory batch receipt time.
      observedAt: string;
      evaluatedAt: string;
      maxAgeMilliseconds: number;
    }
  | { kind: "unknown" };

export type ConsumptionObservation = {
  id: string;
  facility_id: string;
  medicine_id: string;
  recorded_on: string;
  quantity: number;
};

export type InventoryBatchObservation = {
  id: string;
  facility_id: string;
  medicine_id: string;
  expires_on: string;
  received_at: string;
  quantity_on_hand: number;
};

export type StockoutForecastInput = {
  facilityId: string;
  medicineId: string;
  medicineName: string;
  unitOfMeasure: string;
  asOfDate: string;
  freshnessEvidence: FreshnessEvidence;
  historyCompleteness: HistoryCompleteness;
  consumptionRecords: readonly ConsumptionObservation[];
  inventoryBatches: readonly InventoryBatchObservation[];
};

export type StockoutForecast = {
  facilityId: string;
  medicineId: string;
  medicineName: string;
  unitOfMeasure: string;
  averageDailyConsumption: number | null;
  recent14Total: number | null;
  prior14Total: number | null;
  demandTrend: DemandTrend;
  demandTrendPercent: number | null;
  trendAdjustedDailyConsumption: number | null;
  usableStock: number;
  daysUntilStockout: number | null;
  projectedStockoutDate: string | null;
  riskCategory: StockoutRiskCategory | null;
  status: ForecastStatus;
  explanation: string;
  limitations: readonly string[];
};

export class StockoutForecastInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StockoutForecastInputError";
  }
}

const forecastLimitations = [
  "Assumes the trend-adjusted daily consumption rate remains constant; future demand may differ from historical demand.",
  "Historical consumption may understate actual demand during stockouts because unmet demand may not be recorded.",
  "Assumes no incoming procurement or transfers and no unrecorded reservations, quarantine, or damage.",
  "Batch expiry can reduce future usable inventory; the simulation consumes eligible batches in FEFO order.",
  "Assumes the supplied daily history completeness and input freshness evidence is accurate.",
] as const;

const explanationAssumptions =
  "The projection assumes a constant trend-adjusted daily consumption rate, though future demand may differ from historical demand. Historical consumption may understate actual demand during stockouts. Incoming procurement and transfers are not included, and batch expiry can reduce future usable inventory.";

function assertUuid(value: string, field: string): void {
  if (!UUID_PATTERN.test(value)) {
    throw new StockoutForecastInputError(`${field} must be a UUID.`);
  }
}

function dateToDayNumber(value: string, field: string): number {
  if (!DATE_PATTERN.test(value)) {
    throw new StockoutForecastInputError(`${field} must be an ISO calendar date.`);
  }

  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  if (
    !Number.isFinite(timestamp) ||
    new Date(timestamp).toISOString().slice(0, 10) !== value
  ) {
    throw new StockoutForecastInputError(`${field} must be a valid calendar date.`);
  }

  return timestamp / DAY_IN_MILLISECONDS;
}

function dayNumberToDate(dayNumber: number): string {
  const date = new Date(dayNumber * DAY_IN_MILLISECONDS)
    .toISOString()
    .slice(0, 10);
  if (!DATE_PATTERN.test(date)) {
    throw new StockoutForecastInputError(
      "A projected date is outside the supported ISO calendar range.",
    );
  }
  return date;
}

function assertTimestamp(value: string, field: string): number {
  const match = TIMESTAMP_PATTERN.exec(value);
  if (!match) {
    throw new StockoutForecastInputError(
      `${field} must be an ISO timestamp with a timezone.`,
    );
  }
  dateToDayNumber(match[1], field);

  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) {
    throw new StockoutForecastInputError(`${field} must be a valid timestamp.`);
  }
  return timestamp;
}

function assertFiniteQuantity(
  quantity: number,
  field: string,
  allowZero: boolean,
): void {
  if (
    !Number.isFinite(quantity) ||
    quantity < 0 ||
    (!allowZero && quantity === 0)
  ) {
    throw new StockoutForecastInputError(
      `${field} must be a finite ${allowZero ? "non-negative" : "positive"} quantity.`,
    );
  }
}

type FreshnessStatus = "current" | "stale" | "unknown";

function validateFreshnessEvidence(
  evidence: FreshnessEvidence,
): FreshnessStatus {
  if (evidence.kind === "unknown") return "unknown";
  if (evidence.kind !== "observed") {
    throw new StockoutForecastInputError(
      "freshnessEvidence must contain observed timestamps or be unknown.",
    );
  }

  const observedAt = assertTimestamp(
    evidence.observedAt,
    "freshnessEvidence.observedAt",
  );
  const evaluatedAt = assertTimestamp(
    evidence.evaluatedAt,
    "freshnessEvidence.evaluatedAt",
  );
  if (evaluatedAt < observedAt) {
    throw new StockoutForecastInputError(
      "freshnessEvidence.evaluatedAt must not be before observedAt.",
    );
  }
  if (
    !Number.isFinite(evidence.maxAgeMilliseconds) ||
    evidence.maxAgeMilliseconds < 0
  ) {
    throw new StockoutForecastInputError(
      "freshnessEvidence.maxAgeMilliseconds must be finite and non-negative.",
    );
  }

  return evaluatedAt - observedAt <= evidence.maxAgeMilliseconds
    ? "current"
    : "stale";
}

function validateInput(
  input: StockoutForecastInput,
): { asOfDay: number; freshnessStatus: FreshnessStatus } {
  assertUuid(input.facilityId, "facilityId");
  assertUuid(input.medicineId, "medicineId");
  if (!input.medicineName.trim()) {
    throw new StockoutForecastInputError("medicineName must not be empty.");
  }
  if (!input.unitOfMeasure.trim()) {
    throw new StockoutForecastInputError("unitOfMeasure must not be empty.");
  }

  const asOfDay = dateToDayNumber(input.asOfDate, "asOfDate");
  const freshnessStatus = validateFreshnessEvidence(input.freshnessEvidence);

  const completeness = input.historyCompleteness;
  if (completeness.kind === "confirmed_dates") {
    const seenDates = new Set<string>();
    for (const date of completeness.dates) {
      dateToDayNumber(date, "historyCompleteness.dates entry");
      if (seenDates.has(date)) {
        throw new StockoutForecastInputError(
          "historyCompleteness.dates must not contain duplicates.",
        );
      }
      seenDates.add(date);
    }
  } else if (completeness.kind === "confirmed_range") {
    const startDay = dateToDayNumber(
      completeness.startDate,
      "historyCompleteness.startDate",
    );
    const endDay = dateToDayNumber(
      completeness.endDate,
      "historyCompleteness.endDate",
    );
    if (startDay > endDay) {
      throw new StockoutForecastInputError(
        "historyCompleteness.startDate must be on or before endDate.",
      );
    }
  } else if (completeness.kind !== "unverified") {
    throw new StockoutForecastInputError(
      "historyCompleteness must provide verified dates, a verified range, or be unverified.",
    );
  }

  const consumptionIds = new Set<string>();
  for (const record of input.consumptionRecords) {
    assertUuid(record.id, "consumption record id");
    assertUuid(record.facility_id, "consumption facility_id");
    assertUuid(record.medicine_id, "consumption medicine_id");
    const recordedDay = dateToDayNumber(record.recorded_on, "recorded_on");
    if (recordedDay > asOfDay) {
      throw new StockoutForecastInputError(
        "Consumption records cannot be after asOfDate.",
      );
    }
    assertFiniteQuantity(record.quantity, "consumption quantity", false);
    if (consumptionIds.has(record.id)) {
      throw new StockoutForecastInputError(
        `Duplicate consumption record id: ${record.id}.`,
      );
    }
    consumptionIds.add(record.id);
  }

  const batchIds = new Set<string>();
  for (const batch of input.inventoryBatches) {
    assertUuid(batch.id, "inventory batch id");
    assertUuid(batch.facility_id, "inventory facility_id");
    assertUuid(batch.medicine_id, "inventory medicine_id");
    dateToDayNumber(batch.expires_on, "expires_on");
    assertTimestamp(batch.received_at, "received_at");
    assertFiniteQuantity(batch.quantity_on_hand, "quantity_on_hand", true);
    if (batchIds.has(batch.id)) {
      throw new StockoutForecastInputError(
        `Duplicate inventory batch id: ${batch.id}.`,
      );
    }
    batchIds.add(batch.id);
  }

  return { asOfDay, freshnessStatus };
}

function hasConfirmedCompleteWindow(
  completeness: HistoryCompleteness,
  firstDay: number,
  lastDay: number,
): "complete" | "insufficient" | "incomplete" {
  if (completeness.kind === "unverified") {
    return "incomplete";
  }

  if (completeness.kind === "confirmed_range") {
    const startDay = dateToDayNumber(completeness.startDate, "startDate");
    const endDay = dateToDayNumber(completeness.endDate, "endDate");
    if (startDay > firstDay) {
      return "insufficient";
    }
    return startDay <= firstDay && endDay >= lastDay
      ? "complete"
      : "incomplete";
  }

  const confirmedDayNumbers = completeness.dates.map((date) =>
    dateToDayNumber(date, "complete date"),
  );
  const earliestConfirmedDay = Math.min(...confirmedDayNumbers);
  const latestConfirmedDay = Math.max(...confirmedDayNumbers);
  if (
    confirmedDayNumbers.length === 0 ||
    earliestConfirmedDay > firstDay ||
    latestConfirmedDay < lastDay
  ) {
    return "insufficient";
  }

  const confirmedDays = new Set(confirmedDayNumbers);
  for (let day = firstDay; day <= lastDay; day += 1) {
    if (!confirmedDays.has(day)) {
      return "incomplete";
    }
  }
  return "complete";
}

function riskForDays(days: number): StockoutRiskCategory {
  if (days <= 3) return "Critical";
  if (days <= 7) return "High";
  if (days <= 14) return "Medium";
  return "Low";
}

function makeResult(
  input: StockoutForecastInput,
  values: Omit<
    StockoutForecast,
    "facilityId" | "medicineId" | "medicineName" | "unitOfMeasure" | "limitations"
  >,
): StockoutForecast {
  return {
    facilityId: input.facilityId,
    medicineId: input.medicineId,
    medicineName: input.medicineName,
    unitOfMeasure: input.unitOfMeasure,
    ...values,
    explanation: `${values.explanation} ${explanationAssumptions}`,
    limitations: forecastLimitations,
  };
}

function unavailableResult(
  input: StockoutForecastInput,
  usableStock: number,
  status: Exclude<
    ForecastStatus,
    "available" | "no_observed_demand" | "limited_horizon"
  >,
  explanation: string,
): StockoutForecast {
  return makeResult(input, {
    averageDailyConsumption: null,
    recent14Total: null,
    prior14Total: null,
    demandTrend: "unavailable",
    demandTrendPercent: null,
    trendAdjustedDailyConsumption: null,
    usableStock,
    daysUntilStockout: null,
    projectedStockoutDate: null,
    riskCategory: null,
    status,
    explanation,
  });
}

function getUsableBatches(
  input: StockoutForecastInput,
  asOfDay: number,
): InventoryBatchObservation[] {
  const asOfEnd = Date.parse(`${input.asOfDate}T23:59:59.999Z`);
  return input.inventoryBatches
    .filter(
      (batch) =>
        batch.facility_id === input.facilityId &&
        batch.medicine_id === input.medicineId &&
        batch.quantity_on_hand > 0 &&
        dateToDayNumber(batch.expires_on, "expires_on") >= asOfDay &&
        assertTimestamp(batch.received_at, "received_at") <= asOfEnd,
    )
    .map((batch) => ({ ...batch }));
}

function nearlyEqual(left: number, right: number): boolean {
  const scale = Math.max(Math.abs(left), Math.abs(right));
  return left === right || Math.abs(left - right) <= scale * Number.EPSILON * 8;
}

function simulateFefoStockout(
  batches: InventoryBatchObservation[],
  asOfDay: number,
  dailyDemand: number,
):
  | { kind: "stockout"; daysUntilStockout: number; projectedStockoutDate: string }
  | { kind: "limited_horizon" } {
  const remaining = batches
    .sort(
      (left, right) =>
        left.expires_on.localeCompare(right.expires_on) ||
        left.id.localeCompare(right.id),
    )
    .map((batch) => ({
      ...batch,
      quantity_on_hand: batch.quantity_on_hand,
    }));
  const latestExpiryDay = Math.max(
    ...remaining.map((batch) => dateToDayNumber(batch.expires_on, "expires_on")),
  );
  const lastSimulationOffset = Math.min(
    MAX_STOCKOUT_FORECAST_HORIZON_DAYS,
    latestExpiryDay - asOfDay + 1,
  );

  for (let dayOffset = 0; dayOffset <= lastSimulationOffset; dayOffset += 1) {
    const currentDay = asOfDay + dayOffset;
    const currentDate = dayNumberToDate(currentDay);
    for (const batch of remaining) {
      if (batch.expires_on < currentDate) {
        batch.quantity_on_hand = 0;
      }
    }

    const available = remaining.reduce(
      (total, batch) => total + batch.quantity_on_hand,
      0,
    );
    if (available === 0) {
      return {
        kind: "stockout",
        daysUntilStockout: dayOffset,
        projectedStockoutDate: currentDate,
      };
    }

    if (available < dailyDemand && !nearlyEqual(available, dailyDemand)) {
      const daysUntilStockout = dayOffset + available / dailyDemand;
      return daysUntilStockout <= MAX_STOCKOUT_FORECAST_HORIZON_DAYS
        ? {
            kind: "stockout",
            daysUntilStockout,
            projectedStockoutDate: currentDate,
          }
        : { kind: "limited_horizon" };
    }

    let demandRemaining = dailyDemand;
    for (const batch of remaining) {
      if (batch.quantity_on_hand === 0) continue;

      if (
        demandRemaining > batch.quantity_on_hand &&
        !nearlyEqual(demandRemaining, batch.quantity_on_hand)
      ) {
        demandRemaining -= batch.quantity_on_hand;
        batch.quantity_on_hand = 0;
      } else {
        batch.quantity_on_hand = nearlyEqual(
          demandRemaining,
          batch.quantity_on_hand,
        )
          ? 0
          : batch.quantity_on_hand - demandRemaining;
        demandRemaining = 0;
        break;
      }
    }

    if (
      demandRemaining === 0 &&
      remaining.every((batch) => batch.quantity_on_hand === 0)
    ) {
      const stockoutDay = currentDay + 1;
      const daysUntilStockout = dayOffset + 1;
      return daysUntilStockout <= MAX_STOCKOUT_FORECAST_HORIZON_DAYS
        ? {
            kind: "stockout",
            daysUntilStockout,
            projectedStockoutDate: dayNumberToDate(stockoutDay),
          }
        : { kind: "limited_horizon" };
    }
  }

  return { kind: "limited_horizon" };
}

export function calculateStockoutForecast(
  input: StockoutForecastInput,
): StockoutForecast {
  const { asOfDay, freshnessStatus } = validateInput(input);
  const eligibleBatches = getUsableBatches(input, asOfDay);
  const usableStock = eligibleBatches.reduce(
    (total, batch) => total + batch.quantity_on_hand,
    0,
  );

  if (freshnessStatus !== "current") {
    return unavailableResult(
      input,
      usableStock,
      "stale_inputs",
      freshnessStatus === "stale"
        ? "Forecast withheld because one or more inputs are stale."
        : "Forecast withheld because input freshness has not been verified.",
    );
  }

  const firstDay = asOfDay - 27;
  const windowStatus = hasConfirmedCompleteWindow(
    input.historyCompleteness,
    firstDay,
    asOfDay,
  );

  if (windowStatus === "insufficient") {
    return unavailableResult(
      input,
      usableStock,
      "insufficient_history",
      "Forecast withheld because fewer than 28 complete history days are available.",
    );
  }
  if (windowStatus === "incomplete") {
    return unavailableResult(
      input,
      usableStock,
      "incomplete_history",
      "Forecast withheld because complete daily history has not been verified for the 28-day window.",
    );
  }

  const dailyTotals = new Map<number, number>();
  for (const record of input.consumptionRecords) {
    if (
      record.facility_id !== input.facilityId ||
      record.medicine_id !== input.medicineId
    ) {
      continue;
    }
    const recordedDay = dateToDayNumber(record.recorded_on, "recorded_on");
    if (recordedDay < firstDay || recordedDay > asOfDay) continue;
    dailyTotals.set(
      recordedDay,
      (dailyTotals.get(recordedDay) ?? 0) + record.quantity,
    );
  }

  let prior14Total = 0;
  let recent14Total = 0;
  for (let day = firstDay; day <= asOfDay; day += 1) {
    const quantity = dailyTotals.get(day) ?? 0;
    if (day < asOfDay - 13) {
      prior14Total += quantity;
    } else {
      recent14Total += quantity;
    }
  }

  const averageDailyConsumption = (prior14Total + recent14Total) / 28;
  const trendAdjustedDailyConsumption =
    (2 * recent14Total + prior14Total) / 42;
  let demandTrend: DemandTrend;
  let demandTrendPercent: number | null = null;

  if (prior14Total === 0 && recent14Total === 0) {
    demandTrend = "no_demand";
  } else if (prior14Total === 0) {
    demandTrend = "new_demand";
  } else {
    demandTrendPercent =
      ((recent14Total - prior14Total) / prior14Total) * 100;
    demandTrend =
      recent14Total > prior14Total
        ? "increasing"
        : recent14Total < prior14Total
          ? "decreasing"
          : "stable";
  }

  if (trendAdjustedDailyConsumption === 0) {
    return makeResult(input, {
      averageDailyConsumption,
      recent14Total,
      prior14Total,
      demandTrend,
      demandTrendPercent,
      trendAdjustedDailyConsumption,
      usableStock,
      daysUntilStockout: null,
      projectedStockoutDate: null,
      riskCategory: null,
      status: "no_observed_demand",
      explanation:
        "No consumption was observed in the complete 28-day window; a stockout date cannot be estimated from this history.",
    });
  }

  if (usableStock === 0) {
    return makeResult(input, {
      averageDailyConsumption,
      recent14Total,
      prior14Total,
      demandTrend,
      demandTrendPercent,
      trendAdjustedDailyConsumption,
      usableStock,
      daysUntilStockout: 0,
      projectedStockoutDate: input.asOfDate,
      riskCategory: "Critical",
      status: "available",
      explanation:
        "No usable stock is available as of the forecast date while projected consumption is positive.",
    });
  }

  const simulation = simulateFefoStockout(
    eligibleBatches,
    asOfDay,
    trendAdjustedDailyConsumption,
  );

  if (simulation.kind === "limited_horizon") {
    return makeResult(input, {
      averageDailyConsumption,
      recent14Total,
      prior14Total,
      demandTrend,
      demandTrendPercent,
      trendAdjustedDailyConsumption,
      usableStock,
      daysUntilStockout: null,
      projectedStockoutDate: null,
      riskCategory: null,
      status: "limited_horizon",
      explanation: `No stockout was reached within the ${MAX_STOCKOUT_FORECAST_HORIZON_DAYS}-day projection horizon; the estimate is withheld.`,
    });
  }

  return makeResult(input, {
    averageDailyConsumption,
    recent14Total,
    prior14Total,
    demandTrend,
    demandTrendPercent,
    trendAdjustedDailyConsumption,
    usableStock,
    daysUntilStockout: simulation.daysUntilStockout,
    projectedStockoutDate: simulation.projectedStockoutDate,
    riskCategory: riskForDays(simulation.daysUntilStockout),
    status: "available",
    explanation: `The FEFO projection uses ${trendAdjustedDailyConsumption} ${input.unitOfMeasure} per day against ${usableStock} usable ${input.unitOfMeasure} as of ${input.asOfDate}; no incoming supply is included.`,
  });
}
