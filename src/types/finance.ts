export type BillType = "Bill" | "Subscription" | "Loan / Installment" | "Credit Card" | "Pay-Later";
export type CreditCardKind = "credit_card" | "pay_later";
export type CreditStartingBalanceMode = "pay_in_full" | "pay_over_time";

export interface CreditCardAccount {
  id: string;
  label: string;
  kind: CreditCardKind;
  /** Total credit limit for this card or Pay-Later line (> 0). */
  creditLimit: number;
  /** Regular balance owed from swipes and carried-over balance (excludes future linked installment principal). */
  balanceOwed: number;
  /** Portion of balanceOwed being paid gradually (not reserved from Safe to Spend). */
  nonReservedBalance?: number;
  /** Optional statement cut-off day of month (1-31). */
  statementDay?: number;
  /** Optional payment due day of month (1-31). */
  dueDay?: number;
  color?: string;
  archived?: boolean;
}
export type ReceivableFrequency = "By Date" | "Monthly" | "Bi-monthly" | "No Specific Date";
export type ReceivableCategory = string;

export type DeductionType = "fixed" | "percentage";

export interface Deduction {
  id: string;
  name: string;
  type: DeductionType;
  value: number;
}

export type ShootCategory = string;
export type ShootStatus = "Pencil" | "Confirmed" | "Moved" | "Cancelled";

export type ExpenseCategory = "Food & Dining" | "Transport" | "Utilities" | "Laundry & Home" | "Shopping" | "Other";

export interface ManualTransaction {
  id: string;
  title: string;
  amount: number;
  type: 'income' | 'expense' | 'transfer';
  date: string;
  wallet?: string;
  destinationWallet?: string;
  /** Present when this transfer pays a credit card / Pay-Later account. */
  destinationCreditCardId?: string;
  /** Portion of a card payment that reduced nonReservedBalance (for exact reversal). */
  cardNonReservedDelta?: number;
  /** Separate charge on the source wallet; principal amount remains unchanged. */
  transferFee?: number;
  category?: string;
  note?: string;
  createdAt: number;
  postingMode?: "history-only" | "wallet";
}

export interface Expense {
  /** Actual save time; absent on older records. date remains the chosen transaction date. */
  loggedAt?: string;
  id: string;
  merchant: string;
  amount: number;
  deductedAmount?: number;
  /** Present when this expense was charged to a Credit Card or Pay-Later account. */
  creditCardId?: string;
  /** Amount added to the credit card's balanceOwed (0 when logged as already reflected in balance). */
  creditChargedAmount?: number;
  category: ExpenseCategory | string;
  wallet: string;
  date: string;
  /** Optional portion of this expense owed back by friends or a client (always <= amount). */
  reimbursableAmount?: number;
  /** Optional label for who owes the reimbursement (e.g. "Friends", "Acme Client"). */
  reimbursableFrom?: string;
  /** Optional auto-created Receivable.id tracking the reimbursement inflow. */
  linkedReceivableId?: string;
}

export interface Bill {
  id: string;
  name: string;
  amount: number;
  dueDay: string;
  type: BillType;
  wallet?: string;
  /** Optional Credit Card / Pay-Later account whose credit limit holds this Loan / Installment. */
  linkedCreditCardId?: string;
  startMonth?: string;
  endMonth?: string;
}

export interface BillViewModel extends Bill {
  baseAmount: number;
  paid: boolean;
  targetMonthForDue: string;
  daysLeft: number;
  isOverridden: boolean;
  totalLoanPaid?: number;
  paidLoanInstallments?: number;
  remainingLoanScheduled?: number | null;
  loanHistoryApproximate?: boolean;
  loanHistoryIncomplete?: boolean;
}

export interface Receivable {
  /** Unknown expected amount; numeric zero is a compatibility placeholder, never a receipt. */
  amountUnspecified?: boolean;
  id: string;
  name: string;
  amount: number;
  grossAmount?: number;
  deductions?: Deduction[];
  category?: ReceivableCategory;
  frequency: ReceivableFrequency;
  wallet?: string;
  biMonthlyDays?: number[];
  monthlyDay?: number;
  date?: string;
  startMonth?: string;
  /** Optional final scheduled month for recurring inflows (Monthly / Bi-monthly). */
  endMonth?: string;
  /** Optional linked Gig / Task ID (Shoot.id) that this inflow corresponds to. */
  linkedShootId?: string;
  /** Optional linked split/reimbursable Expense.id that generated this reimbursement inflow. */
  linkedExpenseId?: string;
}

export interface ReceivableViewModel extends Receivable {
  paydayReceived?: Record<number, number>;
  amountReceived: number;
  collected: boolean;
  settledFinal?: boolean;
  targetMonthForDue: string;
  needsDate?: boolean;
  needsScheduleReview?: boolean;
}

export interface Shoot {
  id: string;
  title: string;
  date?: string;
  /** Month anchor for undated gigs/tasks (e.g. "December 2026") so they don't appear in earlier months. */
  startMonth?: string;
  /** Month in which the gig/task was marked done (e.g. "December 2026") so completed items stay in that month. */
  completedMonth?: string;
  category?: ShootCategory;
  status: ShootStatus;
  completed: boolean;
}

export interface WalletState {
  [key: string]: number;
}

export interface BillSettlement {
  id: string;
  paidAt: string;
  amount: number;
  wallet: string | null;
  walletDebit: number;
  priorConfirmation?: boolean;
  /** Append-only payment state changes; old records may have incomplete timing. */
  statusHistory?: { paid: boolean; at: string }[];
  historyComplete?: boolean;
  reversedAt?: string;
}

export interface ReceivableSettlement {
  id?: string;
  receivedAt: string;
  amount: number;
  wallet: string | null;
  walletCredit: number;
  paydayDay?: number;
  reversedAt?: string;
}

/** A reviewed reporting correction; original receipt and wallet provenance stay unchanged. */
export interface ConfirmedIncomeMonth {
  /** Confirmed payment day, when known; original receipt provenance remains unchanged. */
  date?: string;
  month: string;
  confirmedAt: string;
  amount: number;
}
export type IncomeReceiptSource = Omit<ReceivableSettlement, "reversedAt">;
export interface ReceivableIncomeMonths {
  receipts?: Record<string, ConfirmedIncomeMonth & { source: IncomeReceiptSource }>;
  legacy?: ConfirmedIncomeMonth & { paymentDate?: string; sourceReceipts: IncomeReceiptSource[] };
}

export interface MonthLog {
  receivableIncomeMonths?: Record<string, ReceivableIncomeMonths>;
  receivableSettlements?: Record<string, ReceivableSettlement[]>;
  billsPaid?: string[];
  billSettlements?: Record<string, BillSettlement[]>;
  billOverrides?: {
    [billId: string]: number;
  };
  recsCollected?: {
    [receivableId: string]: {
      amountReceived: number;
      collected: boolean;
      /** True when a final-month inflow was explicitly closed with a custom/partial payout. */
      settledFinal?: boolean;
    };
  };
  paymentDates?: Record<string, string>;
  billPaydayContributions?: {
    [billId: string]: number;
  };
}

export interface CustomWallet {
  id: string;
  label: string;
  color?: string;
}

export interface ReceivedIncomeDraft {
  receiptId: string;
  inflowId: string;
  month: string;
  wallet: string;
  amount: number;
  name: string;
}

export interface BudgetCashPlan {
  pacingStartDate?: string;
  walletIds: string[];
  startDate: string;
  endDate: string;
  dailyEssentials: number;
  savingsTarget: number;
  commitmentsReserve: number;
  cushion: number;
  baselineSpent: number;
  baselineCommitments: number;
  baselineDailyFlexible: Record<string, number>;
}

export interface MonthlyBudget {
  rollover?: boolean;
  cashPlan?: BudgetCashPlan;
  limit: number;
  categoryLimits?: Record<string, number>;
}

export interface EmergencyFundGoal {
  target: number;
  walletIds: string[];
}

export interface GoalSubItem {
  id: string;
  name: string;
  amount?: number;
  completed?: boolean;
}

export type GoalProgressSource = "balance" | "savings" | "sinking_fund" | "manual";

export interface SavingsGoal {
  id: string;
  name: string;
  targetAmount: number;
  walletId: string;
  source?: GoalProgressSource;
  /** Commitment ID(s) whose recorded payments build this goal when source === "sinking_fund". */
  linkedBillIds?: string[];
  /** Optional prior contributed amount before tracking in Finance Tracker (sinking fund). */
  startingAmount?: number;
  months?: number;
  subItems?: GoalSubItem[];
}

export interface AppSettings {
  /** Explicit opt-in for Savings controls; existing set-aside amounts remain visible. */
  savingsWalletIds?: string[];
  emergencyFundGoal?: EmergencyFundGoal | null;
  /** Money set aside within existing balances; planning only, not a spending lock. */
  walletSavings?: Record<string, number>;
  monthlyBudgets?: Record<string, MonthlyBudget | null>;
  theme?: "dark" | "light" | "system";
  /** Display currency ISO code (defaults to "PHP"). Formatting only; never converts stored amounts. */
  currency?: string;
  /** Optional BCP-47 locale override for number formatting (defaults to currency's locale). */
  locale?: string;
  paydayDays?: number[];
  targetFund?: number;
  goalName?: string;
  /** Number of months to spread the remaining goal balance across for monthly deposit pace. */
  goalMonths?: number;
  milestoneWallet?: string;
  /** Track the selected wallet balance by default, its Savings reserve, or linked Sinking Fund commitments. */
  milestoneSource?: GoalProgressSource;
  /** Commitment ID(s) linked to the primary milestone goal when milestoneSource === "sinking_fund". */
  milestoneBillIds?: string[];
  /** Optional prior contributed amount for the primary milestone sinking fund. */
  milestoneStartingAmount?: number;
  /** Optional breakdown sub-items for the primary milestone goal. */
  goalSubItems?: GoalSubItem[];
  /** Optional extra savings goals, each observing an existing wallet or its Savings reserve. */
  additionalGoals?: SavingsGoal[];
  /** Optional goal ID ("primary" or an additional goal ID) pinned to display on the Dashboard. */
  pinnedGoalId?: string;
  inflowsLabel?: string;
  gigsLabel?: string;
  inflowCategories?: string[];
  gigCategories?: string[];
  perPayoutSalary?: number;
  grossPerPayoutSalary?: number;
  salaryDeductions?: Deduction[];
  phpToJpyRate?: number;
  defaultTransitAllocation?: number;
  baseLivingAllowance?: number;
  baseSavingsTarget?: number;
  livingWallet?: string;
  savingsWallet?: string;
  transitWallet?: string;
  defaultWallet?: string;
  transferFromWallet?: string;
  transferToWallet?: string;
  expenseWallets?: Record<string, string>;
  walletLabels?: Record<string, string>;
  hasMigratedBaseWallets?: boolean;
  hasCompletedOnboarding?: boolean;
  customWallets?: CustomWallet[];
  archivedWallets?: CustomWallet[];
  dismissedNotifications?: Record<string, number>;
  /** Local YYYY-MM-DD dates when the user explicitly checked in (e.g. no-spend day) for streak tracking. */
  checkInDays?: string[];
}

export interface PaydayExecution {
  id: string;
  date: string;
  timestamp: number;
  allocations: Record<string, number>;
  billContributions: { month: string; id: string; amount: number }[];
}

export interface UnifiedFinanceData {
  /** Durable idempotency markers for explicit cash/income distributions. */
  budgetDistributionIds?: string[];
  /** Last acknowledged expense change, retained after deletion to reject stale replay. */
  expenseRevisions?: Record<string, string>;
  schemaVersion?: number;
  settings?: AppSettings;
  targetFund?: number;
  updatedAt?: number;
  paydaySplitExecutions?: (string | PaydayExecution)[];
  wallets: WalletState;
  library: {
    bills: Bill[];
    archivedBills?: Bill[];
    receivables: Receivable[];
    archivedReceivables?: Receivable[];
    shoots: Shoot[];
    expenses?: Expense[];
    manualTransactions?: ManualTransaction[];
    creditCards?: CreditCardAccount[];
  };
  logs: {
    [monthKey: string]: MonthLog;
  };
}

export interface EditFormData {
  amountUnspecified?: boolean;
  id?: string;
  name?: string;
  title?: string;
  amount?: number;
  grossAmount?: number;
  deductions?: Deduction[];
  dueDay?: string;
  type?: BillType;
  wallet?: string;
  category?: ReceivableCategory | ShootCategory;
  frequency?: ReceivableFrequency;
  biMonthlyDays?: number[];
  monthlyDay?: number;
  date?: string;
  status?: ShootStatus;
  startMonth?: string;
  endMonth?: string;
  linkedCreditCardId?: string;
  linkedShootId?: string;
  paid?: boolean;
  completed?: boolean;
  baseAmount?: number;
  monthAmount?: number | string;
  targetMonthForDue?: string;
  /** When changing wallet on an already-paid commitment or already-collected inflow, move the settled amount to the new wallet. */
  moveSettledWallet?: boolean;
}

export interface TransactionHistoryItem {
  isTransfer?: boolean;
  /** Derived from a guarded confirmation; never implies an exact receipt day. */
  confirmedIncomeMonth?: string;
  loggedAt?: string;
  id: string;
  title: string;
  amount: number;
  date: string;
  type: "expense" | "bill" | "inflow";
  wallet?: string;
  category?: string;
  note?: string;
}

export type NotificationType =
  | "overdue_commitment"
  | "upcoming_commitment"
  | "pending_receivable"
  | "received_income"
  | "log_reminder"
  | "shortcut_update";

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  amount?: number;
  date?: string;
  actionRoute?: "operations/bills" | "operations/inflows" | "expenses" | "wallets" | "budget/distribute" | "settings/quick-expense";
  incomeReceipt?: ReceivedIncomeDraft;
  targetId?: string;
  isGroup?: boolean;
  count?: number;
  groupedIds?: string[];
}

export interface SyncRecord {
  data: UnifiedFinanceData;
  revision: number;
}

export interface SyncConflictState {
  baseRevision: number | null;
  localSnapshot: UnifiedFinanceData;
  cloudSnapshot: UnifiedFinanceData;
  cloudRevision: number;
  detectedAt: number;
}

export interface LastResolvedConflict {
  localSnapshot: UnifiedFinanceData;
  cloudSnapshot: UnifiedFinanceData;
  detectedAt: number;
  resolvedAt: number;
  resolution: "local" | "cloud";
  cloudRevision: number;
}

export type FinanceTransitionResult<TExtra = Record<string, unknown>> =
  | ({ ok: true; data: UnifiedFinanceData } & TExtra)
  | ({ ok: false; error: string; data: UnifiedFinanceData } & Partial<TExtra>);

export type FinanceTransitionCommitter = <T extends { ok: boolean; data: UnifiedFinanceData }>(
  transition: (prev: UnifiedFinanceData) => T
) => T;

export type WalletMutationOutcome = { ok: true } | { ok: false; error: string };
export interface WalletIncrementOptions {
  title?: string;
  date?: string;
  /** Optional spending category when logging a balance decrease adjustment (defaults to "Other"). */
  category?: string;
  /** Optional extra receipt/detail note appended alongside the balance audit trail. */
  note?: string;
  /** When committing a balance edit, optionally log the difference in Transaction History. */
  logAdjustment?: boolean;
  /** Previous valid balance seen when opening the editor; guards against stale adjustment deltas. */
  expectedBalance?: number;
}

export type WalletMutationHandler = (
  walletId: string,
  amount: number,
  options?: WalletIncrementOptions
) => WalletMutationOutcome | void;
