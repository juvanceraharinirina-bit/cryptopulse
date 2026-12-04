# CryptoPulse Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. Every user workspace subcollection (`watchlist`, `alerts`, `notifications`, `portfolio_assets`, `portfolio_activities`, `wallets`, `reports`) lives under `/users/{userId}` and can only be read or mutated by the authenticated owner (`request.auth.uid == userId`) whose parent `/users/{userId}` document exists.
2. User profile documents contain PII (`email`, `phone`) and are strictly restricted to `isOwner(userId)` or `isAdmin()`. Blanket `allow list` on `/users` is forbidden for non-admins.
3. Users cannot self-assign admin roles (`role`, `isAdmin`, or writing to `/admins/{userId}`).
4. Server-controlled timestamps (`createdAt`, `updatedAt`, `addedAt`, `connectedAt`) must equal `request.time` on creation/update and remain immutable after creation.
5. `portfolio_activities` is an append-only ledger; updates are forbidden.
6. Document IDs must pass `isValidId(id)` (`^[a-zA-Z0-9_-]+$`, max 128 chars), and every string/map/number field has strict type and size bounds.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-Tenant Profile Read**: User B attempts `get(/users/userA)`. Expected: `PERMISSION_DENIED`.
2. **Cross-Tenant List Scraping**: User B attempts `list(/users)` or `list(/users/userA/alerts)`. Expected: `PERMISSION_DENIED`.
3. **Privilege Escalation (Ghost Field)**: User A creates `/users/userA` with `{ ..., role: "admin" }`. Expected: `PERMISSION_DENIED`.
4. **UID Spoofing on Create**: User A creates `/users/userA/alerts/al-1` with `userUid: "userB"`. Expected: `PERMISSION_DENIED`.
5. **Orphaned Subcollection Write**: User A creates `/users/userA/watchlist/bitcoin` before `/users/userA` exists. Expected: `PERMISSION_DENIED`.
6. **Fake Timestamp Injection**: User A creates `/users/userA/alerts/al-1` with `createdAt: Timestamp(2020-01-01)`. Expected: `PERMISSION_DENIED`.
7. **Immutable Field Mutation**: User A updates `/users/userA` changing `createdAt` or `uid`. Expected: `PERMISSION_DENIED`.
8. **Invalid Document ID Injection**: User A writes `/users/userA/alerts/../../../etc` or >128 chars ID. Expected: `PERMISSION_DENIED`.
9. **Denial-of-Wallet Large String**: User A updates `/users/userA` with `bio` > 400 chars. Expected: `PERMISSION_DENIED`.
10. **Ledger Tampering**: User A updates `/users/userA/portfolio_activities/act-1` changing `amount`. Expected: `PERMISSION_DENIED`.
11. **Negative Price/Quantity Poisoning**: User A creates `/users/userA/portfolio_assets/bitcoin` with `quantity: -5`. Expected: `PERMISSION_DENIED`.
12. **Unverified Email Spoofing**: Unverified account with `email: "tongalazaammdon@gmail.com"` (`email_verified: false`) tries admin read on `/users`. Expected: `PERMISSION_DENIED`.
