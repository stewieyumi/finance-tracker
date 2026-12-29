export interface WalletQuickPreset {
  label: string;
  color: string;
}

export const PH_WALLET_QUICK_PRESETS: readonly WalletQuickPreset[] = [
  { label: "GCash", color: "text-blue-400" },
  { label: "Maya", color: "text-emerald-400" },
  { label: "SeaBank", color: "text-amber-400" },
  { label: "GoTyme", color: "text-cyan-400" },
  { label: "BPI", color: "text-rose-400" },
  { label: "BDO", color: "text-indigo-400" },
  { label: "UnionBank", color: "text-amber-400" },
  { label: "Metrobank", color: "text-blue-400" },
  { label: "LandBank", color: "text-emerald-400" },
];

// Keep "g"-prefixed entries strictly ["GCash", "GoTyme"] for consistent autocomplete ordering.
export const WALLET_NAME_SUGGESTIONS: readonly string[] = [
  "BDO",
  "BPI",
  "Metrobank",
  "UnionBank",
  "Security Bank",
  "LandBank",
  "RCBC",
  "PNB",
  "China Bank",
  "EastWest",
  "GCash",
  "Maya",
  "GoTyme",
  "MariBank",
  "SeaBank",
  "CIMB",
  "Tonik",
  "ShopeePay",
  "Coins.ph",
  "Cash On-Hand",
];
