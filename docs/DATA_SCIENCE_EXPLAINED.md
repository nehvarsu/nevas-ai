# NeVAS AI — Data Science Explained in Plain English

This guide translates the machine learning pipeline built in Days 1–2 into
plain business language for Product, Finance, Risk Operations, and Executive
stakeholders.

---

## What We Built (In One Sentence)
We built a realistic 50,000-member simulation of the NeVAS AI ecosystem and
trained an explainable AI model that separates **loyal members**, **stressed
members who need proactive help ("Tipping Pointers")**, and **fraudsters**—and
explains *why* for every single person.

---

## Technical → Simple English Translation

| Technical Step | What It Means in Plain English | Why It Matters to the Business |
| :--- | :--- | :--- |
| **Synthetic Dataset (50,000 users, 5 cohorts)** | We created 50,000 realistic pretend members modeled on real healthcare and fintech rates—not a fake 50/50 split. Only 5% are fraudsters and 18% are "Tipping Pointers." | If you train on fake 50/50 data, your dollar savings and fraud rules completely break in the real world. |
| **15 Human-Readable Features** | Every data point the model looks at has a clear meaning (like sleep recovery, stress, 7-day stipend spend, or device mismatch) instead of cryptic coded columns. | Lets our AI explain decisions in plain English to both stressed consumers and fraud investigators. |
| **Realism Noise Calibration (v1.1)** | On our first try, the model scored 99.7% on fraud—too good to be true. We added real-world messiness: loyal members who travel with VPNs, legitimate big spenders, and sneaky slow-moving fraudsters. | Prevents "toy model" perfection and ensures our Executive P&L Simulator shows real trade-offs between stopping fraud and accidentally blocking good customers. |
| **45,000 Train / 5,000 Stratified Holdout Split** | The model studied 45,000 members to learn patterns, then took a closed-book final exam on 5,000 members it had never seen before. | Guarantees zero cheating (data leakage) when we backtest quarterly dollar savings in the app. |
| **3-Class XGBoost Classifier (Macro AUC: 0.881)** | Instead of a blunt "Good vs. Bad" switch, the model outputs three separate probabilities for every member: *Trusted*, *Tipping Pointer*, and *Fraud*. | Allows us to give loyal members 1-click perks, offer stressed members a helpful 5-question checkup, and only block actual bad actors. |
| **Excluded Delayed Ground-Truth Labels** | The model never sees whether someone *actually* filed a claim or committed fraud 90 days later—because in real life you don't know the future at decision time. | Mirrors real production systems at Stripe, Apple, and Block: score today, measure real dollar outcomes 90 days later. |
| **TreeSHAP Attributions (Top 3 Drivers)** | For every single user, we calculate the exact top 3 reasons behind their score (e.g., *"7-Day Stipend Spend spiked"* or *"30-Day Wellness Activity dropped"*). | Removes the "black box." Gemini uses these exact 3 drivers to write tailored consumer action plans and plain-English fraud briefs. |
| **Pre-Scored Holdout JSON (`scored_users.json`)** | We saved the 5,000 graded exam results into one compact file (~650 KB compressed) that loads straight into the mobile web app. | Keeps hosting at $0 with sub-second mobile load times and instant P&L slider updates. |
