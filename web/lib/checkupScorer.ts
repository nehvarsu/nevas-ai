import { ScoredPayload, ScoredUser } from "./optimizer";

export interface CheckupAnswers {
  sleepRecovery: 1 | 2 | 3 | 4 | 5;          // 1=Exhausted -> 5=Recharged
  stressManageability: 1 | 2 | 3 | 4 | 5;    // 1=Overwhelmed -> 5=Balanced
  routineConsistency: "dropped" | "slightly_down" | "steady";
  preventiveCheckin: "not_yet" | "scheduled" | "yes";
  budgetPressure: "significant" | "mild" | "none";
}

export interface ReadinessDriver {
  feature: string;
  label: string;
  impact: "high" | "moderate" | "positive";
  detail: string;
}

export interface CheckupScoreResult {
  readinessScore: number; // 0-100 (higher = healthier / lower risk)
  pTrusted: number;
  pTipping: number;
  pFraud: number;
  riskScore: number;
  mappedFeatures: {
    sleep_recovery_score: number;
    self_reported_stress_index: number;
    wellness_engagement_delta_30d: number;
    preventive_checkins_90d: number;
    missed_payments_6m: number;
  };
  topDrivers: ReadinessDriver[];
}

export type RoutingDecision = "fast_track" | "checkup" | "step_up";

export function routeUser(
  pTipping: number,
  pFraud: number,
  tTipping: number,
  tFraud: number
): RoutingDecision {
  if (pFraud >= tFraud) return "step_up";
  if (pTipping >= tTipping) return "checkup";
  return "fast_track";
}

/**
 * Lightweight TypeScript scorer calibrated to offline XGBoost feature weights
 * for Day-1 Cold-Start & Tipping-Pointer checkup submissions.
 */
export function scoreCheckupAnswers(answers: CheckupAnswers): CheckupScoreResult {
  // 1. Map consumer answers to locked ML feature scales
  const sleep_recovery_score = 35 + answers.sleepRecovery * 12; // 47..95
  const self_reported_stress_index = 11 - answers.stressManageability * 2; // 9..1
  const wellness_engagement_delta_30d =
    answers.routineConsistency === "dropped"
      ? -0.55
      : answers.routineConsistency === "slightly_down"
      ? -0.22
      : 0.05;
  const preventive_checkins_90d =
    answers.preventiveCheckin === "yes"
      ? 6
      : answers.preventiveCheckin === "scheduled"
      ? 3
      : 0;
  const missed_payments_6m =
    answers.budgetPressure === "significant"
      ? 2
      : answers.budgetPressure === "mild"
      ? 1
      : 0;

  // 2. Calibrated log-odds contribution for Tipping-Pointer risk
  const sleepRisk = (5 - answers.sleepRecovery) * 0.48;
  const stressRisk = (5 - answers.stressManageability) * 0.52;
  const routineRisk =
    answers.routineConsistency === "dropped"
      ? 0.95
      : answers.routineConsistency === "slightly_down"
      ? 0.42
      : -0.25;
  const checkupRisk =
    answers.preventiveCheckin === "not_yet"
      ? 0.55
      : answers.preventiveCheckin === "scheduled"
      ? 0.15
      : -0.35;
  const budgetRisk =
    answers.budgetPressure === "significant"
      ? 0.72
      : answers.budgetPressure === "mild"
      ? 0.3
      : -0.2;

  const logit = -2.35 + sleepRisk + stressRisk + routineRisk + checkupRisk + budgetRisk;
  const pTippingRaw = 1 / (1 + Math.exp(-logit));
  const pFraud = 0.02; // Clean Day-1 session passed Silent Session Check
  const pTipping = Math.min(0.92, Math.max(0.04, Number(pTippingRaw.toFixed(2))));
  const pTrusted = Number(Math.max(0.06, 1 - pTipping - pFraud).toFixed(2));
  const riskScore = Math.round(100 * (1 - pTrusted));
  const readinessScore = Math.max(12, Math.min(98, 100 - riskScore));

  // 3. Rank human-readable drivers for UI + Gemini prompt grounding
  const scoredDrivers: Array<{ weight: number; driver: ReadinessDriver }> = [
    {
      weight: sleepRisk,
      driver: {
        feature: "sleep_recovery_score",
        label: "Sleep & Energy Recovery",
        impact: sleepRisk >= 1.2 ? "high" : sleepRisk >= 0.5 ? "moderate" : "positive",
        detail: `Recovery index ${sleep_recovery_score}/100`,
      },
    },
    {
      weight: stressRisk,
      driver: {
        feature: "self_reported_stress_index",
        label: "Daily Stress & Workload",
        impact: stressRisk >= 1.2 ? "high" : stressRisk >= 0.5 ? "moderate" : "positive",
        detail: `Stress level ${self_reported_stress_index}/10`,
      },
    },
    {
      weight: routineRisk,
      driver: {
        feature: "wellness_engagement_delta_30d",
        label: "30-Day Routine Momentum",
        impact: routineRisk >= 0.8 ? "high" : routineRisk >= 0.3 ? "moderate" : "positive",
        detail:
          answers.routineConsistency === "dropped"
            ? "Sharp 30-day drop (-55%)"
            : answers.routineConsistency === "slightly_down"
            ? "Slight 30-day dip (-22%)"
            : "Steady habit momentum",
      },
    },
    {
      weight: checkupRisk,
      driver: {
        feature: "preventive_checkins_90d",
        label: "Preventive Care Cadence",
        impact: checkupRisk >= 0.5 ? "high" : checkupRisk > 0 ? "moderate" : "positive",
        detail:
          answers.preventiveCheckin === "not_yet"
            ? "No routine check-in in 90 days"
            : answers.preventiveCheckin === "scheduled"
            ? "Upcoming check-in scheduled"
            : "Up-to-date preventive check-in",
      },
    },
    {
      weight: budgetRisk,
      driver: {
        feature: "missed_payments_6m",
        label: "Care Budget Pressure",
        impact: budgetRisk >= 0.6 ? "high" : budgetRisk > 0 ? "moderate" : "positive",
        detail:
          answers.budgetPressure === "significant"
            ? "High upcoming out-of-pocket pressure"
            : answers.budgetPressure === "mild"
            ? "Mild care-budget pressure"
            : "Comfortable care budget",
      },
    },
  ];

  const topDrivers = scoredDrivers
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 3)
    .map((x) => x.driver);

  return {
    readinessScore,
    pTrusted,
    pTipping,
    pFraud,
    riskScore,
    mappedFeatures: {
      sleep_recovery_score,
      self_reported_stress_index,
      wellness_engagement_delta_30d,
      preventive_checkins_90d,
      missed_payments_6m,
    },
    topDrivers,
  };
}

export interface DemoPersonas {
  coldStart: ScoredUser | null;
  trusted: ScoredUser | null;
  tipping: ScoredUser | null;
  fraud: ScoredUser | null;
}

export function resolveDemoPersonas(payload: ScoredPayload): DemoPersonas {
  const users = payload.users ?? [];
  const byId = new Map(users.map((u) => [u.user_id, u]));
  const ids = payload.demo_personas ?? {};

  const pickByKey = (keys: string[]) => {
    for (const k of keys) {
      if (ids[k] && byId.has(ids[k])) return byId.get(ids[k])!;
    }
    return null;
  };

  const coldStart =
    pickByKey(["cold_start", "new_user", "day1_clean"]) ??
    byId.get("NV_05248") ??
    users.find((u) => u.is_new_user === 1 && u.p_fraud < 0.15) ??
    null;

  const trusted =
    pickByKey(["trusted", "trusted_healthy", "low_risk"]) ??
    byId.get("NV_48958") ??
    users.find((u) => u.is_new_user === 0 && u.p_trusted >= 0.85 && u.p_fraud < 0.05) ??
    null;

  const tipping =
    pickByKey(["tipping", "tipping_pointer", "rising_risk"]) ??
    byId.get("NV_48615") ??
    users.find((u) => u.is_new_user === 0 && u.p_tipping >= 0.45 && u.p_fraud < 0.2) ??
    null;

  const fraud =
    pickByKey(["fraud", "fraud_abuse", "high_risk", "ato_fraud"]) ??
    byId.get("NV_40170") ??
    users.find((u) => u.p_fraud >= 0.72) ??
    null;

  return { coldStart, trusted, tipping, fraud };
}