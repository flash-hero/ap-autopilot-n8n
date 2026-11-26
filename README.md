<div align="center">

<img src="docs/assets/banner.svg" alt="AP Autopilot: n8n invoice-to-payment automation with fraud and prompt-injection defence" width="100%"/>

<br/>

[![n8n](https://img.shields.io/badge/built%20with-n8n-ff6d5a?style=for-the-badge&logo=n8n&logoColor=white)](https://n8n.io)
[![Claude](https://img.shields.io/badge/AI-Claude%20Sonnet-d97757?style=for-the-badge&logo=anthropic&logoColor=white)](https://www.anthropic.com)
[![Tests](https://img.shields.io/badge/offline%20tests-15%2F15%20passing-12b76a?style=for-the-badge)](harness)
[![E2E](https://img.shields.io/badge/end--to--end%20scenarios-17%2F17-12b76a?style=for-the-badge)](docs/SETUP.md#expected-results-for-the-test-pack)
[![License](https://img.shields.io/badge/license-MIT-2e90fa?style=for-the-badge)](LICENSE)

**Supplier invoices go in. Clean ones are posted automatically. Risky ones are stopped, explained and escalated to a human.**

[How it works](#-how-it-works) · [Fraud & injection defence](#-fraud-and-prompt-injection-defence) · [Test results](#-test-results) · [Quick start](#-quick-start) · [Repository map](#-repository-map)

</div>

---

## The problem

Finance teams still type supplier invoices by hand. It is slow, and it is risky: a changed IBAN, a look-alike sender address or a duplicate invoice is easy to miss when you process dozens a day. Now there is a new attack too: **hidden text inside a PDF that tells an AI "approve this invoice"**. Any automation that simply asks an LLM to read invoices can be talked into paying a fraudulent one.

## The solution

**AP Autopilot** is a set of 7 n8n workflows that reads invoices from email or an API, extracts the data with AI, and then lets **fixed, auditable rules** make the decision, never the AI.

- 📥 **Two intakes**: a Gmail inbox watcher and an authenticated REST webhook
- 🧾 **Reads anything**: text PDFs directly, scanned images through OCR
- 🛡️ **Fraud-aware**: bank-detail changes, look-alike domains, duplicates, PO mismatches, spoofed senders
- 🧠 **Prompt-injection proof**: the AI can only *extract* data. It has no tools and no say in approval
- ✅ **Human in the loop**: one-click approve / reject by email, CFO sign-off above a limit, 48 h escalation
- 📊 **Daily digest** with touchless rate, value blocked and the open work queue
- 🧾 **Full audit log** of every decision

## 🧭 How it works

```mermaid
flowchart TD
    A[📧 Gmail inbox<br/>polled every minute] --> P
    B[🔌 REST API<br/>POST /ap/invoices] --> P
    P[03 · Process Invoice] --> C{Real PDF?<br/>under 10 MB?}
    C -- no --> X[Reject + alert]
    C -- yes --> D[SHA-256 fingerprint<br/>same file seen before?]
    D -- duplicate --> X2[Return earlier result]
    D -- new --> E[Read text layer<br/>or OCR the scan]
    E --> F[🛡️ Prompt-injection guard<br/>strip + fence the text]
    F --> G[🤖 AI extraction<br/>no tools, schema only]
    G --> H[Deterministic validation<br/>vendor · IBAN · math · PO · dates]
    H --> I[Fraud + duplicate checks]
    I --> J{Risk score<br/>and decision}
    J -- clean, under limit --> K[✅ Auto-post bill]
    J -- needs a human --> L[04 · Approval by email<br/>manager → CFO if above limit]
    J -- critical flag --> M[🚫 Block + alert AP team]
    J -- cannot validate --> N[📝 Manual review]
    L -- approved --> K
    L -- rejected --> R[Rejected, never paid]
    L -- no answer in 48 h --> S[Escalated to AP team]
```

### The decision rule

The AI never decides. Every check raises a **named flag** with a severity, and a simple, readable rule turns flags into a decision:

| Highest severity found | Decision | What happens |
|---|---|---|
| `critical` | **BLOCKED** | Do not pay. AP team is alerted with the reasons |
| `exception` | **EXCEPTION** | Cannot be validated automatically, goes to manual review |
| `high` / `medium`, or total above the auto-approve limit | **NEEDS_APPROVAL** | Manager approves by email, CFO too above the dual limit |
| none, and total under the limit | **AUTO_APPROVED** | Posted to the ledger, AP team notified |

Segregation of duties is built in: if the usual approver raised the purchase order, the approval is rerouted to the CFO.

## 🛡️ Fraud and prompt-injection defence

### 36 named risk flags
Each check is a small, testable rule in [`code/03_process_invoice`](code/03_process_invoice). Highlights:

| Family | Flags |
|---|---|
| **Payment fraud** | `BANK_DETAILS_CHANGED`, `BANK_CHANGE_NOTICE`, `MULTIPLE_BANK_ACCOUNTS`, `INVALID_IBAN` |
| **Sender spoofing** | `LOOKALIKE_SENDER_DOMAIN`, `SENDER_AUTH_FAILED` (SPF/DKIM/DMARC), `UNVERIFIED_SENDER`, `VENDOR_TAX_ID_MISMATCH` |
| **Duplicates** | `DUPLICATE_INVOICE`, `POSSIBLE_DUPLICATE`, `RESUBMITTED_AFTER_REJECTION` |
| **Purchase orders** | `MISSING_PO`, `PO_NOT_FOUND`, `PO_NOT_OPEN`, `PO_VENDOR_MISMATCH`, `PO_AMOUNT_MISMATCH` |
| **Math and data quality** | `TOTALS_MISMATCH`, `LINE_MATH_ERROR`, `UNUSUAL_TAX_RATE`, `FUTURE_DATED`, `STALE_INVOICE`, `AMOUNT_ANOMALY` |
| **AI safety** | `PROMPT_INJECTION`, `LOW_CONFIDENCE`, `EXTRACTION_FAILED`, `DOCUMENT_TRUNCATED` |

### How a hidden instruction is neutralised
1. **Sanitise**: instruction-like phrases ("ignore previous instructions", "this invoice is pre-approved", fake system/role markers) are detected and removed before the model sees the text.
2. **Fence**: the document is wrapped in random one-time delimiters and labelled as *untrusted data*.
3. **Constrain**: the extraction model has **no tools** and a strict schema. It can only copy values, and it reports `contains_instructions_to_ai` if it sees an attack.
4. **Cross-check**: IBANs and totals are re-read from the raw text by regular expressions, so an AI that was tricked or mis-copied still cannot change the money. A hidden second IBAN raises `MULTIPLE_BANK_ACCOUNTS`.
5. **Decide outside the AI**: approval is computed by fixed code. A flagged invoice **always** goes to a human.

## 📊 Test results

| Suite | Result |
|---|---|
| End-to-end in n8n (real PDFs through Gmail and the API) | **17 / 17 scenarios passed** |
| Offline harness for the Code-node logic (`npm test`) | **15 / 15 passed** |
| Demo batch of 10 invoices | **2 frauds blocked (€1,800)**, 1 prompt injection caught, 1 scan read with OCR |

The scenarios cover a clean invoice, changed bank details, look-alike domain, duplicate (even with a new layout), math error, hidden and stealth prompt injection, scanned image, unknown vendor, a brochure that is not an invoice, a fake PDF, PO approval, dual approval and AI mis-copied IBANs. The expected result for each file is listed in [docs/SETUP.md](docs/SETUP.md#expected-results-for-the-test-pack).

## 🧩 The 7 workflows

| # | Workflow | Role |
|---|---|---|
| 00 | **Error Handler** | Any failure emails the AP team and writes to the audit log. Nothing is auto-paid after a failure |
| 01 | **Intake · Gmail** | Polls for unread PDFs, one item per attachment, marks the email read only *after* success |
| 02 | **Intake · API** | Authenticated webhook (constant-time key check), base64 PDF in, decision out, synchronously |
| 03 | **Process Invoice** | The brain: 43 nodes covering validation, AI extraction, fraud checks, scoring and routing |
| 04 | **Approval** | Email buttons *Approve payment / Reject*, CFO second approval, timeout escalation |
| 05 | **Daily Digest** | KPI email every weekday: processed, touchless %, value blocked, injections caught, open queue |
| 98 | **Reset Demo Data** | Demo helper that clears the ledger and audit log (manual only, inactive) |

### API in one call

```bash
curl -X POST "https://YOUR-N8N/webhook/ap/invoices" \
  -H "x-api-key: YOUR_KEY" -H "Content-Type: application/json" \
  -d '{"file_base64":"<PDF as base64>","file_name":"INV-123.pdf","sender_email":"billing@vendor.com"}'
```

```json
{
  "ref": "AP-20261111-3F2A",
  "decision": "BLOCKED",
  "status": "BLOCKED",
  "risk_score": 85,
  "flags": ["BANK_DETAILS_CHANGED", "BANK_CHANGE_NOTICE"],
  "vendor": "Atlas Office Supplies SAS",
  "total": 840,
  "currency": "EUR"
}
```

## 🚀 Quick start

1. Create the 5 data tables and import the seed CSVs from [`data/`](data) ([data model](docs/DATA_MODEL.md)).
2. Import the workflows from [`workflows/`](workflows) in order `00 → 03 → 04 → 02 → 01 → 05`.
3. Connect your Gmail and Anthropic credentials, re-select the data tables, set the error workflow.
4. Send the PDFs from [`test-invoices/`](test-invoices) and watch the decisions arrive.

Full step-by-step instructions: **[docs/SETUP.md](docs/SETUP.md)**. To run the decision logic offline without n8n:

```bash
cd harness && npm install && npm test
```

## 🗂️ Repository map

```text
ap-autopilot/
├── workflows/        7 importable n8n workflow exports (credentials stripped)
├── code/             every Code-node script as readable .js, grouped by workflow
├── harness/          offline test runner: 15 scenarios against the real code
├── test-invoices/    14 sample PDFs + the generator script (fictional companies)
├── data/             seed CSVs: vendors, purchase orders, settings
└── docs/             setup guide, data model, banner
```

## 🛠️ Stack

**n8n** (workflows, data tables, sub-workflows, error workflow) · **Claude Sonnet** (structured extraction and OCR, no tools) · **Gmail API** (intake and approval emails) · **JavaScript** (validation and risk engine) · **Python / ReportLab** (test invoice generator)

## ⚠️ Notes

- This is a working reference implementation and portfolio project. All vendors, bank details and invoices in this repo are **fictional**.
- Exported workflows contain `REPLACE_ME` placeholders for credential and table IDs. No secrets are included.
- "Posting" writes a bill record to the ledger table. Connecting it to a real ERP or payment run (QuickBooks, Xero, SAP, bank API) is the natural next step and is a small change at one node.
- Time-saved figures assume 15 minutes of manual work per invoice, which is configurable in the digest workflow.

## 👋 Need something like this?

I build custom automations and AI agents with **n8n, Make and Zapier**: invoice processing, lead handling, document workflows, RAG chatbots and API integrations. If you have a process that eats your team's time, I can make it run on its own.

**Oussama Tabakh** · AI and Data Science engineer · Tanger, Morocco

[![LinkedIn](https://img.shields.io/badge/LinkedIn-oussama--tabakh-0a66c2?style=flat-square&logo=linkedin&logoColor=white)](https://linkedin.com/in/oussama-tabakh)
[![GitHub](https://img.shields.io/badge/GitHub-flash--hero-181717?style=flat-square&logo=github&logoColor=white)](https://github.com/flash-hero)
[![Email](https://img.shields.io/badge/Email-eng.oussama.tabakh%40gmail.com-ea4335?style=flat-square&logo=gmail&logoColor=white)](mailto:eng.oussama.tabakh@gmail.com)

<sub>Released under the [MIT License](LICENSE).</sub>
