"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Activity, BarChart3, ShieldAlert, Smartphone } from "lucide-react";
import Mode2ASimulator from "@/components/Mode2ASimulator";
import {
  DEFAULT_POLICY_PARAMS,
  optimizePolicies,
  PolicyParams,
  ScoredPayload,
  ScoredUser,
} from "@/lib/optimizer";

type AppMode = "executive" | "consumer";
type ExecTab = "simulator" | "triage";

export default function HomePage() {
  const [mode, setMode] = useState<AppMode>("executive");
  const [execTab, setExecTab] = useState<ExecTab>("simulator");
  const [users, setUsers] = useState<ScoredUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [params, setParams] = useState<PolicyParams>(DEFAULT_POLICY_PARAMS);

  useEffect(() => {
    let active = true;
    fetch("/data/scored_users.json")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} loading scored_users.json`);
        return res.json();
      })
      .then((payload: ScoredPayload) => {
        if (!active) return;
        setUsers(payload.users ?? []);
        setLoading(false);
      })
      .catch((err: Error) => {
        if (!active) return;
        setError(err.message);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const optimization = useMemo(() => {
    if (users.length === 0) return null;
    return optimizePolicies(users, params);
  }, [users, params]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Dual-Mode Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-sky-500 font-bold text-slate-950 shadow-lg">
              N
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold tracking-tight text-white sm:text-base">
                  NeVAS AI
                </h1>
                <span className="rounded-md border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                  {mode === "executive" ? "DecisionOS" : "Consumer App"}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Preventive Care · Protection · Embedded Risk Engine
              </p>
            </div>
          </div>

          {/* 1-Tap Mode Switcher */}
          <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-1">
            <button
              onClick={() => setMode("consumer")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                mode === "consumer"
                  ? "bg-emerald-500 text-slate-950 shadow"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              Mode 1: Consumer
            </button>
            <button
              onClick={() => setMode("executive")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                mode === "executive"
                  ? "bg-sky-400 text-slate-950 shadow"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Mode 2: DecisionOS
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {loading && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-10 text-center text-sm text-slate-300">
            Loading 5,000 out-of-sample XGBoost + SHAP scored profiles...
          </div>
        )}

        {error && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-950/40 p-6 text-sm text-rose-200">
            Could not load <code className="font-mono">/data/scored_users.json</code>: {error}
          </div>
        )}

        {!loading && !error && optimization && mode === "executive" && (
          <div className="space-y-5">
            {/* Mode 2 Sub-Tabs */}
            <div className="flex gap-2 border-b border-slate-800 pb-3">
              <button
                onClick={() => setExecTab("simulator")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  execTab === "simulator"
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Activity className="h-3.5 w-3.5 text-emerald-400" />
                Mode 2A · Executive P&L Simulator
              </button>
              <button
                onClick={() => setExecTab("triage")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  execTab === "triage"
                    ? "bg-slate-800 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
                Mode 2B · AI Ops Triage & Governance (Day 6)
              </button>
            </div>

            {execTab === "simulator" ? (
              <Mode2ASimulator
                params={params}
                onChangeParams={setParams}
                result={optimization}
              />
            ) : (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-8 text-center">
                <h3 className="text-base font-semibold text-white">
                  Mode 2B: AI Ops Triage & Segment Friction Monitor
                </h3>
                <p className="mt-2 text-sm text-slate-400">
                  Scheduled for Day 6 — will surface the{" "}
                  <span className="font-semibold text-rose-300">
                    {optimization.bestNevas.blockedCasesPortfolio.toLocaleString()}
                  </span>{" "}
                  flagged cases under current policy (t_fraud ={" "}
                  {optimization.bestNevas.tFraud.toFixed(2)}) with SHAP + Gemini Investigator Briefs.
                </p>
              </div>
            )}
          </div>
        )}

        {!loading && !error && optimization && mode === "consumer" && (
          <div className="mx-auto max-w-md rounded-3xl border border-slate-800 bg-slate-900/80 p-6 text-center shadow-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
              <Smartphone className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-white">
              Mode 1: NeVAS Consumer Companion (Day 5)
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              Live cross-mode policy sync is already wired from DecisionOS:
            </p>
            <div className="mt-4 flex justify-center gap-3 text-xs">
              <span className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-amber-300">
                Checkup ≥ {optimization.bestNevas.tTipping?.toFixed(2)}
              </span>
              <span className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-rose-300">
                Step-Up ≥ {optimization.bestNevas.tFraud.toFixed(2)}
              </span>
            </div>
            <button
              onClick={() => setMode("executive")}
              className="mt-5 w-full rounded-xl bg-sky-400 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
            >
              Back to Mode 2A Executive Simulator
            </button>
          </div>
        )}
      </main>
    </div>
  );
}