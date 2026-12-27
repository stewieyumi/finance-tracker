import { describe, expect, it } from "vitest";
import { CURRENT_SCHEMA_VERSION, INITIAL_UNIFIED_DATA } from "../constants/initialData";
import { UnifiedFinanceData } from "../types/finance";
import {
  ensureSchemaVersion,
  migrateBaseWallets,
  migrateLegacyBills,
} from "./financeMigrations";
import { isValidFinanceBackup } from "./validationHelpers";

const createTestData = (): UnifiedFinanceData => ({
  ...structuredClone(INITIAL_UNIFIED_DATA),
  settings: {
    ...structuredClone(INITIAL_UNIFIED_DATA.settings),
    hasMigratedBaseWallets: false,
    walletLabels: {
      maya: "My Maya",
    },
    customWallets: [
      {
        id: "custom-wallet",
        label: "Custom Wallet",
        color: "text-purple-400",
      },
    ],
  },
  library: {
    bills: [],
    receivables: [],
    shoots: [],
  },
});

describe("migrateBaseWallets", () => {
  it("adds missing base wallets and marks the migration complete", () => {
    const data = createTestData();

    const result = migrateBaseWallets(data);

    expect(result.settings?.hasMigratedBaseWallets).toBe(true);
    expect(result.settings?.customWallets).toEqual(
      expect.arrayContaining([
        {
          id: "custom-wallet",
          label: "Custom Wallet",
          color: "text-purple-400",
        },
        {
          id: "maya",
          label: "My Maya",
          color: "text-emerald-400",
        },
        {
          id: "gcash",
          label: "GCash",
          color: "text-blue-400",
        },
      ])
    );
  });

  it("does not duplicate existing base wallets", () => {
    const data = createTestData();

    data.settings!.customWallets!.push({
      id: "maya",
      label: "Existing Maya",
      color: "text-red-400",
    });

    const result = migrateBaseWallets(data);
    const mayaWallets = result.settings?.customWallets?.filter(
      wallet => wallet.id === "maya"
    );

    expect(mayaWallets).toHaveLength(1);
    expect(mayaWallets?.[0]).toEqual({
      id: "maya",
      label: "Existing Maya",
      color: "text-red-400",
    });
  });

  it("does not mutate the original data", () => {
    const data = createTestData();
    const original = structuredClone(data);

    migrateBaseWallets(data);

    expect(data).toEqual(original);
  });
});

describe("migrateLegacyBills", () => {
  it("assigns legacy bills using the existing wallet routing rules", () => {
    const data = createTestData();

    data.library.bills = [
      {
        id: "unobank",
        name: "Unobank Loan",
        amount: 1000,
        dueDay: "15",
        type: "Loan / Installment",
      },
      {
        id: "spaylater",
        name: "SPayLater",
        amount: 500,
        dueDay: "20",
        type: "Loan / Installment",
      },
    ];

    const result = migrateLegacyBills(data);

    expect(result.library.bills[0].wallet).toBe("gcash");
    expect(result.library.bills[1].wallet).toBe("maribank");
  });

  it("preserves bills that already have an explicit wallet", () => {
    const data = createTestData();

    data.library.bills = [
      {
        id: "explicit",
        name: "Unobank Loan",
        amount: 1000,
        dueDay: "15",
        type: "Loan / Installment",
        wallet: "bpi",
      },
    ];

    const result = migrateLegacyBills(data);

    expect(result.library.bills[0].wallet).toBe("bpi");
  });

  it("does not mutate the original data", () => {
    const data = createTestData();

    data.library.bills = [
      {
        id: "legacy",
        name: "Unobank Loan",
        amount: 1000,
        dueDay: "15",
        type: "Loan / Installment",
      },
    ];

    const original = structuredClone(data);

    migrateLegacyBills(data);

    expect(data).toEqual(original);
  });
});

it("restarts both metadata migrations without changing balances or historical records", () => {
  const data = createTestData();
  data.wallets = { maya: 123.45, gcash: 42 };
  data.library.bills = [{ id: "legacy", name: "Unobank Loan", amount: 1000, dueDay: "15", type: "Loan / Installment" }];
  data.logs = { "September 2026": { billsPaid: ["legacy"], paymentDates: { legacy: "2026-09-15" } } };

  const migrated = migrateLegacyBills(migrateBaseWallets(data));
  expect(migrated.wallets).toBe(data.wallets);
  expect(migrated.logs).toBe(data.logs);
  expect(migrateLegacyBills(migrateBaseWallets(migrated))).toBe(migrated);
});

it("stamps schemaVersion idempotently and validates it in backups without breaking legacy exports", () => {
  const legacy = createTestData();
  delete legacy.schemaVersion;

  expect(isValidFinanceBackup(legacy)).toBe(true);
  const stamped = ensureSchemaVersion(legacy);
  expect(stamped.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
  expect(ensureSchemaVersion(stamped)).toBe(stamped);
  expect(isValidFinanceBackup(stamped)).toBe(true);
  expect(isValidFinanceBackup({ ...stamped, schemaVersion: 0 })).toBe(false);
  expect(isValidFinanceBackup({ ...stamped, schemaVersion: 1.5 })).toBe(false);
});
