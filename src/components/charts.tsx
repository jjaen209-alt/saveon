"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { monthLabel, won, wonShort } from "@/lib/format";

const axis = { fontSize: 12, fill: "#9ca3af" };
const tooltipStyle = { borderRadius: 12, border: "1px solid #e5e7eb", fontSize: 13, boxShadow: "0 4px 12px rgba(0,0,0,0.06)" };

export function CategoryDonut({ data }: { data: { name: string; amount: number; color: string }[] }) {
  const total = data.reduce((s, d) => s + d.amount, 0);
  return (
    <div className="relative h-56">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="amount" nameKey="name" innerRadius="62%" outerRadius="92%" paddingAngle={2} stroke="none" isAnimationActive={false}>
            {data.map((d) => (
              <Cell key={d.name} fill={d.color} />
            ))}
          </Pie>
          <Tooltip formatter={(v) => won(Number(v))} contentStyle={tooltipStyle} />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xs text-muted">합계</span>
        <span className="num text-lg font-extrabold">{wonShort(total)}</span>
      </div>
    </div>
  );
}

export function TrendBars({ data }: { data: { month: string; fixed: number; variable: number }[] }) {
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barSize={22}>
          <CartesianGrid vertical={false} stroke="#f1f5f9" />
          <XAxis dataKey="month" tickFormatter={(m: string) => `${Number(m.slice(5))}월`} tick={axis} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={(v: number) => wonShort(v).replace("원", "")} tick={axis} axisLine={false} tickLine={false} width={52} />
          <Tooltip formatter={(v) => won(Number(v))} labelFormatter={(m) => monthLabel(String(m))} contentStyle={tooltipStyle} cursor={{ fill: "#f8fafc" }} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="fixed" name="고정비" stackId="a" fill="#6366f1" radius={[0, 0, 4, 4]} isAnimationActive={false} />
          <Bar dataKey="variable" name="변동비" stackId="a" fill="#10b986" radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CumulativeLines({ data }: { data: { day: number; current: number | null; previous: number }[] }) {
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#f1f5f9" />
          <XAxis dataKey="day" tick={axis} axisLine={false} tickLine={false} tickFormatter={(d: number) => `${d}일`} interval={4} />
          <YAxis tickFormatter={(v: number) => wonShort(v).replace("원", "")} tick={axis} axisLine={false} tickLine={false} width={52} />
          <Tooltip formatter={(v) => won(Number(v))} labelFormatter={(d) => `${d}일까지 누적`} contentStyle={tooltipStyle} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          <Line type="monotone" dataKey="previous" name="지난달" stroke="#cbd5e1" strokeWidth={2} dot={false} isAnimationActive={false} />
          <Line type="monotone" dataKey="current" name="이번 달" stroke="#05966d" strokeWidth={2.5} dot={false} connectNulls={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CompareBars({ data }: { data: { name: string; current: number; previous: number }[] }) {
  return (
    <div style={{ height: Math.max(200, data.length * 44) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }} barGap={2} barSize={10}>
          <CartesianGrid horizontal={false} stroke="#f1f5f9" />
          <XAxis type="number" tickFormatter={(v: number) => wonShort(v).replace("원", "")} tick={axis} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="name" tick={{ ...axis, fill: "#4b5563" }} axisLine={false} tickLine={false} width={76} />
          <Tooltip formatter={(v) => won(Number(v))} contentStyle={tooltipStyle} cursor={{ fill: "#f8fafc" }} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="previous" name="지난달" fill="#cbd5e1" radius={[0, 4, 4, 0]} isAnimationActive={false} />
          <Bar dataKey="current" name="이번 달" fill="#10b986" radius={[0, 4, 4, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
