# Data model

AP Autopilot stores everything in five **n8n Data Tables**. Create them with exactly these names and columns, then import the seed files from [`/data`](../data).

| Table | Purpose | Columns (all `string` unless noted) |
|---|---|---|
| `ap_vendors` | Vendor master used for matching and fraud checks | `vendor_code`, `name`, `tax_id`, `email_domain`, `sender_emails`, `iban`, `phone`, `default_gl_code`, `currency`, `active` (boolean) |
| `ap_purchase_orders` | Open POs for 3-way matching | `po_number`, `vendor_code`, `amount` (number), `currency`, `status`, `requested_by` |
| `ap_settings` | Policy limits and secrets | `key`, `value`, `description` |
| `ap_invoices` | The ledger: one row per received document | `ref`, `file_hash`, `source`, `message_id`, `sender_email`, `file_name`, `document_type`, `vendor_code`, `vendor_name`, `invoice_number`, `invoice_number_norm`, `invoice_date`, `due_date`, `currency`, `subtotal` (number), `tax_amount` (number), `total` (number), `iban`, `po_number`, `gl_code`, `extraction_method`, `confidence` (number), `injection_detected` (boolean), `risk_score` (number), `risk_flags`, `decision`, `approval_level`, `status`, `approver`, `decided_at` (date), `posted_ref` |
| `ap_audit_log` | Append-only trail of every decision | `ref`, `event`, `actor`, `details`, `execution_id` |

## Policy settings (`ap_settings`)

| Key | Default | Meaning |
|---|---|---|
| `auto_approve_limit` | `1000` | Clean invoices up to this total post without a human |
| `dual_approval_limit` | `10000` | Above this total the CFO must approve as well |
| `po_required_above` | `2500` | A matching open PO is required above this total |
| `po_tolerance_pct` | `2` | Allowed gap between invoice total and PO amount |
| `approval_timeout_hours` | `48` | No answer after this long escalates to the AP team |
| `api_key` | *(you set it)* | Secret for the API intake webhook. Never commit a real value |

## Status lifecycle

`APPROVED` (auto) → posted · `PENDING_APPROVAL` → `POSTED` / `REJECTED` / `ESCALATED` · `BLOCKED` · `NEEDS_REVIEW`
