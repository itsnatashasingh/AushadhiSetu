import type { Facility, Medicine } from "../database/schemas";
import type { ExpiryRiskBatch } from "../expiry-intelligence/analyze";
import type { ForecastMode } from "../forecasting/service";
import type { ForecastStatus } from "../forecasting/stockout";
import {
  DEFAULT_REDISTRIBUTION_CONFIG,
  type RedistributionRecommendation,
} from "../redistribution/analyze";
import { SYNTHETIC_FIXTURE_V1 } from "../synthetic-fixtures/manifest-v1";

const DAY_IN_MILLISECONDS = 86_400_000;
const ROUNDING_EPSILON = Number.EPSILON * 8;
const priorityRank: Record<ProcurementPriority, number> = {
  Urgent: 0,
  High: 1,
  Medium: 2,
};

export type ProcurementPriority = "Urgent" | "High" | "Medium";

export type ProcurementConfig = {
  coverageTargetDays: number;
  urgentStockoutDays: number;
  highPriorityStockoutDays: number;
};

export const DEFAULT_PROCUREMENT_CONFIG: Readonly<ProcurementConfig> =
  Object.freeze({
    coverageTargetDays:
      DEFAULT_REDISTRIBUTION_CONFIG.recipientTargetCoverageDays,
    urgentStockoutDays: DEFAULT_REDISTRIBUTION_CONFIG.urgentStockoutDays,
    highPriorityStockoutDays:
      DEFAULT_REDISTRIBUTION_CONFIG.recipientTargetCoverageDays,
  });

export type ProcurementForecastEvidence = {
  mode: ForecastMode;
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

export type ProcurementSupplierLink = {
  facilityId: string;
  supplierId: string;
  medicineId: string;
  supplierName: string;
  supplierIsActive: boolean;
};

export type ProcurementTransferEvidence = Pick<
  RedistributionRecommendation,
  | "id"
  | "donorFacilityId"
  | "donorFacilityName"
  | "recipientFacilityId"
  | "recipientFacilityName"
  | "medicineId"
  | "unitOfMeasure"
  | "suggestedQuantity"
  | "sourceBatches"
>;

export type ProcurementExpiryEvidence = Pick<
  ExpiryRiskBatch,
  | "batchId"
  | "facilityId"
  | "medicineId"
  | "daysToExpiry"
  | "expired"
  | "availableQuantity"
  | "estimatedRemainingQuantity"
>;

export type ProcurementTransferContext = {
  direction: "inbound" | "outbound";
  facilityName: string;
  quantity: number;
};

export type ProcurementRecommendation = {
  id: string;
  facilityId: string;
  facilityName: string;
  medicineId: string;
  medicineName: string;
  unitOfMeasure: string;
  priority: ProcurementPriority;
  usableStock: number;
  targetCoverageQuantity: number;
  projectedShortageQuantity: number;
  expiryQuantityAtRiskWithinTarget: number;
  redistributionInboundQuantity: number;
  redistributionOutboundQuantity: number;
  residualNeedAfterRedistribution: number;
  suggestedQuantity: number;
  redistributionConsidered: readonly ProcurementTransferContext[];
  supplierOptions: readonly { supplierId: string; supplierName: string }[];
  inactiveSupplierCount: number;
  supplierMatchingStatus: "matched" | "no_active_match";
  redistributionExplanation: string;
  explanation: string;
};

export type ProcurementAnalysisResult = {
  status: "verified" | "withheld";
  evaluationDate: string;
  withheldReason: string | null;
  withheldCombinationCount: number;
  recommendations: readonly ProcurementRecommendation[];
  suggestedQuantitiesByMedicine: readonly {
    medicineId: string;
    medicineName: string;
    unitOfMeasure: string;
    quantity: number;
  }[];
};

export type ProcurementAnalysisInput = {
  mode: ForecastMode;
  fixtureVerified: boolean;
  evaluationDate: string;
  facilities: readonly Pick<Facility, "id" | "name">[];
  medicines: readonly Pick<
    Medicine,
    "id" | "generic_name" | "unit_of_measure"
  >[];
  forecasts: readonly ProcurementForecastEvidence[];
  expiryBatches: readonly ProcurementExpiryEvidence[];
  supplierLinks: readonly ProcurementSupplierLink[];
  redistributionRecommendations: readonly ProcurementTransferEvidence[];
};

export class ProcurementAnalysisInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProcurementAnalysisInputError";
  }
}

function pairKey(facilityId: string, medicineId: string): string {
  return `${facilityId}:${medicineId}`;
}

function dateNumber(value: string, field: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ProcurementAnalysisInputError(
      `${field} must be an ISO calendar date.`,
    );
  }
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  if (
    !Number.isFinite(timestamp) ||
    new Date(timestamp).toISOString().slice(0, 10) !== value
  ) {
    throw new ProcurementAnalysisInputError(
      `${field} must be a valid calendar date.`,
    );
  }
  return timestamp / DAY_IN_MILLISECONDS;
}

function ceilWholeUnits(quantity: number): number {
  const tolerance =
    Math.max(1, Math.abs(quantity)) * ROUNDING_EPSILON;
  return Math.ceil(quantity - tolerance);
}

function validateConfig(config: ProcurementConfig): void {
  if (
    !Number.isInteger(config.coverageTargetDays) ||
    config.coverageTargetDays < 1 ||
    !Number.isInteger(config.urgentStockoutDays) ||
    config.urgentStockoutDays < 1 ||
    !Number.isInteger(config.highPriorityStockoutDays) ||
    config.highPriorityStockoutDays < config.urgentStockoutDays ||
    config.coverageTargetDays < config.highPriorityStockoutDays
  ) {
    throw new ProcurementAnalysisInputError(
      "Procurement coverage and priority assumptions must be positive ordered day counts.",
    );
  }
}

function withheldResult(
  evaluationDate: string,
  reason: string,
  withheldCombinationCount: number,
): ProcurementAnalysisResult {
  return {
    status: "withheld",
    evaluationDate,
    withheldReason: reason,
    withheldCombinationCount,
    recommendations: [],
    suggestedQuantitiesByMedicine: [],
  };
}

function uniqueMap<T>(
  values: readonly T[],
  getKey: (value: T) => string,
  label: string,
): Map<string, T> {
  const result = new Map<string, T>();
  for (const value of values) {
    const key = getKey(value);
    if (result.has(key)) {
      throw new ProcurementAnalysisInputError(`Duplicate ${label}: ${key}.`);
    }
    result.set(key, value);
  }
  return result;
}

function isVerifiedSyntheticForecast(
  forecast: ProcurementForecastEvidence,
): boolean {
  return (
    forecast.mode === "synthetic_demo" &&
    forecast.historyCompleteness === "verified_fixture_window" &&
    forecast.inventoryFreshness === "verified_synthetic_snapshot"
  );
}

function hasUsableForecast(
  forecast: ProcurementForecastEvidence,
): boolean {
  if (
    !Number.isFinite(forecast.usableStock) ||
    forecast.usableStock < 0 ||
    forecast.trendAdjustedDailyConsumption === null ||
    !Number.isFinite(forecast.trendAdjustedDailyConsumption) ||
    forecast.trendAdjustedDailyConsumption <= 0
  ) {
    return false;
  }
  if (forecast.status === "limited_horizon") {
    return (
      forecast.daysUntilStockout === null &&
      forecast.projectedStockoutDate === null
    );
  }
  return (
    forecast.status === "available" &&
    forecast.daysUntilStockout !== null &&
    Number.isFinite(forecast.daysUntilStockout) &&
    forecast.daysUntilStockout >= 0 &&
    forecast.projectedStockoutDate !== null
  );
}

function buildSummary(
  recommendations: readonly ProcurementRecommendation[],
): ProcurementAnalysisResult["suggestedQuantitiesByMedicine"] {
  const grouped = new Map<
    string,
    ProcurementAnalysisResult["suggestedQuantitiesByMedicine"][number]
  >();
  for (const recommendation of recommendations) {
    const current = grouped.get(recommendation.medicineId);
    if (current) current.quantity += recommendation.suggestedQuantity;
    else {
      grouped.set(recommendation.medicineId, {
        medicineId: recommendation.medicineId,
        medicineName: recommendation.medicineName,
        unitOfMeasure: recommendation.unitOfMeasure,
        quantity: recommendation.suggestedQuantity,
      });
    }
  }
  return [...grouped.values()].sort((left, right) =>
    left.medicineName.localeCompare(right.medicineName),
  );
}

export function analyzeProcurement(
  input: ProcurementAnalysisInput,
  config: ProcurementConfig = DEFAULT_PROCUREMENT_CONFIG,
): ProcurementAnalysisResult {
  validateConfig(config);
  dateNumber(input.evaluationDate, "evaluationDate");

  if (input.mode !== "synthetic_demo") {
    return withheldResult(
      input.evaluationDate,
      "Procurement recommendations are withheld for real-world data until complete history and physical inventory evidence are available.",
      input.facilities.length * input.medicines.length,
    );
  }
  if (!input.fixtureVerified) {
    return withheldResult(
      input.evaluationDate,
      "Procurement recommendations require successful verification of the complete persisted synthetic fixture.",
      input.facilities.length * input.medicines.length,
    );
  }
  if (input.evaluationDate !== SYNTHETIC_FIXTURE_V1.evaluationDate) {
    return withheldResult(
      input.evaluationDate,
      `Synthetic procurement analysis is fixed to ${SYNTHETIC_FIXTURE_V1.evaluationDate}.`,
      input.facilities.length * input.medicines.length,
    );
  }

  const facilities = uniqueMap(input.facilities, ({ id }) => id, "facility");
  const medicines = uniqueMap(input.medicines, ({ id }) => id, "medicine");
  const forecasts = uniqueMap(
    input.forecasts,
    ({ facilityId, medicineId }) => pairKey(facilityId, medicineId),
    "facility-medicine forecast",
  );
  const expiryBatches = uniqueMap(
    input.expiryBatches,
    ({ batchId }) => batchId,
    "expiry analysis batch",
  );
  const expiryBatchesByPair = new Map<string, ProcurementExpiryEvidence[]>();
  for (const batch of expiryBatches.values()) {
    if (
      !facilities.has(batch.facilityId) ||
      !medicines.has(batch.medicineId) ||
      !Number.isFinite(batch.daysToExpiry) ||
      !Number.isFinite(batch.availableQuantity) ||
      batch.availableQuantity < 0 ||
      (batch.estimatedRemainingQuantity !== null &&
        (!Number.isFinite(batch.estimatedRemainingQuantity) ||
          batch.estimatedRemainingQuantity < 0 ||
          batch.estimatedRemainingQuantity > batch.availableQuantity))
    ) {
      throw new ProcurementAnalysisInputError(
        `Expiry analysis batch ${batch.batchId} has invalid facility, medicine, date, or quantity evidence.`,
      );
    }
    const key = pairKey(batch.facilityId, batch.medicineId);
    const grouped = expiryBatchesByPair.get(key) ?? [];
    grouped.push(batch);
    expiryBatchesByPair.set(key, grouped);
  }
  const expectedPairCount = facilities.size * medicines.size;
  const hasUnknownForecastPair = [...forecasts.values()].some(
    (forecast) =>
      !facilities.has(forecast.facilityId) ||
      !medicines.has(forecast.medicineId),
  );
  const hasMissingForecastPair = [...facilities.values()].some((facility) =>
    [...medicines.values()].some(
      (medicine) =>
        !forecasts.has(pairKey(facility.id, medicine.id)),
    ),
  );
  const missingForecastCount = [...facilities.values()].reduce(
    (total, facility) =>
      total +
      [...medicines.values()].filter(
        (medicine) =>
          !forecasts.has(pairKey(facility.id, medicine.id)),
      ).length,
    0,
  );
  if (
    forecasts.size !== expectedPairCount ||
    hasUnknownForecastPair ||
    hasMissingForecastPair
  ) {
    return withheldResult(
      input.evaluationDate,
      "Procurement recommendations are withheld because one or more facility–medicine forecasts are missing.",
      Math.max(1, missingForecastCount),
    );
  }

  for (const forecast of forecasts.values()) {
    if (!isVerifiedSyntheticForecast(forecast)) {
      return withheldResult(
        input.evaluationDate,
        "Procurement recommendations are withheld because forecast completeness or synthetic snapshot evidence is not verified.",
        expectedPairCount,
      );
    }
  }

  const supplierLinks = uniqueMap(
    input.supplierLinks,
    ({ facilityId, supplierId, medicineId }) =>
      `${facilityId}:${supplierId}:${medicineId}`,
    "supplier-medicine relationship",
  );
  const activeSuppliersByPair = new Map<
    string,
    { supplierId: string; supplierName: string }[]
  >();
  const inactiveSupplierCountByPair = new Map<string, number>();
  for (const link of supplierLinks.values()) {
    if (
      !facilities.has(link.facilityId) ||
      !medicines.has(link.medicineId) ||
      !link.supplierName.trim()
    ) {
      throw new ProcurementAnalysisInputError(
        "A supplier relationship references an unknown facility or medicine, or has no supplier name.",
      );
    }
    const key = pairKey(link.facilityId, link.medicineId);
    if (!link.supplierIsActive) {
      inactiveSupplierCountByPair.set(
        key,
        (inactiveSupplierCountByPair.get(key) ?? 0) + 1,
      );
      continue;
    }
    const options = activeSuppliersByPair.get(key) ?? [];
    options.push({ supplierId: link.supplierId, supplierName: link.supplierName });
    activeSuppliersByPair.set(key, options);
  }
  for (const options of activeSuppliersByPair.values()) {
    options.sort((left, right) =>
      left.supplierName.localeCompare(right.supplierName),
    );
  }

  const transferIds = new Set<string>();
  const transferQuantityByPair = new Map<
    string,
    { inbound: number; outbound: number; details: ProcurementTransferContext[] }
  >();
  const outboundByBatch = new Map<string, number>();
  for (const transfer of input.redistributionRecommendations) {
    if (transferIds.has(transfer.id)) {
      throw new ProcurementAnalysisInputError(
        `Duplicate redistribution recommendation: ${transfer.id}.`,
      );
    }
    transferIds.add(transfer.id);
    const medicine = medicines.get(transfer.medicineId);
    const donor = facilities.get(transfer.donorFacilityId);
    const recipient = facilities.get(transfer.recipientFacilityId);
    if (
      !medicine ||
      !donor ||
      !recipient ||
      donor.id === recipient.id ||
      medicine.unit_of_measure !== transfer.unitOfMeasure ||
      !Number.isInteger(transfer.suggestedQuantity) ||
      transfer.suggestedQuantity <= 0
    ) {
      throw new ProcurementAnalysisInputError(
        `Redistribution recommendation ${transfer.id} has invalid facility, medicine, unit, or quantity evidence.`,
      );
    }
    const sourceQuantity = transfer.sourceBatches.reduce(
      (total, sourceBatch) => {
        const source = expiryBatches.get(sourceBatch.batchId);
        if (
          !source ||
          source.facilityId !== donor.id ||
          source.medicineId !== medicine.id ||
          source.expired ||
          source.availableQuantity < sourceBatch.quantity ||
          !Number.isInteger(sourceBatch.quantity) ||
          sourceBatch.quantity <= 0
        ) {
          throw new ProcurementAnalysisInputError(
            `Redistribution recommendation ${transfer.id} references an invalid or expired source batch.`,
          );
        }
        outboundByBatch.set(
          sourceBatch.batchId,
          (outboundByBatch.get(sourceBatch.batchId) ?? 0) +
            sourceBatch.quantity,
        );
        return total + sourceBatch.quantity;
      },
      0,
    );
    if (sourceQuantity !== transfer.suggestedQuantity) {
      throw new ProcurementAnalysisInputError(
        `Redistribution recommendation ${transfer.id} does not match its source batch quantities.`,
      );
    }

    const inboundKey = pairKey(recipient.id, medicine.id);
    const inbound = transferQuantityByPair.get(inboundKey) ?? {
      inbound: 0,
      outbound: 0,
      details: [],
    };
    inbound.inbound += transfer.suggestedQuantity;
    inbound.details.push({
      direction: "inbound",
      facilityName: donor.name,
      quantity: transfer.suggestedQuantity,
    });
    transferQuantityByPair.set(inboundKey, inbound);

    const outboundKey = pairKey(donor.id, medicine.id);
    const outbound = transferQuantityByPair.get(outboundKey) ?? {
      inbound: 0,
      outbound: 0,
      details: [],
    };
    outbound.outbound += transfer.suggestedQuantity;
    outbound.details.push({
      direction: "outbound",
      facilityName: recipient.name,
      quantity: transfer.suggestedQuantity,
    });
    transferQuantityByPair.set(outboundKey, outbound);
  }
  for (const [batchId, quantity] of outboundByBatch) {
    const source = expiryBatches.get(batchId)!;
    if (quantity > source.availableQuantity) {
      throw new ProcurementAnalysisInputError(
        `Redistribution recommendations double-count source batch ${batchId}.`,
      );
    }
  }

  const recommendations: ProcurementRecommendation[] = [];
  const withheldCombinations: string[] = [];
  const orderedMedicines = [...medicines.values()].sort((left, right) =>
    left.generic_name.localeCompare(right.generic_name),
  );
  const orderedFacilities = [...facilities.values()].sort((left, right) =>
    left.name.localeCompare(right.name),
  );

  for (const facility of orderedFacilities) {
    for (const medicine of orderedMedicines) {
      const key = pairKey(facility.id, medicine.id);
      const forecast = forecasts.get(key);
      if (!forecast || !hasUsableForecast(forecast)) {
        withheldCombinations.push(key);
        continue;
      }
      if (forecast.unitOfMeasure !== medicine.unit_of_measure) {
        withheldCombinations.push(key);
        continue;
      }

      if (forecast.projectedStockoutDate !== null) {
        dateNumber(forecast.projectedStockoutDate, "projectedStockoutDate");
      }
      const pairBatches = expiryBatchesByPair.get(key) ?? [];
      const usableBatchQuantity = pairBatches.reduce(
        (total, batch) => total + batch.availableQuantity,
        0,
      );
      if (usableBatchQuantity !== forecast.usableStock) {
        withheldCombinations.push(key);
        continue;
      }
      const expiringWithinTarget = pairBatches.filter(
        (batch) =>
          !batch.expired &&
          batch.availableQuantity > 0 &&
          batch.daysToExpiry < config.coverageTargetDays,
      );
      if (
        expiringWithinTarget.some(
          (batch) => batch.estimatedRemainingQuantity === null,
        )
      ) {
        withheldCombinations.push(key);
        continue;
      }
      const expiryQuantityAtRiskBeforeRedistribution =
        expiringWithinTarget.reduce(
          (total, batch) =>
            total + (batch.estimatedRemainingQuantity ?? 0),
          0,
        );
      const targetCoverageQuantity = ceilWholeUnits(
        forecast.trendAdjustedDailyConsumption! * config.coverageTargetDays,
      );
      const projectedShortageQuantity = ceilWholeUnits(
        Math.max(
          0,
          targetCoverageQuantity -
            (forecast.usableStock -
              expiryQuantityAtRiskBeforeRedistribution),
        ),
      );
      const transfers = transferQuantityByPair.get(key) ?? {
        inbound: 0,
        outbound: 0,
        details: [],
      };
      const outboundQuantity = transfers.outbound;
      if (outboundQuantity > forecast.usableStock) {
        throw new ProcurementAnalysisInputError(
          `Redistribution recommendations exceed usable stock at ${facility.name} for ${medicine.generic_name}.`,
        );
      }
      const expiryQuantityAtRiskWithinTarget = expiringWithinTarget.reduce(
        (total, batch) =>
          total +
          Math.max(
            0,
            (batch.estimatedRemainingQuantity ?? 0) -
              (outboundByBatch.get(batch.batchId) ?? 0),
          ),
        0,
      );
      const availableAfterRedistribution =
        forecast.usableStock +
        transfers.inbound -
        outboundQuantity -
        expiryQuantityAtRiskWithinTarget;
      const residualNeedAfterRedistribution = ceilWholeUnits(
        Math.max(0, targetCoverageQuantity - availableAfterRedistribution),
      );
      if (residualNeedAfterRedistribution <= 0) continue;

      const daysUntilStockout = forecast.daysUntilStockout;
      const priority: ProcurementPriority =
        daysUntilStockout !== null &&
        daysUntilStockout <= config.urgentStockoutDays
          ? "Urgent"
          : daysUntilStockout !== null &&
              daysUntilStockout <= config.highPriorityStockoutDays
            ? "High"
            : "Medium";
      const supplierOptions = activeSuppliersByPair.get(key) ?? [];
      const inactiveSupplierCount =
        inactiveSupplierCountByPair.get(key) ?? 0;
      const inboundDetails = transfers.details.filter(
        ({ direction }) => direction === "inbound",
      );
      const outboundDetails = transfers.details.filter(
        ({ direction }) => direction === "outbound",
      );
      const redistributionExplanation =
        inboundDetails.length || outboundDetails.length
          ? `Redistribution was considered: ${transfers.inbound} ${medicine.unit_of_measure} suggested inbound and ${outboundQuantity} ${medicine.unit_of_measure} suggested outbound. These proposals leave a residual ${residualNeedAfterRedistribution} ${medicine.unit_of_measure} gap to the configured target.`
          : `Redistribution was considered, but no eligible inbound or outbound suggestion applies to this facility–medicine pair; the ${residualNeedAfterRedistribution} ${medicine.unit_of_measure} target gap remains.`;
      const supplierExplanation = supplierOptions.length
        ? `${supplierOptions.length} active supplier relationship${supplierOptions.length === 1 ? "" : "s"} linked to this facility and medicine. Supplier stock availability is not tracked.`
        : inactiveSupplierCount
          ? `No active supplier is linked to this facility and medicine; ${inactiveSupplierCount} inactive relationship${inactiveSupplierCount === 1 ? " is" : "s are"} excluded.`
          : "Supplier matching is unavailable: no supplier relationship is linked to this facility and medicine in the records visible to this account.";

      recommendations.push({
        id: key,
        facilityId: facility.id,
        facilityName: facility.name,
        medicineId: medicine.id,
        medicineName: medicine.generic_name,
        unitOfMeasure: medicine.unit_of_measure,
        priority,
        usableStock: forecast.usableStock,
        targetCoverageQuantity,
        projectedShortageQuantity,
        expiryQuantityAtRiskWithinTarget,
        redistributionInboundQuantity: transfers.inbound,
        redistributionOutboundQuantity: outboundQuantity,
        residualNeedAfterRedistribution,
        suggestedQuantity: residualNeedAfterRedistribution,
        redistributionConsidered: transfers.details,
        supplierOptions,
        inactiveSupplierCount,
        supplierMatchingStatus: supplierOptions.length
          ? "matched"
          : "no_active_match",
        redistributionExplanation,
        explanation:
          `${facility.name} has ${forecast.usableStock} usable, unexpired ${medicine.unit_of_measure} of ${medicine.generic_name} against a ${targetCoverageQuantity} ${medicine.unit_of_measure} ${config.coverageTargetDays}-day prototype coverage target. ` +
          `${expiryQuantityAtRiskWithinTarget} ${medicine.unit_of_measure} is projected to remain unused at expiry within the coverage period. ${projectedShortageQuantity} ${medicine.unit_of_measure} is the target gap before redistribution; after the verified redistribution suggestions, ${residualNeedAfterRedistribution} ${medicine.unit_of_measure} remains to procure. ` +
          `${supplierExplanation} This is a simulated planning heuristic, not a purchase order or established procurement policy.`,
      });
    }
  }

  recommendations.sort(
    (left, right) =>
      priorityRank[left.priority] - priorityRank[right.priority] ||
      (left.medicineName.localeCompare(right.medicineName) ||
        left.facilityName.localeCompare(right.facilityName)),
  );

  return {
    status: "verified",
    evaluationDate: input.evaluationDate,
    withheldReason: null,
    withheldCombinationCount: withheldCombinations.length,
    recommendations,
    suggestedQuantitiesByMedicine: buildSummary(recommendations),
  };
}
