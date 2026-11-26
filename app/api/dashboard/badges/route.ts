import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isAuthorized, unauthorized } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Contadores leves para o menu (consultado periodicamente) */
export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) return unauthorized();
  const waitingAgent = await prisma.conversation.count({ where: { status: "WAITING_AGENT" } });
  return NextResponse.json({ waitingAgent });
}
