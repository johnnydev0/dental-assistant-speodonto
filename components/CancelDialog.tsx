"use client";

import { useState } from "react";
import Button from "@/components/Button";

/** Confirmação de cancelamento, com a opção de avisar o paciente pelo WhatsApp */
export default function CancelDialog({
  patient,
  onConfirm,
  onClose,
}: {
  patient?: string;
  onConfirm: (notify: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-xl w-full max-w-sm p-5 space-y-4" role="dialog" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-lg font-bold text-gray-900">Cancelar consulta{patient ? ` de ${patient}` : ""}?</h3>
        <p className="text-sm text-gray-600">O horário fica livre para outros pacientes. A consulta continua no histórico como cancelada.</p>
        <label className="flex items-start gap-2 text-sm text-gray-800">
          <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="mt-0.5 h-4 w-4" />
          Avisar o paciente pelo WhatsApp
        </label>
        <div className="flex gap-2">
          <Button variant="secondary" fullWidth onClick={onClose}>
            Voltar
          </Button>
          <Button
            variant="danger"
            fullWidth
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await onConfirm(notify);
              setBusy(false);
            }}
          >
            {busy ? "Cancelando..." : "Cancelar consulta"}
          </Button>
        </div>
      </div>
    </div>
  );
}
