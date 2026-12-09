"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";

type SelectOption = { id: string; name: string };
type MedicineOption = SelectOption & {
  strength: string | null;
  dosage_form: string;
  unit_of_measure: string;
};

const receiptResponseSchema = z.object({
  message: z.string().optional(),
  error: z.string().optional(),
  fieldErrors: z.record(z.string(), z.array(z.string())).optional(),
});

export function ReceiveStockForm({
  facilities,
  medicines,
}: {
  facilities: readonly SelectOption[];
  medicines: readonly MedicineOption[];
}) {
  const router = useRouter();
  const submittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  async function submitReceipt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) return;

    submittingRef.current = true;
    setIsSubmitting(true);
    setMessage(null);
    setIsError(false);
    setFieldErrors({});

    const form = event.currentTarget;
    const payload = Object.fromEntries(new FormData(form).entries());

    try {
      const response = await fetch("/api/inventory/receipts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const responseBody: unknown = await response.json();
      const parsedResponse = receiptResponseSchema.safeParse(responseBody);

      if (!parsedResponse.success) {
        throw new Error("The stock receipt service returned an invalid response.");
      }
      if (!response.ok) {
        setMessage(
          parsedResponse.data.error ??
            "Stock could not be received. Check the details and try again.",
        );
        setFieldErrors(parsedResponse.data.fieldErrors ?? {});
        setIsError(true);
        return;
      }

      setMessage(parsedResponse.data.message ?? "Stock received successfully.");
      form.reset();
      router.refresh();
    } catch {
      setMessage("Unable to submit the stock receipt. Check your connection and try again.");
      setIsError(true);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  function fieldError(field: string) {
    const errors = fieldErrors[field];
    return errors?.length ? (
      <p className="mt-1 text-xs text-[var(--critical)]">{errors.join(" ")}</p>
    ) : null;
  }

  const canReceive = facilities.length > 0 && medicines.length > 0;

  return (
    <section
      aria-labelledby="receive-stock-title"
      className="rounded-xl border border-[var(--border)] bg-white p-5 sm:p-6"
    >
      <div className="mb-5">
        <p className="mb-1 text-[10px] font-bold tracking-[0.12em] text-[#167985]">
          INVENTORY INTAKE
        </p>
        <h2
          id="receive-stock-title"
          className="font-[family-name:var(--font-heading)] text-lg font-bold text-[var(--navy)]"
        >
          Receive Stock
        </h2>
        <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">
          Add a new medicine lot. Existing lots cannot be overwritten; duplicate
          lot numbers at a facility are rejected.
        </p>
      </div>

      {message && (
        <p
          role={isError ? "alert" : "status"}
          className={`mb-4 rounded-lg border px-3 py-2 text-sm ${
            isError
              ? "border-[#f0caca] bg-[#fff7f7] text-[var(--critical)]"
              : "border-[#cfe7d9] bg-[#f2fbf5] text-[#26714b]"
          }`}
        >
          {message}
        </p>
      )}

      {!canReceive ? (
        <p className="rounded-lg border border-dashed border-[var(--border)] bg-[#f7fafb] p-4 text-sm leading-5 text-[var(--muted-foreground)]">
          Stock receiving is available to facility owners, admins, and planners.
          Viewers can continue to inspect inventory but cannot receive stock.
        </p>
      ) : (
        <form
          onSubmit={submitReceipt}
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
        >
          {fieldErrors.form?.length ? (
            <p className="sm:col-span-2 xl:col-span-3 text-xs text-[var(--critical)]">
              {fieldErrors.form.join(" ")}
            </p>
          ) : null}
          <label className="block text-xs font-semibold text-[var(--foreground)]">
            Facility
            <select
              name="facility_id"
              required
              disabled={isSubmitting}
              className="mt-1.5 h-11 w-full rounded-lg border border-[var(--border)] bg-white px-3 text-sm font-normal outline-none focus-visible:border-[var(--teal)] focus-visible:ring-2 focus-visible:ring-[var(--teal)]/20 disabled:bg-[#f5f7f8]"
            >
              <option value="">Select a facility</option>
              {facilities.map((facility) => (
                <option key={facility.id} value={facility.id}>
                  {facility.name}
                </option>
              ))}
            </select>
            {fieldError("facility_id")}
          </label>

          <label className="block text-xs font-semibold text-[var(--foreground)]">
            Medicine
            <select
              name="medicine_id"
              required
              disabled={isSubmitting}
              className="mt-1.5 h-11 w-full rounded-lg border border-[var(--border)] bg-white px-3 text-sm font-normal outline-none focus-visible:border-[var(--teal)] focus-visible:ring-2 focus-visible:ring-[var(--teal)]/20 disabled:bg-[#f5f7f8]"
            >
              <option value="">Select a medicine</option>
              {medicines.map((medicine) => (
                <option key={medicine.id} value={medicine.id}>
                  {medicine.name}
                  {medicine.strength ? ` · ${medicine.strength}` : ""}
                  {` · ${medicine.dosage_form} · ${medicine.unit_of_measure}`}
                </option>
              ))}
            </select>
            {fieldError("medicine_id")}
          </label>

          <label className="block text-xs font-semibold text-[var(--foreground)]">
            Quantity received
            <input
              name="quantity"
              type="number"
              min="0.001"
              max="99999999999.999"
              step="0.001"
              required
              disabled={isSubmitting}
              inputMode="decimal"
              className="mt-1.5 h-11 w-full rounded-lg border border-[var(--border)] px-3 text-sm font-normal outline-none focus-visible:border-[var(--teal)] focus-visible:ring-2 focus-visible:ring-[var(--teal)]/20 disabled:bg-[#f5f7f8]"
            />
            {fieldError("quantity")}
          </label>

          <label className="block text-xs font-semibold text-[var(--foreground)]">
            Batch or lot number
            <input
              name="batch_number"
              type="text"
              maxLength={120}
              required
              disabled={isSubmitting}
              className="mt-1.5 h-11 w-full rounded-lg border border-[var(--border)] px-3 text-sm font-normal outline-none focus-visible:border-[var(--teal)] focus-visible:ring-2 focus-visible:ring-[var(--teal)]/20 disabled:bg-[#f5f7f8]"
            />
            {fieldError("batch_number")}
          </label>

          <label className="block text-xs font-semibold text-[var(--foreground)]">
            Manufacturing date <span className="font-normal text-[var(--muted-foreground)]">(optional)</span>
            <input
              name="manufactured_on"
              type="date"
              disabled={isSubmitting}
              className="mt-1.5 h-11 w-full rounded-lg border border-[var(--border)] px-3 text-sm font-normal outline-none focus-visible:border-[var(--teal)] focus-visible:ring-2 focus-visible:ring-[var(--teal)]/20 disabled:bg-[#f5f7f8]"
            />
            {fieldError("manufactured_on")}
          </label>

          <label className="block text-xs font-semibold text-[var(--foreground)]">
            Expiry date
            <input
              name="expires_on"
              type="date"
              required
              disabled={isSubmitting}
              className="mt-1.5 h-11 w-full rounded-lg border border-[var(--border)] px-3 text-sm font-normal outline-none focus-visible:border-[var(--teal)] focus-visible:ring-2 focus-visible:ring-[var(--teal)]/20 disabled:bg-[#f5f7f8]"
            />
            {fieldError("expires_on")}
          </label>

          <label className="block text-xs font-semibold text-[var(--foreground)]">
            Received date
            <input
              name="received_on"
              type="date"
              required
              disabled={isSubmitting}
              className="mt-1.5 h-11 w-full rounded-lg border border-[var(--border)] px-3 text-sm font-normal outline-none focus-visible:border-[var(--teal)] focus-visible:ring-2 focus-visible:ring-[var(--teal)]/20 disabled:bg-[#f5f7f8]"
            />
            {fieldError("received_on")}
          </label>

          <div className="flex items-end sm:col-span-2 xl:col-span-3">
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-[var(--navy)] px-5 text-sm font-semibold text-white hover:bg-[#193a55] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--teal)] disabled:cursor-wait disabled:opacity-60 sm:w-auto"
            >
              {isSubmitting ? "Receiving stock…" : "Receive Stock"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
