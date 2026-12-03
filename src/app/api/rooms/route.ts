import type { NextRequest } from "next/server";
import { admissionResponse, errorResponse, readCreation } from "@/server/rooms/http";
import { meetings } from "@/server/rooms/meetings";

export async function POST(request: NextRequest) {
  try {
    return admissionResponse(request, await meetings.create(await readCreation(request)), 201);
  } catch (error) {
    return errorResponse(error);
  }
}
