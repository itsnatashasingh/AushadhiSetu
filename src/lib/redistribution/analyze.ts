import type { ExpiryRiskBatch } from "../expiry-intelligence/analyze";
import type { ForecastStatus } from "../forecasting/stockout";
import type { Facility, Medicine } from "../database/schemas";

const DAY_IN_MILLISECONDS = 86_400_000;
const UNIT_ROUNDING_EPSILON = Number.EPSILON * 8;

export type RedistributionPriority = "Urgent" | "High";

export type RedistributionConfig = {
  donorSafetyStockDays: number;
  recipientTargetCoverageDays: number;
  urgentStockoutDays: number;
};

export const DEFAULT_REDISTRIBUTION_CONFIG: Readonly<RedistributionConfig> =
  Object.freeze({
    donorSafetyStockDays: 7,
    recipientTargetCoverageDays: 14,
    urgentStockoutDays: 7,
  });

export type RedistributionForecastEvidence = {
  facilityId: string;
  medicineId: string;
  unitOfMeasure: string;
  status: ForecastStatus;
  usableStock: number;
  trendAdjustedDailyConsumption: number | null;
  daysUntilStockout: number | null;
  projectedStockoutDate: string | null;
  historyCompleteness: "unverified" | "verified_fixture_window";
  inventoryFreshness: "unknown" | "verified_synthetic_snapshot";
};

export type RedistributionBatchEvidence = Pick<
  ExpiryRiskBatch,
  | "batchId"
  | "facilityId"
  | "facilityName"
  | "medicineId"
  | "medicineName"
  | "unitOfMeasure"
  | "batchNumber"
  | "expiresOn"
  | "availableQuantity"
  | "expired"
>;

export type RedistributionSourceBatch = {
  batchId: string;
  batchNumber: string;
  quantity: number;
  expiresOn: string;
};

export type RedistributionRecommendation = {
  id: string;
  donorFacilityId: string;
  donorFacilityName: string;
  recipientFacilityId: string;
  recipientFacilityName: string;
  medicineId: string;
  medicineName: string;
  unitOfMeasure: string;
  suggestedQuantity: number;
  sourceBatches: readonly RedistributionSourceBatch[];
  earliestExpiryDate: string;
  donorStockBeforeTransfer: number;
  donorStockAfterTransfer: number;
  donorSafetyStockRequirement: number;
  recipientStockBeforeTransfer: number;
  recipientStockAfterTransfer: number;
  recipientDeficitBeforeTransfer: number;
  recipientTargetCoverageQuantity: number;
  recipientProjectedStockoutDate: string;
  recipientDaysUntilStockout: number;
  priority: RedistributionPriority;
  explanation: string;
};

export type RedistributionAnalysisInput = {
  evaluationDate: string;
  facilities: readonly Pick<Facility, "id" | "name">[];
  medicines: readonly Pick<
    Medicine,
    "id" | "generic_name" | "unit_of_measure"
  >[];
  forecasts: readonly RedistributionForecastEvidence[];
  batches: readonly RedistributionBatchEvidence[];
};

export type RedistributionAnalysisResult = {
  evaluationDate: string;
  recommendations: readonly RedistributionRecommendation[];
  suggestedQuantitiesByMedicine: readonly {
    medicineId: string;
    medicineName: string;
    unitOfMeasure: string;
    quantity: number;
  }[];
};

export class RedistributionAnalysisInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RedistributionAnalysisInputError";
  }
}

type WorkingDonor = {
  forecast: RedistributionForecastEvidence;
  facilityName: string;
  medicineName: string;
  safetyStock: number;
  remainingStock: number;
  batches: {
    batch: RedistributionBatchEvidence;
    remainingQuantity: number;
  }[];
};

type WorkingRecipient = {
  forecast: RedistributionForecastEvidence;
  facilityName: string;
  medicineName: string;
  initialStock: number;
  currentStock: number;
  targetQuantity: number;
  remainingDeficit: number;
};

type WorkingDonorAllocation = {
  donor: WorkingDonor;
  donorStockBeforeTransfer: number;
  suggestedQuantity: number;
  sourceBatches: RedistributionSourceBatch[];
};

function dayNumber(date: string, field: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new RedistributionAnalysisInputError(
      `${field} must be an ISO calendar date.`,
    );
  }
  const timestamp = Date.parse(`${date}T00:00:00.000Z`);
  if (
    !Number.isFinite(timestamp) ||
    new Date(timestamp).toISOString().slice(0, 10) !== date
  ) {
    throw new RedistributionAnalysisInputError(
      `${field} must be a valid calendar date.`,
    );
  }
  return timestamp / DAY_IN_MILLISECONDS;
}

function pairKey(facilityId: string, medicineId: string): string {
  return `${facilityId}:${medicineId}`;
}

function approximatelyEqual(left: number, right: number): boolean {
  return (
    Math.abs(left - right) <=
    Math.max(1, Math.abs(left), Math.abs(right)) * Number.EPSILON * 8
  );
}

function floorWholeUnits(quantity: number): number {
  const tolerance =
    Math.max(1, Math.abs(quantity)) * UNIT_ROUNDING_EPSILON;
  return Math.floor(quantity + tolerance);
}

function ceilWholeUnits(quantity: number): number {
  const tolerance =
    Math.max(1, Math.abs(quantity)) * UNIT_ROUNDING_EPSILON;
  return Math.ceil(quantity - tolerance);
}

function validateConfig(config: RedistributionConfig): void {
  if (
    !Number.isInteger(config.donorSafetyStockDays) ||
    config.donorSafetyStockDays < 1 ||
    !Number.isInteger(config.recipientTargetCoverageDays) ||
    config.recipientTargetCoverageDays <= config.donorSafetyStockDays ||
    !Number.isInteger(config.urgentStockoutDays) ||
    config.urgentStockoutDays < 1 ||
    config.urgentStockoutDays > config.recipientTargetCoverageDays
  ) {
    throw new RedistributionAnalysisInputError(
      "Redistribution assumptions must use positive days, with recipient coverage above donor safety stock and urgency within the recipient horizon.",
    );
  }
}

function indexUnique<T>(
  values: readonly T[],
  getKey: (value: T) => string,
  label: string,
): Map<string, T> {
  const indexed = new Map<string, T>();
  for (const value of values) {
    const key = getKey(value);
    if (indexed.has(key)) {
      throw new RedistributionAnalysisInputError(`Duplicate ${label}: ${key}.`);
    }
    indexed.set(key, value);
  }
  return indexed;
}

function isForecastEvidenceUsable(
  forecast: RedistributionForecastEvidence,
): boolean {
  const projectionIsConsistent =
    forecast.status === "available"
      ? forecast.projectedStockoutDate !== null &&
        forecast.daysUntilStockout !== null &&
        Number.isFinite(forecast.daysUntilStockout) &&
        forecast.daysUntilStockout >= 0
      : forecast.status === "limited_horizon" &&
        forecast.projectedStockoutDate === null &&
        forecast.daysUntilStockout === null;
  return (
    (forecast.status === "available" ||
      forecast.status === "limited_horizon") &&
    projectionIsConsistent &&
    forecast.historyCompleteness === "verified_fixture_window" &&
    forecast.inventoryFreshness === "verified_synthetic_snapshot" &&
    typeof forecast.trendAdjustedDailyConsumption === "number" &&
    Number.isFinite(forecast.trendAdjustedDailyConsumption) &&
    forecast.trendAdjustedDailyConsumption > 0 &&
    Number.isFinite(forecast.usableStock) &&
    forecast.usableStock >= 0
  );
}

function buildSummary(
  recommendations: readonly RedistributionRecommendation[],
): RedistributionAnalysisResult["suggestedQuantitiesByMedicine"] {
  const totals = new Map<
    string,
    RedistributionAnalysisResult["suggestedQuantitiesByMedicine"][number]
  >();
  for (const recommendation of recommendations) {
    const current = totals.get(recommendation.medicineId);
    if (current) {
      current.quantity += recommendation.suggestedQuantity;
    } else {
      totals.set(recommendation.medicineId, {
        medicineId: recommendation.medicineId,
        medicineName: recommendation.medicineName,
        unitOfMeasure: recommendation.unitOfMeasure,
        quantity: recommendation.suggestedQuantity,
      });
    }
  }
  return [...totals.values()].sort(
    (left, right) => left.medicineName.localeCompare(right.medicineName),
  );
}

export function analyzeRedistribution(
  input: RedistributionAnalysisInput,
  config: RedistributionConfig = DEFAULT_REDISTRIBUTION_CONFIG,
): RedistributionAnalysisResult {
  validateConfig(config);
  const evaluationDay = dayNumber(input.evaluationDate, "evaluationDate");
  const facilities = indexUnique(input.facilities, ({ id }) => id, "facility");
  const medicines = indexUnique(input.medicines, ({ id }) => id, "medicine");
  const forecasts = indexUnique(
    input.forecasts,
    ({ facilityId, medicineId }) => pairKey(facilityId, medicineId),
    "facility-medicine forecast",
  );
  const batches = indexUnique(input.batches, ({ batchId }) => batchId, "batch");
  const batchesByPair = new Map<string, RedistributionBatchEvidence[]>();

  for (const batch of batches.values()) {
    if (!facilities.has(batch.facilityId) || !medicines.has(batch.medicineId)) {
      throw new RedistributionAnalysisInputError(
        `Batch ${batch.batchId} references an unknown facility or medicine.`,
      );
    }
    if (
      !Number.isFinite(batch.availableQuantity) ||
      batch.availableQuantity < 0
    ) {
      throw new RedistributionAnalysisInputError(
        `Batch ${batch.batchId} has an invalid available quantity.`,
      );
    }
    dayNumber(batch.expiresOn, "batch expiresOn");
    const key = pairKey(batch.facilityId, batch.medicineId);
    const grouped = batchesByPair.get(key);
    if (grouped) grouped.push(batch);
    else batchesByPair.set(key, [batch]);
  }

  const usableForecasts = new Map<string, RedistributionForecastEvidence>();
  for (const [key, forecast] of forecasts) {
    const medicine = medicines.get(forecast.medicineId);
    if (
      !facilities.has(forecast.facilityId) ||
      !medicine ||
      medicine.unit_of_measure !== forecast.unitOfMeasure
    ) {
      continue;
    }
    const pairBatches = batchesByPair.get(key) ?? [];
    if (
      pairBatches.some(
        (batch) =>
          batch.unitOfMeasure !== forecast.unitOfMeasure ||
          batch.medicineId !== forecast.medicineId,
      )
    ) {
      continue;
    }
    const availableStock = pairBatches.reduce(
      (total, batch) =>
        total + (batch.expired ? 0 : batch.availableQuantity),
      0,
    );
    if (
      !isForecastEvidenceUsable(forecast) ||
      !approximatelyEqual(availableStock, forecast.usableStock)
    ) {
      continue;
    }
    if (forecast.projectedStockoutDate !== null) {
      dayNumber(forecast.projectedStockoutDate, "projectedStockoutDate");
    }
    usableForecasts.set(key, forecast);
  }

  const recommendations: RedistributionRecommendation[] = [];
  const medicinesById = [...medicines.values()].sort((left, right) =>
    left.generic_name.localeCompare(right.generic_name),
  );

  for (const medicine of medicinesById) {
    const pairForecasts = [...usableForecasts.values()].filter(
      (forecast) => forecast.medicineId === medicine.id,
    );
    const donors: WorkingDonor[] = [];
    const recipients: WorkingRecipient[] = [];

    for (const forecast of pairForecasts) {
      const facility = facilities.get(forecast.facilityId)!;
      const dailyDemand = forecast.trendAdjustedDailyConsumption!;
      const pairBatches = (batchesByPair.get(
        pairKey(forecast.facilityId, medicine.id),
      ) ?? [])
        .filter(
          (batch) =>
            !batch.expired &&
            batch.expiresOn >= input.evaluationDate &&
            batch.availableQuantity > 0 &&
            batch.unitOfMeasure === medicine.unit_of_measure,
        )
        .slice()
        .sort(
          (left, right) =>
            left.expiresOn.localeCompare(right.expiresOn) ||
            left.batchId.localeCompare(right.batchId),
        );

      const donorSafetyStock = ceilWholeUnits(
        dailyDemand * config.donorSafetyStockDays,
      );
      const isDonorForecast =
        forecast.status === "limited_horizon" ||
        (forecast.status === "available" &&
          forecast.daysUntilStockout !== null &&
          Number.isFinite(forecast.daysUntilStockout) &&
          forecast.daysUntilStockout >
            config.recipientTargetCoverageDays);
      if (
        isDonorForecast &&
        forecast.usableStock > donorSafetyStock &&
        pairBatches.length > 0
      ) {
        donors.push({
          forecast,
          facilityName: facility.name,
          medicineName: medicine.generic_name,
          safetyStock: donorSafetyStock,
          remainingStock: forecast.usableStock,
          batches: pairBatches.map((batch) => ({
            batch,
            remainingQuantity: batch.availableQuantity,
          })),
        });
      }

      const recipientForecast =
        forecast.status === "available" &&
        forecast.daysUntilStockout !== null &&
        Number.isFinite(forecast.daysUntilStockout) &&
        forecast.daysUntilStockout >= 0 &&
        forecast.daysUntilStockout <=
          config.recipientTargetCoverageDays &&
        forecast.projectedStockoutDate !== null;
      if (recipientForecast) {
        const targetQuantity = ceilWholeUnits(
          dailyDemand * config.recipientTargetCoverageDays,
        );
        const deficit = Math.max(0, targetQuantity - forecast.usableStock);
        if (deficit > 0) {
          recipients.push({
            forecast,
            facilityName: facility.name,
            medicineName: medicine.generic_name,
            initialStock: forecast.usableStock,
            currentStock: forecast.usableStock,
            targetQuantity,
            remainingDeficit: deficit,
          });
        }
      }
    }

    recipients.sort(
      (left, right) =>
        left.forecast.daysUntilStockout! -
          right.forecast.daysUntilStockout! ||
        left.facilityName.localeCompare(right.facilityName),
    );

    for (const recipient of recipients) {
      const recipientDeficitBeforeSuggestions = recipient.remainingDeficit;
      const donorAllocations = new Map<string, WorkingDonorAllocation>();
      const sourceOptions = donors
        .flatMap((donor) =>
          donor.batches.map((source) => ({ donor, source })),
        )
        .sort(
          (left, right) =>
            left.source.batch.expiresOn.localeCompare(
              right.source.batch.expiresOn,
            ) ||
            left.donor.facilityName.localeCompare(right.donor.facilityName) ||
            left.source.batch.batchId.localeCompare(
              right.source.batch.batchId,
            ),
        );

      for (const { donor, source } of sourceOptions) {
        if (recipient.remainingDeficit <= 0) break;
        if (
          donor.forecast.facilityId === recipient.forecast.facilityId ||
          donor.forecast.unitOfMeasure !== recipient.forecast.unitOfMeasure ||
          source.remainingQuantity <= 0
        ) {
          continue;
        }

        const donorSurplus = Math.max(
          0,
          floorWholeUnits(donor.remainingStock - donor.safetyStock),
        );
        if (donorSurplus <= 0) continue;

        const daysUntilExpiry =
          dayNumber(source.batch.expiresOn, "batch expiresOn") -
          evaluationDay;
        const demandThroughExpiry =
          recipient.forecast.trendAdjustedDailyConsumption! *
          (daysUntilExpiry + 1);
        const consumableBeforeExpiry = Math.max(
          0,
          floorWholeUnits(demandThroughExpiry - recipient.currentStock),
        );
        const quantity = floorWholeUnits(
          Math.min(
            donorSurplus,
            recipient.remainingDeficit,
            source.remainingQuantity,
            consumableBeforeExpiry,
          ),
        );
        if (quantity <= 0) continue;

        let allocation = donorAllocations.get(donor.forecast.facilityId);
        if (!allocation) {
          allocation = {
            donor,
            donorStockBeforeTransfer: donor.remainingStock,
            suggestedQuantity: 0,
            sourceBatches: [],
          };
          donorAllocations.set(donor.forecast.facilityId, allocation);
        }
        source.remainingQuantity -= quantity;
        donor.remainingStock -= quantity;
        recipient.currentStock += quantity;
        recipient.remainingDeficit -= quantity;
        allocation.suggestedQuantity += quantity;
        allocation.sourceBatches.push({
          batchId: source.batch.batchId,
          batchNumber: source.batch.batchNumber,
          quantity,
          expiresOn: source.batch.expiresOn,
        });
      }

      for (const allocation of donorAllocations.values()) {
        const { donor, suggestedQuantity, sourceBatches } = allocation;
        const daysUntilStockout = recipient.forecast.daysUntilStockout!;
        const priority: RedistributionPriority =
          daysUntilStockout <= config.urgentStockoutDays
            ? "Urgent"
            : "High";
        const recipientProjectedStockoutDate =
          recipient.forecast.projectedStockoutDate!;
        const donorSafetyStockRequirement = donor.safetyStock;

        recommendations.push({
          id: `${donor.forecast.facilityId}:${recipient.forecast.facilityId}:${medicine.id}`,
          donorFacilityId: donor.forecast.facilityId,
          donorFacilityName: donor.facilityName,
          recipientFacilityId: recipient.forecast.facilityId,
          recipientFacilityName: recipient.facilityName,
          medicineId: medicine.id,
          medicineName: medicine.generic_name,
          unitOfMeasure: medicine.unit_of_measure,
          suggestedQuantity,
          sourceBatches,
          earliestExpiryDate: sourceBatches[0].expiresOn,
          donorStockBeforeTransfer: allocation.donorStockBeforeTransfer,
          donorStockAfterTransfer: donor.remainingStock,
          donorSafetyStockRequirement,
          recipientStockBeforeTransfer: recipient.initialStock,
          recipientStockAfterTransfer: recipient.currentStock,
          recipientDeficitBeforeTransfer: recipientDeficitBeforeSuggestions,
          recipientTargetCoverageQuantity: recipient.targetQuantity,
          recipientProjectedStockoutDate,
          recipientDaysUntilStockout: daysUntilStockout,
          priority,
          explanation:
            `${recipient.facilityName} is projected to run short on ${medicine.generic_name} without a transfer by ${recipientProjectedStockoutDate}. ` +
            `This proposal contributes ${suggestedQuantity} ${medicine.unit_of_measure} toward a ${recipientDeficitBeforeSuggestions} ${medicine.unit_of_measure} projected deficit ` +
            `and the ${config.recipientTargetCoverageDays}-day coverage target. ${donor.facilityName} retains at least ${donorSafetyStockRequirement} ${medicine.unit_of_measure} ` +
            `(${config.donorSafetyStockDays} days of its own forecast demand) after this proposed transfer. ` +
            "Source batches are allocated earliest-expiry-first and are projected to be consumed before expiry. " +
            "This is a simulated suggestion requiring human approval; transfer timing and transit are not modeled.",
        });
      }
    }
  }

  recommendations.sort(
    (left, right) =>
      (left.priority === right.priority
        ? 0
        : left.priority === "Urgent"
          ? -1
          : 1) ||
      left.recipientDaysUntilStockout - right.recipientDaysUntilStockout ||
      left.medicineName.localeCompare(right.medicineName) ||
      left.donorFacilityName.localeCompare(right.donorFacilityName),
  );

  return {
    evaluationDate: input.evaluationDate,
    recommendations,
    suggestedQuantitiesByMedicine: buildSummary(recommendations),
  };
}
