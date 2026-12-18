# Security Specification — AUFA Exchange (IDR ⇄ SAR)

## 1. Data Invariants
1. Every write requires a verified Google Sign-In session (`request.auth != null && request.auth.token.email_verified == true`).
2. Self-registered users ALWAYS receive `role: "pembeli"` and `customerId: null`. Only an Admin can assign `sales`, `pengirim`, or `admin` roles or link a user to a `customers/{phone}` wallet.
3. Customer records (`customers/{phone}`) use normalized digits-only WhatsApp numbers as deterministic IDs to prevent duplicate buyers when auto-registered on first purchase.
4. Buyers can NEVER modify `balanceIdr`, create `approved`/`adjustment`/`refund`/`order_payment` transactions, or approve their own deposits.
5. Deposit approvals/rejections and order saldo deductions/refunds execute atomically via Firestore transactions with terminal-state locks (`approved`/`rejected` transactions and `completed`/`cancelled` orders cannot be overwritten).
6. Deposit submissions MUST reference an existing active `banks/{bankId}` document and attach an isolated `proofs/{proofId}` document restricted strictly to `image/jpeg`, `image/png`, or `image/webp` Base64 data URLs (`<= 300KB`) — blocking SVG/HTML XSS payloads.
7. Order status transitions follow a strict directed graph: `pending -> processing | cancelled`, `processing -> sent | cancelled`, `sent -> completed`.
8. Audit logs (`auditLogs/{logId}`) are strictly append-only (no update/delete allowed).
9. Proof images (`proofs/{proofId}`) cannot be listed, updated, or deleted.

## 2. "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Privilege Escalation**: Buyer creates `users/{ownUid}` with `role: "admin"`.
2. **Self-Linking Wallet Theft**: Buyer updates `users/{ownUid}` setting `customerId: "62812000002"`.
3. **Unverified Admin Email Spoof**: Caller with `email: "cirumpak@gmail.com"` and `email_verified: false` tries to read `auditLogs`.
4. **Shadow Field Injection**: Sales creates an order with extra field `isPaid: true` or `approvedByAdmin: true`.
5. **Self-Approved Deposit**: Buyer creates `transactions/{txId}` with `type: "deposit"`, `status: "approved"`.
6. **Direct Balance Manipulation**: Buyer or Sales updates `customers/{phone}` modifying `balanceIdr: 999999999`.
7. **Status Shortcut**: Pengirim updates order directly from `pending` to `completed` without `processing -> sent` or proof.
8. **Double Approval Replay**: Admin updates a transaction already in `status: "approved"` back to `pending` or changes `amount`.
9. **XSS Proof Injection**: Buyer uploads `proofs/{id}` with `dataUrl: "data:image/svg+xml;base64,PHN2Zz4="`.
10. **ID Poisoning**: Attacker creates order with 1.5KB document ID containing slashes/spaces.
11. **PII Scraping**: Buyer calls `list` on `users` or `customers` without matching `linkedUid == request.auth.uid`.
12. **Audit Tampering**: Sales or Admin attempts to `delete` or `update` an entry in `auditLogs`.
