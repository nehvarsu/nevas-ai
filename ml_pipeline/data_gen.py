"""
NeVAS AI — Day 1 Synthetic Dataset Generator (data_gen.py) [v1.1 Realism Tuned]

Generates a 50,000-user synthetic dataset for the NeVAS AI ecosystem
(NeVAS Core, NeVAS Care+, NeVAS Pay) following the locked Technical Design:
  - 5 engineered cohorts matching healthcare risk & fintech fraud benchmarks
  - 15 human-readable model features (for transparent SHAP + Gemini briefs)
  - Realistic production friction (legit big spenders/VPNs + stealth/proxy fraud)
    calibrated to target 0.88–0.92 Macro ROC-AUC in Day 2's 3-class XGBoost model
  - Built-in sanity checks before writing to data/nevas_users_50k.csv
"""

from pathlib import Path
import numpy as np
import pandas as pd


COHORT_CONFIG = {
    "New_User_Clean": 0.160,            # 8,000  (Cold Start: ~80% healthy, ~20% early-stress)
    "Trusted_Returning": 0.610,         # 30,500 (Low-risk loyal base)
    "Tipping_Pointer_Returning": 0.180, # 9,000  (Intervenable rising-risk tier)
    "Fraud_Returning_ATO": 0.025,       # 1,250  (Account takeover / stipend drain)
    "Fraud_Day1_Stipend": 0.025,        # 1,250  (Day-1 disposable email / instant abuse)
}


def _sigmoid(x: np.ndarray) -> np.ndarray:
    return 1.0 / (1.0 + np.exp(-np.clip(x, -20.0, 20.0)))


def generate_nevas_dataset(n_users: int = 50_000, seed: int = 42) -> pd.DataFrame:
    """Generate the 50,000-user NeVAS AI synthetic dataset with realistic noise."""
    rng = np.random.default_rng(seed)

    cohort_names = list(COHORT_CONFIG.keys())
    cohort_counts = [int(round(n_users * p)) for p in COHORT_CONFIG.values()]
    cohort_counts[1] += n_users - sum(cohort_counts)

    cohorts = np.repeat(cohort_names, cohort_counts)
    rng.shuffle(cohorts)

    m_new = cohorts == "New_User_Clean"
    m_trusted = cohorts == "Trusted_Returning"
    m_tipping = cohorts == "Tipping_Pointer_Returning"
    m_ato = cohorts == "Fraud_Returning_ATO"
    m_day1_fraud = cohorts == "Fraud_Day1_Stipend"
    legit_mask = ~(m_ato | m_day1_fraud)

    # -------------------------------------------------------------------------
    # 1. Target Label: y in {0: Trusted, 1: Tipping_Pointer, 2: Fraud_Abuse}
    # -------------------------------------------------------------------------
    target = np.zeros(n_users, dtype=int)
    target[m_trusted] = 0
    target[m_tipping] = 1
    target[m_ato | m_day1_fraud] = 2

    new_stress_draw = rng.random(m_new.sum()) < 0.20
    target[m_new] = np.where(new_stress_draw, 1, 0)

    m_new_healthy = m_new & (target == 0)
    m_new_stress = m_new & (target == 1)

    # -------------------------------------------------------------------------
    # 2. Latent Factors (tuned for 0.88–0.92 Macro ROC-AUC)
    # -------------------------------------------------------------------------
    stress_latent = np.zeros(n_users)
    stress_latent[m_trusted] = rng.normal(0.0, 1.00, m_trusted.sum())
    stress_latent[m_new_healthy] = rng.normal(0.15, 1.00, m_new_healthy.sum())
    stress_latent[m_tipping] = rng.normal(1.38, 1.05, m_tipping.sum())
    stress_latent[m_new_stress] = rng.normal(1.25, 1.05, m_new_stress.sum())
    stress_latent[m_ato] = rng.normal(0.40, 1.05, m_ato.sum())
    stress_latent[m_day1_fraud] = rng.normal(0.25, 1.05, m_day1_fraud.sum())

    fraud_latent = np.zeros(n_users)
    fraud_latent[legit_mask] = rng.normal(0.0, 1.00, legit_mask.sum())
    fraud_latent[m_ato] = rng.normal(1.35, 1.15, m_ato.sum())
    fraud_latent[m_day1_fraud] = rng.normal(1.45, 1.15, m_day1_fraud.sum())

    # -------------------------------------------------------------------------
    # 3. Metadata Features
    # -------------------------------------------------------------------------
    is_new_user = (m_new | m_day1_fraud).astype(int)

    customer_tier = np.empty(n_users, dtype=object)
    customer_tier[m_trusted] = rng.choice(["Standard", "Plus", "VIP"], m_trusted.sum(), p=[0.40, 0.40, 0.20])
    customer_tier[m_tipping] = rng.choice(["Standard", "Plus", "VIP"], m_tipping.sum(), p=[0.48, 0.37, 0.15])
    customer_tier[m_ato] = rng.choice(["Standard", "Plus", "VIP"], m_ato.sum(), p=[0.35, 0.40, 0.25])
    customer_tier[m_new] = rng.choice(["Standard", "Plus", "VIP"], m_new.sum(), p=[0.78, 0.18, 0.04])
    customer_tier[m_day1_fraud] = rng.choice(["Standard", "Plus", "VIP"], m_day1_fraud.sum(), p=[0.85, 0.12, 0.03])

    # -------------------------------------------------------------------------
    # 4. NeVAS Core Features
    # -------------------------------------------------------------------------
    tenure_months = np.zeros(n_users, dtype=int)
    tenure_months[m_trusted] = np.round(rng.normal(30, 14, m_trusted.sum()).clip(2, 60)).astype(int)
    tenure_months[m_tipping] = np.round(rng.normal(24, 14, m_tipping.sum()).clip(1, 60)).astype(int)
    tenure_months[m_ato] = np.round(rng.normal(23, 14, m_ato.sum()).clip(1, 60)).astype(int)
    tenure_months[m_new | m_day1_fraud] = 0

    active_products_count = np.ones(n_users, dtype=int)
    active_products_count[m_trusted] = rng.choice([1, 2, 3], m_trusted.sum(), p=[0.18, 0.44, 0.38])
    active_products_count[m_tipping] = rng.choice([1, 2, 3], m_tipping.sum(), p=[0.28, 0.46, 0.26])
    active_products_count[m_ato] = rng.choice([1, 2, 3], m_ato.sum(), p=[0.30, 0.42, 0.28])
    active_products_count[m_new] = rng.choice([1, 2], m_new.sum(), p=[0.82, 0.18])
    active_products_count[m_day1_fraud] = rng.choice([1, 2], m_day1_fraud.sum(), p=[0.86, 0.14])

    wellness_engagement_delta_30d = (
        0.02 - 0.19 * stress_latent + rng.normal(0.0, 0.24, n_users)
    )
    wellness_engagement_delta_30d[m_new_healthy] = rng.normal(0.01, 0.20, m_new_healthy.sum())
    wellness_engagement_delta_30d[m_new_stress] = rng.normal(-0.24, 0.24, m_new_stress.sum())
    wellness_engagement_delta_30d = np.round(wellness_engagement_delta_30d.clip(-1.0, 0.5), 3)

    self_reported_stress_index = np.round(
        (3.8 + 1.65 * stress_latent + rng.normal(0.0, 1.80, n_users)).clip(1, 10)
    ).astype(int)

    sleep_recovery_score = np.round(
        (79.0 - 10.0 * stress_latent + rng.normal(0.0, 11.5, n_users)).clip(0, 100)
    ).astype(int)

    # -------------------------------------------------------------------------
    # 5. NeVAS Care+ Features
    # -------------------------------------------------------------------------
    checkins_lambda = np.exp(1.60 - 0.50 * stress_latent + rng.normal(0.0, 0.45, n_users))
    preventive_checkins_90d = rng.poisson(checkins_lambda.clip(0.1, 10.0)).clip(0, 12)
    preventive_checkins_90d[m_new_healthy] = rng.choice([0, 1, 2, 3], m_new_healthy.sum(), p=[0.18, 0.32, 0.30, 0.20])
    preventive_checkins_90d[m_new_stress] = rng.choice([0, 1, 2], m_new_stress.sum(), p=[0.50, 0.35, 0.15])
    preventive_checkins_90d[m_day1_fraud] = rng.choice([0, 1, 2], m_day1_fraud.sum(), p=[0.60, 0.30, 0.10])

    tickets_lambda = np.exp(-0.85 + 0.55 * stress_latent + 0.15 * fraud_latent)
    support_tickets_30d = rng.poisson(tickets_lambda.clip(0.05, 5.0)).clip(0, 6)
    support_tickets_30d[m_new] = rng.choice([0, 1, 2], m_new.sum(), p=[0.80, 0.15, 0.05])
    support_tickets_30d[m_day1_fraud] = rng.choice([0, 1, 2], m_day1_fraud.sum(), p=[0.72, 0.20, 0.08])

    claims_lambda = np.exp(-0.85 + 0.42 * stress_latent + 0.30 * fraud_latent)
    prior_claims_12m = rng.poisson(claims_lambda.clip(0.05, 5.0)).clip(0, 5)
    prior_claims_12m[m_new] = 0
    prior_claims_12m[m_day1_fraud] = rng.choice([0, 1, 2], m_day1_fraud.sum(), p=[0.70, 0.22, 0.08])

    # -------------------------------------------------------------------------
    # 6. NeVAS Pay Features (Legit big spenders + Stealth low-velocity fraud)
    # -------------------------------------------------------------------------
    stipend_velocity_7d = np.zeros(n_users)
    stipend_velocity_7d[m_trusted] = rng.gamma(shape=2.2, scale=55.0, size=m_trusted.sum())
    stipend_velocity_7d[m_tipping] = rng.gamma(shape=2.4, scale=65.0, size=m_tipping.sum())
    stipend_velocity_7d[m_new] = rng.gamma(shape=1.8, scale=50.0, size=m_new.sum())

    # ~6% of legit users redeem a large annual wellness stipend in one week
    legit_big_spender = legit_mask & (rng.random(n_users) < 0.06)
    stipend_velocity_7d[legit_big_spender] = rng.normal(540.0, 180.0, legit_big_spender.sum())

    # Fraud: 75% aggressive drain, 25% stealth low-and-slow
    for f_mask in (m_ato, m_day1_fraud):
        n_f = f_mask.sum()
        stealth = rng.random(n_f) < 0.25
        vals = np.where(
            stealth,
            rng.gamma(shape=2.5, scale=78.0, size=n_f),
            210.0 + 190.0 * fraud_latent[f_mask] + rng.normal(0.0, 210.0, n_f),
        )
        stipend_velocity_7d[f_mask] = vals
    stipend_velocity_7d = np.round(stipend_velocity_7d.clip(0.0, 1500.0), 2)

    missed_prob = _sigmoid(-2.2 + 0.85 * stress_latent + rng.normal(0.0, 0.65, n_users))
    missed_payments_6m = rng.binomial(n=3, p=missed_prob)
    missed_payments_6m[m_day1_fraud] = rng.choice([0, 1], m_day1_fraud.sum(), p=[0.80, 0.20])

    # -------------------------------------------------------------------------
    # 7. Day-1 / Session Integrity Features (VPN travelers + residential proxies)
    # -------------------------------------------------------------------------
    geo_prob = np.where(
        m_ato | m_day1_fraud,
        _sigmoid(-0.85 + 0.55 * fraud_latent),  # ~45-52% avg (proxy-aware fraud)
        0.09,                                   # ~9% legit travelers / VPN users
    )
    device_geo_mismatch = rng.binomial(1, geo_prob.clip(0.02, 0.90))

    email_domain_risk_score = np.zeros(n_users)
    email_domain_risk_score[legit_mask] = rng.beta(1.4, 5.5, legit_mask.sum())
    email_domain_risk_score[m_ato] = rng.beta(1.8, 4.5, m_ato.sum())
    email_domain_risk_score[m_day1_fraud] = rng.beta(2.6, 2.2, m_day1_fraud.sum())
    email_domain_risk_score = np.round(email_domain_risk_score.clip(0.0, 1.0), 3)

    time_to_first_claim_mins = np.zeros(n_users)
    time_to_first_claim_mins[legit_mask] = rng.lognormal(mean=7.4, sigma=1.35, size=legit_mask.sum())
    time_to_first_claim_mins[m_ato] = rng.lognormal(mean=7.1, sigma=1.35, size=m_ato.sum())
    n_d1f = m_day1_fraud.sum()
    stealth_d1 = rng.random(n_d1f) < 0.55
    d1_times = np.where(
        stealth_d1,
        rng.lognormal(mean=6.5, sigma=1.2, size=n_d1f),
        rng.exponential(scale=45.0, size=n_d1f) + 5.0,
    )
    time_to_first_claim_mins[m_day1_fraud] = d1_times
    time_to_first_claim_mins = np.round(time_to_first_claim_mins.clip(1.0, 10_000.0), 1)

    # -------------------------------------------------------------------------
    # 8. Ground-Truth Business Outcomes (excluded from XGBoost training)
    # -------------------------------------------------------------------------
    claim_prob_90d = np.where(
        target == 1,
        _sigmoid(-0.20 + 0.40 * (stress_latent - 1.38)),  # ~45% avg for Tipping Pointers
        np.where(target == 0, 0.02, 0.05),
    )
    preventable_claim_90d = rng.binomial(1, claim_prob_90d.clip(0.005, 0.85))
    is_fraud_confirmed = (target == 2).astype(int)

    return pd.DataFrame({
        "user_id": [f"NV_{i:05d}" for i in range(1, n_users + 1)],
        "cohort": cohorts,
        "target": target,
        "is_new_user": is_new_user,
        "customer_tier": customer_tier,
        "tenure_months": tenure_months,
        "active_products_count": active_products_count,
        "wellness_engagement_delta_30d": wellness_engagement_delta_30d,
        "self_reported_stress_index": self_reported_stress_index,
        "sleep_recovery_score": sleep_recovery_score,
        "preventive_checkins_90d": preventive_checkins_90d,
        "support_tickets_30d": support_tickets_30d,
        "prior_claims_12m": prior_claims_12m,
        "stipend_velocity_7d": stipend_velocity_7d,
        "missed_payments_6m": missed_payments_6m,
        "device_geo_mismatch": device_geo_mismatch,
        "email_domain_risk_score": email_domain_risk_score,
        "time_to_first_claim_mins": time_to_first_claim_mins,
        "preventable_claim_90d": preventable_claim_90d,
        "is_fraud_confirmed": is_fraud_confirmed,
    })


def run_sanity_checks(df: pd.DataFrame) -> None:
    assert len(df) == 50_000
    assert df.isna().sum().sum() == 0
    assert (df.loc[df["is_new_user"] == 1, "tenure_months"] == 0).all()

    print("=" * 78)
    print("NEVAS AI — SYNTHETIC DATASET SANITY CHECK (N = 50,000 | v1.1 REALISM TUNED)")
    print("=" * 78)
    print(df["cohort"].value_counts(normalize=True).mul(100).round(2).to_string())
    key_cols = [
        "sleep_recovery_score",
        "self_reported_stress_index",
        "stipend_velocity_7d",
        "device_geo_mismatch",
        "email_domain_risk_score",
        "preventable_claim_90d",
    ]
    print("\nKEY FEATURE MEANS BY COHORT:")
    print(df.groupby("cohort")[key_cols].mean().round(2).to_string())
    print("=" * 78)


def main() -> None:
    output_path = Path(__file__).resolve().parent / "data" / "nevas_users_50k.csv"
    output_path.parent.mkdir(parents=True, exist_ok=True)
    df = generate_nevas_dataset(n_users=50_000, seed=42)
    run_sanity_checks(df)
    df.to_csv(output_path, index=False)
    print(f"[OK] Saved {len(df):,} rows -> {output_path}")


if __name__ == "__main__":
    main()
