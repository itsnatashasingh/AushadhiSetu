import type { Facility, InventoryBatch, Medicine } from "../database/schemas";
import {
  MAX_STOCKOUT_FORECAST_HORIZON_DAYS,
  type ForecastStatus,
} from "../forecasting/stockout";

const DAY_IN_MILLISECONDS = 86_400_000;

export type ExpiryRiskLevel =
  | "Critical"
  | "High"
  | "Medium"
  | "Low"
  | "Unavailable";

export type ExpiryForecastEvidence = {
  facilityId: string;
  medicineId: string;
  status: ForecastStatus;
  usableStock: number;
  trendAdjustedDailyConsumption: number | null;
  projectedStockoutDate: string | null;
};

export type ExpiryAnalysisConfig = {
  reviewWindowsDays: readonly number[];
  criticalRemainingFraction: number;
  highRemainingFraction: number;
  maximumProjectionDays: number;
};

/**
 * Prototype heuristics only: 25% / 10% remaining-quantity cutoffs are not
 * clinical, regulatory, or operational standards.
 */
export const DEFAULT_EXPIRY_ANALYSIS_CONFIG: Readonly<ExpiryAnalysisConfig> =
  Object.freeze({
    reviewWindowsDays: [7, 14, 30] as const,
    criticalRemainingFraction: 0.25,
    highRemainingFraction: 0.1,
    maximumProjectionDays: MAX_STOCKOUT_FORECAST_HORIZON_DAYS,
  });

export type ExpiryRiskBatch = {
  batchId: string;
  facilityId: string;
  facilityName: string;
  medicineId: string;
  medicineName: string;
  medicineStrength: string | null;
  unitOfMeasure: string;
  batchNumber: string;
  expiresOn: string;
  daysToExpiry: number;
  expired: boolean;
  expiringWithinDays: number | null;
  reportedQuantity: number;
  availableQuantity: number;
  estimatedRemainingQuantity: number | null;
  quantityAtRisk: number | null;
  riskLevel: ExpiryRiskLevel;
  priorityReview: boolean;
  projectedConsumedBeforeExpiry: boolean | null;
  explanation: string;
  redistributionReview: {
    transferRecommended: false;
    note: string;
    potentialRecipientFacilities: readonly {
      facilityId: string;
      facilityName: string;
      projectedStockoutDate: string;
      safetyStockEvaluated: false;
    }[];
  };
};

export type ExpiryQuantityBreakdown = {
  facilityId: string;
  facilityName: string;
  medicineId: string;
  medicineName: string;
  unitOfMeasure: string;
  expiredQuantity: number;
  projectedRemainingQuantity: number;
  totalQuantityAtRisk: number;
};

export type ExpiryAnalysisResult = {
  evaluationDate: string;
  batches: readonly ExpiryRiskBatch[];
  summary: {
    expiredBatchCount: number;
    expiryWindowCounts: readonly {
      windowDays: number;
      batchCount: number;
    }[];
    quantityAtRiskByFacilityMedicine: readonly ExpiryQuantityBreakdown[];
  };
};

export type ExpiryAnalysisInput = {
  evaluationDate: string;
  facilities: readonly Pick<Facility, "id" | "name">[];
  medicines: readonly Pick<
    Medicine,
    "id" | "generic_name" | "strength" | "unit_of_measure"
  >[];
  batches: readonly ExpiryInventoryBatch[];
  forecasts: readonly ExpiryForecastEvidence[];
};

export type ExpiryInventoryBatch = Pick<
  InventoryBatch,
  "id" | "facility_id" | "medicine_id" | "batch_number" | "expires_on" | "quantity_on_hand"
>;

export class ExpiryAnalysisInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExpiryAnalysisInputError";
  }
}

function dayNumber(date: string, field: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new ExpiryAnalysisInputError(`${field} must be an ISO calendar date.`);
  }
  const timestamp = Date.parse(`${date}T00:00:00.000Z`);
  if (
    !Number.isFinite(timestamp) ||
    new Date(timestamp).toISOString().slice(0, 10) !== date
  ) {
    throw new ExpiryAnalysisInputError(`${field} must be a valid calendar date.`);
  }
  return timestamp / DAY_IN_MILLISECONDS;
}

function validateConfig(config: ExpiryAnalysisConfig): void {
  const windowsAreValid =
    config.reviewWindowsDays.length === 3 &&
    config.reviewWindowsDays.every(
      (window, index, windows) =>
        Number.isInteger(window) &&
        window > 0 &&
        (index === 0 || window > windows[index - 1]),
    );
  if (
    !windowsAreValid ||
    !Number.isFinite(config.criticalRemainingFraction) ||
    !Number.isFinite(config.highRemainingFraction) ||
    config.highRemainingFraction <= 0 ||
    config.criticalRemainingFraction <= config.highRemainingFraction ||
    config.criticalRemainingFraction > 1 ||
    !Number.isInteger(config.maximumProjectionDays) ||
    config.maximumProjectionDays < 1
  ) {
    throw new ExpiryAnalysisInputError(
      "Expiry analysis configuration must use 7/14/30-day windows and valid, ordered risk thresholds.",
    );
  }
}

function requireUnique<T>(
  values: readonly T[],
  getKey: (value: T) => string,
  entity: string,
): Map<string, T> {
  const map = new Map<string, T>();
  for (const value of values) {
    const key = getKey(value);
    if (map.has(key)) {
      throw new ExpiryAnalysisInputError(`Duplicate ${entity} identity: ${key}.`);
    }
    map.set(key, value);
  }
  return map;
}

function pairKey(facilityId: string, medicineId: string): string {
  return `${facilityId}:${medicineId}`;
}

function isProjectionEligible(
  forecast: ExpiryForecastEvidence | undefined,
): forecast is ExpiryForecastEvidence & {
  trendAdjustedDailyConsumption: number;
} {
  return (
    forecast !== undefined &&
    (forecast.status === "available" || forecast.status === "limited_horizon") &&
    (forecast.status !== "available" ||
      forecast.projectedStockoutDate !== null) &&
    typeof forecast.trendAdjustedDailyConsumption === "number" &&
    Number.isFinite(forecast.trendAdjustedDailyConsumption) &&
    forecast.trendAdjustedDailyConsumption > 0
  );
}

function projectFefoRemainders(
  batches: readonly ExpiryInventoryBatch[],
  evaluationDay: number,
  forecast: ExpiryForecastEvidence,
  config: ExpiryAnalysisConfig,
): Map<string, number | null> {
  const estimates = new Map<string, number | null>();
  const eligibleBatches = batches
    .filter((batch) => dayNumber(batch.expires_on, "batch expires_on") >= evaluationDay)
    .slice()
    .sort(
      (left, right) =>
        left.expires_on.localeCompare(right.expires_on) ||
        left.id.localeCompare(right.id),
    );

  if (!eligibleBatches.length) return estimates;

  if (!isProjectionEligible(forecast)) {
    for (const batch of eligibleBatches) estimates.set(batch.id, null);
    return estimates;
  }

  const reportedUsableStock = eligibleBatches.reduce(
    (total, batch) => total + batch.quantity_on_hand,
    0,
  );
  if (
    Math.abs(reportedUsableStock - forecast.usableStock) >
    Math.max(1, reportedUsableStock, forecast.usableStock) * Number.EPSILON * 8
  ) {
    for (const batch of eligibleBatches) estimates.set(batch.id, null);
    return estimates;
  }

  const latestExpiryDay = Math.max(
    ...eligibleBatches.map((batch) =>
      dayNumber(batch.expires_on, "batch expires_on"),
    ),
  );
  const latestDay = Math.min(
    evaluationDay + config.maximumProjectionDays,
    latestExpiryDay,
  );
  const projectedStockoutDay =
    forecast.status === "available" && forecast.projectedStockoutDate
      ? dayNumber(forecast.projectedStockoutDate, "projected stockout date")
      : null;
  const projectionEnd = Math.min(
    latestDay,
    projectedStockoutDay ?? Number.POSITIVE_INFINITY,
  );
  const remaining = new Map(
    eligibleBatches.map((batch) => [batch.id, batch.quantity_on_hand]),
  );
  const simulatedEstimates = new Map<string, number>();

  for (let currentDay = evaluationDay; currentDay <= projectionEnd; currentDay += 1) {
    const currentDate = new Date(currentDay * DAY_IN_MILLISECONDS)
      .toISOString()
      .slice(0, 10);
    let demandRemaining = forecast.trendAdjustedDailyConsumption;

    for (const batch of eligibleBatches) {
      if (batch.expires_on < currentDate || demandRemaining <= 0) continue;
      const batchRemaining = remaining.get(batch.id) ?? 0;
      const consumed = Math.min(batchRemaining, demandRemaining);
      remaining.set(batch.id, batchRemaining - consumed);
      demandRemaining -= consumed;
    }

    for (const batch of eligibleBatches) {
      if (batch.expires_on === currentDate) {
        simulatedEstimates.set(batch.id, remaining.get(batch.id) ?? 0);
      }
    }
  }

  for (const batch of eligibleBatches) {
    const expiryDay = dayNumber(batch.expires_on, "batch expires_on");
    if (expiryDay > projectionEnd) {
      estimates.set(
        batch.id,
        projectedStockoutDay !== null && expiryDay > projectedStockoutDay
          ? 0
          : null,
      );
    } else {
      estimates.set(batch.id, simulatedEstimates.get(batch.id) ?? 0);
    }
  }
  return estimates;
}

function riskLevelForBatch(
  expired: boolean,
  quantity: number | null,
  reportedQuantity: number,
  config: ExpiryAnalysisConfig,
): ExpiryRiskLevel {
  if (expired) return reportedQuantity > 0 ? "Critical" : "Low";
  if (quantity === null) return "Unavailable";
  if (quantity <= 0) return "Low";

  const remainingFraction = quantity / reportedQuantity;
  if (remainingFraction >= config.criticalRemainingFraction) return "Critical";
  if (remainingFraction >= config.highRemainingFraction) return "High";
  return "Medium";
}

function explanationForBatch(
  expired: boolean,
  daysToExpiry: number,
  estimatedRemainingQuantity: number | null,
  unitOfMeasure: string,
): string {
  if (expired) {
    return "This batch expired before the evaluation date. Its reported quantity is excluded from usable stock and must never be redistributed.";
  }
  if (estimatedRemainingQuantity === null) {
    return "Remaining quantity was not projected because a verified synthetic consumption forecast was unavailable or the batch is beyond the forecast horizon.";
  }
  if (estimatedRemainingQuantity === 0) {
    return `The verified trend-adjusted demand estimate consumes this batch before expiry under FEFO simulation (${daysToExpiry} days; ${unitOfMeasure}).`;
  }
  return `${estimatedRemainingQuantity} ${unitOfMeasure} may remain at expiry under the verified trend-adjusted FEFO simulation; this is a projection, not guaranteed wastage.`;
}

function buildQuantityBreakdown(
  batches: readonly ExpiryRiskBatch[],
): ExpiryQuantityBreakdown[] {
  const groups = new Map<string, ExpiryQuantityBreakdown>();
  for (const batch of batches) {
    if (batch.quantityAtRisk === null || batch.quantityAtRisk <= 0) continue;
    const key = pairKey(batch.facilityId, batch.medicineId);
    let group = groups.get(key);
    if (!group) {
      group = {
        facilityId: batch.facilityId,
        facilityName: batch.facilityName,
        medicineId: batch.medicineId,
        medicineName: batch.medicineName,
        unitOfMeasure: batch.unitOfMeasure,
        expiredQuantity: 0,
        projectedRemainingQuantity: 0,
        totalQuantityAtRisk: 0,
      };
      groups.set(key, group);
    }
    if (batch.expired) group.expiredQuantity += batch.quantityAtRisk;
    else group.projectedRemainingQuantity += batch.quantityAtRisk;
    group.totalQuantityAtRisk += batch.quantityAtRisk;
  }
  return [...groups.values()].sort(
    (left, right) =>
      left.facilityName.localeCompare(right.facilityName) ||
      left.medicineName.localeCompare(right.medicineName),
  );
}

export function analyzeExpiryRisk(
  input: ExpiryAnalysisInput,
  config: ExpiryAnalysisConfig = DEFAULT_EXPIRY_ANALYSIS_CONFIG,
): ExpiryAnalysisResult {
  validateConfig(config);
  const evaluationDay = dayNumber(input.evaluationDate, "evaluationDate");
  const facilities = requireUnique(input.facilities, ({ id }) => id, "facility");
  const medicines = requireUnique(input.medicines, ({ id }) => id, "medicine");
  const forecasts = requireUnique(
    input.forecasts,
    ({ facilityId, medicineId }) => pairKey(facilityId, medicineId),
    "facility-medicine forecast",
  );
  const batches = requireUnique(input.batches, ({ id }) => id, "inventory batch");
  const batchesByPair = new Map<string, ExpiryInventoryBatch[]>();

  for (const batch of batches.values()) {
    if (!facilities.has(batch.facility_id)) {
      throw new ExpiryAnalysisInputError(
        `Batch ${batch.id} references an unknown facility.`,
      );
    }
    if (!medicines.has(batch.medicine_id)) {
      throw new ExpiryAnalysisInputError(
        `Batch ${batch.id} references an unknown medicine.`,
      );
    }
    if (!Number.isFinite(batch.quantity_on_hand) || batch.quantity_on_hand <= 0) {
      throw new ExpiryAnalysisInputError(
        `Batch ${batch.id} must have a positive finite quantity.`,
      );
    }
    dayNumber(batch.expires_on, "batch expires_on");
    const key = pairKey(batch.facility_id, batch.medicine_id);
    const grouped = batchesByPair.get(key);
    if (grouped) grouped.push(batch);
    else batchesByPair.set(key, [batch]);
  }

  const recipientForecastsByMedicine = new Map<
    string,
    (ExpiryForecastEvidence & { facilityName: string })[]
  >();
  for (const forecast of forecasts.values()) {
    const facility = facilities.get(forecast.facilityId);
    if (!facility) {
      throw new ExpiryAnalysisInputError(
        `Forecast references an unknown facility ${forecast.facilityId}.`,
      );
    }
    if (!medicines.has(forecast.medicineId)) {
      throw new ExpiryAnalysisInputError(
        `Forecast references an unknown medicine ${forecast.medicineId}.`,
      );
    }
    if (
      !Number.isFinite(forecast.usableStock) ||
      forecast.usableStock < 0 ||
      (forecast.trendAdjustedDailyConsumption !== null &&
        (!Number.isFinite(forecast.trendAdjustedDailyConsumption) ||
          forecast.trendAdjustedDailyConsumption < 0))
    ) {
      throw new ExpiryAnalysisInputError("Forecast quantities must be finite and non-negative.");
    }
    if (forecast.projectedStockoutDate !== null) {
      dayNumber(forecast.projectedStockoutDate, "projected stockout date");
    }
    const medicineForecasts = recipientForecastsByMedicine.get(forecast.medicineId);
    const candidate = { ...forecast, facilityName: facility.name };
    if (medicineForecasts) medicineForecasts.push(candidate);
    else recipientForecastsByMedicine.set(forecast.medicineId, [candidate]);
  }

  const projectionsByPair = new Map<string, Map<string, number | null>>();
  for (const [key, pairBatches] of batchesByPair) {
    const forecast = forecasts.get(key);
    projectionsByPair.set(
      key,
      forecast
        ? projectFefoRemainders(pairBatches, evaluationDay, forecast, config)
        : new Map(),
    );
  }

  const results: ExpiryRiskBatch[] = [];
  for (const batch of batches.values()) {
    const facility = facilities.get(batch.facility_id)!;
    const medicine = medicines.get(batch.medicine_id)!;
    const expiryDay = dayNumber(batch.expires_on, "batch expires_on");
    const daysToExpiry = expiryDay - evaluationDay;
    const expired = daysToExpiry < 0;
    const estimates =
      projectionsByPair.get(pairKey(batch.facility_id, batch.medicine_id)) ??
      new Map<string, number | null>();
    const estimatedRemainingQuantity = expired
      ? null
      : (estimates.get(batch.id) ?? null);
    const quantityAtRisk = expired
      ? batch.quantity_on_hand
      : estimatedRemainingQuantity;
    const riskLevel = riskLevelForBatch(
      expired,
      estimatedRemainingQuantity,
      batch.quantity_on_hand,
      config,
    );
    const expiringWithinDays = expired
      ? null
      : config.reviewWindowsDays.find((window) => daysToExpiry <= window) ?? null;
    const potentialRecipientFacilities =
      !expired && (estimatedRemainingQuantity ?? 0) > 0
        ? (recipientForecastsByMedicine.get(batch.medicine_id) ?? [])
            .filter(
              (candidate) =>
                candidate.facilityId !== batch.facility_id &&
                candidate.status === "available" &&
                candidate.projectedStockoutDate !== null &&
                candidate.projectedStockoutDate < batch.expires_on,
            )
            .map((candidate) => ({
              facilityId: candidate.facilityId,
              facilityName: candidate.facilityName,
              projectedStockoutDate: candidate.projectedStockoutDate!,
              safetyStockEvaluated: false as const,
            }))
        : [];
    const explanation = explanationForBatch(
      expired,
      daysToExpiry,
      estimatedRemainingQuantity,
      medicine.unit_of_measure,
    );

    results.push({
      batchId: batch.id,
      facilityId: facility.id,
      facilityName: facility.name,
      medicineId: medicine.id,
      medicineName: medicine.generic_name,
      medicineStrength: medicine.strength,
      unitOfMeasure: medicine.unit_of_measure,
      batchNumber: batch.batch_number,
      expiresOn: batch.expires_on,
      daysToExpiry,
      expired,
      expiringWithinDays,
      reportedQuantity: batch.quantity_on_hand,
      availableQuantity: expired ? 0 : batch.quantity_on_hand,
      estimatedRemainingQuantity,
      quantityAtRisk,
      riskLevel,
      priorityReview: ["Critical", "High", "Medium"].includes(riskLevel),
      projectedConsumedBeforeExpiry:
        expired || estimatedRemainingQuantity === null
          ? null
          : estimatedRemainingQuantity === 0,
      explanation,
      redistributionReview: {
        transferRecommended: false,
        note: expired
          ? "Expired stock is excluded from redistribution review."
          : potentialRecipientFacilities.length
            ? "Potential recipients have a projected stockout before this batch expires; this is evidence for review only. Receiving safety stock is not configured, so no transfer is recommended."
            : "No transfer is recommended. Any future review must verify recipient need and safety stock.",
        potentialRecipientFacilities,
      },
    });
  }

  const orderedBatches = results.sort(
    (left, right) =>
      left.daysToExpiry - right.daysToExpiry ||
      left.facilityName.localeCompare(right.facilityName) ||
      left.medicineName.localeCompare(right.medicineName) ||
      left.batchNumber.localeCompare(right.batchNumber),
  );

  return {
    evaluationDate: input.evaluationDate,
    batches: orderedBatches,
    summary: {
      expiredBatchCount: orderedBatches.filter(({ expired }) => expired).length,
      expiryWindowCounts: config.reviewWindowsDays.map((windowDays) => ({
        windowDays,
        batchCount: orderedBatches.filter(
          ({ daysToExpiry }) =>
            daysToExpiry >= 0 && daysToExpiry <= windowDays,
        ).length,
      })),
      quantityAtRiskByFacilityMedicine: buildQuantityBreakdown(orderedBatches),
    },
  };
}
