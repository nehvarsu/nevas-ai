"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileSearch,
  Filter,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { PolicyParams, ScoredUser } from "@/lib/optimizer";

interface InvestigatorBrief {
  source: "gemini" | "fallback";
  summary: string;
  riskRationale: string[];
  recommendedDisposition: "Block" | "Route to Checkup" | "Approve";
  confidence: "High" | "Medium" | "Low";
  nextAction: string;
}

interface Mode2BTriageProps {
  users: ScoredUser[];
  tTipping: number;
  tFraud: number;
  params: PolicyParams;
}

type QueueFilter = "all_flagged" | "day1_fraud" | "returning_ato" | "borderline";
type AnalystDisposition = "Block" | "Route to Checkup" | "Approve";

export default function Mode2BTriage({
  users,
  tTipping,
  tFraud,
  params,
}: Mode2BTriageProps) {
  const [queueFilter, setQueueFilter] = useState<QueueFilter>("all_flagged");
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [briefs, setBriefs] = useState<Record<string, InvestigatorBrief>>({});
  const [loadingBriefId, setLoadingBriefId] = useState<string | null>(null);
  const [dispositions, setDispositions] = useState<
    Record<string, AnalystDisposition>
  >({});

  // Safe parameter extraction across PolicyParams field-name variants
  const p = params as unknown as Record<string, number>;
  const fraudLoss = p.avgFraudLoss ?? p.fraudLoss ?? p.fraud_loss ?? 650;
  const reviewCap =
    p.reviewCapacityPortfolio ?? p.reviewCapacity ?? p.review_capacity ?? 2500;

  // 1. Segment Friction Monitor (live-synced to tTipping & tFraud)
  const segmentMetrics = useMemo(() => {
    const groups: Array<{ label: string; subset: ScoredUser[] }> = [
      {
        label: "VIP Tier",
        subset: users.filter((u) => u.customer_tier === "VIP"),
      },
      {
        label: "Plus Tier",
        subset: users.filter((u) => u.customer_tier === "Plus"),
      },
      {
        label: "Standard Tier",
        subset: users.filter((u) => u.customer_tier === "Standard"),
      },
      {
        label: "New Users (Day-1)",
        subset: users.filter((u) => u.is_new_user === 1),
      },
      {
        label: "Returning Members",
        subset: users.filter((u) => u.is_new_user === 0),
      },
    ];

    return groups.map(({ label, subset }) => {
      const total = subset.length || 1;
      let fastTrack = 0;
      let checkup = 0;
      let blocked = 0;

      for (const u of subset) {
        if (u.p_fraud >= tFraud) blocked++;
        else if (u.p_tipping >= tTipping) checkup++;
        else fastTrack++;
      }

      return {
        label,
        total: subset.length,
        fastTrackPct: (fastTrack / total) * 100,
        checkupPct: (checkup / total) * 100,
        blockedPct: (blocked / total) * 100,
      };
    });
  }, [users, tTipping, tFraud]);

  // 2. Flagged & Borderline Queue
  const flaggedAll = useMemo(
    () =>
      users
        .filter((u) => u.p_fraud >= tFraud)
        .sort((a, b) => b.p_fraud - a.p_fraud),
    [users, tFraud]
  );

  const visibleQueue = useMemo(() => {
    if (queueFilter === "day1_fraud") {
      return flaggedAll.filter((u) => u.is_new_user === 1).slice(0, 40);
    }
    if (queueFilter === "returning_ato") {
      return flaggedAll.filter((u) => u.is_new_user === 0).slice(0, 40);
    }
    if (queueFilter === "borderline") {
      return users
        .filter(
          (u) =>
            u.p_fraud >= Math.max(0.15, tFraud - 0.15) &&
            u.p_fraud < tFraud + 0.12
        )
        .sort(
          (a, b) => Math.abs(a.p_fraud - tFraud) - Math.abs(b.p_fraud - tFraud)
        )
        .slice(0, 40);
    }
    return flaggedAll.slice(0, 40);
  }, [flaggedAll, queueFilter, tFraud, users]);

  const selectedUser = useMemo(() => {
    if (selectedUserId) {
      return (
        users.find((u) => u.user_id === selectedUserId) ??
        visibleQueue[0] ??
        null
      );
    }
    return visibleQueue[0] ?? null;
  }, [selectedUserId, users, visibleQueue]);

  const portfolioFlagged = flaggedAll.length * 10;
  const capacityPct = Math.min(
    100,
    Math.round((portfolioFlagged / Math.max(1, reviewCap)) * 100)
  );

  const handleGenerateBrief = async (user: ScoredUser) => {
    setSelectedUserId(user.user_id);
    if (briefs[user.user_id]) return;

    setLoadingBriefId(user.user_id);
    try {
      const drivers = (user.top_shap_drivers ?? []).slice(0, 3).map((d) => ({
        label: d.label ?? d.feature,
        shapValue: d.shap_value,
      }));
      const res = await fetch("/api/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "investigator",
          userId: user.user_id,
          customerTier: user.customer_tier,
          isNewUser: user.is_new_user === 1,
          pFraud: user.p_fraud,
          pTipping: user.p_tipping,
          pTrusted: user.p_trusted,
          tFraud,
          estimatedExposure: fraudLoss,
          drivers,
        }),
      });
      const data: InvestigatorBrief = await res.json();
      setBriefs((prev) => ({ ...prev, [user.user_id]: data }));
    } finally {
      setLoadingBriefId(null);
    }
  };

  const activeBrief = selectedUser ? briefs[selectedUser.user_id] : null;
  const activeDisposition = selectedUser
    ? dispositions[selectedUser.user_id]
    : null;

  return (
    <div className="space-y-6">
      {/* Top Ops Capacity & Policy Banner */}
      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="text-xs text-slate-400">Active Policy Thresholds</div>
          <div className="mt-1 flex items-baseline gap-3">
            <span className="text-xl font-bold text-rose-300">
              t_fraud = {tFraud.toFixed(2)}
            </span>
            <span className="text-sm font-semibold text-amber-300">
              t_tip = {tTipping.toFixed(2)}
            </span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            Synced live from Mode 2A Executive Simulator
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="text-xs text-slate-400">
            Flagged Review Queue (Quarterly Scale)
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-bold text-white">
              {portfolioFlagged.toLocaleString()}
            </span>
            <span className="text-xs text-slate-400">
              / {reviewCap.toLocaleString()} capacity ({capacityPct}%)
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full ${
                capacityPct > 90 ? "bg-rose-500" : "bg-sky-400"
              }`}
              style={{ width: `${capacityPct}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="text-xs text-slate-400">
            Est. Fraud Exposure in Queue
          </div>
          <div className="mt-1 text-xl font-bold text-emerald-300">
            ${(portfolioFlagged * fraudLoss).toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            At ${fraudLoss.toLocaleString()} avg stipend/claim abuse loss
          </div>
        </div>
      </div>

      {/* Main Split: Flagged Case Queue + SHAP/Gemini Investigator Brief */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Flagged & Borderline Queue */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-rose-400" />
              <h2 className="text-sm font-semibold text-white">
                AI Ops Triage Queue ({flaggedAll.length} holdout flagged)
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Filter className="h-3.5 w-3.5 text-slate-400" />
              {(
                [
                  ["all_flagged", "All Flagged"],
                  ["day1_fraud", "Day-1 New"],
                  ["returning_ato", "Returning ATO"],
                  ["borderline", "Borderline"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setQueueFilter(key)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                    queueFilter === key
                      ? "bg-rose-500/20 text-rose-200 ring-1 ring-rose-400/40"
                      : "bg-slate-950/70 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 max-h-[430px] overflow-y-auto rounded-xl border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-950 text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-3 py-2.5">Account</th>
                  <th className="px-3 py-2.5">Cohort</th>
                  <th className="px-3 py-2.5">p_fraud</th>
                  <th className="px-3 py-2.5">Top SHAP Signal</th>
                  <th className="px-3 py-2.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {visibleQueue.map((u) => {
                  const isSelected = selectedUser?.user_id === u.user_id;
                  const topDriver = u.top_shap_drivers?.[0];
                  const disp = dispositions[u.user_id];
                  return (
                    <tr
                      key={u.user_id}
                      onClick={() => handleGenerateBrief(u)}
                      className={`cursor-pointer transition ${
                        isSelected
                          ? "bg-sky-500/15"
                          : "bg-slate-900/40 hover:bg-slate-800/60"
                      }`}
                    >
                      <td className="px-3 py-2.5 font-mono font-semibold text-white">
                        {u.user_id}
                        <div className="font-sans text-[10px] font-normal text-slate-400">
                          {u.customer_tier}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-medium ${
                            u.is_new_user === 1
                              ? "bg-amber-500/15 text-amber-300"
                              : "bg-slate-800 text-slate-300"
                          }`}
                        >
                          {u.is_new_user === 1 ? "Day-1 New" : "Returning"}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono font-bold text-rose-300">
                        {(u.p_fraud * 100).toFixed(0)}%
                      </td>
                      <td className="px-3 py-2.5 text-slate-300">
                        {topDriver ? topDriver.label ?? topDriver.feature : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {disp ? (
                          <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                            {disp}
                          </span>
                        ) : (
                          <span className="text-[11px] text-sky-400">
                            Review →
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: SHAP + Gemini Investigator Brief */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileSearch className="h-4 w-4 text-sky-400" />
              <h2 className="text-sm font-semibold text-white">
                SHAP + Gemini Investigator Brief
              </h2>
            </div>
            {activeBrief && (
              <span className="rounded-full border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] text-slate-300">
                {activeBrief.source === "gemini"
                  ? "Live Gemini 3.5 Flash-Lite"
                  : "Cached Fallback"}
              </span>
            )}
          </div>

          {!selectedUser ? (
            <div className="mt-8 text-center text-xs text-slate-400">
              Select a flagged account from the queue to inspect SHAP drivers
              and generate a Gemini Investigator Brief.
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {/* Account Header */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-mono text-sm font-bold text-white">
                      {selectedUser.user_id}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {selectedUser.customer_tier} Tier ·{" "}
                      {selectedUser.is_new_user === 1
                        ? "Day-1 Cold-Start"
                        : "Returning Member"}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-slate-400">
                      Fraud / Tipping
                    </div>
                    <div className="font-mono text-sm font-bold text-rose-300">
                      {Math.round(selectedUser.p_fraud * 100)}%{" "}
                      <span className="text-slate-500">/</span>{" "}
                      <span className="text-amber-300">
                        {Math.round(selectedUser.p_tipping * 100)}%
                      </span>
                    </div>
                  </div>
                </div>

                {/* Top 3 SHAP Drivers */}
                <div className="mt-3 space-y-1.5 border-t border-slate-800 pt-2.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Top XGBoost SHAP Drivers
                  </div>
                  {(selectedUser.top_shap_drivers ?? []).slice(0, 3).map((d) => (
                    <div
                      key={d.feature}
                      className="flex items-center justify-between text-xs text-slate-300"
                    >
                      <span>{d.label ?? d.feature}</span>
                      <span className="font-mono text-rose-300">
                        {d.shap_value >= 0 ? "+" : ""}
                        {d.shap_value.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Generate or Display Gemini Brief */}
              {!activeBrief && loadingBriefId !== selectedUser.user_id && (
                <button
                  onClick={() => handleGenerateBrief(selectedUser)}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-400 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-sky-300"
                >
                  <Sparkles className="h-4 w-4" />
                  Generate Gemini Investigator Brief
                </button>
              )}

              {loadingBriefId === selectedUser.user_id && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5 text-center text-xs text-slate-300">
                  Synthesizing SHAP attributions with Gemini 3.5 Flash-Lite...
                </div>
              )}

              {activeBrief && (
                <div className="space-y-3 rounded-xl border border-sky-500/30 bg-sky-950/20 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-sky-300">
                      AI Recommendation: {activeBrief.recommendedDisposition}
                    </span>
                    <span className="rounded bg-slate-950 px-2 py-0.5 text-[10px] text-slate-300">
                      {activeBrief.confidence} Confidence
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-200">
                    {activeBrief.summary}
                  </p>
                  <ul className="space-y-1 text-xs text-slate-300">
                    {activeBrief.riskRationale.map((r, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[11px] text-slate-300">
                    <strong className="text-white">Next Action:</strong>{" "}
                    {activeBrief.nextAction}
                  </div>
                </div>
              )}

              {/* Analyst Disposition Controls */}
              <div className="border-t border-slate-800 pt-3">
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Record Analyst Disposition
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(["Block", "Route to Checkup", "Approve"] as const).map(
                    (disp) => (
                      <button
                        key={disp}
                        onClick={() =>
                          setDispositions((prev) => ({
                            ...prev,
                            [selectedUser.user_id]: disp,
                          }))
                        }
                        className={`rounded-xl border px-2 py-2 text-[11px] font-semibold transition ${
                          activeDisposition === disp
                            ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                            : "border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700"
                        }`}
                      >
                        {disp}
                      </button>
                    )
                  )}
                </div>
                {activeDisposition && (
                  <div className="mt-2 flex items-center gap-1.5 text-xs text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Logged as <strong>{activeDisposition}</strong> for{" "}
                    {selectedUser.user_id}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Segment Friction Monitor */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-white">
              Segment Friction &amp; Governance Monitor
            </h2>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />{" "}
              Fast-Track
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Checkup
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Step-Up
              / Block
            </span>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {segmentMetrics.map((seg) => (
            <div key={seg.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-200">
                  {seg.label}{" "}
                  <span className="text-slate-500">
                    (n={(seg.total * 10).toLocaleString()})
                  </span>
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  Fast-Track {seg.fastTrackPct.toFixed(1)}% · Checkup{" "}
                  {seg.checkupPct.toFixed(1)}% · Block{" "}
                  <span className="text-rose-300">
                    {seg.blockedPct.toFixed(1)}%
                  </span>
                </span>
              </div>
              <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-950">
                <div
                  className="bg-emerald-400"
                  style={{ width: `${seg.fastTrackPct}%` }}
                />
                <div
                  className="bg-amber-400"
                  style={{ width: `${seg.checkupPct}%` }}
                />
                <div
                  className="bg-rose-500"
                  style={{ width: `${seg.blockedPct}%` }}
                />
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-xs text-slate-300">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>
            Governance check: Adjust sliders in <strong>Mode 2A</strong> (e.g.,{" "}
            <em>Fraud Spike</em>) and return here to verify VIP and New-User
            block rates stay within acceptable friction guardrails.
          </span>
        </div>
      </div>
    </div>
  );
}