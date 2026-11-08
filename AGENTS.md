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

- **Status:** 🟢 **v1.0.0 Completed & 6-Month Dataset Fully Verified**
- **Verified Files in `ekstre örnekleri/`:**
  - `VakifBankKrediKartiHesapOzeti 5.pdf` (June 2026): 66 tx, 129.426,08 TL spending, 0.00 TL diff (2 refund pairs eliminated).
  - `VakifBankKrediKartiHesapOzeti 6.pdf` (July 2026): 73 tx, 140.279,74 TL spending, 0.00 TL diff (4 refund pairs eliminated).
  - `VakifBankKrediKartiHesapOzeti 4.pdf` (August 2026): 94 tx, 142.719,85 TL spending, 0.00 TL diff (5 refund pairs eliminated).
  - `VakifBankKrediKartiHesapOzeti 3.pdf` (September 2026): 85 tx, 189.720,05 TL spending, 0.00 TL diff (4 refund pairs eliminated).
  - `VakifBankKrediKartiHesapOzeti.pdf` (October 2026): 63 tx, 159.180,11 TL spending, 0.00 TL diff (5 refund pairs eliminated).
  - `VakifBankKrediKartiHesapOzeti 2.pdf` (November 2026): 98 tx, 207.018,74 TL spending, 0.00 TL diff (4 refund pairs eliminated).
- **Automated Tests:** 38 Vitest tests across 7 test suites, all passing (`npm test`).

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
├── ekstre örnekleri/          # 6 months of sample VakıfBank statement PDFs
│   ├── *.pdf                  # Statement PDFs
│   ├── *.actual.csv           # Generated CSV outputs
│   └── *.actual.ofx           # Generated OFX outputs
└── src/
    ├── cli.ts                 # CLI entrypoint (Commander.js)
    ├── core/
    │   ├── types.ts           # Data interfaces (ParsedTransaction, StatementSummary)
    │   ├── pdf-extractor.ts   # TSV coordinate extractor (pdftotext -tsv)
    │   ├── pdf-extractor.test.ts
    │   ├── normalizer.ts      # Payee cleaner, installment & card note builder, deduplication hash
    │   ├── normalizer.test.ts
    │   └── multi-statement.test.ts # E2E test verifying all 6 real PDFs against bank totals
    ├── exporters/
    │   ├── csv-exporter.ts    # RFC 4180 CSV builder with UTF-8 BOM
    │   ├── csv-exporter.test.ts
    │   ├── ofx-exporter.ts    # OFX 1.02 SGML credit card statement builder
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
