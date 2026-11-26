"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { DEFAULT_SETTINGS, type ClinicSettings } from "@/lib/settings-shared";

/** Configurações da clínica para as telas do painel (começa com os padrões até a API responder) */
export function useClinicSettings(): ClinicSettings {
  const [settings, setSettings] = useState<ClinicSettings>(DEFAULT_SETTINGS);
  useEffect(() => {
    apiFetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => data && setSettings(data))
      .catch(() => {});
  }, []);
  return settings;
}
