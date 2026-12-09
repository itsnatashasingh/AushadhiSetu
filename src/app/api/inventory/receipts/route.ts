import "server-only";

import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { receiveStockForUser } from "@/lib/inventory/receive-stock";

function jsonResponse(
  body: object,
  status: number,
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      if (new URL(origin).origin !== new URL(request.url).origin) {
        return jsonResponse(
          { error: "Cross-origin stock receipt requests are not allowed." },
          403,
        );
      }
    } catch {
      return jsonResponse(
        { error: "Cross-origin stock receipt requests are not allowed." },
        403,
      );
    }
  }

  const supabase = await createSupabaseServerClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) {
    return jsonResponse({ error: "Your session could not be verified." }, 503);
  }
  if (!authData.user) {
    return jsonResponse({ error: "Sign in before receiving stock." }, 401);
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return jsonResponse({ error: "The stock receipt request was not valid JSON." }, 400);
  }

  const result = await receiveStockForUser(input, authData.user.id, {
    async getMembership(facilityId, userId) {
      const { data, error } = await supabase
        .from("facility_members")
        .select("facility_id, user_id, role, is_active")
        .eq("facility_id", facilityId)
        .eq("user_id", userId)
        .maybeSingle();
      return { data, error };
    },
    async medicineExists(medicineId) {
      const { data, error } = await supabase
        .from("medicines")
        .select("id")
        .eq("id", medicineId)
        .maybeSingle();
      return { exists: data !== null, error };
    },
    async insertBatch(batch) {
      const { error } = await supabase.from("inventory_batches").insert(batch);
      return { error };
    },
  });

  return jsonResponse(result.body, result.status);
}
