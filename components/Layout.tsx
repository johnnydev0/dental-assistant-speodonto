"use client";

import { ReactNode, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import {
  HomeIcon,
  CalendarIcon,
  CalendarDaysIcon,
  ChatBubbleLeftRightIcon,
  ChartBarIcon,
  DocumentTextIcon,
  Cog6ToothIcon,
  EllipsisHorizontalIcon,
  ArrowRightOnRectangleIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import {
  HomeIcon as HomeIconSolid,
  CalendarIcon as CalendarIconSolid,
  CalendarDaysIcon as CalendarDaysIconSolid,
  ChatBubbleLeftRightIcon as ChatBubbleLeftRightIconSolid,
  ChartBarIcon as ChartBarIconSolid,
  DocumentTextIcon as DocumentTextIconSolid,
  Cog6ToothIcon as Cog6ToothIconSolid,
} from "@heroicons/react/24/solid";
import { apiFetch, logout } from "@/lib/api-client";

interface LayoutProps {
  children: ReactNode;
  /** Largura máxima do conteúdo no computador (padrão: 5xl) */
  wide?: boolean;
}

type NavItem = {
  name: string;
  href: string;
  icon: typeof HomeIcon;
  iconSolid: typeof HomeIcon;
  badge?: "waiting";
};

const navigation: NavItem[] = [
  { name: "Início", href: "/admin", icon: HomeIcon, iconSolid: HomeIconSolid },
  { name: "Agenda", href: "/admin/appointments", icon: CalendarIcon, iconSolid: CalendarIconSolid },
  { name: "Calendário", href: "/admin/calendar", icon: CalendarDaysIcon, iconSolid: CalendarDaysIconSolid },
  {
    name: "Conversas",
    href: "/admin/conversations",
    icon: ChatBubbleLeftRightIcon,
    iconSolid: ChatBubbleLeftRightIconSolid,
    badge: "waiting",
  },
  { name: "Receitas", href: "/admin/prescriptions", icon: DocumentTextIcon, iconSolid: DocumentTextIconSolid },
  { name: "Estatísticas", href: "/admin/stats", icon: ChartBarIcon, iconSolid: ChartBarIconSolid },
  { name: "Configurações", href: "/admin/settings", icon: Cog6ToothIcon, iconSolid: Cog6ToothIconSolid },
];

// No celular, os 4 primeiros ficam na barra inferior; o resto vai para "Mais"
const MOBILE_PRIMARY = 4;

function isActive(pathname: string, href: string) {
  return href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(href + "/");
}

function useWaitingCount() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = () =>
      apiFetch("/api/dashboard/badges")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => alive && d && setCount(d.waitingAgent ?? 0))
        .catch(() => {});
    load();
    const timer = setInterval(load, 60_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  return count;
}

function Badge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="min-w-[1.25rem] h-5 px-1 rounded-full bg-red-600 text-white text-[11px] font-bold flex items-center justify-center">
      {count > 9 ? "9+" : count}
    </span>
  );
}

export default function Layout({ children, wide = false }: LayoutProps) {
  const pathname = usePathname();
  const waiting = useWaitingCount();
  const [moreOpen, setMoreOpen] = useState(false);
  const secondary = navigation.slice(MOBILE_PRIMARY);
  const secondaryActive = secondary.some((item) => isActive(pathname, item.href));

  return (
    <div className="min-h-screen bg-gray-50 pb-20 md:pb-0 md:pl-60">
      {/* Menu lateral (computador) */}
      <aside className="hidden md:flex fixed inset-y-0 left-0 w-60 flex-col bg-white border-r border-gray-200 z-20">
        <div className="px-5 py-5 border-b border-gray-100">
          <p className="text-lg font-bold text-gray-900">🦷 Clínica Speodonto</p>
          <p className="text-xs text-gray-500">Painel administrativo</p>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Menu principal">
          {navigation.map((item) => {
            const active = isActive(pathname, item.href);
            const Icon = active ? item.iconSolid : item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  active ? "bg-blue-50 text-blue-700" : "text-gray-700 hover:bg-gray-100"
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="flex-1">{item.name}</span>
                {item.badge === "waiting" && <Badge count={waiting} />}
              </Link>
            );
          })}
        </nav>
        <button
          onClick={logout}
          className="m-3 flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-gray-600 hover:bg-red-50 hover:text-red-700"
        >
          <ArrowRightOnRectangleIcon className="h-5 w-5" />
          Sair
        </button>
      </aside>

      {/* Topo (celular) */}
      <header className="md:hidden bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-lg font-bold text-gray-900">🦷 Clínica Speodonto</p>
            <p className="text-xs text-gray-500">Painel administrativo</p>
          </div>
          <button
            onClick={logout}
            className="flex items-center gap-1 text-sm text-gray-600 hover:text-red-600 px-2 py-1 rounded-lg"
          >
            <ArrowRightOnRectangleIcon className="h-5 w-5" />
            <span>Sair</span>
          </button>
        </div>
      </header>

      <main className={`px-4 py-6 md:px-8 md:py-8 mx-auto ${wide ? "max-w-7xl" : "max-w-5xl"}`}>{children}</main>

      {/* Barra inferior (celular) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 z-20" aria-label="Menu principal">
        <div className="grid grid-cols-5">
          {navigation.slice(0, MOBILE_PRIMARY).map((item) => {
            const active = isActive(pathname, item.href);
            const Icon = active ? item.iconSolid : item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`relative flex flex-col items-center py-2.5 ${active ? "text-blue-600" : "text-gray-600"}`}
              >
                <Icon className="h-6 w-6 mb-0.5" />
                <span className="text-[11px] font-medium">{item.name}</span>
                {item.badge === "waiting" && waiting > 0 && (
                  <span className="absolute top-1.5 left-1/2 ml-2">
                    <Badge count={waiting} />
                  </span>
                )}
              </Link>
            );
          })}
          <button
            onClick={() => setMoreOpen(true)}
            className={`flex flex-col items-center py-2.5 ${secondaryActive ? "text-blue-600" : "text-gray-600"}`}
            aria-haspopup="dialog"
          >
            <EllipsisHorizontalIcon className="h-6 w-6 mb-0.5" />
            <span className="text-[11px] font-medium">Mais</span>
          </button>
        </div>
      </nav>

      {moreOpen && (
        <div className="md:hidden fixed inset-0 z-40 bg-black/40" onClick={() => setMoreOpen(false)}>
          <div
            className="absolute bottom-0 left-0 right-0 bg-white rounded-t-2xl p-4 pb-6 space-y-1"
            role="dialog"
            aria-label="Mais opções"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-2">
              <p className="font-semibold text-gray-900">Mais</p>
              <button onClick={() => setMoreOpen(false)} aria-label="Fechar" className="p-1 rounded hover:bg-gray-100">
                <XMarkIcon className="h-5 w-5 text-gray-500" />
              </button>
            </div>
            {secondary.map((item) => {
              const active = isActive(pathname, item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMoreOpen(false)}
                  className={`flex items-center gap-3 px-3 py-3 rounded-lg text-base ${
                    active ? "bg-blue-50 text-blue-700" : "text-gray-800 hover:bg-gray-100"
                  }`}
                >
                  <Icon className="h-6 w-6" />
                  {item.name}
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
