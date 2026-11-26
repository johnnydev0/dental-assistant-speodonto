"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api-client";

interface Prescription {
  id: string;
  patientName: string;
  content: string;
  createdAt: string;
}

/** Receituário para imprimir ou salvar em PDF (Imprimir → Salvar como PDF) */
export default function PrintPrescriptionPage() {
  const { id } = useParams() as { id: string };
  const router = useRouter();
  const [rx, setRx] = useState<Prescription | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    apiFetch(`/api/prescriptions/${id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setRx)
      .catch(() => setMissing(true));
  }, [id]);

  if (missing) return <p className="p-8 text-gray-600">Receita não encontrada.</p>;
  if (!rx) return <p className="p-8 text-gray-500">Carregando...</p>;

  const date = new Date(rx.createdAt).toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });

  return (
    <div className="min-h-screen bg-gray-100 print:bg-white py-8 print:py-0">
      <div className="max-w-[210mm] mx-auto mb-4 flex justify-between px-4 print:hidden">
        <button onClick={() => router.back()} className="text-blue-600 font-medium">
          ← Voltar
        </button>
        <button onClick={() => window.print()} className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium">
          Imprimir / salvar PDF
        </button>
      </div>

      <article className="bg-white max-w-[210mm] min-h-[270mm] mx-auto p-[18mm] shadow print:shadow-none flex flex-col text-gray-900">
        <header className="border-b-2 border-gray-800 pb-4 mb-8">
          <h1 className="text-2xl font-bold">Clínica SpeOdonto</h1>
          <p className="text-sm text-gray-700">Av. Delfino Cerqueira, 672, Centro — Carapicuíba/SP</p>
          <p className="text-sm text-gray-700">(11) 4184-4602 · speodonto@gmail.com</p>
        </header>

        <h2 className="text-center text-lg font-semibold tracking-widest uppercase mb-8">Receituário</h2>

        <p className="mb-6">
          <span className="text-gray-600">Paciente:</span> <span className="font-semibold">{rx.patientName}</span>
        </p>

        <div className="whitespace-pre-wrap leading-relaxed flex-1 text-[15px]">{rx.content}</div>

        <footer className="mt-16 pt-4">
          <p className="mb-12 text-gray-700">Carapicuíba, {date}.</p>
          <div className="w-72 mx-auto border-t border-gray-800 pt-2 text-center text-sm text-gray-700">
            Cirurgião(ã)-dentista · CRO
          </div>
        </footer>
      </article>
    </div>
  );
}
