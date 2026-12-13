# Admin Operations & Unified Onboarding / CRM (Milestone 8)

- **Role Separation**: `SALES_ONBOARDING` (`CRM_LEAD_*`), `VERIFICATION_ADMIN` (`DOCUMENT_REVIEW`, `TRUST_SUSPEND_REINSTATE`, `PROVIDER_OFFBOARD`), `SUPPORT_AGENT` (`TICKET_REVIEW`, `ADJUSTMENT_REQUEST`, `CONTENT_MANAGE`), `FINANCE_ADMIN` (`COMMERCIAL_*`, `INVOICE_*`, `RECEIPT_*`, `ADJUSTMENT_APPROVE_POST`), `SUPER_ADMIN` (`CONFIG_MANAGE`, `CONTENT_PUBLISH`, `ADMIN_OVERRIDE`). Privileged actions require `aal2` MFA.
- **Unified Onboarding**: Both `SELF_REGISTRATION` and `SALES_LEAD` share `bookkaro.crm_leads` (`CAPTURED -> CONTACTED -> DEMO -> PROPOSAL -> VERIFICATION -> CONFIGURATION -> LIVE`). `LIVE` cannot be set by a CRM label; it reflects actual publication.
- **Idempotent Conversion**: `convertLeadToProvider` locks the lead and returns the existing `converted_provider_id` on retry/concurrent calls, flagging potential duplicates without auto-merging live tenants.
