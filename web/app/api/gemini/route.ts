import { NextResponse } from "next/server";

interface ActionPlanStep {
  title: string;
  action: string;
  perk: string;
}

interface ConsumerPlanResponse {
  source: "gemini" | "fallback";
  headline: string;
  empathyNote: string;
  steps: ActionPlanStep[];
  recommendedPerk: string;
}

interface InvestigatorBriefResponse {
  source: "gemini" | "fallback";
  summary: string;
  riskRationale: string[];
  recommendedDisposition: "Block" | "Route to Checkup" | "Approve";
  confidence: "High" | "Medium" | "Low";
  nextAction: string;
}

function buildFallbackPlan(
  readinessScore: number,
  drivers: Array<{ label: string; detail: string }>,
  personaLabel: string
): ConsumerPlanResponse {
  const top1 = drivers[0]?.label ?? "Sleep & Energy Recovery";
  const top2 = drivers[1]?.label ?? "Daily Stress & Workload";

  if (readinessScore >= 75) {
    return {
      source: "fallback",
      headline: "Strong Baseline — Keep Your Preventive Streak Going",
      empathyNote: `Your ${personaLabel} check-in shows a healthy ${readinessScore}/100 readiness score. Locking in light preventive habits now keeps you eligible for instant 1-tap NeVAS perks.`,
      steps: [
        {
          title: "Protect Your Recovery Rhythm",
          action:
            "Keep a consistent 7.5-hour sleep window 5 nights a week to maintain your baseline.",
          perk: "NeVAS Core · Recovery Streak Bonus",
        },
        {
          title: "Lock In Your Annual Preventive Check-In",
          action:
            "Book a 15-minute telehealth wellness screen so small issues never become surprise claims.",
          perk: "NeVAS Care+ · $0 Telehealth Credit",
        },
        {
          title: "Activate Starter Stipend Protection",
          action:
            "Enable automatic wellness stipend matching for your monthly fitness or nutrition routine.",
          perk: "NeVAS Pay · $75 Starter Wellness Credit",
        },
      ],
      recommendedPerk:
        "Starter Care+ Telehealth Pass + $75 NeVAS Pay Wellness Credit",
    };
  }

  return {
    source: "fallback",
    headline: "Early Stress Signals Detected — Proactive Support Unlocked",
    empathyNote: `It looks like ${top1.toLowerCase()} and ${top2.toLowerCase()} have been weighing on you lately (Readiness ${readinessScore}/100). Instead of waiting for burnout or a costly care claim, NeVAS has unlocked zero-friction preventive support for you today.`,
    steps: [
      {
        title: `Reset ${top1}`,
        action:
          "Start with a 10-minute wind-down protocol and 1:1 sleep/stress coaching session this week.",
        perk: "NeVAS Core · Guided Recovery Reset (Free)",
      },
      {
        title: "Book a $0 Preventive Care Check-In",
        action:
          "Schedule a 20-minute virtual nurse practitioner review within 7 days to get ahead of rising symptoms.",
        perk: "NeVAS Care+ · Priority $0 Virtual Visit",
      },
      {
        title: "Ease Out-of-Pocket Care Pressure",
        action:
          "Apply your flexible preventive stipend toward copays, prescriptions, or stress-relief essentials.",
        perk: "NeVAS Pay · $150 Preventive Care Buffer",
      },
    ],
    recommendedPerk:
      "Priority $0 Virtual Care Visit + $150 NeVAS Pay Preventive Buffer",
  };
}

function buildFallbackBrief(
  userId: string,
  pFraud: number,
  pTipping: number,
  isNewUser: boolean,
  drivers: Array<{ label: string; shapValue: number }>
): InvestigatorBriefResponse {
  const highFraud = pFraud >= 0.7;
  const recommendedDisposition = highFraud
    ? "Block"
    : pTipping >= 0.35
    ? "Route to Checkup"
    : "Approve";

  return {
    source: "fallback",
    summary: `Account ${userId} (${
      isNewUser ? "Day-1 Cold-Start" : "Returning Member"
    }) flagged at ${Math.round(pFraud * 100)}% fraud probability and ${Math.round(
      pTipping * 100
    )}% tipping-point probability.`,
    riskRationale:
      drivers.length > 0
        ? drivers
            .slice(0, 3)
            .map(
              (d) =>
                `${d.label} (${d.shapValue >= 0 ? "+" : ""}${d.shapValue.toFixed(
                  2
                )} SHAP contribution)`
            )
        : ["Elevated session velocity and device/account risk anomaly."],
    recommendedDisposition,
    confidence: highFraud ? "High" : "Medium",
    nextAction:
      recommendedDisposition === "Block"
        ? "Hold instant stipend disbursement and require government ID step-up verification."
        : recommendedDisposition === "Route to Checkup"
        ? "Clear fraud hold and route member to the 60-Second Preventive Checkup."
        : "Approve payout and log as false-positive calibration feedback.",
  };
}

async function callGeminiJson(apiKey: string, prompt: string) {
  const res = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.3,
          responseMimeType: "application/json",
        },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    console.error(`[/api/gemini] HTTP ${res.status}:`, errText);
    return null;
  }

  const data = await res.json();
  const rawText: string | undefined =
    data?.candidates?.[0]?.content?.parts?.[0]?.text;

  if (!rawText) return null;
  return JSON.parse(rawText);
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const apiKey = process.env.GEMINI_API_KEY?.trim();

    // --- MODE 2B: AI OPS INVESTIGATOR BRIEF ---
    if (body?.mode === "investigator") {
      const {
        userId = "NV_UNKNOWN",
        customerTier = "Standard",
        isNewUser = false,
        pFraud = 0.65,
        pTipping = 0.15,
        pTrusted = 0.2,
        tFraud = 0.5,
        estimatedExposure = 650,
        drivers = [],
      } = body;

      const fallback = buildFallbackBrief(
        userId,
        pFraud,
        pTipping,
        isNewUser,
        drivers
      );

      if (!apiKey) return NextResponse.json(fallback);

      const driverLines = (
        drivers as Array<{ label: string; shapValue: number }>
      )
        .map(
          (d, i) =>
            `${i + 1}. ${d.label}: SHAP ${
              d.shapValue >= 0 ? "+" : ""
            }${d.shapValue.toFixed(2)}`
        )
        .join("\n");

      const prompt = `You are a Senior Trust & Safety / Risk Operations AI Investigator for NeVAS AI.
Write a concise, evidence-grounded investigator brief for this flagged account:
- Account ID: ${userId} (${isNewUser ? "Day-1 New User" : "Returning Member"}, ${customerTier} Tier)
- Model Probabilities: Fraud=${Math.round(pFraud * 100)}%, Tipping=${Math.round(
        pTipping * 100
      )}%, Trusted=${Math.round(pTrusted * 100)}%
- Active Fraud Threshold (t_fraud): ${Math.round(tFraud * 100)}%
- Estimated Dollar Exposure: $${estimatedExposure}
- Top SHAP Risk Drivers:\n${driverLines || "Elevated risk score"}

Return ONLY valid JSON (no markdown fences) matching this exact schema:
{
  "summary": "2 concise sentences explaining why this account crossed t_fraud and whether it looks like true abuse or a borderline/stressed member",
  "riskRationale": ["bullet 1 referencing a specific SHAP signal", "bullet 2 referencing a specific SHAP signal", "bullet 3 on cohort/exposure context"],
  "recommendedDisposition": "Block" | "Route to Checkup" | "Approve",
  "confidence": "High" | "Medium" | "Low",
  "nextAction": "1 concrete operational next step for the analyst"
}`;

      const parsed = await callGeminiJson(apiKey, prompt);
      if (!parsed?.summary || !Array.isArray(parsed?.riskRationale)) {
        return NextResponse.json(fallback);
      }

      return NextResponse.json({
        source: "gemini",
        summary: parsed.summary,
        riskRationale: parsed.riskRationale.slice(0, 3),
        recommendedDisposition: parsed.recommendedDisposition ?? fallback.recommendedDisposition,
        confidence: parsed.confidence ?? "Medium",
        nextAction: parsed.nextAction ?? fallback.nextAction,
      } satisfies InvestigatorBriefResponse);
    }

    // --- MODE 1: CONSUMER PREVENTIVE ACTION PLAN ---
    const {
      readinessScore = 62,
      pTipping = 0.35,
      drivers = [],
      personaLabel = "Day-1 Member",
    } = body ?? {};

    const fallback = buildFallbackPlan(readinessScore, drivers, personaLabel);
    if (!apiKey) {
      console.error("[/api/gemini] GEMINI_API_KEY is missing");
      return NextResponse.json(fallback);
    }

    const driverSummary = (drivers as Array<{ label: string; detail: string }>)
      .map((d, i) => `${i + 1}. ${d.label}: ${d.detail}`)
      .join("\n");

    const prompt = `You are NeVAS AI, an empathetic, practical preventive wellness and care-protection companion.
A member (${personaLabel}) just completed a 60-second Readiness Checkup.
- Readiness Score: ${readinessScore}/100
- Tipping-Point Probability: ${Math.round(pTipping * 100)}%
- Top Drivers:\n${driverSummary || "General wellness check-in"}

Return ONLY valid JSON (no markdown fences) matching this exact schema:
{
  "headline": "short 6-10 word encouraging headline",
  "empathyNote": "2 concise, warm sentences referencing their specific drivers without sounding clinical or robotic",
  "steps": [
    { "title": "Step 1 title", "action": "1 concrete sentence", "perk": "NeVAS Core / Care+ / Pay perk tag" },
    { "title": "Step 2 title", "action": "1 concrete sentence", "perk": "NeVAS Core / Care+ / Pay perk tag" },
    { "title": "Step 3 title", "action": "1 concrete sentence", "perk": "NeVAS Core / Care+ / Pay perk tag" }
  ],
  "recommendedPerk": "1-line tailored NeVAS ecosystem perk bundle"
}`;

    const parsed = await callGeminiJson(apiKey, prompt);
    if (!parsed?.headline || !Array.isArray(parsed?.steps)) {
      return NextResponse.json(fallback);
    }

    return NextResponse.json({
      source: "gemini",
      headline: parsed.headline,
      empathyNote: parsed.empathyNote,
      steps: parsed.steps.slice(0, 3),
      recommendedPerk: parsed.recommendedPerk ?? fallback.recommendedPerk,
    } satisfies ConsumerPlanResponse);
  } catch (err) {
    console.error("[/api/gemini] Unexpected error:", err);
    return NextResponse.json(buildFallbackPlan(62, [], "Member"));
  }
}