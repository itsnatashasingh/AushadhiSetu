import "server-only";

import {
  fetchConsumptionHistory,
  fetchInventoryBatches,
  listFacilities,
  listMedicines,
} from "../database/queries";
import type {
  ConsumptionRecord,
  Facility,
  InventoryBatch,
  Medicine,
} from "../database/schemas";
import { createSupabaseServerClient } from "../supabase/server";
import {
  calculateStockoutForecast,
  type FreshnessEvidence,
  type HistoryCompleteness,
  type StockoutForecast,
} from "./stockout";
import {
  verifyPersistedSyntheticFixture,
  type PersistedFixtureVerificationReport,
} from "../synthetic-fixtures/verify-persisted";
import { SYNTHETIC_FIXTURE_V1 } from "../synthetic-fixtures/manifest-v1";

const DAY_IN_MILLISECONDS = 86_400_000;

const unavailableDataReasons = [
  "Consumption records have no metadata proving that every daily observation is complete.",
  "The schema has no verified physical inventory count timestamp; received_at records batch receipt, not a physical count.",
] as const;

export type ForecastDataBlocker =
  | "history_completeness_unverified"
  | "inventory_freshness_unknown";

export type ForecastMode = "real_world" | "synthetic_demo";
export type ForecastLabel =
  | "REAL-WORLD FORECAST"
  | "SIMULATED DEMO FORECAST";
export type ForecastDashboardLabel =
  | "REAL-WORLD FORECASTS"
  | "SIMULATED DEMO FORECASTS";

export type ForecastInventoryContext = {
  batches: Pick<
    InventoryBatch,
    "id" | "batch_number" | "expires_on" | "quantity_on_hand" | "received_at"
  >[];
  reportedQuantityOnHandTotal: number;
};

export type ForecastConsumptionContext = {
  windowStartDate: string;
  windowEndDate: string;
  records: Pick<
    ConsumptionRecord,
    "id" | "recorded_on" | "quantity" | "source"
  >[];
  recordedQuantityTotal: number;
};

export type AuthenticatedFacilityMedicineForecast = {
  mode: ForecastMode;
  label: ForecastLabel;
  facility: Pick<Facility, "id" | "facility_code" | "name">;
  medicine: Pick<
    Medicine,
    | "id"
    | "generic_name"
    | "brand_name"
    | "strength"
    | "dosage_form"
    | "unit_of_measure"
  >;
  forecast: StockoutForecast;
  inventoryContext: ForecastInventoryContext;
  consumptionContext: ForecastConsumptionContext;
  dataAvailability: {
    historyCompleteness: "unverified" | "verified_fixture_window";
    inventoryFreshness: "unknown" | "verified_synthetic_snapshot";
    blockers: readonly ForecastDataBlocker[];
    reasons: readonly string[];
  };
};

export type AuthenticatedStockoutForecastDashboard = {
  mode: ForecastMode;
  label: ForecastDashboardLabel;
  evaluationDate: string;
  fixtureVerification: PersistedFixtureVerificationReport | null;
  facilities: Pick<Facility, "id" | "facility_code" | "name">[];
  medicines: Pick<
    Medicine,
    "id" | "generic_name" | "brand_name" | "strength" | "dosage_form" | "unit_of_measure"
  >[];
  results: AuthenticatedFacilityMedicineForecast[];
};

export class ForecastAuthenticationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ForecastAuthenticationError";
  }
}

export class ForecastServiceInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ForecastServiceInputError";
  }
}

function getHistoryStartDate(asOfDate: string): string {
  const timestamp = Date.parse(`${asOfDate}T00:00:00.000Z`);
  if (
    !Number.isFinite(timestamp) ||
    new Date(timestamp).toISOString().slice(0, 10) !== asOfDate
  ) {
    throw new ForecastServiceInputError(
      "asOfDate must be a valid ISO calendar date.",
    );
  }

  return new Date(timestamp - 27 * DAY_IN_MILLISECONDS)
    .toISOString()
    .slice(0, 10);
}

function groupByMedicine<T extends { medicine_id: string }>(
  rows: readonly T[],
): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    const medicineRows = grouped.get(row.medicine_id);
    if (medicineRows) {
      medicineRows.push(row);
    } else {
      grouped.set(row.medicine_id, [row]);
    }
  }
  return grouped;
}

type PairForecastInput = {
  mode: ForecastMode;
  facility: Facility;
  medicine: Medicine;
  asOfDate: string;
  fromDate: string;
  batches: InventoryBatch[];
  consumptionRecords: ConsumptionRecord[];
  freshnessEvidence: FreshnessEvidence;
  historyCompleteness: HistoryCompleteness;
};

function makePairForecastResult({
  mode,
  facility,
  medicine,
  asOfDate,
  fromDate,
  batches,
  consumptionRecords,
  freshnessEvidence,
  historyCompleteness,
}: PairForecastInput): AuthenticatedFacilityMedicineForecast {
  const isSynthetic = mode === "synthetic_demo";
  const calculatedForecast = calculateStockoutForecast({
    facilityId: facility.id,
    medicineId: medicine.id,
    medicineName: medicine.generic_name,
    unitOfMeasure: medicine.unit_of_measure,
    asOfDate,
    freshnessEvidence,
    historyCompleteness,
    inventoryBatches: batches,
    consumptionRecords,
  });
  const forecast: StockoutForecast = isSynthetic
    ? {
        ...calculatedForecast,
        explanation: `Verified synthetic fixture ${SYNTHETIC_FIXTURE_V1.fixtureId}@${SYNTHETIC_FIXTURE_V1.fixtureVersion}, evaluated ${asOfDate}; this is a simulated demo, not a current real-world prediction. ${calculatedForecast.explanation}`,
        limitations: [
          ...calculatedForecast.limitations,
          "The December 5, 2026 inventory snapshot is a synthetic simulation reference, not a physical stock-count timestamp.",
          "This synthetic dataset is not clinically validated and must not be used for operational decisions.",
        ],
      }
    : calculatedForecast;

  return {
    mode,
    label: isSynthetic ? "SIMULATED DEMO FORECAST" : "REAL-WORLD FORECAST",
    facility: {
      id: facility.id,
      facility_code: facility.facility_code,
      name: facility.name,
    },
    medicine: {
      id: medicine.id,
      generic_name: medicine.generic_name,
      brand_name: medicine.brand_name,
      strength: medicine.strength,
      dosage_form: medicine.dosage_form,
      unit_of_measure: medicine.unit_of_measure,
    },
    forecast,
    inventoryContext: {
      batches: batches.map(
        ({ id, batch_number, expires_on, quantity_on_hand, received_at }) => ({
          id,
          batch_number,
          expires_on,
          quantity_on_hand,
          received_at,
        }),
      ),
      reportedQuantityOnHandTotal: batches.reduce(
        (total, batch) => total + batch.quantity_on_hand,
        0,
      ),
    },
    consumptionContext: {
      windowStartDate: fromDate,
      windowEndDate: asOfDate,
      records: consumptionRecords.map(
        ({ id, recorded_on, quantity, source }) => ({
          id,
          recorded_on,
          quantity,
          source,
        }),
      ),
      recordedQuantityTotal: consumptionRecords.reduce(
        (total, record) => total + record.quantity,
        0,
      ),
    },
    dataAvailability: isSynthetic
      ? {
          historyCompleteness: "verified_fixture_window",
          inventoryFreshness: "verified_synthetic_snapshot",
          blockers: [],
          reasons: [
            "The complete persisted synthetic fixture v1 passed manifest and row-level verification.",
            "The declared synthetic inventory snapshot is December 5, 2026; it is not a physical stock count.",
            "The result is a historical, synthetic demo forecast and is not clinically validated.",
          ],
        }
      : {
          historyCompleteness: "unverified",
          inventoryFreshness: "unknown",
          blockers: [
            "history_completeness_unverified",
            "inventory_freshness_unknown",
          ],
          reasons: unavailableDataReasons,
        },
  };
}

function asSafeVerificationReport(
  report: PersistedFixtureVerificationReport,
): PersistedFixtureVerificationReport {
  const safeReport = { ...report };
  delete safeReport.verifiedFixture;
  return safeReport;
}

async function getSyntheticDemoDashboard(
  asOfDate: string,
  fromDate: string,
): Promise<AuthenticatedStockoutForecastDashboard> {
  if (asOfDate !== SYNTHETIC_FIXTURE_V1.evaluationDate) {
    throw new ForecastServiceInputError(
      `Synthetic demo forecasts are fixed to ${SYNTHETIC_FIXTURE_V1.evaluationDate}.`,
    );
  }

  const verificationReport = await verifyPersistedSyntheticFixture(undefined, {
    includeVerifiedFixture: true,
  });
  const fixture = verificationReport.verifiedFixture;
  if (
    verificationReport.status !== "verified" ||
    !verificationReport.readsComplete ||
    verificationReport.verification?.status !== "verified" ||
    !fixture
  ) {
    return {
      mode: "synthetic_demo",
      label: "SIMULATED DEMO FORECASTS",
      evaluationDate: asOfDate,
      fixtureVerification: asSafeVerificationReport(verificationReport),
      facilities: [],
      medicines: [],
      results: [],
    };
  }

  const batchesByFacilityAndMedicine = new Map<string, InventoryBatch[]>();
  for (const batch of fixture.inventoryBatches) {
    const key = `${batch.facility_id}:${batch.medicine_id}`;
    const batches = batchesByFacilityAndMedicine.get(key);
    if (batches) batches.push(batch);
    else batchesByFacilityAndMedicine.set(key, [batch]);
  }

  const consumptionByFacilityAndMedicine = new Map<string, ConsumptionRecord[]>();
  for (const record of fixture.consumptionRecords) {
    if (
      record.recorded_on < SYNTHETIC_FIXTURE_V1.forecastHistoryWindow.startDate ||
      record.recorded_on > SYNTHETIC_FIXTURE_V1.forecastHistoryWindow.endDate
    ) {
      continue;
    }
    const key = `${record.facility_id}:${record.medicine_id}`;
    const records = consumptionByFacilityAndMedicine.get(key);
    if (records) records.push(record);
    else consumptionByFacilityAndMedicine.set(key, [record]);
  }

  const freshnessEvidence: FreshnessEvidence = {
    kind: "observed",
    observedAt: `${SYNTHETIC_FIXTURE_V1.inventorySnapshotDate}T23:59:59.999Z`,
    evaluatedAt: `${SYNTHETIC_FIXTURE_V1.evaluationDate}T23:59:59.999Z`,
    maxAgeMilliseconds: 0,
  };
  const historyCompleteness: HistoryCompleteness = {
    kind: "confirmed_range",
    startDate: SYNTHETIC_FIXTURE_V1.forecastHistoryWindow.startDate,
    endDate: SYNTHETIC_FIXTURE_V1.forecastHistoryWindow.endDate,
  };
  const results = fixture.facilities.flatMap((facility) =>
    fixture.medicines.map((medicine) => {
      const key = `${facility.id}:${medicine.id}`;
      return makePairForecastResult({
        mode: "synthetic_demo",
        facility,
        medicine,
        asOfDate,
        fromDate,
        batches: batchesByFacilityAndMedicine.get(key) ?? [],
        consumptionRecords: consumptionByFacilityAndMedicine.get(key) ?? [],
        freshnessEvidence,
        historyCompleteness,
      });
    }),
  );

  return {
    mode: "synthetic_demo",
    label: "SIMULATED DEMO FORECASTS",
    evaluationDate: asOfDate,
    fixtureVerification: asSafeVerificationReport(verificationReport),
    facilities: fixture.facilities.map(({ id, facility_code, name }) => ({
      id,
      facility_code,
      name,
    })),
    medicines: fixture.medicines.map(
      ({ id, generic_name, brand_name, strength, dosage_form, unit_of_measure }) => ({
        id,
        generic_name,
        brand_name,
        strength,
        dosage_form,
        unit_of_measure,
      }),
    ),
    results,
  };
}

async function getRealWorldDashboard(
  asOfDate: string,
  fromDate: string,
): Promise<AuthenticatedStockoutForecastDashboard> {
  const supabase = await createSupabaseServerClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();

  if (authError) {
    throw new ForecastAuthenticationError(
      `Could not verify the authenticated Supabase user: ${authError.message}`,
    );
  }
  if (!authData.user) {
    throw new ForecastAuthenticationError(
      "An authenticated Supabase session is required to load forecasts.",
    );
  }

  const [facilities, medicines] = await Promise.all([
    listFacilities(supabase),
    listMedicines(supabase),
  ]);
  const activeFacilities = facilities.filter((facility) => facility.is_active);

  if (activeFacilities.length === 0 || medicines.length === 0) {
    return {
      mode: "real_world",
      label: "REAL-WORLD FORECASTS",
      evaluationDate: asOfDate,
      fixtureVerification: null,
      facilities: activeFacilities.map(({ id, facility_code, name }) => ({
        id,
        facility_code,
        name,
      })),
      medicines: medicines.map(
        ({ id, generic_name, brand_name, strength, dosage_form, unit_of_measure }) => ({
          id,
          generic_name,
          brand_name,
          strength,
          dosage_form,
          unit_of_measure,
        }),
      ),
      results: [],
    };
  }

  const facilityResults = await Promise.all(
    activeFacilities.map(async (facility) => {
      const [batches, consumptionRecords] = await Promise.all([
        fetchInventoryBatches({ facilityId: facility.id }, supabase),
        fetchConsumptionHistory(
          facility.id,
          { fromDate, toDate: asOfDate },
          supabase,
        ),
      ]);
      const batchesByMedicine = groupByMedicine(batches);
      const consumptionByMedicine = groupByMedicine(consumptionRecords);

      return medicines.map((medicine) =>
        makePairForecastResult({
          mode: "real_world",
          facility,
          medicine,
          asOfDate,
          fromDate,
          batches: batchesByMedicine.get(medicine.id) ?? [],
          consumptionRecords: consumptionByMedicine.get(medicine.id) ?? [],
          freshnessEvidence: { kind: "unknown" },
          historyCompleteness: { kind: "unverified" },
        }),
      );
    }),
  );

  return {
    mode: "real_world",
    label: "REAL-WORLD FORECASTS",
    evaluationDate: asOfDate,
    fixtureVerification: null,
    facilities: activeFacilities.map(({ id, facility_code, name }) => ({
      id,
      facility_code,
      name,
    })),
    medicines: medicines.map(
      ({ id, generic_name, brand_name, strength, dosage_form, unit_of_measure }) => ({
        id,
        generic_name,
        brand_name,
        strength,
        dosage_form,
        unit_of_measure,
      }),
    ),
    results: facilityResults.flat(),
  };
}

export async function getAuthenticatedStockoutForecastDashboard(
  asOfDate: string,
  mode: ForecastMode = "real_world",
): Promise<AuthenticatedStockoutForecastDashboard> {
  const fromDate = getHistoryStartDate(asOfDate);
  return mode === "synthetic_demo"
    ? getSyntheticDemoDashboard(asOfDate, fromDate)
    : getRealWorldDashboard(asOfDate, fromDate);
}

export async function getAuthenticatedStockoutForecasts(
  asOfDate: string,
  mode: ForecastMode = "real_world",
): Promise<AuthenticatedFacilityMedicineForecast[]> {
  const dashboard =
    await getAuthenticatedStockoutForecastDashboard(asOfDate, mode);
  return dashboard.results;
}
