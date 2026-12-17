"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  HeartPulse,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Zap,
} from "lucide-react";
import {
  CheckupAnswers,
  CheckupScoreResult,
  DemoPersonas,
  routeUser,
  scoreCheckupAnswers,
} from "@/lib/checkupScorer";

type PersonaKey = "cold_start" | "trusted" | "tipping" | "fraud";

interface ActionPlan {
  source: "gemini" | "fallback";
  headline: string;
  empathyNote: string;
  steps: Array<{ title: string; action: string; perk: string }>;
  recommendedPerk: string;
}

interface Mode1ConsumerAppProps {
  personas: DemoPersonas;
  tTipping: number;
  tFraud: number;
  onJumpToExecutive: () => void;
}

const DEFAULT_ANSWERS: CheckupAnswers = {
  sleepRecovery: 3,
  stressManageability: 2,
  routineConsistency: "slightly_down",
  preventiveCheckin: "not_yet",
  budgetPressure: "mild",
};

const PERSONA_TABS: Array<{ key: PersonaKey; label: string; sub: string }> = [
  { key: "cold_start", label: "New User", sub: "Day-1 Checkup" },
  { key: "trusted", label: "Trusted", sub: "1-Tap Fast-Track" },
  { key: "tipping", label: "Tipping Point", sub: "Preventive Care" },
  { key: "fraud", label: "Fraud / ATO", sub: "Step-Up Block" },
];

export default function Mode1ConsumerApp({
  personas,
  tTipping,
  tFraud,
  onJumpToExecutive,
}: Mode1ConsumerAppProps) {
  const [activePersona, setActivePersona] = useState<PersonaKey>("cold_start");
  const [answers, setAnswers] = useState<CheckupAnswers>(DEFAULT_ANSWERS);
  const [checkupResult, setCheckupResult] = useState<CheckupScoreResult | null>(null);
  const [plan, setPlan] = useState<ActionPlan | null>(null);
  const [loadingPlan, setLoadingPlan] = useState(false);
  const [perkActivated, setPerkActivated] = useState(false);
  const [stepUpRequested, setStepUpRequested] = useState(false);

  const selectedUser = useMemo(() => {
    if (activePersona === "trusted") return personas.trusted;
    if (activePersona === "tipping") return personas.tipping;
    if (activePersona === "fraud") return personas.fraud;
    return personas.coldStart;
  }, [activePersona, personas]);

  // Live Cross-Mode Policy Sync: evaluates the persona against Mode 2A thresholds
  const liveDecision = useMemo(() => {
    if (activePersona === "cold_start") {
      if (!checkupResult) return "checkup";
      return routeUser(checkupResult.pTipping, checkupResult.pFraud, tTipping, tFraud);
    }
    if (!selectedUser) return "checkup";
    return routeUser(selectedUser.p_tipping, selectedUser.p_fraud, tTipping, tFraud);
  }, [activePersona, checkupResult, selectedUser, tTipping, tFraud]);

  const handleSelectPersona = (key: PersonaKey) => {
    setActivePersona(key);
    setPlan(null);
    setCheckupResult(null);
    setPerkActivated(false);
    setStepUpRequested(false);
  };

  const fetchActionPlan = async (
    readinessScore: number,
    pTipping: number,
    drivers: Array<{ label: string; detail: string }>,
    personaLabel: string
  ) => {
    setLoadingPlan(true);
    try {
      const res = await fetch("/api/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ readinessScore, pTipping, drivers, personaLabel }),
      });
      const data: ActionPlan = await res.json();
      setPlan(data);
    } finally {
      setLoadingPlan(false);
    }
  };

  const handleRunCheckup = async () => {
    const scored = scoreCheckupAnswers(answers);
    setCheckupResult(scored);
    await fetchActionPlan(
      scored.readinessScore,
      scored.pTipping,
      scored.topDrivers.map((d) => ({ label: d.label, detail: d.detail })),
      activePersona === "cold_start" ? "Day-1 Cold-Start Member" : "Returning Tipping-Point Member"
    );
  };

  const handleGenerateTippingPlan = async () => {
    if (!selectedUser) return;
    const readiness = Math.max(15, 100 - selectedUser.risk_score);
    const drivers = (selectedUser.top_shap_drivers ?? []).slice(0, 3).map((d) => ({
      label: d.label ?? d.feature,
      detail: `SHAP impact ${d.shap_value >= 0 ? "+" : ""}${d.shap_value.toFixed(2)}`,
    }));
    await fetchActionPlan(readiness, selectedUser.p_tipping, drivers, "Returning Member");
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {/* 1-Tap Persona Preview Bar */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-3">
        <div className="mb-2 flex items-center justify-between px-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Preview Member Experience (Synced to DecisionOS)
          </span>
          <button
            onClick={onJumpToExecutive}
            className="text-[11px] font-medium text-sky-400 hover:text-sky-300"
          >
            t_tip {tTipping.toFixed(2)} · t_fraud {tFraud.toFixed(2)} →
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {PERSONA_TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => handleSelectPersona(tab.key)}
              className={`rounded-xl border px-3 py-2 text-left transition ${
                activePersona === tab.key
                  ? "border-emerald-400/60 bg-emerald-500/15 text-white"
                  : "border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700"
              }`}
            >
              <div className="text-xs font-semibold">{tab.label}</div>
              <div className="text-[10px] text-slate-400">{tab.sub}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Mobile App Frame */}
      <div className="overflow-hidden rounded-3xl border border-slate-800 bg-gradient-to-b from-slate-900 to-slate-950 shadow-2xl">
        {/* Status Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-slate-950/60 px-5 py-3 text-xs">
          <div className="flex items-center gap-2 text-slate-300">
            {liveDecision === "step_up" ? (
              <ShieldAlert className="h-4 w-4 text-rose-400" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
            )}
            <span>
              {activePersona === "cold_start"
                ? "Silent Day-1 Session Check: Passed"
                : `Member ${selectedUser?.user_id ?? "—"} · ${selectedUser?.customer_tier ?? "Standard"} Tier`}
            </span>
          </div>
          <RoutingBadge decision={liveDecision} />
        </div>

        <div className="p-5 sm:p-6">
          {/* PATH 1: 1-CLICK FAST-TRACK (TRUSTED & HEALTHY) */}
          {activePersona !== "cold_start" && liveDecision === "fast_track" && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                  <Zap className="h-3.5 w-3.5" /> Zero-Friction Fast-Track
                </div>
                <h2 className="mt-3 text-xl font-bold text-white">
                  You&apos;re Pre-Approved — 1-Tap Activate
                </h2>
                <p className="mt-1.5 text-sm text-slate-300">
                  Your cross-product trust profile across NeVAS Core, Care+, and Pay cleared our
                  instant threshold with zero forms required.
                </p>

                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <MiniStat label="Trust Prob" value={`${Math.round((selectedUser?.p_trusted ?? 0.94) * 100)}%`} />
                  <MiniStat label="Tipping Prob" value={`${Math.round((selectedUser?.p_tipping ?? 0.05) * 100)}%`} />
                  <MiniStat label="Fraud Prob" value={`${Math.round((selectedUser?.p_fraud ?? 0.01) * 100)}%`} />
                </div>

                <div className="mt-5 rounded-xl border border-slate-800 bg-slate-950/80 p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm font-semibold text-white">
                        NeVAS Care+ Protection &amp; $250 Wellness Stipend
                      </div>
                      <div className="text-xs text-slate-400">
                        Instant wallet deposit · No verification needed
                      </div>
                    </div>
                    <HeartPulse className="h-5 w-5 text-emerald-400" />
                  </div>

                  {!perkActivated ? (
                    <button
                      onClick={() => setPerkActivated(true)}
                      className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
                    >
                      1-Tap Activate Perk <ArrowRight className="h-4 w-4" />
                    </button>
                  ) : (
                    <div className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 py-3 text-sm font-semibold text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" /> Activated! $250 Ready in NeVAS Pay
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* PATH 3: STEP-UP / INTEGRITY FRICTION (FRAUD / ABUSE) */}
          {liveDecision === "step_up" && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-rose-500/35 bg-rose-950/30 p-5">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-300">
                  <Lock className="h-3.5 w-3.5" /> Account Protection Triggered
                </div>
                <h2 className="mt-3 text-xl font-bold text-white">
                  Quick Identity Verification Required
                </h2>
                <p className="mt-1.5 text-sm text-slate-300">
                  We noticed unusual activity on this payout request (Fraud Probability{" "}
                  <span className="font-semibold text-rose-300">
                    {Math.round((selectedUser?.p_fraud ?? 0.85) * 100)}%
                  </span>{" "}
                  ≥ active threshold{" "}
                  <span className="font-semibold text-rose-300">{Math.round(tFraud * 100)}%</span>).
                  Instant stipend disbursement is paused to protect your account.
                </p>

                {selectedUser?.top_shap_drivers && selectedUser.top_shap_drivers.length > 0 && (
                  <div className="mt-4 rounded-xl border border-rose-500/20 bg-slate-950/70 p-3.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-300">
                      Model Signals Routed to Ops Triage (Mode 2B)
                    </div>
                    <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
                      {selectedUser.top_shap_drivers.slice(0, 3).map((d) => (
                        <li key={d.feature} className="flex items-center justify-between">
                          <span>{d.label ?? d.feature}</span>
                          <span className="font-mono text-rose-300">
                            {d.shap_value >= 0 ? "+" : ""}
                            {d.shap_value.toFixed(2)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {!stepUpRequested ? (
                  <button
                    onClick={() => setStepUpRequested(true)}
                    className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-rose-500 py-3 text-sm font-semibold text-white transition hover:bg-rose-400"
                  >
                    <UserCheck className="h-4 w-4" /> Verify Identity with Government ID
                  </button>
                ) : (
                  <div className="mt-5 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3.5 text-center text-xs text-amber-200">
                    Verification link sent. Case queued in <strong>Mode 2B AI Ops Triage</strong> for
                    investigator review.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PATH 2: RETURNING TIPPING POINTER (PREVENTIVE INTERVENTION) */}
          {activePersona === "tipping" && liveDecision === "checkup" && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-5">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-2.5 py-1 text-[11px] font-semibold text-amber-300">
                  <Sparkles className="h-3.5 w-3.5" /> Proactive Preventive Support
                </div>
                <h2 className="mt-3 text-xl font-bold text-white">
                  Let&apos;s Check In Before Stress Turns Into a Claim
                </h2>
                <p className="mt-1.5 text-sm text-slate-300">
                  Your account shows rising stress signals (Tipping Probability{" "}
                  <span className="font-semibold text-amber-300">
                    {Math.round((selectedUser?.p_tipping ?? 0.52) * 100)}%
                  </span>{" "}
                  ≥ {Math.round(tTipping * 100)}%, Fraud risk low). Instead of blocking perks, NeVAS
                  unlocks a tailored preventive plan.
                </p>

                {selectedUser?.top_shap_drivers && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {selectedUser.top_shap_drivers.slice(0, 3).map((d) => (
                      <span
                        key={d.feature}
                        className="rounded-lg border border-amber-400/25 bg-slate-950/70 px-2.5 py-1 text-xs text-amber-200"
                      >
                        {d.label ?? d.feature}
                      </span>
                    ))}
                  </div>
                )}

                {!plan && (
                  <button
                    onClick={handleGenerateTippingPlan}
                    disabled={loadingPlan}
                    className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 py-3 text-sm font-semibold text-slate-950 transition hover:bg-amber-300 disabled:opacity-60"
                  >
                    <Sparkles className="h-4 w-4" />
                    {loadingPlan ? "Building Gemini Action Plan..." : "Generate My 3-Step Preventive Plan"}
                  </button>
                )}
              </div>

              {plan && <ActionPlanCard plan={plan} />}
            </div>
          )}

          {/* PATH 0: DEFAULT COLD-START 5-QUESTION READINESS CHECKUP */}
          {activePersona === "cold_start" && (
            <div className="space-y-5">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/10 px-2.5 py-1 text-[11px] font-semibold text-sky-300">
                  <HeartPulse className="h-3.5 w-3.5" /> 60-Second Readiness Checkup · Zero PII Stored
                </div>
                <h2 className="mt-2.5 text-xl font-bold text-white">
                  Welcome to NeVAS AI
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  Answer 5 quick questions mapped to our top ML signals to generate your Day-1
                  Readiness Score, Gemini Preventive Action Plan, and starter perks.
                </p>
              </div>

              {!checkupResult ? (
                <div className="space-y-4">
                  {/* Q1: Sleep Recovery */}
                  <QuestionBlock
                    num={1}
                    feature="sleep_recovery_score"
                    question="How would you rate your energy and sleep recovery over the past two weeks?"
                  >
                    <div className="grid grid-cols-5 gap-2">
                      {([1, 2, 3, 4, 5] as const).map((n) => (
                        <button
                          key={n}
                          onClick={() => setAnswers({ ...answers, sleepRecovery: n })}
                          className={`rounded-xl border py-2 text-xs font-semibold transition ${
                            answers.sleepRecovery === n
                              ? "border-sky-400 bg-sky-500/20 text-white"
                              : "border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700"
                          }`}
                        >
                          {n}
                          <div className="text-[9px] font-normal text-slate-400">
                            {n === 1 ? "Exhausted" : n === 5 ? "Recharged" : ""}
                          </div>
                        </button>
                      ))}
                    </div>
                  </QuestionBlock>

                  {/* Q2: Stress Manageability */}
                  <QuestionBlock
                    num={2}
                    feature="self_reported_stress_index"
                    question="How manageable has your day-to-day stress or workload felt lately?"
                  >
                    <div className="grid grid-cols-5 gap-2">
                      {([1, 2, 3, 4, 5] as const).map((n) => (
                        <button
                          key={n}
                          onClick={() => setAnswers({ ...answers, stressManageability: n })}
                          className={`rounded-xl border py-2 text-xs font-semibold transition ${
                            answers.stressManageability === n
                              ? "border-sky-400 bg-sky-500/20 text-white"
                              : "border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700"
                          }`}
                        >
                          {n}
                          <div className="text-[9px] font-normal text-slate-400">
                            {n === 1 ? "Overwhelmed" : n === 5 ? "Balanced" : ""}
                          </div>
                        </button>
                      ))}
                    </div>
                  </QuestionBlock>

                  {/* Q3: Wellness Engagement Delta */}
                  <QuestionBlock
                    num={3}
                    feature="wellness_engagement_delta_30d"
                    question="Have you kept up with your usual wellness routines or movement this month?"
                  >
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          ["dropped", "Dropped sharply"],
                          ["slightly_down", "Slightly down"],
                          ["steady", "Steady"],
                        ] as const
                      ).map(([val, lbl]) => (
                        <button
                          key={val}
                          onClick={() => setAnswers({ ...answers, routineConsistency: val })}
                          className={`rounded-xl border px-2 py-2.5 text-xs font-medium transition ${
                            answers.routineConsistency === val
                              ? "border-sky-400 bg-sky-500/20 text-white"
                              : "border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700"
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </QuestionBlock>

                  {/* Q4: Preventive Check-ins */}
                  <QuestionBlock
                    num={4}
                    feature="preventive_checkins_90d"
                    question="Have you completed a preventive check-in or routine care visit in the last 90 days?"
                  >
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          ["not_yet", "Not yet"],
                          ["scheduled", "Scheduled"],
                          ["yes", "Yes"],
                        ] as const
                      ).map(([val, lbl]) => (
                        <button
                          key={val}
                          onClick={() => setAnswers({ ...answers, preventiveCheckin: val })}
                          className={`rounded-xl border px-2 py-2.5 text-xs font-medium transition ${
                            answers.preventiveCheckin === val
                              ? "border-sky-400 bg-sky-500/20 text-white"
                              : "border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700"
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </QuestionBlock>

                  {/* Q5: Financial Stress Proxy */}
                  <QuestionBlock
                    num={5}
                    feature="missed_payments_6m"
                    question="Are you navigating any upcoming out-of-pocket care costs or budget pressure?"
                  >
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          ["none", "None"],
                          ["mild", "Mild"],
                          ["significant", "Significant"],
                        ] as const
                      ).map(([val, lbl]) => (
                        <button
                          key={val}
                          onClick={() => setAnswers({ ...answers, budgetPressure: val })}
                          className={`rounded-xl border px-2 py-2.5 text-xs font-medium transition ${
                            answers.budgetPressure === val
                              ? "border-sky-400 bg-sky-500/20 text-white"
                              : "border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700"
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </QuestionBlock>

                  <button
                    onClick={handleRunCheckup}
                    disabled={loadingPlan}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 to-sky-400 py-3.5 text-sm font-bold text-slate-950 shadow-lg transition hover:opacity-95"
                  >
                    <Sparkles className="h-4 w-4" />
                    Get My Day-1 Score &amp; Gemini Action Plan
                  </button>
                </div>
              ) : (
                <div className="space-y-5">
                  {/* Live Day-1 Score Card */}
                  <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-5">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs text-slate-400">Your Day-1 Readiness Score</div>
                        <div className="mt-1 flex items-baseline gap-2">
                          <span className="text-4xl font-bold text-white">
                            {checkupResult.readinessScore}
                          </span>
                          <span className="text-sm text-slate-400">/ 100</span>
                        </div>
                      </div>
                      <button
                        onClick={() => {
                          setCheckupResult(null);
                          setPlan(null);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:text-white"
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Retake
                      </button>
                    </div>

                    <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                      <MiniStat label="Trusted" value={`${Math.round(checkupResult.pTrusted * 100)}%`} />
                      <MiniStat label="Tipping" value={`${Math.round(checkupResult.pTipping * 100)}%`} />
                      <MiniStat label="Session Risk" value={`${Math.round(checkupResult.pFraud * 100)}%`} />
                    </div>

                    <div className="mt-4 space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Top Signals Driving Your Plan
                      </div>
                      {checkupResult.topDrivers.map((d) => (
                        <div
                          key={d.feature}
                          className="flex items-center justify-between rounded-lg bg-slate-900/90 px-3 py-2 text-xs"
                        >
                          <span className="font-medium text-slate-200">{d.label}</span>
                          <span className="text-slate-400">{d.detail}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {loadingPlan && (
                    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 text-center text-xs text-slate-300">
                      Generating your personalized 3-step Gemini Preventive Action Plan...
                    </div>
                  )}

                  {plan && <ActionPlanCard plan={plan} />}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function QuestionBlock({
  num,
  feature,
  question,
  children,
}: {
  num: number;
  feature: string;
  question: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-slate-800/90 bg-slate-900/50 p-4">
      <div className="mb-2.5 flex items-start justify-between gap-2">
        <p className="text-xs font-medium leading-snug text-slate-100">
          <span className="mr-1.5 text-sky-400">Q{num}.</span>
          {question}
        </p>
        <span className="hidden shrink-0 rounded bg-slate-950 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 sm:inline">
          {feature}
        </span>
      </div>
      {children}
    </div>
  );
}

function ActionPlanCard({ plan }: { plan: ActionPlan }) {
  return (
    <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-slate-900 to-emerald-950/30 p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
          <Sparkles className="h-3.5 w-3.5" /> Personalized Preventive Action Plan
        </span>
        <span className="rounded-full border border-slate-700 bg-slate-950/80 px-2 py-0.5 text-[10px] text-slate-400">
          {plan.source === "gemini" ? "Live Gemini 3.5 Flash-Lite" : "Cached Fallback"}
        </span>
      </div>

      <h3 className="mt-2.5 text-base font-bold text-white">{plan.headline}</h3>
      <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{plan.empathyNote}</p>

      <div className="mt-4 space-y-2.5">
        {plan.steps.map((s, idx) => (
          <div
            key={idx}
            className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-white">
                {idx + 1}. {s.title}
              </div>
              <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                {s.perk}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">{s.action}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 flex items-center gap-2 rounded-xl border border-sky-400/25 bg-sky-500/10 px-3.5 py-2.5 text-xs text-sky-200">
        <AlertTriangle className="h-4 w-4 shrink-0 text-sky-300" />
        <span>
          <strong>Unlocked Perk:</strong> {plan.recommendedPerk}
        </span>
      </div>
    </div>
  );
}

function RoutingBadge({ decision }: { decision: "fast_track" | "checkup" | "step_up" }) {
  if (decision === "fast_track") {
    return (
      <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
        Path: 1-Click Fast-Track
      </span>
    );
  }
  if (decision === "step_up") {
    return (
      <span className="rounded-full border border-rose-400/35 bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-300">
        Path: Step-Up / Block
      </span>
    );
  }
  return (
    <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
      Path: Preventive Checkup
    </span>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/80 px-2 py-2">
      <div className="text-[10px] text-slate-400">{label}</div>
      <div className="mt-0.5 text-sm font-bold text-white">{value}</div>
    </div>
  );
}