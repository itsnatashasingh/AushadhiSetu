import { beforeEach, describe, expect, it } from "vitest";
import { canonicalSerialize, sha256Canonical, sha256RecordSet } from "./canonical";
import {
  calculateManifestHash,
  SYNTHETIC_FIXTURE_V1,
  type SyntheticFixtureManifest,
} from "./manifest-v1";
import { createSyntheticSeedData, type SyntheticSeedData } from "../synthetic-data";
import {
  verifySyntheticFixture,
  type PersistedSyntheticFixture,
} from "./verify";

describe("synthetic fixture verification", () => {
  let expected: SyntheticSeedData;
  let actual: PersistedSyntheticFixture;

  beforeEach(() => {
    expected = createSyntheticSeedData();
    actual = {
      facilities: expected.facilities,
      medicines: expected.medicines,
      inventoryBatches: expected.inventoryBatches,
      consumptionRecords: expected.consumptionRecords,
    };
  });

  function mutableManifest(): SyntheticFixtureManifest {
    return {
      ...SYNTHETIC_FIXTURE_V1,
      consumptionCoverage: { ...SYNTHETIC_FIXTURE_V1.consumptionCoverage },
      forecastHistoryWindow: { ...SYNTHETIC_FIXTURE_V1.forecastHistoryWindow },
      expected: { ...SYNTHETIC_FIXTURE_V1.expected },
      identities: {
        facilities: SYNTHETIC_FIXTURE_V1.identities.facilities.map((row) => ({ ...row })),
        medicines: SYNTHETIC_FIXTURE_V1.identities.medicines.map((row) => ({ ...row })),
        facilityMedicineCombinations:
          SYNTHETIC_FIXTURE_V1.identities.facilityMedicineCombinations.map((row) => ({
            ...row,
          })),
      },
      integrity: { ...SYNTHETIC_FIXTURE_V1.integrity },
    };
  }

  function expectFailure(result: ReturnType<typeof verifySyntheticFixture>, code: string) {
    expect(result.status).toBe("failed");
    expect(result.failures).toContainEqual(
      expect.objectContaining({ code }),
    );
  }

  it("verifies the complete generated fixture and returns structured counts", () => {
    const result = verifySyntheticFixture(SYNTHETIC_FIXTURE_V1, expected, actual);

    expect(result.status).toBe("verified");
    expect(result.failures).toEqual([]);
    expect(result.actualCounts).toEqual({
      facilities: 8,
      medicines: 20,
      combinations: 160,
      consumptionRecords: 14400,
      inventoryBatches: 163,
    });
    expect(result.actualHashes.consumptionSha256).toBe(
      SYNTHETIC_FIXTURE_V1.integrity.consumptionSha256,
    );
  });

  it("detects a missing coverage date", () => {
    actual = {
      ...actual,
      consumptionRecords: actual.consumptionRecords.filter(
        (record) => record.recorded_on !== "2026-11-08",
      ),
    };

    expectFailure(
      verifySyntheticFixture(SYNTHETIC_FIXTURE_V1, expected, actual),
      "missing_consumption_date",
    );
  });

  it("detects a missing facility-medicine daily record", () => {
    const omittedId = expected.consumptionRecords[0].id;
    actual = {
      ...actual,
      consumptionRecords: actual.consumptionRecords.filter(
        (record) => record.id !== omittedId,
      ),
    };

    expectFailure(
      verifySyntheticFixture(SYNTHETIC_FIXTURE_V1, expected, actual),
      "missing_record",
    );
  });

  it("detects duplicate daily records", () => {
    actual = {
      ...actual,
      consumptionRecords: [
        ...actual.consumptionRecords,
        { ...actual.consumptionRecords[0], id: "duplicate-record-id" },
      ],
    };

    expectFailure(
      verifySyntheticFixture(SYNTHETIC_FIXTURE_V1, expected, actual),
      "duplicate_consumption_day",
    );
  });

  it("detects unexpected consumption rows", () => {
    actual = {
      ...actual,
      consumptionRecords: [
        ...actual.consumptionRecords,
        {
          ...actual.consumptionRecords[0],
          id: "unexpected-record-id",
          recorded_on: "2026-12-06",
        },
      ],
    };

    expectFailure(
      verifySyntheticFixture(SYNTHETIC_FIXTURE_V1, expected, actual),
      "unexpected_record",
    );
  });

  it("detects a modified consumption quantity", () => {
    actual = {
      ...actual,
      consumptionRecords: actual.consumptionRecords.map((record, index) =>
        index === 0 ? { ...record, quantity: record.quantity + 1 } : record,
      ),
    };

    expectFailure(
      verifySyntheticFixture(SYNTHETIC_FIXTURE_V1, expected, actual),
      "modified_record",
    );
  });

  it("detects a missing inventory batch", () => {
    actual = {
      ...actual,
      inventoryBatches: actual.inventoryBatches.slice(1),
    };

    expectFailure(
      verifySyntheticFixture(SYNTHETIC_FIXTURE_V1, expected, actual),
      "missing_record",
    );
  });

  it("detects an extra inventory batch", () => {
    actual = {
      ...actual,
      inventoryBatches: [
        ...actual.inventoryBatches,
        {
          ...actual.inventoryBatches[0],
          id: "unexpected-batch-id",
          batch_number: "UNEXPECTED",
        },
      ],
    };

    expectFailure(
      verifySyntheticFixture(SYNTHETIC_FIXTURE_V1, expected, actual),
      "unexpected_record",
    );
  });

  it("detects a modified inventory quantity", () => {
    actual = {
      ...actual,
      inventoryBatches: actual.inventoryBatches.map((batch, index) =>
        index === 0
          ? { ...batch, quantity_on_hand: batch.quantity_on_hand + 1 }
          : batch,
      ),
    };

    expectFailure(
      verifySyntheticFixture(SYNTHETIC_FIXTURE_V1, expected, actual),
      "modified_record",
    );
  });

  it("rejects an incorrect fixture version", () => {
    const manifest = mutableManifest();
    manifest.fixtureVersion = "2.0.0";

    expectFailure(
      verifySyntheticFixture(manifest, expected, actual),
      "unsupported_fixture_version",
    );
  });

  it("rejects an unsupported manifest schema version", () => {
    const manifest = mutableManifest();
    manifest.schemaVersion = 2;

    expectFailure(
      verifySyntheticFixture(manifest, expected, actual),
      "unsupported_schema_version",
    );
  });

  it("rejects invalid manifest dates", () => {
    const manifest = mutableManifest();
    manifest.consumptionCoverage.startDate = "2026-02-30";

    expectFailure(
      verifySyntheticFixture(manifest, expected, actual),
      "invalid_manifest",
    );
  });

  it("rejects invalid persisted inventory dates", () => {
    actual = {
      ...actual,
      inventoryBatches: actual.inventoryBatches.map((batch, index) =>
        index === 0 ? { ...batch, expires_on: "2026-02-30" } : batch,
      ),
    };

    expectFailure(
      verifySyntheticFixture(SYNTHETIC_FIXTURE_V1, expected, actual),
      "invalid_record_date",
    );
  });

  it("serializes objects deterministically and hashes record sets independent of order", () => {
    expect(canonicalSerialize({ z: 2, a: { y: 1, x: true } })).toBe(
      '{"a":{"x":true,"y":1},"z":2}',
    );
    expect(sha256Canonical({ z: 2, a: 1 })).toBe(sha256Canonical({ a: 1, z: 2 }));
    expect(sha256Canonical({ a: 1 })).toBe(
      "015abd7f5cc57a2dd94b7590f04ad8084273905ee33ec5cebeae62276a97f862",
    );
    expect(sha256RecordSet([{ id: "b" }, { id: "a" }], (row) => row.id)).toBe(
      sha256RecordSet([{ id: "a" }, { id: "b" }], (row) => row.id),
    );
    expect(() => canonicalSerialize({ value: Number.NaN })).toThrow(
      "Canonical JSON does not support non-finite numbers.",
    );
    const arrayWithProperty = Object.assign(["value"], { extra: true });
    expect(() => canonicalSerialize(arrayWithProperty)).toThrow(
      "Canonical JSON arrays cannot have extra properties.",
    );
  });

  it("normalizes persisted receipt timestamps before fixture comparison", () => {
    const firstBatchId = expected.inventoryBatches[0].id;
    actual = {
      ...actual,
      inventoryBatches: actual.inventoryBatches.map((batch) =>
        batch.id === firstBatchId
          ? { ...batch, received_at: "2026-11-15T14:30:00+05:30" }
          : batch,
      ),
    };

    expect(
      verifySyntheticFixture(SYNTHETIC_FIXTURE_V1, expected, actual).status,
    ).toBe("verified");
  });

  it("calculates the manifest hash without including the hash field itself", () => {
    const manifest = mutableManifest();
    const originalHash = manifest.integrity.manifestSha256;

    expect(calculateManifestHash(manifest)).toBe(originalHash);
    manifest.integrity.manifestSha256 = "deliberately-changed-self-hash";
    expect(calculateManifestHash(manifest)).toBe(originalHash);
    expect(
      verifySyntheticFixture(manifest, expected, actual).failures,
    ).toContainEqual(expect.objectContaining({ code: "manifest_hash_mismatch" }));

    manifest.integrity.manifestSha256 = originalHash;
    expect(verifySyntheticFixture(manifest, expected, actual).status).toBe("verified");
  });
});
