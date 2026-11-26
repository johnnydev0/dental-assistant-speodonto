import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isAuthorized, unauthorized } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  if (!isAuthorized(request)) return unauthorized();
  const prescription = await prisma.prescription.findUnique({ where: { id: params.id } });
  if (!prescription) return NextResponse.json({ error: "Receita não encontrada" }, { status: 404 });
  return NextResponse.json(prescription);
}
