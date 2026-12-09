import { describe, expect, it, vi } from "vitest";
import {
  receiveStockForUser,
  type StockReceiptPort,
} from "./receive-stock";

const facilityId = "00000001-0000-4000-8000-000000000001";
const otherFacilityId = "00000001-0000-4000-8000-000000000002";
const userId = "00000002-0000-4000-8000-000000000001";
const medicineId = "00000003-0000-4000-8000-000000000001";

const validInput = {
  facility_id: facilityId,
  medicine_id: medicineId,
  quantity: "25.5",
  batch_number: "LOT-2026-01",
  manufactured_on: "2026-01-01",
  expires_on: "2027-01-01",
  received_on: "2026-02-01",
};

function makePort(
  overrides: Partial<StockReceiptPort> = {},
): StockReceiptPort {
  return {
    getMembership: vi.fn(async () => ({
      data: {
        facility_id: facilityId,
        user_id: userId,
        role: "planner",
        is_active: true,
      },
      error: null,
    })),
    medicineExists: vi.fn(async () => ({ exists: true, error: null })),
    insertBatch: vi.fn(async () => ({ error: null })),
    ...overrides,
  };
}

describe("receiveStockForUser", () => {
  it("validates and inserts a positive receipt with the selected received date", async () => {
    const port = makePort();

    const result = await receiveStockForUser(validInput, userId, port);

    expect(result).toEqual({
      status: 201,
      body: { message: "Stock received successfully." },
    });
    expect(port.insertBatch).toHaveBeenCalledWith({
      facility_id: facilityId,
      medicine_id: medicineId,
      batch_number: "LOT-2026-01",
      manufactured_on: "2026-01-01",
      expires_on: "2027-01-01",
      quantity_on_hand: 25.5,
      unit_cost: null,
      received_at: "2026-02-01T00:00:00.000Z",
    });
  });

  it.each(["0", "-1"])("rejects a quantity of %s", async (quantity) => {
    const port = makePort();

    const result = await receiveStockForUser(
      { ...validInput, quantity },
      userId,
      port,
    );

    expect(result.status).toBe(400);
    expect(result.body.fieldErrors?.quantity).toBeDefined();
    expect(port.insertBatch).not.toHaveBeenCalled();
  });

  it.each([
    ["invalid calendar date", { expires_on: "2026-02-30" }],
    ["expiry before manufacturing", { expires_on: "2025-12-31" }],
    [
      "expiry before received date",
      { expires_on: "2026-01-31", manufactured_on: null },
    ],
    [
      "manufacturing after received date",
      { manufactured_on: "2026-02-02" },
    ],
  ])("rejects %s", async (_description, overrides) => {
    const port = makePort();

    const result = await receiveStockForUser(
      { ...validInput, ...overrides },
      userId,
      port,
    );

    expect(result.status).toBe(400);
    expect(port.insertBatch).not.toHaveBeenCalled();
  });

  it("rejects a receipt for a medicine that does not exist", async () => {
    const port = makePort({
      medicineExists: vi.fn(async () => ({ exists: false, error: null })),
    });

    const result = await receiveStockForUser(validInput, userId, port);

    expect(result.status).toBe(404);
    expect(port.insertBatch).not.toHaveBeenCalled();
  });

  it("rejects a viewer even when the viewer has an active facility membership", async () => {
    const port = makePort({
      getMembership: vi.fn(async () => ({
        data: {
          facility_id: facilityId,
          user_id: userId,
          role: "viewer",
          is_active: true,
        },
        error: null,
      })),
    });

    const result = await receiveStockForUser(validInput, userId, port);

    expect(result.status).toBe(403);
    expect(port.insertBatch).not.toHaveBeenCalled();
  });

  it("rejects attempts to write to another facility", async () => {
    const port = makePort({
      getMembership: vi.fn(async () => ({ data: null, error: null })),
    });

    const result = await receiveStockForUser(
      { ...validInput, facility_id: otherFacilityId },
      userId,
      port,
    );

    expect(result.status).toBe(403);
    expect(port.insertBatch).not.toHaveBeenCalled();
  });

  it("rejects supplier references because inventory batches have no supplier field", async () => {
    const port = makePort();

    const result = await receiveStockForUser(
      { ...validInput, supplier_id: "00000004-0000-4000-8000-000000000001" },
      userId,
      port,
    );

    expect(result.status).toBe(400);
    expect(port.insertBatch).not.toHaveBeenCalled();
  });

  it("maps duplicate batch keys to a conflict without a second insert", async () => {
    const port = makePort({
      insertBatch: vi.fn(async () => ({
        error: { code: "23505", message: "duplicate key" },
      })),
    });

    const result = await receiveStockForUser(validInput, userId, port);

    expect(result.status).toBe(409);
    expect(result.body.error).toMatch(/already exists/);
  });

  it("fails closed when membership, medicine, or insert queries fail", async () => {
    const membershipFailure = await receiveStockForUser(
      validInput,
      userId,
      makePort({
        getMembership: vi.fn(async () => ({
          data: null,
          error: { message: "query failed" },
        })),
      }),
    );
    const medicineFailure = await receiveStockForUser(
      validInput,
      userId,
      makePort({
        medicineExists: vi.fn(async () => ({
          exists: false,
          error: { message: "query failed" },
        })),
      }),
    );
    const insertFailure = await receiveStockForUser(
      validInput,
      userId,
      makePort({
        insertBatch: vi.fn(async () => ({
          error: { code: "XX000", message: "database unavailable" },
        })),
      }),
    );

    expect(membershipFailure.status).toBe(500);
    expect(medicineFailure.status).toBe(500);
    expect(insertFailure.status).toBe(500);
  });
});
