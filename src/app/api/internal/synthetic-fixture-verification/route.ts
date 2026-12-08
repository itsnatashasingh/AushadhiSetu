import { NextResponse } from "next/server";
import { verifyPersistedSyntheticFixture } from "@/lib/synthetic-fixtures/verify-persisted";

function responseStatus(status: string): number {
  if (status === "unauthenticated") return 401;
  if (status === "access_incomplete") return 403;
  if (status === "query_incomplete" || status === "authentication_error") return 502;
  return 200;
}

export async function GET() {
  try {
    const report = await verifyPersistedSyntheticFixture();
    return NextResponse.json(report, {
      status: responseStatus(report.status),
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return NextResponse.json(
      {
        status: "verification_error",
        readOnly: true,
        message:
          error instanceof Error
            ? error.message
            : "Fixture verification failed unexpectedly.",
      },
      {
        status: 500,
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  }
}
