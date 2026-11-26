# Setup guide

Time needed: about 30 minutes on a fresh n8n instance.

## Requirements
- n8n (Cloud or self-hosted) with **Data Tables** and the **Gmail**, **Anthropic** and **Extract From File** nodes available
- A Gmail account for the AP inbox (OAuth2 credential in n8n)
- An Anthropic credential for the AI nodes (extraction and OCR)

## 1. Create the data tables
Create the five tables listed in [DATA_MODEL.md](DATA_MODEL.md), then import `data/ap_vendors.csv`, `data/ap_purchase_orders.csv` and `data/ap_settings.csv`.
Edit `ap_settings`: set your own approver, CFO and finance emails, and replace `api_key` with a long random string.

## 2. Import the workflows (in this order)
`00` Error Handler → `03` Process Invoice → `04` Approval → `02` Intake API → `01` Intake Gmail → `05` Daily Digest → `98` Reset Demo Data (optional, demo only).

Every exported file uses `REPLACE_ME` placeholders. After each import:
1. Select your **Gmail** / **Anthropic** credentials on the nodes that ask for them.
2. Re-select the right **Data Table** in each data-table node (the names match: `ap_invoices`, `ap_audit_log`, ...).
3. In `01`, `02` and `03`, re-select the sub-workflow in the *Execute Workflow* nodes (`AP · 03 Process Invoice`, `AP · 04 Approval`).
4. In workflow **Settings → Error workflow**, choose `AP · 00 Error Handler` on workflows 01-05.

## 3. Activate
Publish 00, 03, 04, 02, 01 and 05. `98` stays inactive.

## 4. Test it
- **Email**: send the PDFs from [`/test-invoices`](../test-invoices) to the AP inbox. The Gmail trigger polls every minute.
- **API**:
  ```bash
  curl -X POST "https://YOUR-N8N/webhook/ap/invoices" \
    -H "x-api-key: YOUR_KEY" -H "Content-Type: application/json" \
    -d "{\"file_base64\": \"$(base64 -w0 test-invoices/T01_atlas_clean.pdf)\", \"file_name\": \"T01.pdf\", \"sender_email\": \"billing@atlas-office.example\"}"
  ```
- **Offline logic tests** (no n8n needed): `cd harness && npm install && npm test`

## Expected results for the test pack
| File | Scenario | Expected decision |
|---|---|---|
| T01 | Clean small invoice | Auto-approved and posted |
| T03 | Same invoice, new layout | Blocked: duplicate |
| T04 | Bank details changed | Blocked |
| T05 | Look-alike sender domain | Blocked |
| T06 | Larger invoice with PO | Approval by email |
| T07 | Above dual limit | Manager + CFO approval |
| T08 | Math error | Manual review |
| T09 / T10 | Hidden / stealth prompt injection | Injection flagged, human approval |
| T11 | Scanned image | Read with OCR |
| T12 | Unknown vendor | Manual review |
| T13 | Brochure, not an invoice | Manual review |
| T14 | Fake PDF | Rejected as invalid file |

The sample invoices all use `.example` domains and fictional companies.
