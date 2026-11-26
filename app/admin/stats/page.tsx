"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import Layout from "@/components/Layout";
import Card from "@/components/Card";
import { Skeleton } from "@/components/Skeleton";
import { apiFetch } from "@/lib/api-client";
import { addDays, nowInBR } from "@/lib/scheduling/dates";

// Paleta categórica validada (slots 1 e 2) e tinta de texto/eixos
const SERIES_1 = "#2a78d6"; // bot / série única
const SERIES_2 = "#eb6834"; // painel
const INK_MUTED = "#6b7280";
const GRID = "#e5e7eb";

interface Stats {
  period: { label: string };
  totals: {
    appointments: number;
    bot: number;
    completed: number;
    noShow: number;
    cancelled: number;
    attendanceRate: number | null;
    conversionRate: number | null;
    patientsTalked: number;
    patientsBooked: number;
  };
  weekly: { week: string; bot: number; panel: number }[];
  weekdayOccupancy: { name: string; occupancy: number; booked: number; capacity: number }[];
  services: { name: string; count: number }[];
  plans: { name: string; count: number }[];
  times: { name: string; count: number }[];
}

type Period = "30" | "90" | "year" | "next30";

function rangeFor(period: Period): [string, string] {
  const today = nowInBR().date;
  if (period === "90") return [addDays(today, -89), today];
  if (period === "year") return [`${today.slice(0, 4)}-01-01`, today];
  if (period === "next30") return [today, addDays(today, 30)];
  return [addDays(today, -29), today];
}

function Tile({ value, label, hint }: { value: ReactNode; label: string; hint?: string }) {
  return (
    <Card>
      <p className="text-2xl font-bold text-gray-900 tabular-nums">{value}</p>
      <p className="text-sm text-gray-700">{label}</p>
      {hint && <p className="text-xs text-gray-500 mt-0.5">{hint}</p>}
    </Card>
  );
}

function ChartCard({
  title,
  subtitle,
  children,
  table,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  table: { head: string[]; rows: (string | number)[][] };
}) {
  return (
    <Card>
      <h3 className="font-semibold text-gray-900">{title}</h3>
      {subtitle && <p className="text-sm text-gray-500">{subtitle}</p>}
      <div className="mt-4">{children}</div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-gray-500 hover:text-gray-700">Ver dados</summary>
        <table className="mt-2 w-full text-left">
          <thead>
            <tr className="text-gray-500 border-b border-gray-200">
              {table.head.map((h) => (
                <th key={h} className="py-1 pr-3 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r, i) => (
              <tr key={i} className="border-b border-gray-100">
                {r.map((c, j) => (
                  <td key={j} className={`py-1 pr-3 ${j > 0 ? "tabular-nums" : ""}`}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </Card>
  );
}

const axisProps = { tick: { fill: INK_MUTED, fontSize: 12 }, axisLine: false, tickLine: false } as const;
const tooltipStyle = { borderRadius: 8, border: `1px solid ${GRID}`, fontSize: 13 };

function HorizontalBars({ data, unit = "" }: { data: { name: string; count: number }[]; unit?: string }) {
  return (
    <ResponsiveContainer width="100%" height={Math.max(120, data.length * 34)}>
      <BarChart data={data} layout="vertical" margin={{ left: 0, right: 36, top: 0, bottom: 0 }} barCategoryGap={6}>
        <XAxis type="number" hide allowDecimals={false} />
        <YAxis type="category" dataKey="name" width={150} {...axisProps} />
        <Tooltip cursor={{ fill: "#f3f4f6" }} contentStyle={tooltipStyle} formatter={(v: number) => [`${v}${unit}`, "Consultas"]} />
        <Bar dataKey="count" fill={SERIES_1} radius={[0, 4, 4, 0]} maxBarSize={22}>
          <LabelList dataKey="count" position="right" fill="#374151" fontSize={12} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export default function StatsPage() {
  const [period, setPeriod] = useState<Period>("30");
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const [start, end] = rangeFor(period);
    setLoading(true);
    apiFetch(`/api/stats?start=${start}&end=${end}`)
      .then((r) => (r.ok ? r.json() : null))
      .then(setStats)
      .finally(() => setLoading(false));
  }, [period]);

  const periods: { value: Period; label: string }[] = [
    { value: "30", label: "Últimos 30 dias" },
    { value: "90", label: "Últimos 90 dias" },
    { value: "year", label: "Este ano" },
    { value: "next30", label: "Próximos 30 dias" },
  ];

  return (
    <Layout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">Estatísticas</h2>
            {stats && <p className="text-sm text-gray-500">Consultas com data entre {stats.period.label}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {periods.map((p) => (
              <button
                key={p.value}
                onClick={() => setPeriod(p.value)}
                className={`px-3 py-2 rounded-lg text-sm font-medium border ${
                  period === p.value ? "bg-blue-600 text-white border-blue-600" : "bg-white text-gray-700 border-gray-300"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {loading || !stats ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-24" />
              ))}
            </div>
            <Skeleton className="h-72" />
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Tile
                value={stats.totals.appointments}
                label="Consultas"
                hint={`${stats.totals.bot} pelo bot (${stats.totals.appointments ? Math.round((stats.totals.bot / stats.totals.appointments) * 100) : 0}%)`}
              />
              <Tile
                value={stats.totals.attendanceRate === null ? "—" : `${stats.totals.attendanceRate}%`}
                label="Comparecimento"
                hint={`${stats.totals.completed} concluídas · ${stats.totals.noShow} faltas`}
              />
              <Tile value={stats.totals.cancelled} label="Cancelamentos" />
              <Tile
                value={stats.totals.conversionRate === null ? "—" : `${stats.totals.conversionRate}%`}
                label="Conversão do bot"
                hint={`${stats.totals.patientsBooked} de ${stats.totals.patientsTalked} pacientes agendaram`}
              />
            </div>

            <ChartCard
              title="Agendamentos por semana"
              subtitle="Semana começando na segunda-feira, sem canceladas"
              table={{ head: ["Semana", "Bot", "Painel"], rows: stats.weekly.map((w) => [w.week, w.bot, w.panel]) }}
            >
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={stats.weekly} margin={{ left: -16, right: 8, top: 8, bottom: 0 }} barCategoryGap="25%">
                  <CartesianGrid vertical={false} stroke={GRID} />
                  <XAxis dataKey="week" {...axisProps} />
                  <YAxis allowDecimals={false} {...axisProps} />
                  <Tooltip cursor={{ fill: "#f3f4f6" }} contentStyle={tooltipStyle} />
                  <Legend iconType="square" wrapperStyle={{ fontSize: 13, color: "#374151" }} />
                  <Bar dataKey="bot" name="Bot" stackId="origem" fill={SERIES_1} stroke="#ffffff" strokeWidth={2} maxBarSize={36} />
                  <Bar
                    dataKey="panel"
                    name="Painel"
                    stackId="origem"
                    fill={SERIES_2}
                    stroke="#ffffff"
                    strokeWidth={2}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={36}
                  />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            <div className="grid gap-6 lg:grid-cols-2">
              <ChartCard
                title="Ocupação por dia da semana"
                subtitle="Consultas ÷ horários disponíveis (sem bloqueios)"
                table={{
                  head: ["Dia", "Ocupação", "Consultas", "Horários"],
                  rows: stats.weekdayOccupancy.map((d) => [d.name, `${d.occupancy}%`, d.booked, d.capacity]),
                }}
              >
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={stats.weekdayOccupancy} margin={{ left: -16, right: 8, top: 20, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke={GRID} />
                    <XAxis dataKey="name" {...axisProps} />
                    <YAxis domain={[0, 100]} unit="%" {...axisProps} />
                    <Tooltip
                      cursor={{ fill: "#f3f4f6" }}
                      contentStyle={tooltipStyle}
                      formatter={(v: number, _n, item: any) => [`${v}% (${item.payload.booked} de ${item.payload.capacity})`, "Ocupação"]}
                    />
                    <Bar dataKey="occupancy" fill={SERIES_1} radius={[4, 4, 0, 0]} maxBarSize={40}>
                      <LabelList dataKey="occupancy" position="top" formatter={(v: number) => `${v}%`} fill="#374151" fontSize={12} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>

              <ChartCard
                title="Horários mais procurados"
                table={{ head: ["Horário", "Consultas"], rows: stats.times.map((t) => [t.name, t.count]) }}
              >
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={stats.times} margin={{ left: -16, right: 8, top: 20, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke={GRID} />
                    <XAxis dataKey="name" {...axisProps} />
                    <YAxis allowDecimals={false} {...axisProps} />
                    <Tooltip cursor={{ fill: "#f3f4f6" }} contentStyle={tooltipStyle} formatter={(v: number) => [v, "Consultas"]} />
                    <Bar dataKey="count" fill={SERIES_1} radius={[4, 4, 0, 0]} maxBarSize={40} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>

              <ChartCard
                title="Serviços mais procurados"
                table={{ head: ["Serviço", "Consultas"], rows: stats.services.map((s) => [s.name, s.count]) }}
              >
                {stats.services.length ? <HorizontalBars data={stats.services} /> : <p className="text-sm text-gray-500">Sem dados.</p>}
              </ChartCard>

              <ChartCard
                title="Particular × convênio"
                table={{ head: ["Atendimento", "Consultas"], rows: stats.plans.map((p) => [p.name, p.count]) }}
              >
                {stats.plans.length ? <HorizontalBars data={stats.plans} /> : <p className="text-sm text-gray-500">Sem dados.</p>}
              </ChartCard>
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}
