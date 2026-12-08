import type { SyntheticSeedData } from "../synthetic-data";
import {
  calculateManifestHash,
  type SyntheticFixtureManifest,
} from "./manifest-v1";
import { canonicalSerialize, sha256RecordSet } from "./canonical";
import { normalizeTimestampToUtc } from "../seed-verification";

type FacilityRecord = SyntheticSeedData["facilities"][number];
type MedicineRecord = SyntheticSeedData["medicines"][number];
type InventoryRecord = SyntheticSeedData["inventoryBatches"][number];
type ConsumptionRecord = SyntheticSeedData["consumptionRecords"][number];

export interface PersistedSyntheticFixture {
  facilities: readonly FacilityRecord[];
  medicines: readonly MedicineRecord[];
  inventoryBatches: readonly InventoryRecord[];
  consumptionRecords: readonly ConsumptionRecord[];
}

export type FixtureVerificationFailureCode =
  | "unsupported_schema_version"
  | "unsupported_fixture_version"
  | "invalid_manifest"
  | "manifest_hash_mismatch"
  | "manifest_identity_mismatch"
  | "invalid_expected_fixture"
  | "missing_record"
  | "unexpected_record"
  | "duplicate_record_id"
  | "duplicate_consumption_day"
  | "records_per_day_mismatch"
  | "missing_consumption_date"
  | "unexpected_consumption_date"
  | "modified_record"
  | "invalid_record_date"
  | "invalid_canonical_data"
  | "hash_mismatch";

export interface FixtureVerificationFailure {
  code: FixtureVerificationFailureCode;
  dataset: "manifest" | "facilities" | "medicines" | "consumption" | "inventory";
  key?: string;
  message: string;
}

export interface FixtureVerificationResult {
  status: "verified" | "failed";
  fixtureId: string;
  fixtureVersion: string;
  expectedCounts: {
    facilities: number;
    medicines: number;
    combinations: number;
    consumptionRecords: number;
    inventoryBatches: number;
  };
  actualCounts: {
    facilities: number;
    medicines: number;
    combinations: number;
    consumptionRecords: number;
    inventoryBatches: number;
  };
  actualHashes: {
    facilitiesSha256: string | null;
    medicinesSha256: string | null;
    consumptionSha256: string | null;
    inventorySha256: string | null;
  };
  failures: readonly FixtureVerificationFailure[];
}

type RecordWithId = { id: string };

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function isValidDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;

  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function projectFacility(record: FacilityRecord) {
  return {
    id: record.id,
    facility_code: record.facility_code,
    name: record.name,
    facility_type: record.facility_type,
    address: record.address,
    city: record.city,
    region: record.region,
    country_code: record.country_code,
    timezone: record.timezone,
    is_active: record.is_active,
  };
}

function projectMedicine(record: MedicineRecord) {
  return {
    id: record.id,
    generic_name: record.generic_name,
    brand_name: record.brand_name,
    strength: record.strength,
    dosage_form: record.dosage_form,
    unit_of_measure: record.unit_of_measure,
    atc_code: record.atc_code,
  };
}

function projectInventory(record: InventoryRecord) {
  return {
    id: record.id,
    facility_id: record.facility_id,
    medicine_id: record.medicine_id,
    batch_number: record.batch_number,
    manufactured_on: record.manufactured_on,
    expires_on: record.expires_on,
    quantity_on_hand: record.quantity_on_hand,
    unit_cost: record.unit_cost,
    received_at: normalizeTimestampToUtc(record.received_at),
  };
}

function projectConsumption(record: ConsumptionRecord) {
  return {
    id: record.id,
    facility_id: record.facility_id,
    medicine_id: record.medicine_id,
    recorded_on: record.recorded_on,
    quantity: record.quantity,
    source: record.source,
    source_reference: record.source_reference,
  };
}

function addFailure(
  failures: FixtureVerificationFailure[],
  code: FixtureVerificationFailureCode,
  dataset: FixtureVerificationFailure["dataset"],
  message: string,
  key?: string,
): void {
  failures.push({ code, dataset, message, ...(key ? { key } : {}) });
}

function compareRows<T extends RecordWithId>(
  dataset: "facilities" | "medicines" | "consumption" | "inventory",
  expected: readonly T[],
  actual: readonly T[],
  project: (record: T) => unknown,
  failures: FixtureVerificationFailure[],
): void {
  const expectedById = new Map(expected.map((record) => [record.id, record]));
  const actualById = new Map<string, T>();
  const seenIds = new Set<string>();

  for (const record of actual) {
    if (seenIds.has(record.id)) {
      addFailure(
        failures,
        "duplicate_record_id",
        dataset,
        `Persisted ${dataset} contains duplicate record ID ${record.id}.`,
        record.id,
      );
    }
    seenIds.add(record.id);
    if (!actualById.has(record.id)) actualById.set(record.id, record);
  }

  for (const expectedRecord of expected) {
    const actualRecord = actualById.get(expectedRecord.id);
    if (!actualRecord) {
      addFailure(
        failures,
        "missing_record",
        dataset,
        `Expected ${dataset} record ${expectedRecord.id} is missing.`,
        expectedRecord.id,
      );
      continue;
    }
    let recordsMatch = false;
    try {
      recordsMatch =
        canonicalSerialize(project(actualRecord)) ===
        canonicalSerialize(project(expectedRecord));
    } catch (error) {
      addFailure(
        failures,
        "invalid_canonical_data",
        dataset,
        error instanceof Error ? error.message : `Persisted ${dataset} is invalid.`,
        expectedRecord.id,
      );
    }
    if (!recordsMatch) {
      addFailure(
        failures,
        "modified_record",
        dataset,
        `Persisted ${dataset} record ${expectedRecord.id} differs from the fixture.`,
        expectedRecord.id,
      );
    }
  }

  for (const actualRecord of actual) {
    if (!expectedById.has(actualRecord.id)) {
      addFailure(
        failures,
        "unexpected_record",
        dataset,
        `Persisted ${dataset} contains unexpected record ${actualRecord.id}.`,
        actualRecord.id,
      );
    }
  }
}

function expectedHashes(data: SyntheticSeedData) {
  return {
    facilitiesSha256: sha256RecordSet(
      data.facilities.map(projectFacility),
      (record) => record.id,
    ),
    medicinesSha256: sha256RecordSet(
      data.medicines.map(projectMedicine),
      (record) => record.id,
    ),
    consumptionSha256: sha256RecordSet(
      data.consumptionRecords.map(projectConsumption),
      (record) => record.id,
    ),
    inventorySha256: sha256RecordSet(
      data.inventoryBatches.map(projectInventory),
      (record) => record.id,
    ),
  };
}

function actualHashes(data: PersistedSyntheticFixture) {
  return {
    facilitiesSha256: sha256RecordSet(
      data.facilities.map(projectFacility),
      (record) => record.id,
    ),
    medicinesSha256: sha256RecordSet(
      data.medicines.map(projectMedicine),
      (record) => record.id,
    ),
    consumptionSha256: sha256RecordSet(
      data.consumptionRecords.map(projectConsumption),
      (record) => record.id,
    ),
    inventorySha256: sha256RecordSet(
      data.inventoryBatches.map(projectInventory),
      (record) => record.id,
    ),
  };
}

function checkManifest(
  manifest: SyntheticFixtureManifest,
  expected: SyntheticSeedData,
  failures: FixtureVerificationFailure[],
): void {
  if (manifest.schemaVersion !== 1) {
    addFailure(
      failures,
      "unsupported_schema_version",
      "manifest",
      `Unsupported fixture manifest schema version: ${manifest.schemaVersion}.`,
    );
  }
  if (manifest.fixtureId !== "aushadhisetu-demo-2026-12" || manifest.fixtureVersion !== "1.0.0") {
    addFailure(
      failures,
      "unsupported_fixture_version",
      "manifest",
      `Unsupported synthetic fixture ${manifest.fixtureId}@${manifest.fixtureVersion}.`,
    );
  }

  const dates = [
    manifest.evaluationDate,
    manifest.consumptionCoverage.startDate,
    manifest.consumptionCoverage.endDate,
    manifest.forecastHistoryWindow.startDate,
    manifest.forecastHistoryWindow.endDate,
    manifest.inventorySnapshotDate,
  ];
  if (dates.some((date) => !isValidDate(date))) {
    addFailure(
      failures,
      "invalid_manifest",
      "manifest",
      "Manifest contains an invalid ISO calendar date.",
    );
    return;
  }

  const expectedStart = addDays(manifest.evaluationDate, -89);
  const expectedHistoryStart = addDays(manifest.evaluationDate, -27);
  if (
    manifest.classification !== "synthetic_demo" ||
    manifest.generatorVersion !== "1" ||
    manifest.canonicalizationVersion !== "canonical-json-v1" ||
    manifest.evaluationDate !== "2026-12-05" ||
    manifest.consumptionCoverage.startDate !== "2026-09-07" ||
    manifest.consumptionCoverage.endDate !== "2026-12-05" ||
    manifest.forecastHistoryWindow.startDate !== "2026-11-08" ||
    manifest.forecastHistoryWindow.endDate !== "2026-12-05" ||
    manifest.inventorySnapshotDate !== "2026-12-05" ||
    manifest.consumptionCoverage.startDate !== expectedStart ||
    manifest.consumptionCoverage.endDate !== manifest.evaluationDate ||
    manifest.forecastHistoryWindow.startDate !== expectedHistoryStart ||
    manifest.forecastHistoryWindow.endDate !== manifest.evaluationDate ||
    manifest.inventorySnapshotDate !== manifest.evaluationDate ||
    manifest.expected.facilityCount !== 8 ||
    manifest.expected.medicineCount !== 20 ||
    manifest.expected.facilityMedicineCombinations !== 160 ||
    manifest.expected.recordsPerDay !== 160 ||
    manifest.expected.consumptionRecords !== 14400 ||
    manifest.expected.inventoryBatches !== 163
  ) {
    addFailure(
      failures,
      "invalid_manifest",
      "manifest",
      "Manifest fields do not match the supported v1 fixture definition.",
    );
  }

  const expectedFacilityIdentities = expected.facilities
    .map(({ id, facility_code }) => ({ id, facilityCode: facility_code }))
    .sort((left, right) => compareStrings(left.id, right.id));
  const expectedMedicineIdentities = expected.medicines
    .map(({ id, generic_name, unit_of_measure }) => ({
      id,
      genericName: generic_name,
      unitOfMeasure: unit_of_measure,
    }))
    .sort((left, right) => compareStrings(left.id, right.id));
  const expectedCombinations = expected.facilities
    .flatMap((facility) =>
      expected.medicines.map((medicine) => ({
        facilityId: facility.id,
        medicineId: medicine.id,
      })),
    )
    .sort(
      (left, right) =>
        compareStrings(left.facilityId, right.facilityId) ||
        compareStrings(left.medicineId, right.medicineId),
    );

  if (
    canonicalSerialize(manifest.identities.facilities) !==
      canonicalSerialize(expectedFacilityIdentities) ||
    canonicalSerialize(manifest.identities.medicines) !==
      canonicalSerialize(expectedMedicineIdentities) ||
    canonicalSerialize(manifest.identities.facilityMedicineCombinations) !==
      canonicalSerialize(expectedCombinations)
  ) {
    addFailure(
      failures,
      "manifest_identity_mismatch",
      "manifest",
      "Manifest entity identities or facility–medicine combinations differ from the expected fixture.",
    );
  }

  try {
    const calculatedManifestHash = calculateManifestHash(manifest);
    if (calculatedManifestHash !== manifest.integrity.manifestSha256) {
      addFailure(
        failures,
        "manifest_hash_mismatch",
        "manifest",
        "Manifest hash does not match its immutable content.",
      );
    }
  } catch (error) {
    addFailure(
      failures,
      "invalid_canonical_data",
      "manifest",
      error instanceof Error ? error.message : "Manifest cannot be canonically serialized.",
    );
  }
}

function checkConsumptionCoverage(
  expected: SyntheticSeedData["consumptionRecords"],
  actual: PersistedSyntheticFixture["consumptionRecords"],
  manifest: SyntheticFixtureManifest,
  failures: FixtureVerificationFailure[],
): void {
  if (!isValidDate(manifest.consumptionCoverage.startDate)) return;
  const expectedDates = new Set<string>();
  for (let offset = 0; offset < 90; offset += 1) {
    expectedDates.add(addDays(manifest.consumptionCoverage.startDate, offset));
  }
  const actualDates = new Set<string>();
  const pairDayCounts = new Map<string, number>();
  const recordsPerDate = new Map<string, number>();

  for (const record of actual) {
    if (!isValidDate(record.recorded_on)) {
      addFailure(
        failures,
        "invalid_record_date",
        "consumption",
        `Consumption record ${record.id} has an invalid date.`,
        record.id,
      );
      continue;
    }
    actualDates.add(record.recorded_on);
    recordsPerDate.set(
      record.recorded_on,
      (recordsPerDate.get(record.recorded_on) ?? 0) + 1,
    );
    const pairDay = `${record.facility_id}:${record.medicine_id}:${record.recorded_on}`;
    pairDayCounts.set(pairDay, (pairDayCounts.get(pairDay) ?? 0) + 1);
  }

  const expectedPairDays = new Set(
    expected.map(
      (record) => `${record.facility_id}:${record.medicine_id}:${record.recorded_on}`,
    ),
  );
  for (const [pairDay, count] of pairDayCounts) {
    if (count > 1) {
      addFailure(
        failures,
        "duplicate_consumption_day",
        "consumption",
        `Persisted fixture has ${count} records for facility–medicine–day ${pairDay}.`,
        pairDay,
      );
    }
    if (!expectedPairDays.has(pairDay)) {
      addFailure(
        failures,
        "unexpected_consumption_date",
        "consumption",
        `Persisted consumption contains an unexpected facility–medicine–day ${pairDay}.`,
        pairDay,
      );
    }
  }

  for (const date of expectedDates) {
    if (!actualDates.has(date)) {
      addFailure(
        failures,
        "missing_consumption_date",
        "consumption",
        `Persisted fixture has no consumption records for ${date}.`,
        date,
      );
    }
    const recordsForDate = recordsPerDate.get(date) ?? 0;
    if (recordsForDate !== manifest.expected.recordsPerDay) {
      addFailure(
        failures,
        "records_per_day_mismatch",
        "consumption",
        `Persisted fixture has ${recordsForDate} records on ${date}; expected ${manifest.expected.recordsPerDay}.`,
        date,
      );
    }
  }
  for (const date of actualDates) {
    if (!expectedDates.has(date)) {
      addFailure(
        failures,
        "unexpected_consumption_date",
        "consumption",
        `Persisted fixture contains records outside coverage on ${date}.`,
        date,
      );
    }
  }
}

function validInventoryDates(
  records: readonly InventoryRecord[],
  failures: FixtureVerificationFailure[],
): void {
  for (const record of records) {
    if (
      !isValidDate(record.expires_on) ||
      (record.manufactured_on !== null && !isValidDate(record.manufactured_on)) ||
      normalizeTimestampToUtc(record.received_at) === null
    ) {
      addFailure(
        failures,
        "invalid_record_date",
        "inventory",
        `Inventory batch ${record.id} has an invalid date.`,
        record.id,
      );
    }
  }
}

function compareStrings(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

export function verifySyntheticFixture(
  manifest: SyntheticFixtureManifest,
  expected: SyntheticSeedData,
  actual: PersistedSyntheticFixture,
): FixtureVerificationResult {
  const failures: FixtureVerificationFailure[] = [];
  checkManifest(manifest, expected, failures);

  if (
    expected.facilities.length !== manifest.expected.facilityCount ||
    expected.medicines.length !== manifest.expected.medicineCount ||
    expected.consumptionRecords.length !== manifest.expected.consumptionRecords ||
    expected.inventoryBatches.length !== manifest.expected.inventoryBatches
  ) {
    addFailure(
      failures,
      "invalid_expected_fixture",
      "manifest",
      "Generated fixture counts differ from the manifest.",
    );
  }

  compareRows("facilities", expected.facilities, actual.facilities, projectFacility, failures);
  compareRows("medicines", expected.medicines, actual.medicines, projectMedicine, failures);
  compareRows(
    "consumption",
    expected.consumptionRecords,
    actual.consumptionRecords,
    projectConsumption,
    failures,
  );
  compareRows(
    "inventory",
    expected.inventoryBatches,
    actual.inventoryBatches,
    projectInventory,
    failures,
  );
  checkConsumptionCoverage(
    expected.consumptionRecords,
    actual.consumptionRecords,
    manifest,
    failures,
  );
  validInventoryDates(actual.inventoryBatches, failures);

  let calculatedExpectedHashes: ReturnType<typeof expectedHashes> | null = null;
  let calculatedActualHashes: ReturnType<typeof actualHashes> | null = null;
  try {
    calculatedExpectedHashes = expectedHashes(expected);
    calculatedActualHashes = actualHashes(actual);
    for (const key of Object.keys(calculatedExpectedHashes) as Array<
      keyof typeof calculatedExpectedHashes
    >) {
      if (calculatedExpectedHashes[key] !== manifest.integrity[key]) {
        addFailure(
          failures,
          "hash_mismatch",
          "manifest",
          `Generated ${key} does not match the manifest.`,
          key,
        );
      }
      if (calculatedActualHashes[key] !== manifest.integrity[key]) {
        addFailure(
          failures,
          "hash_mismatch",
          key === "facilitiesSha256"
            ? "facilities"
            : key === "medicinesSha256"
              ? "medicines"
              : key === "consumptionSha256"
                ? "consumption"
                : "inventory",
          `Persisted ${key} does not match the manifest.`,
          key,
        );
      }
    }
  } catch (error) {
    addFailure(
      failures,
      "invalid_canonical_data",
      "manifest",
      error instanceof Error ? error.message : "Fixture data cannot be canonically serialized.",
    );
  }

  return {
    status: failures.length === 0 ? "verified" : "failed",
    fixtureId: manifest.fixtureId,
    fixtureVersion: manifest.fixtureVersion,
    expectedCounts: {
      facilities: manifest.expected.facilityCount,
      medicines: manifest.expected.medicineCount,
      combinations: manifest.expected.facilityMedicineCombinations,
      consumptionRecords: manifest.expected.consumptionRecords,
      inventoryBatches: manifest.expected.inventoryBatches,
    },
    actualCounts: {
      facilities: actual.facilities.length,
      medicines: actual.medicines.length,
      combinations: new Set(
        actual.consumptionRecords.map(
          (record) => `${record.facility_id}:${record.medicine_id}`,
        ),
      ).size,
      consumptionRecords: actual.consumptionRecords.length,
      inventoryBatches: actual.inventoryBatches.length,
    },
    actualHashes: calculatedActualHashes ?? {
      facilitiesSha256: null,
      medicinesSha256: null,
      consumptionSha256: null,
      inventorySha256: null,
    },
    failures,
  };
}
