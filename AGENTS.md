# AGENTS.md - Developer & AI Assistant Guide (ekstre2actual)

This document is the primary onboarding guide for any AI agent or human developer working on **ekstre2actual**. It describes the project purpose, architecture, current status, verified datasets, critical constraints, and next steps so you can seamlessly pick up where we left off.

---

## 🚨 Critical Ground Rules (Must Follow)

1. **NO COMMITTING WITHOUT EXPLICIT USER APPROVAL:**
   - **Never run `git commit`, `git push`, or initialize git actions unless the user explicitly tests and confirms they approve committing.**
   - All code and exports must be manually reviewed/tested by the user before committing.
2. **File Size Limit:** Never create or leave a file longer than **500 lines of code**. Split into modules or helpers.
3. **Strict Type Safety & Testing:** Always write co-located Vitest unit tests (`*.test.ts`) covering happy path, edge cases, and failure cases.
4. **Coordinate-based PDF Parsing:** Bank statements from Turkish banks (e.g. VakıfBank) have floating layout and column shifts across months. **Never use naive string index offsets or regex on unstructured text**. Always use `pdftotext -tsv` bounding-box coordinates (`left`, `top`, `width`, `height`) as implemented in `src/core/pdf-extractor.ts`.

---

## 🧭 Project Overview & Purpose

- **Workspace:** `/Users/onuryavuz/Projects/personal/finance/actual-budget-project`
- **Neighbor Workspace:** `/Users/onuryavuz/Projects/personal/finance/actual-mcp` (contains Actual Budget MCP server and `.env` credentials).
- **Core Purpose:** Parse PDF bank statements (credit cards and checking accounts) and convert them into:
  1. **OFX 1.02:** Drag-and-drop into Actual Budget with zero manual column mapping.
  2. **RFC 4180 CSV:** Human-inspectable CSV with UTF-8 BOM.
  3. **Direct Actual Budget API Import:** Via `--import` (with `--dry-run` simulation) using `@actual-app/api`.

---

## 📍 Current Project Status (Where We Left Off)

- **Status:** 🟢 **v1.1.0 In Progress - Universal Detector, VakıfBank, Ziraat, CEPTETEB, Burgan ON Dijital & MoneyPay Completed**
- **Verified Files in `ekstre örnekleri/`:**
  - `00158007301313194.pdf` (VakıfBank Vadesiz TL): 51 tx, +400.469,47 TL inflow, -399.520,53 TL outflow, closing balance 979,85 TL (0.00 TL diff). All 6 credit card payments identified as Transfers with card numbers.
  - `MoneyPay Hesap Dökümü.pdf` (MoneyPay 7437480): 22 tx, +6.500,00 TL inflow, -4.024,89 TL outflow, closing balance 2.481,81 TL (0.00 TL diff).
  - `BKK_20261006_H_TL_19978639.PDF` (CEPTETEB 7433/2464): 3 tx, 10.617,51 TL spending, 10.617,52 TL payment, 0.00 TL diff.
  - `Z261105CBKKMCP161289.pdf` (Ziraat Bankkart 1040/9469): 11 tx, 1.624,49 TL spending, 31.129,67 TL payment, 0.00 TL diff.
  - `Kredi Kartı Hesap Özeti.pdf` (Burgan Bank ON Dijital 3055/4000): 3 tx, 119,99 TL spending, 119,99 TL payment, 0.00 TL diff.
  - `VakifBankKrediKartiHesapOzeti 5.pdf` (June 2026, 4775): 66 tx, 129.426,08 TL spending, 0.00 TL diff.
  - `VakifBankKrediKartiHesapOzeti 6.pdf` (July 2026, 4775): 73 tx, 140.279,74 TL spending, 0.00 TL diff.
  - `VakifBankKrediKartiHesapOzeti 4.pdf` (August 2026, 4775): 94 tx, 142.719,85 TL spending, 0.00 TL diff.
  - `VakifBankKrediKartiHesapOzeti 3.pdf` (September 2026, 4775): 85 tx, 189.720,05 TL spending, 0.00 TL diff.
  - `VakifBankKrediKartiHesapOzeti.pdf` (October 2026, 4775): 63 tx, 159.180,11 TL spending, 0.00 TL diff.
  - `VakifBankKrediKartiHesapOzeti 2.pdf` (November 2026, 4775): 98 tx, 207.018,74 TL spending, 0.00 TL diff.
  - `VakifBankKrediKartiHesapOzeti 7.pdf` (November 2026, 2853): 2 tx, 5.330,50 TL spending, 0.00 TL diff.
  - `VakifBankKrediKartiHesapOzeti 8.pdf` (November 2026, 0187 Troy): 26 tx, 27.900,82 TL spending, 0.00 TL diff.
- **Automated Tests:** 104 Vitest tests across 14 test suites, all passing (`npm test`).
- **Standardized Export Naming:** `YYYY-MM_Banka_HesapNo` (e.g. `2026-11_VakifBank_KK_4775.ofx`, `2026-11_Ziraat_Bankkart_1040.ofx`, `2026-10_CEPTETEB_KK_7433.ofx`, `2026-11_ONDijital_KK_3055.ofx`, `2026-10_VakifBank_Vadesiz_1313194.ofx`, `2026-11_MoneyPay_Vadesiz_7437480.ofx`).

---

## 🧱 Codebase Architecture & File Map

```
actual-budget-project/
├── AGENTS.md                  # This onboarding guide
├── README.md                  # User-facing manual and commands
├── STATUS.md                  # Official feature status and verified numbers
├── ROADMAP.md                 # Future milestone plan
├── package.json               # Node/TS configuration
├── tsconfig.json              # TypeScript NodeNext configuration
├── vitest.config.ts           # Vitest runner configuration
├── scripts/                   # macOS Quick Action & automation helper scripts
│   ├── README.md              # Automator Quick Action setup guide
│   ├── convert-to-ofx.sh      # Single-click OFX generation with notification
│   └── import-to-actual.sh    # Single-click direct Actual Budget API import
├── ekstre örnekleri/          # Sample statement PDFs & checking accounts
│   ├── *.pdf                  # Statement PDFs (VakıfBank, Ziraat, ON Dijital)
│   ├── *.actual.csv           # Generated CSV outputs
│   └── *.actual.ofx           # Generated OFX outputs
└── src/
    ├── cli.ts                 # CLI entrypoint with auto-detector routing
    ├── core/
    │   ├── types.ts           # Data interfaces (DetectedDocument, ParsedTransaction, StatementSummary)
    │   ├── detector.ts        # Universal document detector (sniffs PDF/Excel to find bank & account)
    │   ├── detector.test.ts
    │   ├── filename-generator.ts   # Standardized naming generator (YYYY-MM_Banka_HesapNo)
    │   ├── filename-generator.test.ts
    │   ├── pdf-extractor.ts   # TSV coordinate extractor for VakıfBank credit cards
    │   ├── pdf-extractor.test.ts
    │   ├── normalizer.ts      # Payee cleaner, installment shift & deduplication
    │   ├── normalizer.test.ts
    │   └── multi-statement.test.ts # E2E test verifying all 8 VakıfBank PDFs against bank totals
    ├── adapters/
    │   ├── vakifbank-checking/
    │   │   ├── checking-extractor.ts      # Coordinate-based extractor for VakıfBank Checking Account
    │   │   ├── checking-extractor.test.ts # 51 tx test + 979,85 TL closing balance audit
    │   │   └── payee-cleaner.ts           # FAST, salary, and card payment transfer detection
    │   ├── ziraat/
    │   │   ├── ziraat-extractor.ts        # Ziraat Bankkart coordinate extractor
    │   │   └── ziraat-extractor.test.ts
    │   ├── teb/
    │   │   ├── teb-extractor.ts           # CEPTETEB coordinate extractor
    │   │   └── teb-extractor.test.ts
    │   ├── on-dijital/
    │   │   ├── on-extractor.ts            # Burgan Bank ON Dijital coordinate extractor
    │   │   └── on-extractor.test.ts
    │   └── moneypay/
    │       ├── moneypay-extractor.ts      # MoneyPay Hesap Dökümü coordinate extractor
    │       └── moneypay-extractor.test.ts
    ├── exporters/
    │   ├── csv-exporter.ts    # RFC 4180 CSV builder with UTF-8 BOM
    │   ├── csv-exporter.test.ts
    │   ├── ofx-exporter.ts    # OFX 1.02 SGML builder (supports both CREDITCARD and CHECKING)
    │   └── ofx-exporter.test.ts
    └── importers/
        ├── actual-api-importer.ts # @actual-app/api connector with account auto-detection & dry-run
        └── actual-api-importer.test.ts
```

---

## 🛠️ Key Technical Patterns & Gotchas

1. **Dual Number Formatting (Turkish vs English):**
   - VakıfBank switched locale formatting in late 2026!
   - Older statements (June–Oct) use English: `159,280.11` (comma thousands, dot decimal).
   - Newer statements (Nov) use Turkish: `207.018,74` (dot thousands, comma decimal).
   - Solution: `parseTurkishAmount()` in `pdf-extractor.ts` checks the last positions of `.` and `,` and dynamically normalizes both without hardcoding.
2. **Column Bounding Boxes (595pt A4 width):**
   - Date: `left < 70` (`DD.MM.YYYY`)
   - Description (Açıklama): `left < 350`
   - Amount (Tutar): `350 <= left < 430`
   - Installment (Kalan Taksit): `430 <= left < 500`
   - Points (Worldpuan): `left >= 500` (ignored if no monetary amount)
3. **Card Numbers & Virtual Cards:**
   - Account `4775` is the primary credit card registered in Actual Budget.
   - Ek/Virtual cards (`2300`, `2272`, `2201`) share the same statement.
   - All transactions map to account `4775`, but ek card transactions have their card number tagged in notes (`[Kart: ...2300]`).
4. **Deduplication (`imported_id`):**
   - Generated as SHA-256 hash of `date:amount:card:desc:occurrenceIndex`.
   - Guaranteed deterministic across repeated runs so Actual Budget never duplicates transactions.
5. **Installment Date Shifting (Recurring Schedule Sync):**
   - In Turkish bank statements, POS installment transactions print the original purchase date (e.g. 13.05.2026).
   - In Actual Budget, installment transactions are set up as recurring monthly schedules.
   - `calculateInstallmentDate()` in `normalizer.ts` shifts the date forward by `(N - 1)` months to match the statement cycle (e.g. 13.05.2026 + 6. Taksit -> 13.10.2026). The original date is preserved in notes as `[İlk İşlem: DD.MM.YYYY]`.
6. **Cancelling Refund Pair Elimination:**
   - Same-statement matching expense and refund pairs (e.g., Media Markt 5. Taksit -6.066,50 TL and 5. İade +6.066,50 TL) cancel out to 0.00 TL net impact.
   - `eliminateCancellingRefundPairs()` in `normalizer.ts` automatically detects and omits them from the import to avoid clutter and phantom spending in Actual Budget. Can be disabled with `--keep-refund-pairs`.

---

## 🚀 Common Commands

```bash
# Run visual audit verification comparing generated CSV/OFX against PDF statements
npm run verify

# Run verify on a specific statement
npm run verify -- "ekstre örnekleri/VakifBankKrediKartiHesapOzeti.pdf"

# Run all unit and multi-statement E2E tests
npm test

# Check TypeScript types
npm run type-check

# Run importer on a specific PDF
npm start -- "ekstre örnekleri/VakifBankKrediKartiHesapOzeti.pdf"

# Run importer skipping debt repayment
npm start -- "ekstre örnekleri/VakifBankKrediKartiHesapOzeti.pdf" --skip-payments

# Direct API import preview (Dry Run)
npm start -- "ekstre örnekleri/VakifBankKrediKartiHesapOzeti.pdf" --import --dry-run
```

---

## 📋 Next Planned Steps (See ROADMAP.md)

1. Wait for user to inspect, test, and approve the 6-month converted files.
2. Proceed to **Faz 1 (Otomasyon)**: Implement `--watch` directory watcher or background daemon.
