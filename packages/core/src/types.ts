// The shapes every part of the system shares.

export type Work = "sal" | "bizF" | "bizI" | "pro" | "none";
export type Track = "on" | "late1" | "late3" | "ntc";
export type Tier = "A" | "B" | "C" | "X"; // X: an exit (not working, lowest income band, 3+ late)
export type Arm = "page" | "direct";

/** What the check page learns: amount wanted, work, income band, credit track, EMI band. */
export interface Answers {
  amount: number; // rupees, one of rules.amounts
  work: Work;
  incomeBand: number; // index into the band list for this work type
  track: Track;
  emiBand: number; // index into rules.emiBands
}

export interface Assessment {
  monthlyIncome: number; // income the affordability uses (business: share of bank credits)
  foir: number;
  tenureMonths: number;
  emiRoom: number; // EMI the income can take after existing EMIs
  affordable: number; // largest loan that EMI carries, rounded down
  rangeLow: number;
  rangeHigh: number;
  emiForAsk: number; // EMI for the amount asked, at the same terms
  fits: boolean; // the asked amount is within the affordable amount
  suggestion: number | null; // a smaller amount to start with, when the ask does not fit
  points: number;
  tier: Tier;
  exitReasons: string[];
  qualified: boolean; // fires the "Qualified" event
  expectedValue: number; // prior expected payout of this click, in rupees
}

/** One click: what the ad carried, what the page learned, what happened on the page. */
export interface Click {
  subId: string;
  ts: number; // ms since epoch
  arm: Arm;
  campaign?: string;
  adset?: string;
  ad?: string; // Meta ad id from utm_content={{ad.id}}
  answers?: Answers;
  tier?: Tier;
  completed: boolean; // reached the result screen
  qualified: boolean;
  handedOff: boolean; // tapped through to the partner
}

export type Stage = "started" | "offer" | "disbursed" | "rejected" | "unknown";

/** One row of the partner's report after normalising. */
export interface Outcome {
  subId: string;
  stage: Stage;
  amount: number; // disbursed (or offered) amount, rupees
  payout: number; // our revenue for this row, rupees (0 when not disbursed)
  date?: string;
}

/** One row of the Meta ads export after normalising. */
export interface Spend {
  ad: string; // ad id (or name when the export has no id)
  adName?: string;
  adset?: string;
  campaign?: string;
  spend: number;
  impressions: number;
  clicks: number;
  date?: string;
}
