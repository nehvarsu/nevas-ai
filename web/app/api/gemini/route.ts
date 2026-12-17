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

export async function POST(req: Request) {
  let fallback = buildFallbackPlan(62, [], "Member");

  try {
    const body = await req.json();
    const {
      readinessScore = 62,
      pTipping = 0.35,
      drivers = [],
      personaLabel = "Day-1 Member",
    } = body ?? {};

    fallback = buildFallbackPlan(readinessScore, drivers, personaLabel);

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      console.error("[/api/gemini] GEMINI_API_KEY is missing from web/.env.local");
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
            temperature: 0.4,
            responseMimeType: "application/json",
          },
        }),
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      console.error(`[/api/gemini] HTTP ${res.status}:`, errText);
      return NextResponse.json(fallback);
    }

    const data = await res.json();
    const rawText: string | undefined =
      data?.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!rawText) {
      console.error("[/api/gemini] Empty response text:", JSON.stringify(data));
      return NextResponse.json(fallback);
    }

    const parsed = JSON.parse(rawText);
    if (!parsed?.headline || !Array.isArray(parsed?.steps)) {
      console.error("[/api/gemini] Unexpected JSON shape:", rawText);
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
    return NextResponse.json(fallback);
  }
}