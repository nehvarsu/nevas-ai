export interface ScoredUser {
  user_id: string;
  customer_tier: "VIP" | "Plus" | "Standard" | string;
  is_new_user: number;
  p_trusted: number;
  p_tipping: number;
  p_fraud: number;
  risk_score: number;
  is_fraud_confirmed: number;
  preventable_claim_90d: number;
  top_shap_drivers?: Array<{
    feature: string;
    label?: string;
    value?: number;
    shap_value: number;
  }>;
  [key: string]: unknown;
}

export interface ScoredPayload {
  metadata?: Record<string, unknown>;
  demo_personas?: Record<string, string>;
  users: ScoredUser[];
}

export interface PolicyParams {
  fraudLoss: number;              // Default: $650
  claimCost: number;              // Default: $1,800
  claimDelayRate: number;         // Default: 0.25 (25%)
  fpChurnCost: number;            // Default: $420
  checkupCost: number;            // Default: $40
  reviewCapacityPortfolio: number;// Default: 2,500 (250 on 5k holdout)
  scaleMultiplier: number;        // Default: 10 (5k -> 50k portfolio)
}

export const DEFAULT_POLICY_PARAMS: PolicyParams = {
  fraudLoss: 650,
  claimCost: 1800,
  claimDelayRate: 0.25,
  fpChurnCost: 420,
  checkupCost: 40,
  reviewCapacityPortfolio: 2500,
  scaleMultiplier: 10,
};

export interface PolicyResult {
  tTipping: number | null;
  tFraud: number;
  netQuarterlySavings: number;
  fraudSaved: number;
  claimSaved: number;
  fpChurnLoss: number;
  checkupCost: number;
  fastTrackPct: number;
  checkupPct: number;
  blockedPct: number;
  blockedCasesPortfolio: number;
  fraudCapturePct: number;
  fraudLossRatePct: number;
  fpBlockRatePct: number;
  claimCatchPct: number;
  csatScore: number;
}

export interface OptimizationOutput {
  bestBinary: PolicyResult;
  bestNevas: PolicyResult;
  deltaSavings: number;
  liftPct: number;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function optimizePolicies(
  users: ScoredUser[],
  params: PolicyParams
): OptimizationOutput {
  const n = users.length;
  const s = params.scaleMultiplier;
  const reviewCapHoldout = Math.round(params.reviewCapacityPortfolio / s);

  let totalFraud = 0;
  let legitTotal = 0;
  let totalLegitClaims = 0;

  for (let i = 0; i < n; i++) {
    const u = users[i];
    if (u.is_fraud_confirmed === 1) {
      totalFraud++;
    } else {
      legitTotal++;
      if (u.preventable_claim_90d === 1) totalLegitClaims++;
    }
  }

  let bestBinary: PolicyResult | null = null;
  let bestNevas: PolicyResult | null = null;

  // 0.10 to 0.90 step 0.02 (exact integer loop avoids float drift)
  for (let tfInt = 10; tfInt <= 90; tfInt += 2) {
    const tf = tfInt / 100;

    let nBlocked = 0;
    let tpFraud = 0;
    let fpFraud = 0;

    // 39 buckets for p_tipping (step 0.02 -> index = floor(p * 50))
    const bAll = new Int32Array(39);
    const bLegit = new Int32Array(39);
    const bClaims = new Int32Array(39);

    for (let i = 0; i < n; i++) {
      const u = users[i];
      if (u.p_fraud >= tf) {
        nBlocked++;
        if (u.is_fraud_confirmed === 1) tpFraud++;
        else fpFraud++;
      } else {
        let idx = Math.floor(u.p_tipping * 50 + 1e-9);
        if (idx < 0) idx = 0;
        else if (idx > 38) idx = 38;
        bAll[idx]++;
        if (u.is_fraud_confirmed === 0) {
          bLegit[idx]++;
          if (u.preventable_claim_90d === 1) bClaims[idx]++;
        }
      }
    }

    if (nBlocked > reviewCapHoldout && tfInt < 90) continue;

    const fnFraud = totalFraud - tpFraud;
    const fraudSaved = Math.round(tpFraud * params.fraudLoss * s);
    const fpChurnLoss = Math.round(fpFraud * params.fpChurnCost * s);
    const legitNonBlocked = legitTotal - fpFraud;

    // 1. Evaluate Binary Baseline (no Checkup tier)
    const binNet = fraudSaved - fpChurnLoss;
    if (!bestBinary || binNet > bestBinary.netQuarterlySavings) {
      const binFast = n - nBlocked;
      const binCsat =
        (legitNonBlocked * 94.0 + fpFraud * 22.0) / Math.max(legitTotal, 1);

      bestBinary = {
        tTipping: null,
        tFraud: tf,
        netQuarterlySavings: binNet,
        fraudSaved,
        claimSaved: 0,
        fpChurnLoss,
        checkupCost: 0,
        fastTrackPct: round1((100 * binFast) / n),
        checkupPct: 0,
        blockedPct: round1((100 * nBlocked) / n),
        blockedCasesPortfolio: nBlocked * s,
        fraudCapturePct: round1((100 * tpFraud) / Math.max(totalFraud, 1)),
        fraudLossRatePct: round2((100 * fnFraud) / n),
        fpBlockRatePct: round2((100 * fpFraud) / Math.max(legitTotal, 1)),
        claimCatchPct: 0,
        csatScore: round1(binCsat),
      };
    }

    // 2. Suffix sums for fast O(N) evaluation across t_tipping = 0.10..0.74
    const sAll = new Int32Array(39);
    const sLegit = new Int32Array(39);
    const sClaims = new Int32Array(39);
    sAll[38] = bAll[38];
    sLegit[38] = bLegit[38];
    sClaims[38] = bClaims[38];
    for (let k = 37; k >= 5; k--) {
      sAll[k] = sAll[k + 1] + bAll[k];
      sLegit[k] = sLegit[k + 1] + bLegit[k];
      sClaims[k] = sClaims[k + 1] + bClaims[k];
    }

    for (let k = 5; k <= 37; k++) {
      const tt = round2(k * 0.02);
      const nCheckup = sAll[k];
      const claimsCaught = sClaims[k];
      const legitCheckup = sLegit[k];

      const claimSaved = Math.round(
        claimsCaught * (params.claimCost * params.claimDelayRate) * s
      );
      const checkupFriction = Math.round(nCheckup * params.checkupCost * s);
      const netSavings = fraudSaved + claimSaved - fpChurnLoss - checkupFriction;

      if (!bestNevas || netSavings > bestNevas.netQuarterlySavings) {
        const nFast = n - nBlocked - nCheckup;
        const legitFast = legitNonBlocked - legitCheckup;
        const csat =
          (legitFast * 94.0 + legitCheckup * 88.0 + fpFraud * 22.0) /
          Math.max(legitTotal, 1);

        bestNevas = {
          tTipping: tt,
          tFraud: tf,
          netQuarterlySavings: netSavings,
          fraudSaved,
          claimSaved,
          fpChurnLoss,
          checkupCost: checkupFriction,
          fastTrackPct: round1((100 * nFast) / n),
          checkupPct: round1((100 * nCheckup) / n),
          blockedPct: round1((100 * nBlocked) / n),
          blockedCasesPortfolio: nBlocked * s,
          fraudCapturePct: round1((100 * tpFraud) / Math.max(totalFraud, 1)),
          fraudLossRatePct: round2((100 * fnFraud) / n),
          fpBlockRatePct: round2((100 * fpFraud) / Math.max(legitTotal, 1)),
          claimCatchPct: round1(
            (100 * claimsCaught) / Math.max(totalLegitClaims, 1)
          ),
          csatScore: round1(csat),
        };
      }
    }
  }

  const fallback: PolicyResult = {
    tTipping: 0.2,
    tFraud: 0.5,
    netQuarterlySavings: 0,
    fraudSaved: 0,
    claimSaved: 0,
    fpChurnLoss: 0,
    checkupCost: 0,
    fastTrackPct: 100,
    checkupPct: 0,
    blockedPct: 0,
    blockedCasesPortfolio: 0,
    fraudCapturePct: 0,
    fraudLossRatePct: 0,
    fpBlockRatePct: 0,
    claimCatchPct: 0,
    csatScore: 94,
  };

  const bin = bestBinary ?? fallback;
  const nev = bestNevas ?? fallback;
  const deltaSavings = nev.netQuarterlySavings - bin.netQuarterlySavings;
  const liftPct = round1(
    (100 * deltaSavings) / Math.max(Math.abs(bin.netQuarterlySavings), 1)
  );

  return { bestBinary: bin, bestNevas: nev, deltaSavings, liftPct };
}