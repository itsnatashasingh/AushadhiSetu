import { z } from "zod";
import {
  facilityMembershipSchema,
  membershipHasRole,
} from "../auth/access";

const databaseQuantityMaximum = 99_999_999_999.999;

const dateOnlySchema = z.iso.date();

export const stockReceiptInputSchema = z
  .strictObject({
    facility_id: z.uuid(),
    medicine_id: z.uuid(),
    quantity: z
      .string()
      .trim()
      .regex(
        /^\d{1,11}(?:\.\d{1,3})?$/,
        "Enter a positive quantity with up to 3 decimal places.",
      )
      .transform(Number)
      .pipe(
        z
          .number()
          .positive("Quantity must be greater than zero.")
          .max(databaseQuantityMaximum, "Quantity is too large."),
      ),
    batch_number: z.string().trim().min(1, "Enter a batch or lot number.").max(120),
    manufactured_on: z.preprocess(
      (value) => (value === "" || value === undefined ? null : value),
      dateOnlySchema.nullable(),
    ),
    expires_on: dateOnlySchema,
    received_on: dateOnlySchema,
  })
  .superRefine((receipt, context) => {
    if (receipt.expires_on < receipt.received_on) {
      context.addIssue({
        code: "custom",
        path: ["expires_on"],
        message: "Expiry date must be on or after the received date.",
      });
    }

    if (receipt.manufactured_on !== null) {
      if (receipt.expires_on < receipt.manufactured_on) {
        context.addIssue({
          code: "custom",
          path: ["expires_on"],
          message: "Expiry date must be on or after the manufacturing date.",
        });
      }
      if (receipt.manufactured_on > receipt.received_on) {
        context.addIssue({
          code: "custom",
          path: ["manufactured_on"],
          message: "Manufacturing date cannot be after the received date.",
        });
      }
    }
  });

export type StockReceiptInput = z.output<typeof stockReceiptInputSchema>;

export type StockReceiptInsert = {
  facility_id: string;
  medicine_id: string;
  batch_number: string;
  manufactured_on: string | null;
  expires_on: string;
  quantity_on_hand: number;
  unit_cost: null;
  received_at: string;
};

type StockReceiptDatabaseError = {
  code?: string;
  message: string;
};

export type StockReceiptPort = {
  getMembership(
    facilityId: string,
    userId: string,
  ): Promise<{
    data: unknown | null;
    error: StockReceiptDatabaseError | null;
  }>;
  medicineExists(medicineId: string): Promise<{
    exists: boolean;
    error: StockReceiptDatabaseError | null;
  }>;
  insertBatch(
    batch: StockReceiptInsert,
  ): Promise<{ error: StockReceiptDatabaseError | null }>;
};

export type StockReceiptResult = {
  status: 201 | 400 | 403 | 404 | 409 | 500;
  body: {
    message?: string;
    error?: string;
    fieldErrors?: Record<string, string[]>;
  };
};

function validationFieldErrors(
  issues: readonly z.core.$ZodIssue[],
): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of issues) {
    const field = typeof issue.path[0] === "string" ? issue.path[0] : "form";
    (fieldErrors[field] ??= []).push(issue.message);
  }
  return fieldErrors;
}

export async function receiveStockForUser(
  rawInput: unknown,
  userId: string,
  port: StockReceiptPort,
): Promise<StockReceiptResult> {
  const parsedInput = stockReceiptInputSchema.safeParse(rawInput);
  if (!parsedInput.success) {
    return {
      status: 400,
      body: {
        error: "Check the stock receipt details and try again.",
        fieldErrors: validationFieldErrors(parsedInput.error.issues),
      },
    };
  }
  const receipt: StockReceiptInput = parsedInput.data;

  const membershipResult = await port.getMembership(
    receipt.facility_id,
    userId,
  );
  if (membershipResult.error) {
    return {
      status: 500,
      body: { error: "Facility permissions could not be verified." },
    };
  }
  if (!membershipResult.data) {
    return {
      status: 403,
      body: { error: "You do not have permission to receive stock at this facility." },
    };
  }

  const membership = facilityMembershipSchema.safeParse(
    membershipResult.data,
  );
  if (!membership.success) {
    return {
      status: 500,
      body: { error: "Facility permissions could not be verified." },
    };
  }
  if (
    membership.data.facility_id !== receipt.facility_id ||
    membership.data.user_id !== userId ||
    !membershipHasRole(membership.data, ["owner", "admin", "planner"])
  ) {
    return {
      status: 403,
      body: { error: "You do not have permission to receive stock at this facility." },
    };
  }

  const medicineResult = await port.medicineExists(receipt.medicine_id);
  if (medicineResult.error) {
    return {
      status: 500,
      body: { error: "The selected medicine could not be verified." },
    };
  }
  if (!medicineResult.exists) {
    return {
      status: 404,
      body: { error: "The selected medicine was not found." },
    };
  }

  const insertResult = await port.insertBatch({
    facility_id: receipt.facility_id,
    medicine_id: receipt.medicine_id,
    batch_number: receipt.batch_number,
    manufactured_on: receipt.manufactured_on,
    expires_on: receipt.expires_on,
    quantity_on_hand: receipt.quantity,
    unit_cost: null,
    received_at: `${receipt.received_on}T00:00:00.000Z`,
  });
  if (insertResult.error?.code === "23505") {
    return {
      status: 409,
      body: {
        error:
          "A batch with this medicine and lot number already exists at this facility.",
      },
    };
  }
  if (insertResult.error?.code === "42501") {
    return {
      status: 403,
      body: { error: "You do not have permission to receive stock at this facility." },
    };
  }
  if (insertResult.error) {
    return {
      status: 500,
      body: { error: "Stock could not be saved. Please try again." },
    };
  }

  return {
    status: 201,
    body: { message: "Stock received successfully." },
  };
}
