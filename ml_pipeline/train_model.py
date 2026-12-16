"""
NeVAS AI — Day 2 Model Training & SHAP Export (train_model.py)

Trains a 3-class XGBoost classifier on 45,000 users, evaluates on a strictly
out-of-sample 5,000-user stratified holdout set, computes TreeSHAP attributions,
and exports a compact, PWA-ready payload to web/public/data/scored_users.json.
"""

import json
from pathlib import Path
import numpy as np
import pandas as pd
import shap
from sklearn.metrics import classification_report, log_loss, roc_auc_score
from sklearn.model_selection import train_test_split
from xgboost import XGBClassifier


MODEL_FEATURES = [
    "is_new_user",
    "customer_tier",
    "tenure_months",
    "active_products_count",
    "wellness_engagement_delta_30d",
    "self_reported_stress_index",
    "sleep_recovery_score",
    "preventive_checkins_90d",
    "support_tickets_30d",
    "prior_claims_12m",
    "stipend_velocity_7d",
    "missed_payments_6m",
    "device_geo_mismatch",
    "email_domain_risk_score",
    "time_to_first_claim_mins",
]

FEATURE_LABELS = {
    "is_new_user": "New Account (Day-1)",
    "customer_tier": "Membership Tier",
    "tenure_months": "Account Tenure (Months)",
    "active_products_count": "Active NeVAS Products",
    "wellness_engagement_delta_30d": "30-Day Wellness Activity Drop",
    "self_reported_stress_index": "Self-Reported Stress Index",
    "sleep_recovery_score": "Sleep & Recovery Score",
    "preventive_checkins_90d": "Preventive Check-ins (90d)",
    "support_tickets_30d": "Support Tickets (30d)",
    "prior_claims_12m": "Prior Care Claims (12m)",
    "stipend_velocity_7d": "7-Day Stipend Spend ($)",
    "missed_payments_6m": "Missed Payments (6m)",
    "device_geo_mismatch": "Device / Geo Mismatch",
    "email_domain_risk_score": "Email Domain Risk",
    "time_to_first_claim_mins": "Time to First Claim (Mins)",
}

TIER_MAP = {"Standard": 0, "Plus": 1, "VIP": 2}
CLASS_NAMES = {0: "Trusted", 1: "Tipping_Pointer", 2: "Fraud_Abuse"}


def encode_features(df: pd.DataFrame) -> pd.DataFrame:
    """Return numeric model matrix X strictly from the 15 allowed features."""
    X = df[MODEL_FEATURES].copy()
    X["customer_tier"] = X["customer_tier"].map(TIER_MAP).astype(int)
    return X


def normalize_shap_output(shap_vals, n_samples: int, n_features: int) -> np.ndarray:
    """
    Normalize SHAP output across shap library versions into shape:
    (n_samples, n_features, 3).
    """
    if isinstance(shap_vals, list):
        # Older SHAP versions return list of 3 arrays: (n_samples, n_features)
        return np.stack(shap_vals, axis=-1)
    arr = np.asarray(shap_vals)
    if arr.shape == (n_samples, n_features, 3):
        return arr
    if arr.shape == (3, n_samples, n_features):
        return np.transpose(arr, (1, 2, 0))
    raise ValueError(f"Unexpected SHAP shape: {arr.shape}")


def pick_demo_personas(holdout_df: pd.DataFrame) -> dict:
    """Pick 4 representative holdout users for Mode 1 Persona Switcher."""
    personas = {}

    # 1. Trusted Returning (high p_trusted, VIP or Plus)
    trusted_pool = holdout_df[
        (holdout_df["cohort"] == "Trusted_Returning")
        & (holdout_df["p_trusted"] > 0.90)
    ]
    personas["trusted"] = trusted_pool.iloc[0]["user_id"]

    # 2. Tipping Pointer Returning (high p_tipping, low p_fraud)
    tipping_pool = holdout_df[
        (holdout_df["cohort"] == "Tipping_Pointer_Returning")
        & (holdout_df["p_tipping"] > 0.70)
        & (holdout_df["p_fraud"] < 0.10)
    ]
    personas["tipping"] = tipping_pool.iloc[0]["user_id"]

    # 3. Fraud / Abuse (high p_fraud, clear signals)
    fraud_pool = holdout_df[
        (holdout_df["cohort"].isin(["Fraud_Returning_ATO", "Fraud_Day1_Stipend"]))
        & (holdout_df["p_fraud"] > 0.80)
    ]
    personas["fraud"] = fraud_pool.iloc[0]["user_id"]

    # 4. New User Clean (Cold Start)
    new_pool = holdout_df[
        (holdout_df["cohort"] == "New_User_Clean")
        & (holdout_df["p_fraud"] < 0.10)
    ]
    personas["new_user"] = new_pool.iloc[0]["user_id"]

    return personas


def main() -> None:
    repo_root = Path(__file__).resolve().parent.parent
    data_path = Path(__file__).resolve().parent / "data" / "nevas_users_50k.csv"
    export_path = repo_root / "web" / "public" / "data" / "scored_users.json"
    export_path.parent.mkdir(parents=True, exist_ok=True)

    df = pd.read_csv(data_path)
    print(f"Loaded {len(df):,} users from {data_path}")

    # -------------------------------------------------------------------------
    # 1. Stratified 45,000 Train / 5,000 Holdout Split (by cohort + target)
    # -------------------------------------------------------------------------
    strat_key = df["cohort"] + "_" + df["target"].astype(str)
    train_df, holdout_df = train_test_split(
        df,
        test_size=5_000,
        random_state=42,
        stratify=strat_key,
    )
    train_df = train_df.reset_index(drop=True)
    holdout_df = holdout_df.reset_index(drop=True)

    X_train = encode_features(train_df)
    y_train = train_df["target"].values
    X_holdout = encode_features(holdout_df)
    y_holdout = holdout_df["target"].values

    # -------------------------------------------------------------------------
    # 2. Train 3-Class XGBoost Classifier
    # -------------------------------------------------------------------------
    model = XGBClassifier(
        objective="multi:softprob",
        num_class=3,
        n_estimators=220,
        max_depth=4,
        learning_rate=0.06,
        subsample=0.80,
        colsample_bytree=0.80,
        min_child_weight=5,
        reg_lambda=2.0,
        eval_metric="mlogloss",
        random_state=42,
        n_jobs=-1,
    )
    model.fit(X_train, y_train)

    # -------------------------------------------------------------------------
    # 3. Evaluate on Strictly Out-of-Sample 5,000 Holdout Set
    # -------------------------------------------------------------------------
    probs = model.predict_proba(X_holdout)
    preds = np.argmax(probs, axis=1)

    macro_auc = roc_auc_score(y_holdout, probs, multi_class="ovr", average="macro")
    per_class_auc = {
        CLASS_NAMES[c]: round(float(roc_auc_score((y_holdout == c).astype(int), probs[:, c])), 4)
        for c in range(3)
    }
    m_logloss = float(log_loss(y_holdout, probs))

    print("\n" + "=" * 78)
    print("NEVAS AI — DAY 2 HOLDOUT MODEL EVALUATION (N = 5,000 OUT-OF-SAMPLE)")
    print("=" * 78)
    print(f"Macro ROC-AUC (OvR): {macro_auc:.4f}")
    print(f"Per-Class ROC-AUC:   {per_class_auc}")
    print(f"Multi-class LogLoss: {m_logloss:.4f}\n")
    print(
        classification_report(
            y_holdout,
            preds,
            target_names=[CLASS_NAMES[0], CLASS_NAMES[1], CLASS_NAMES[2]],
            digits=3,
        )
    )

    # -------------------------------------------------------------------------
    # 4. Compute TreeSHAP Attributions on Holdout Set
    # -------------------------------------------------------------------------
    print("Computing TreeSHAP values for 5,000 holdout users...")
    explainer = shap.TreeExplainer(model)
    raw_shap = explainer.shap_values(X_holdout)
    shap_3d = normalize_shap_output(raw_shap, len(X_holdout), len(MODEL_FEATURES))

    # Global feature importance (mean |SHAP| across all 3 classes)
    mean_abs_shap = np.mean(np.abs(shap_3d), axis=(0, 2))
    global_importance = sorted(
        [
            {
                "feature": feat,
                "label": FEATURE_LABELS[feat],
                "mean_abs_shap": round(float(val), 4),
            }
            for feat, val in zip(MODEL_FEATURES, mean_abs_shap)
        ],
        key=lambda d: d["mean_abs_shap"],
        reverse=True,
    )

    print("Top 6 Global Features by Mean |SHAP|:")
    for item in global_importance[:6]:
        print(f"  - {item['label']:32s} ({item['feature']}): {item['mean_abs_shap']:.4f}")

    # -------------------------------------------------------------------------
    # 5. Build Compact Holdout Records for PWA (scored_users.json)
    # -------------------------------------------------------------------------
    holdout_df["p_trusted"] = probs[:, 0]
    holdout_df["p_tipping"] = probs[:, 1]
    holdout_df["p_fraud"] = probs[:, 2]
    holdout_df["risk_score"] = np.round(100.0 * (1.0 - probs[:, 0])).astype(int)

    records = []
    for i, row in holdout_df.iterrows():
        p_tr, p_tp, p_fr = float(row["p_trusted"]), float(row["p_tipping"]), float(row["p_fraud"])

        # Choose the most actionable class to explain for this user
        if p_fr >= 0.25 or (p_fr >= p_tp and p_fr >= p_tr):
            explain_class = 2
        elif p_tp >= 0.25 or p_tp >= p_tr:
            explain_class = 1
        else:
            explain_class = 0

        user_shap = shap_3d[i, :, explain_class]
        top_idx = np.argsort(np.abs(user_shap))[::-1][:3]

        top_drivers = []
        for idx in top_idx:
            feat_name = MODEL_FEATURES[idx]
            raw_val = row[feat_name]
            clean_val = raw_val if isinstance(raw_val, str) else round(float(raw_val), 2)
            top_drivers.append({
                "feature": feat_name,
                "label": FEATURE_LABELS[feat_name],
                "value": clean_val,
                "shap": round(float(user_shap[idx]), 3),
            })

        records.append({
            "user_id": row["user_id"],
            "cohort": row["cohort"],
            "target": int(row["target"]),
            "is_new_user": int(row["is_new_user"]),
            "customer_tier": row["customer_tier"],
            "tenure_months": int(row["tenure_months"]),
            "active_products_count": int(row["active_products_count"]),
            "wellness_engagement_delta_30d": round(float(row["wellness_engagement_delta_30d"]), 3),
            "self_reported_stress_index": int(row["self_reported_stress_index"]),
            "sleep_recovery_score": int(row["sleep_recovery_score"]),
            "preventive_checkins_90d": int(row["preventive_checkins_90d"]),
            "support_tickets_30d": int(row["support_tickets_30d"]),
            "prior_claims_12m": int(row["prior_claims_12m"]),
            "stipend_velocity_7d": round(float(row["stipend_velocity_7d"]), 2),
            "missed_payments_6m": int(row["missed_payments_6m"]),
            "device_geo_mismatch": int(row["device_geo_mismatch"]),
            "email_domain_risk_score": round(float(row["email_domain_risk_score"]), 3),
            "time_to_first_claim_mins": round(float(row["time_to_first_claim_mins"]), 1),
            # Delayed ground-truth outcomes (for Mode 2A P&L backtesting only)
            "preventable_claim_90d": int(row["preventable_claim_90d"]),
            "is_fraud_confirmed": int(row["is_fraud_confirmed"]),
            # Real-time model outputs
            "p_trusted": round(p_tr, 4),
            "p_tipping": round(p_tp, 4),
            "p_fraud": round(p_fr, 4),
            "risk_score": int(row["risk_score"]),
            "explain_class": CLASS_NAMES[explain_class],
            "top_drivers": top_drivers,
        })

    payload = {
        "metadata": {
            "train_size": int(len(train_df)),
            "holdout_size": int(len(holdout_df)),
            "portfolio_scale_multiplier": 10,
            "macro_roc_auc": round(float(macro_auc), 4),
            "per_class_roc_auc": per_class_auc,
            "multiclass_logloss": round(m_logloss, 4),
            "global_feature_importance": global_importance,
            "demo_persona_ids": pick_demo_personas(holdout_df),
        },
        "users": records,
    }

    with open(export_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, separators=(",", ":"))

    size_mb = export_path.stat().st_size / (1024 * 1024)
    print("=" * 78)
    print(f"[OK] Exported 5,000 scored holdout users -> {export_path} ({size_mb:.2f} MB)")
    print(f"[OK] Demo Persona IDs: {payload['metadata']['demo_persona_ids']}")
    print("=" * 78)


if __name__ == "__main__":
    main()
