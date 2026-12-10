/**
 * Dev only (`next dev`). The live site is a static build; there the Worker in
 * worker/index.ts answers /api/sheets. See next.config.ts pageExtensions.
 */
import { NextResponse } from "next/server";
import { buildSheetActuals } from "@/lib/sheets-actuals";

export async function GET() {
  const { status, body } = await buildSheetActuals();
  return NextResponse.json(body, { status });
}
