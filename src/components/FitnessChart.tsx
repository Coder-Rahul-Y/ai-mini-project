"use client";
import {
  Line,
  LineChart,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
} from "recharts";
import { useSimStore } from "../store/useSimStore";

export default function FitnessChart() {
  const history = useSimStore((s) => s.history);
  const data = history.map((h) => ({
    gen: h.generation,
    best: Number(h.best.toFixed(3)),
    avg: Number(h.avg.toFixed(3)),
  }));

  if (data.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-slate-400">
        No generations yet — press Evolve.
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
        <XAxis dataKey="gen" label={{ value: "Generation", position: "insideBottom", offset: -2 }} />
        <YAxis label={{ value: "Fitness", angle: -90, position: "insideLeft" }} />
        <Tooltip />
        <Legend />
        <Line type="monotone" dataKey="best" stroke="#6366f1" dot={false} strokeWidth={2} />
        <Line type="monotone" dataKey="avg" stroke="#22c55e" dot={false} strokeWidth={2} />
      </LineChart>
    </ResponsiveContainer>
  );
}
