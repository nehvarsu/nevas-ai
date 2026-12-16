"use client";

import React from "react";
import {
  TrendingUp,
  ShieldCheck,
  Sparkles,
  Users,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import {
  DEFAULT_POLICY_PARAMS,
  OptimizationOutput,
  PolicyParams,
} from "@/lib/optimizer";

interface Mode2ASimulatorProps {
  params: PolicyParams;
  onChangeParams: (next: PolicyParams) => void;
  result: OptimizationOutput;
}

const fmtCurrency = (val: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(val);

const PRESETS: Array<{ label: string; badge: string; patch: Partial<PolicyParams> }> = [
  { label: "Default Baseline", badge: "$650 / 2.5k Cap", patch: DEFAULT_POLICY_PARAMS },
  { label: "Fraud Spike", badge: "$1,200 Fraud", patch: { ...DEFAULT_POLICY_PARAMS, fraudLoss: 1200 } },
  { label: "VIP Protection", badge: "$750 FP Churn", patch: { ...DEFAULT_POLICY_PARAMS, fpChurnCost: 750 } },
  { label: "Tight Ops Queue", badge: "1,200 Cap", patch: { ...DEFAULT_POLICY_PARAMS, reviewCapacityPortfolio: 1200 } },
];

export default function Mode2ASimulator({
  params,
  onChangeParams,
  result,
}: Mode2ASimulatorProps) {
  const { bestBinary, bestNevas, deltaSavings, liftPct } = result;
  const queueUtilPct = Math.min(
    100,
    Math.round((bestNevas.blockedCasesPortfolio / params.reviewCapacityPortfolio) * 100)
  );

  return (
    <div className="space-y-6">
      {/* Executive Headline Banner */}
      <div className="rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/40 p-6 shadow-xl">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" />
              Out-of-Sample Holdout (N = 5,000 → 50,000 Quarterly Portfolio)
            </div>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight text-white md:text-3xl">
              {fmtCurrency(bestNevas.netQuarterlySavings)}{" "}
              <span className="text-base font-normal text-slate-400">/ quarter net savings</span>
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              <span className="font-semibold text-emerald-400">
                +{fmtCurrency(deltaSavings)} (+{liftPct}%)
              </span>{" "}
              over an optimized binary Approve/Block baseline ({fmtCurrency(bestBinary.netQuarterlySavings)}).
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3">
              <div className="text-[11px] uppercase tracking-wider text-amber-300/90">
                Optimal Threshold 1 (Tipping)
              </div>
              <div className="mt-0.5 text-2xl font-bold text-amber-300">
                t<sub>tip</sub> = {bestNevas.tTipping?.toFixed(2)}
              </div>
            </div>
            <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-3">
              <div className="text-[11px] uppercase tracking-wider text-rose-300/90">
                Optimal Threshold 2 (Fraud)
              </div>
              <div className="mt-0.5 text-2xl font-bold text-rose-300">
                t<sub>fraud</sub> = {bestNevas.tFraud.toFixed(2)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main 2-Column Workspace: Left Controls | Right KPIs & Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Interactive P&L Sliders */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <SlidersHorizontal className="h-4 w-4 text-sky-400" />
              Cost & Capacity Controls
            </div>
            <button
              onClick={() => onChangeParams(DEFAULT_POLICY_PARAMS)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-300 transition hover:border-slate-600 hover:text-white"
            >
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          </div>

          {/* 1-Click Scenario Stress Tests */}
          <div className="mt-4 grid grid-cols-2 gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                onClick={() => onChangeParams({ ...params, ...p.patch })}
                className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-left transition hover:border-sky-500/50 hover:bg-slate-800/80"
              >
                <div className="text-xs font-medium text-slate-100">{p.label}</div>
                <div className="text-[11px] text-slate-400">{p.badge}</div>
              </button>
            ))}
          </div>

          <div className="mt-5 space-y-5">
            <SliderControl
              label="Avg Fraud / Stipend Abuse Loss"
              value={params.fraudLoss}
              display={fmtCurrency(params.fraudLoss)}
              min={200}
              max={1500}
              step={50}
              onChange={(v) => onChangeParams({ ...params, fraudLoss: v })}
            />
            <SliderControl
              label="Avg Preventable Care Claim Cost"
              value={params.claimCost}
              display={fmtCurrency(params.claimCost)}
              min={800}
              max={3500}
              step={100}
              hint={`25% claim-delay effectiveness = ${fmtCurrency(params.claimCost * params.claimDelayRate)} saved/catch`}
              onChange={(v) => onChangeParams({ ...params, claimCost: v })}
            />
            <SliderControl
              label="False-Positive Churn Cost (LTV Loss)"
              value={params.fpChurnCost}
              display={fmtCurrency(params.fpChurnCost)}
              min={150}
              max={900}
              step={30}
              onChange={(v) => onChangeParams({ ...params, fpChurnCost: v })}
            />
            <SliderControl
              label="Quarterly Ops Review Capacity"
              value={params.reviewCapacityPortfolio}
              display={`${params.reviewCapacityPortfolio.toLocaleString()} cases`}
              min={800}
              max={5000}
              step={100}
              hint={`Current queue utilization: ${bestNevas.blockedCasesPortfolio.toLocaleString()} / ${params.reviewCapacityPortfolio.toLocaleString()} (${queueUtilPct}%)`}
              onChange={(v) => onChangeParams({ ...params, reviewCapacityPortfolio: v })}
            />
          </div>
        </section>

        {/* Right: KPI Cards, Routing Distribution & P&L Table */}
        <section className="space-y-6 lg:col-span-7">
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <KpiCard
              icon={<TrendingUp className="h-4 w-4 text-emerald-400" />}
              label="Claims Caught"
              value={`${bestNevas.claimCatchPct}%`}
              sub="vs. 0% binary"
            />
            <KpiCard
              icon={<ShieldCheck className="h-4 w-4 text-sky-400" />}
              label="Fraud Capture"
              value={`${bestNevas.fraudCapturePct}%`}
              sub={`FP Block: ${bestNevas.fpBlockRatePct}%`}
            />
            <KpiCard
              icon={<Sparkles className="h-4 w-4 text-amber-400" />}
              label="1-Click Fast-Track"
              value={`${bestNevas.fastTrackPct}%`}
              sub={`Checkup: ${bestNevas.checkupPct}%`}
            />
            <KpiCard
              icon={<Users className="h-4 w-4 text-violet-400" />}
              label="Projected CSAT"
              value={`${bestNevas.csatScore}`}
              sub={`Binary: ${bestBinary.csatScore}`}
            />
          </div>

          {/* 3-Path Portfolio Routing Bar */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-300">
              <span>Live Portfolio Routing Distribution (Synced to Mode 1)</span>
              <span className="text-slate-400">50,000 Quarterly Members</span>
            </div>
            <div className="mt-3 flex h-4 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                style={{ width: `${bestNevas.fastTrackPct}%` }}
                className="bg-emerald-500 transition-all duration-200"
                title={`1-Click Fast-Track: ${bestNevas.fastTrackPct}%`}
              />
              <div
                style={{ width: `${bestNevas.checkupPct}%` }}
                className="bg-amber-400 transition-all duration-200"
                title={`Tipping Point Checkup: ${bestNevas.checkupPct}%`}
              />
              <div
                style={{ width: `${bestNevas.blockedPct}%` }}
                className="bg-rose-500 transition-all duration-200"
                title={`Step-Up / Block: ${bestNevas.blockedPct}%`}
              />
            </div>
            <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-300">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                1-Click Fast-Track ({bestNevas.fastTrackPct}%)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                Preventive Checkup ({bestNevas.checkupPct}%)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                Step-Up / Review ({bestNevas.blockedPct}% · {bestNevas.blockedCasesPortfolio.toLocaleString()} cases)
              </span>
            </div>
          </div>

          {/* Side-by-Side P&L Comparison Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/80">
            <div className="border-b border-slate-800 px-5 py-3 text-sm font-semibold text-white">
              Quarterly P&L Breakdown: Binary Baseline vs. NeVAS 2-Threshold Policy
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950/60 text-slate-400">
                  <tr>
                    <th className="px-5 py-3 font-medium">P&L Line Item</th>
                    <th className="px-4 py-3 text-right font-medium">Binary Baseline</th>
                    <th className="px-5 py-3 text-right font-medium text-emerald-300">
                      NeVAS 2-Threshold
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-slate-200">
                  <tr>
                    <td className="px-5 py-2.5">Fraud Loss Prevented</td>
                    <td className="px-4 py-2.5 text-right">{fmtCurrency(bestBinary.fraudSaved)}</td>
                    <td className="px-5 py-2.5 text-right font-medium">{fmtCurrency(bestNevas.fraudSaved)}</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-2.5">Preventable Care Claims Delayed</td>
                    <td className="px-4 py-2.5 text-right text-slate-500">$0</td>
                    <td className="px-5 py-2.5 text-right font-medium text-emerald-400">
                      +{fmtCurrency(bestNevas.claimSaved)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-2.5">False-Positive Churn Cost</td>
                    <td className="px-4 py-2.5 text-right text-rose-400">
                      -{fmtCurrency(bestBinary.fpChurnLoss)}
                    </td>
                    <td className="px-5 py-2.5 text-right text-rose-400">
                      -{fmtCurrency(bestNevas.fpChurnLoss)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-5 py-2.5">Checkup Program & UX Cost</td>
                    <td className="px-4 py-2.5 text-right text-slate-500">$0</td>
                    <td className="px-5 py-2.5 text-right text-amber-300">
                      -{fmtCurrency(bestNevas.checkupCost)}
                    </td>
                  </tr>
                  <tr className="bg-slate-950/50 font-semibold text-white">
                    <td className="px-5 py-3">Net Quarterly Savings</td>
                    <td className="px-4 py-3 text-right">{fmtCurrency(bestBinary.netQuarterlySavings)}</td>
                    <td className="px-5 py-3 text-right text-emerald-400">
                      {fmtCurrency(bestNevas.netQuarterlySavings)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function SliderControl({
  label,
  value,
  display,
  min,
  max,
  step,
  hint,
  onChange,
}: {
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  hint?: string;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-200">{label}</span>
        <span className="font-semibold text-sky-300">{display}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-2 h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-700 accent-sky-400"
      />
      {hint && <p className="mt-1 text-[11px] text-slate-400">{hint}</p>}
    </div>
  );
}

function KpiCard({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-slate-400">{label}</span>
        {icon}
      </div>
      <div className="mt-2 text-xl font-bold text-white">{value}</div>
      <div className="mt-0.5 text-[11px] text-slate-400">{sub}</div>
    </div>
  );
}