"use client";

/**
 * fetch do painel: envia o token salvo no login e, se a API responder 401,
 * limpa o token e volta para a tela de login.
 */
export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const token = typeof window !== "undefined" ? localStorage.getItem("adminToken") : null;
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (typeof init.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(input, { ...init, headers });
  if (response.status === 401 && typeof window !== "undefined") {
    localStorage.removeItem("adminToken");
    window.location.href = "/login";
  }
  return response;
}

export function logout() {
  localStorage.removeItem("adminToken");
  window.location.href = "/login";
}
