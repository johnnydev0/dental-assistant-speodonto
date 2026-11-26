import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { isAuthorized, unauthorized } from "@/lib/auth";
import { getSettings, saveSettings } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) return unauthorized();
  return NextResponse.json(await getSettings());
}

export async function PUT(request: NextRequest) {
  if (!isAuthorized(request)) return unauthorized();

  try {
    const saved = await saveSettings(await request.json());
    return NextResponse.json(saved);
  } catch (error) {
    if (error instanceof ZodError) {
      const first = error.errors[0];
      return NextResponse.json(
        { error: first ? `${first.path.join(".")}: ${first.message}` : "Dados inválidos" },
        { status: 400 }
      );
    }
    const message = error instanceof Error ? error.message : String(error);
    console.error("Erro ao salvar configurações:", message);
    // Tabela ainda não criada no banco
    if (/Setting|does not exist|P2021/i.test(message)) {
      return NextResponse.json(
        { error: "A tabela de configurações ainda não existe no banco. Rode `npx prisma db push` e tente de novo." },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: "Erro ao salvar configurações" }, { status: 500 });
  }
}
