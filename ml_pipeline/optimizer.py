"""
NeVAS AI — Day 3 Cost-Calibrated 2-Threshold P&L Optimizer (optimizer.py)
"""

import json
from dataclasses import dataclass
from pathlib import Path
import numpy as np
import pandas as pd


@dataclass
class PolicyParams:
    fraud_loss: float = 650.0           # Avg loss per unblocked fraud/ATO incident
    claim_cost: float = 1800.0          # Avg cost of a preventable 90-day care claim
    claim_delay_rate: float = 0.25      # Conservative 25% claim-delay/reduction via Checkup
    fp_churn_cost: float = 420.0        # LTV churn cost per wrongly blocked legit user
    checkup_cost: float = 40.0          # Mild UX friction + program delivery cost per checkup
    review_capacity_holdout: int = 250  # Max review/block cases on 5k holdout (2,500 @ 50k)
    scale_multiplier: int = 10          # 5,000 holdout -> 50,000 quarterly portfolio


def evaluate_policy(
    p_tipping: np.ndarray,
    p_fraud: np.ndarray,
    is_fraud: np.ndarray,
    preventable_claim: np.ndarray,
    t_tipping: float,
    t_fraud: float,
    params: PolicyParams,
    binary_mode: bool = False,
) -> dict:
    n = len(p_fraud)
    action = np.zeros(n, dtype=int)

    blocked = p_fraud >= t_fraud
    action[blocked] = 2

    if not binary_mode:
        checkup = (~blocked) & (p_tipping >= t_tipping)
        action[checkup] = 1

    n_fast_track = int((action == 0).sum())
    n_checkup = int((action == 1).sum())
    n_blocked = int((action == 2).sum())

    tp_fraud = int(((action == 2) & (is_fraud == 1)).sum())
    fp_fraud = int(((action == 2) & (is_fraud == 0)).sum())
    fn_fraud = int(((action != 2) & (is_fraud == 1)).sum())
    total_fraud = int((is_fraud == 1).sum())

    claims_caught = int(((action == 1) & (preventable_claim == 1) & (is_fraud == 0)).sum())
    total_legit_claims = int(((preventable_claim == 1) & (is_fraud == 0)).sum())

    s = params.scale_multiplier
    fraud_saved = tp_fraud * params.fraud_loss * s
    claim_saved = claims_caught * (params.claim_cost * params.claim_delay_rate) * s
    fp_churn_loss = fp_fraud * params.fp_churn_cost * s
    checkup_friction_loss = n_checkup * params.checkup_cost * s
    net_quarterly_savings = fraud_saved + claim_saved - fp_churn_loss - checkup_friction_loss

    legit_mask = is_fraud == 0
    legit_total = int(legit_mask.sum())
    legit_fast = int(((action == 0) & legit_mask).sum())
    legit_checkup = int(((action == 1) & legit_mask).sum())
    legit_blocked = int(((action == 2) & legit_mask).sum())

    csat_score = (
        (legit_fast * 94.0 + legit_checkup * 88.0 + legit_blocked * 22.0) / legit_total
    )

    return {
        "t_tipping": round(float(t_tipping), 2) if not binary_mode else None,
        "t_fraud": round(float(t_fraud), 2),
        "net_quarterly_savings": round(net_quarterly_savings, 0),
        "fraud_saved": round(fraud_saved, 0),
        "claim_saved": round(claim_saved, 0),
        "fp_churn_loss": round(fp_churn_loss, 0),
        "checkup_cost": round(checkup_friction_loss, 0),
        "fast_track_pct": round(100.0 * n_fast_track / n, 1),
        "checkup_pct": round(100.0 * n_checkup / n, 1),
        "blocked_cases_portfolio": n_blocked * s,
        "fraud_capture_pct": round(100.0 * tp_fraud / max(total_fraud, 1), 1),
        "fraud_loss_rate_pct": round(100.0 * fn_fraud / n, 2),
        "fp_block_rate_pct": round(100.0 * fp_fraud / max(legit_total, 1), 2),
        "claim_catch_pct": round(100.0 * claims_caught / max(total_legit_claims, 1), 1),
        "csat_score": round(csat_score, 1),
        "action_array": action,
    }


def optimize_policies(df: pd.DataFrame, params: PolicyParams) -> tuple[dict, dict]:
    p_tip = df["p_tipping"].values
    p_frd = df["p_fraud"].values
    y_frd = df["is_fraud_confirmed"].values
    y_clm = df["preventable_claim_90d"].values

    fraud_grid = np.round(np.arange(0.10, 0.91, 0.02), 2)
    tip_grid = np.round(np.arange(0.10, 0.76, 0.02), 2)

    best_binary = None
    for tf in fraud_grid:
        if int((p_frd >= tf).sum()) > params.review_capacity_holdout:
            continue
        res = evaluate_policy(p_tip, p_frd, y_frd, y_clm, 1.0, tf, params, binary_mode=True)
        if best_binary is None or res["net_quarterly_savings"] > best_binary["net_quarterly_savings"]:
            best_binary = res

    best_nevas = None
    for tf in fraud_grid:
        if int((p_frd >= tf).sum()) > params.review_capacity_holdout:
            continue
        for tt in tip_grid:
            res = evaluate_policy(p_tip, p_frd, y_frd, y_clm, tt, tf, params, binary_mode=False)
            if best_nevas is None or res["net_quarterly_savings"] > best_nevas["net_quarterly_savings"]:
                best_nevas = res

    return best_binary, best_nevas


def print_segment_friction(df: pd.DataFrame, actions: np.ndarray) -> None:
    tmp = df[["customer_tier", "is_new_user", "is_fraud_confirmed"]].copy()
    tmp["action"] = actions

    print("\n4. SEGMENT FRICTION MONITOR (Mode 2B Governance — Legitimate Users Only)")
    legit = tmp[tmp["is_fraud_confirmed"] == 0]
    rows = []
    for tier in ["VIP", "Plus", "Standard"]:
        sub = legit[legit["customer_tier"] == tier]
        rows.append({
            "Segment": f"Tier: {tier}",
            "Legit_Users": len(sub),
            "FastTrack_%": round(100 * (sub["action"] == 0).mean(), 1),
            "Checkup_%": round(100 * (sub["action"] == 1).mean(), 1),
            "FalseBlock_%": round(100 * (sub["action"] == 2).mean(), 2),
        })
    for flag, label in [(0, "Returning"), (1, "New (Day-1)")]:
        sub = legit[legit["is_new_user"] == flag]
        rows.append({
            "Segment": label,
            "Legit_Users": len(sub),
            "FastTrack_%": round(100 * (sub["action"] == 0).mean(), 1),
            "Checkup_%": round(100 * (sub["action"] == 1).mean(), 1),
            "FalseBlock_%": round(100 * (sub["action"] == 2).mean(), 2),
        })
    print(pd.DataFrame(rows).to_string(index=False))


def main() -> None:
    repo_root = Path(__file__).resolve().parent.parent
    scored_path = repo_root / "web" / "public" / "data" / "scored_users.json"

    with open(scored_path, "r", encoding="utf-8") as f:
        payload = json.load(f)

    df = pd.DataFrame(payload["users"])
    params = PolicyParams()

    best_bin, best_nevas = optimize_policies(df, params)
    delta_savings = best_nevas["net_quarterly_savings"] - best_bin["net_quarterly_savings"]
    lift_pct = 100.0 * delta_savings / max(abs(best_bin["net_quarterly_savings"]), 1.0)

    print("=" * 82)
    print("NEVAS AI — DAY 3 COST-CALIBRATED P&L OPTIMIZATION (50,000 PORTFOLIO SCALE)")
    print("=" * 82)
    print("\n1. BINARY BASELINE vs. NEVAS 2-THRESHOLD POLICY (Default P&L Parameters)")
    comparison = pd.DataFrame([
        {
            "Policy": "Optimized Binary Baseline",
            "t_tipping": "N/A",
            "t_fraud": best_bin["t_fraud"],
            "Net_Savings_$": f"${best_bin['net_quarterly_savings']:,.0f}",
            "Fraud_Saved_$": f"${best_bin['fraud_saved']:,.0f}",
            "Claim_Saved_$": f"${best_bin['claim_saved']:,.0f}",
            "FP_Churn_$": f"-${best_bin['fp_churn_loss']:,.0f}",
            "FastTrack_%": best_bin["fast_track_pct"],
            "Checkup_%": best_bin["checkup_pct"],
            "Queue_Cases": best_bin["blocked_cases_portfolio"],
            "CSAT": best_bin["csat_score"],
        },
        {
            "Policy": "NeVAS 2-Threshold Policy",
            "t_tipping": best_nevas["t_tipping"],
            "t_fraud": best_nevas["t_fraud"],
            "Net_Savings_$": f"${best_nevas['net_quarterly_savings']:,.0f}",
            "Fraud_Saved_$": f"${best_nevas['fraud_saved']:,.0f}",
            "Claim_Saved_$": f"${best_nevas['claim_saved']:,.0f}",
            "FP_Churn_$": f"-${best_nevas['fp_churn_loss']:,.0f}",
            "FastTrack_%": best_nevas["fast_track_pct"],
            "Checkup_%": best_nevas["checkup_pct"],
            "Queue_Cases": best_nevas["blocked_cases_portfolio"],
            "CSAT": best_nevas["csat_score"],
        },
    ])
    print(comparison.to_string(index=False))

    print(
        f"\n2. EXECUTIVE HEADLINE LIFT: "
        f"+${delta_savings:,.0f} / quarter (+{lift_pct:.1f}% over optimized binary baseline)"
    )
    print(
        f"   Fraud Capture: {best_nevas['fraud_capture_pct']}% | "
        f"Preventable Claims Caught: {best_nevas['claim_catch_pct']}% | "
        f"False-Positive Block Rate: {best_nevas['fp_block_rate_pct']}%"
    )

    print("\n3. SLIDER SENSITIVITY STRESS TEST (Verifying Dynamic Threshold Movement)")
    scenarios = [
        ("Default ($650 Fraud / $420 FP / 2,500 Cap)", PolicyParams()),
        ("Fraud Spike ($1,200 Fraud Loss)", PolicyParams(fraud_loss=1200.0)),
        ("VIP Protection ($750 FP Churn Cost)", PolicyParams(fp_churn_cost=750.0)),
        ("Tight Ops Queue (1,200 Review Cap)", PolicyParams(review_capacity_holdout=120)),
    ]
    stress_rows = []
    for name, sc_params in scenarios:
        _, opt = optimize_policies(df, sc_params)
        stress_rows.append({
            "Scenario": name,
            "Opt_t_tip": opt["t_tipping"],
            "Opt_t_fraud": opt["t_fraud"],
            "Net_Savings_$": f"${opt['net_quarterly_savings']:,.0f}",
            "Queue_Cases": opt["blocked_cases_portfolio"],
            "FP_Block_%": opt["fp_block_rate_pct"],
        })
    print(pd.DataFrame(stress_rows).to_string(index=False))

    print_segment_friction(df, best_nevas["action_array"])
    print("=" * 82)


if __name__ == "__main__":
    main()
