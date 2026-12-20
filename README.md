# NeVAS AI — Preventive Wellness, Protection & Risk Decisioning Engine

**Live App (PWA — Mobile & Desktop):** [nevas-ai-sable.vercel.app](https://nevas-ai-sable.vercel.app)

NeVAS AI is a full-stack, dual-mode **DecisionOS & Consumer Companion** that solves the core tension in multi-product consumer ecosystems (wellness, protection plans, and digital wallets): **preventing fraud and high-cost claims without degrading the experience for legitimate members—including Day-1 cold-start users.**

Built for **$0 recurring infrastructure cost** using an offline Python ML pipeline (XGBoost + TreeSHAP), a Next.js 16 App Router PWA on Vercel, and a single serverless `/api/gemini` route powered by **Gemini 3.5 Flash-Lite**.

---

## 1. The Business Problem
Traditional binary decisioning (*Approve vs. Reject*) creates four structural failures:
1. **The Friction Tax:** Loyal, low-risk members hit redundant verification steps, suppressing cross-product adoption and CSAT.
2. **The Misclassified Struggler ("Tipping Pointer"):** Legitimate members showing early wellness or financial stress are ignored until they file a costly claim—or wrongly hard-blocked as fraud.
3. **The Cold-Start Dilemma:** Brand-new users have zero account history. Auto-approving invites Day-1 stipend abuse; hard-blocking destroys acquisition conversion.
4. **Ops Bottlenecks:** Fraud analysts face high-velocity abuse queues without plain-English, model-grounded context.

---

## 2. Dual-Mode Product Architecture
One installable PWA with a **1-tap mode toggle** in the header and live cross-mode policy sync:

| Mode | Audience | Core Capabilities |
| :--- | :--- | :--- |
| **Mode 1: Consumer App** *(Default)* | End-Members (Mobile-First) | Silent Day-1 session check, interactive **60-Second Readiness Checkup** (5 questions mapped to top ML features), 1-tap persona switcher (*New User*, *Trusted*, *Tipping Point*, *Fraud/ATO*), 1-click Fast-Track perk activation, and live **Gemini 3.5 Flash-Lite** 3-step Preventive Action Plans. |
| **Mode 2A: Executive P&L Simulator** | Finance, Risk & Product Leadership | Real-time 2-threshold cost-calibrated grid search (*Fast-Track* vs. *Preventive Checkup* vs. *Step-Up/Block*) vs. an optimized binary baseline. Interactive sliders for Fraud Loss ($), Preventable Claim Cost ($), False-Positive Churn Cost ($), and Ops Review Capacity. |
| **Mode 2B: AI Ops Triage & Governance** | Trust & Safety / Risk Analysts | Flagged & borderline case queue synced to Mode 2A's `t_fraud` threshold, **SHAP + Gemini Investigator Briefs** with analyst disposition logging (*Block*, *Route to Checkup*, *Approve*), and a **Segment Friction Monitor** across `VIP`, `Plus`, `Standard`, and `New vs. Returning` cohorts. |

---

## 3. Data Scaling & Modeling Benchmarks

To ensure statistically stable probability calibration while maintaining sub-second mobile performance at $0 server cost, offline training is decoupled from browser simulation:
* **Offline Training Pool (`ml_pipeline/data_gen.py`):** **50,000 synthetic users** with research-backed base rates (61% Trusted, 18% Tipping Pointers, 16% Clean Cold-Start, 5% Combined Fraud/ATO) and correlated latent stress/fraud factors.
* **Out-of-Sample Holdout Payload (`scored_users.json`):** **5,000 stratified holdout users** (strictly zero data leakage; delayed outcomes `preventable_claim_90d` and `is_fraud_confirmed` are excluded from XGBoost training and used solely for Mode 2A P&L backtesting).
* **Executive Reporting:** Scaled 10× to **50,000 quarterly users** in Mode 2A.

### Holdout Model Performance (3-Class XGBoost `multi:softprob`, N = 5,000)
| Metric | Holdout Result | Governance Note |
| :--- | :--- | :--- |
| **Macro ROC-AUC (OvR)** | **0.8813** | Tuned into realistic 0.88–0.92 production band (avoids synthetic perfection) |
| **Per-Class ROC-AUC** | Trusted `0.8550` · Tipping `0.8438` · Fraud `0.9453` | Genuine boundary overlap enables meaningful P&L slider trade-offs |
| **Fraud Precision / Recall** | `0.869` / `0.612` (F1 `0.718`) | Realistic false-positive pressure for Ops capacity & VIP friction monitoring |
| **Top 6 Global SHAP Drivers** | Stipend Velocity (`0.381`), Tenure (`0.228`), Email Risk (`0.214`), Geo Mismatch (`0.195`), Day-1 Flag (`0.142`), 30d Wellness Drop (`0.142`) | Clean separation between malicious abuse and legitimate member stress |

---

## 4. $0 MVP Architecture vs. Production Scale

| Layer | NeVAS AI ($0 MVP) | Production Scale (v2 Roadmap) |
| :--- | :--- | :--- |
| **Feature Serving** | Browser React state (5 checkup answers, zero PII stored) + pre-scored `scored_users.json` | Online Feature Store (Redis / Feast / Tecton) in <10ms |
| **Real-Time Scoring** | Calibrated TypeScript scorer in-browser + offline XGBoost/TreeSHAP holdout | Dedicated gRPC / Triton ML inference microservice (<50ms) |
| **LLM & Reliability** | Single Vercel serverless route (`/api/gemini`) calling **Gemini 3.5 Flash-Lite** with deterministic cached fallbacks | Internal LLM gateway with PII redaction, guardrails, and rate-limiting |
| **Retraining Loop** | Offline Python pipeline (`ml_pipeline/`) | Kafka → Snowflake/BigQuery joined 90 days later with actual claims/chargebacks |

---

## 5. Run Locally

```bash
# 1. Clone the repository
git clone [https://github.com/nehvarsu/nevas-ai.git](https://github.com/nehvarsu/nevas-ai.git)
cd nevas-ai/web

# 2. Install dependencies
npm install

# 3. Add your Gemini API key (optional — app falls back gracefully without it)
echo "GEMINI_API_KEY=your_key_here" > .env.local

# 4. Start the development server
npm run dev
