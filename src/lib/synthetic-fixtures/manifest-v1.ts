import { sha256Canonical } from "./canonical";

export interface SyntheticFixtureManifest {
  schemaVersion: number;
  fixtureId: string;
  fixtureVersion: string;
  classification: string;
  generatorVersion: string;
  canonicalizationVersion: string;
  evaluationDate: string;
  consumptionCoverage: {
    startDate: string;
    endDate: string;
  };
  forecastHistoryWindow: {
    startDate: string;
    endDate: string;
  };
  expected: {
    facilityCount: number;
    medicineCount: number;
    facilityMedicineCombinations: number;
    recordsPerDay: number;
    consumptionRecords: number;
    inventoryBatches: number;
  };
  inventorySnapshotDate: string;
  identities: {
    facilities: readonly {
      id: string;
      facilityCode: string;
    }[];
    medicines: readonly {
      id: string;
      genericName: string;
      unitOfMeasure: string;
    }[];
    facilityMedicineCombinations: readonly {
      facilityId: string;
      medicineId: string;
    }[];
  };
  integrity: {
    facilitiesSha256: string;
    medicinesSha256: string;
    consumptionSha256: string;
    inventorySha256: string;
    manifestSha256: string;
  };
}

type ManifestWithoutHash = Omit<SyntheticFixtureManifest, "integrity"> & {
  integrity: Omit<SyntheticFixtureManifest["integrity"], "manifestSha256">;
};

const facilityCodes = [
  "SYN-FAC-A",
  "SYN-FAC-B",
  "SYN-FAC-C",
  "SYN-FAC-D",
  "SYN-FAC-E",
  "SYN-FAC-F",
  "SYN-FAC-G",
  "SYN-FAC-H",
] as const;

const medicineIdentities = [
  ["paracetamol", "tablet"],
  ["amoxicillin", "capsule"],
  ["azithromycin", "tablet"],
  ["metformin", "tablet"],
  ["amlodipine", "tablet"],
  ["oral rehydration salts", "sachet"],
  ["cetirizine", "tablet"],
  ["ibuprofen", "tablet"],
  ["omeprazole", "capsule"],
  ["salbutamol", "inhaler"],
  ["ciprofloxacin", "tablet"],
  ["losartan", "tablet"],
  ["atorvastatin", "tablet"],
  ["cefixime", "tablet"],
  ["iron and folic acid", "tablet"],
  ["zinc sulfate", "tablet"],
  ["doxycycline", "capsule"],
  ["human insulin, regular", "vial"],
  ["pantoprazole", "tablet"],
  ["diclofenac", "tablet"],
] as const;

function stableUuid(namespace: string, index: number): string {
  return `${namespace}-0000-4000-8000-${index.toString(16).padStart(12, "0")}`;
}

const facilities = facilityCodes.map((facilityCode, index) => ({
  id: stableUuid("00000001", index + 1),
  facilityCode,
}));

const medicines = medicineIdentities.map(([genericName, unitOfMeasure], index) => ({
  id: stableUuid("00000002", index + 1),
  genericName,
  unitOfMeasure,
}));

const facilityMedicineCombinations = facilities
  .flatMap((facility) =>
    medicines.map((medicine) => ({
      facilityId: facility.id,
      medicineId: medicine.id,
    })),
  )
  .sort(
    (left, right) =>
      (left.facilityId < right.facilityId ? -1 : left.facilityId > right.facilityId ? 1 : 0) ||
      (left.medicineId < right.medicineId ? -1 : left.medicineId > right.medicineId ? 1 : 0),
  );

const manifestWithoutHash: ManifestWithoutHash = {
  schemaVersion: 1,
  fixtureId: "aushadhisetu-demo-2026-12",
  fixtureVersion: "1.0.0",
  classification: "synthetic_demo",
  generatorVersion: "1",
  canonicalizationVersion: "canonical-json-v1",
  evaluationDate: "2026-12-05",
  consumptionCoverage: {
    startDate: "2026-09-07",
    endDate: "2026-12-05",
  },
  forecastHistoryWindow: {
    startDate: "2026-11-08",
    endDate: "2026-12-05",
  },
  expected: {
    facilityCount: 8,
    medicineCount: 20,
    facilityMedicineCombinations: 160,
    recordsPerDay: 160,
    consumptionRecords: 14400,
    inventoryBatches: 163,
  },
  inventorySnapshotDate: "2026-12-05",
  identities: {
    facilities,
    medicines,
    facilityMedicineCombinations,
  },
  integrity: {
    facilitiesSha256: "213c2060450f8a54071887c471e77addf039bd67a93a4841d2739411c5a56c40",
    medicinesSha256: "b3032357f4e2103b562443525dccb9be7f3005fea3b6f5f35c8384f93a35ccb7",
    consumptionSha256: "bbd8b1952010936ed083e8ee9f67607d5e9e4ac4f090977fe51b75de4deb847e",
    inventorySha256: "26ca5e5a1318f231f50b7910b6c8c309bfa3f6c1a5529162779f32b333eb5ed7",
  },
};

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const nested of Object.values(value)) {
      deepFreeze(nested);
    }
  }
  return value;
}

export function calculateManifestHash(
  manifest: SyntheticFixtureManifest | ManifestWithoutHash,
): string {
  const { integrity, ...content } = manifest;
  // The manifest hash covers the immutable definition and data hashes, not itself.
  const integrityWithoutManifestHash = Object.fromEntries(
    Object.entries(integrity).filter(([key]) => key !== "manifestSha256"),
  );
  return sha256Canonical({
    ...content,
    integrity: integrityWithoutManifestHash,
  });
}

export const SYNTHETIC_FIXTURE_V1: Readonly<SyntheticFixtureManifest> = deepFreeze({
  ...manifestWithoutHash,
  integrity: {
    ...manifestWithoutHash.integrity,
    manifestSha256: calculateManifestHash(manifestWithoutHash),
  },
});
