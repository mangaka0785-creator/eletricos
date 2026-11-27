# Security Specification — Central Técnica - Seu Edson (Firestore)

## 1. Data Invariants

1. **Public Read / Verified Admin Write**: Seu Edson accesses the technical catalog (`/diagrams` and `/diagrams/{diagramId}/pdfChunks`) without login so field lookup works immediately. Only verified admins (`request.auth.token.email == 'mangaka0785@gmail.com' && request.auth.token.email_verified == true`, or a verified UID present in `/admins/{uid}`) may create, update, or delete diagrams or PDF chunks.
2. **Zero PII in Public Catalog**: `/diagrams` and `/pdfChunks` contain strictly industrial schematic metadata (`id`, `empresa`, `nomeProjeto`, `circuito`, `data`, `folhas`, `rev`, `respTec`) and PDF binary chunks—never user emails, phone numbers, or personal credentials.
3. **Parent-Child Relational Integrity (Master Gate + Atomicity)**: Every document in `/diagrams/{diagramId}/pdfChunks/{chunkId}` must reference an existing parent diagram via `existsAfter(/databases/$(database)/documents/diagrams/$(diagramId))` on create and `exists(...)` on update/delete, with `incoming().diagramId == diagramId`.
4. **Immutability & Temporal Integrity**: `id`, `createdBy`, and `createdAt` are immutable after creation; `createdAt == request.time` on create and `updatedAt == request.time` on create and update.
5. **Strict Bounds & Anti-Update-Gap**: Every string has explicit `.size()` caps synchronized with `firebase-blueprint.json`, every document ID matches `^[a-zA-Z0-9_\-]+$` with `size() <= 128`, `hasOnly(...)` blocks shadow fields on create, and `affectedKeys().hasOnly(...)` blocks unauthorized field mutations on update.
6. **Admin Registry Isolation**: `/admins/{adminUid}` denies blanket listing (`allow list: if false`) and restricts `get` strictly to `isOwner(adminUid) || isAdmin()`, preventing privilege escalation or role self-assignment.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)

1. **Unauthenticated Diagram Create**: Unauthenticated client attempts `create` on `/diagrams/EDS-999` -> **DENIED**.
2. **Non-Admin Authenticated Write**: Signed-in verified user with non-admin email `attacker@example.com` attempts `create`/`update`/`delete` on `/diagrams/EDS-001` -> **DENIED**.
3. **Email Spoofing (`email_verified: false`)**: User claiming `email: "mangaka0785@gmail.com"` with `email_verified: false` attempts write -> **DENIED**.
4. **Shadow Field Injection on Create**: Admin creates `/diagrams/EDS-005` with extra ghost field `isSuperAdmin: true` -> **DENIED** (`hasOnly` check).
5. **ID Poisoning**: Admin attempts write on `/diagrams/../../../etc/passwd` or 200-char ID -> **DENIED** (`isValidId`).
6. **Oversized String ("Denial of Wallet")**: Admin writes `empresa` with 500 characters (`> 120`) or PDF chunk > 650,000 chars -> **DENIED**.
7. **Malicious `javascript:` URL in `pdfUrl`**: Admin writes `pdfUrl: "javascript:alert(1)"` -> **DENIED** (`matches('^https?://.+')`).
8. **Immutable Field Tampering**: Admin updates `createdAt` or `createdBy` or `id` on an existing `/diagrams/EDS-001` -> **DENIED**.
9. **Spoofed Client Timestamp**: Admin writes `updatedAt: 2020-01-01T00:00:00Z` instead of `serverTimestamp()` (`request.time`) -> **DENIED**.
10. **Orphaned PDF Chunk Create**: Admin creates `/diagrams/NON_EXISTENT/pdfChunks/0` without parent diagram existing in batch/DB -> **DENIED** (`existsAfter`).
11. **Self-Assigned Admin Privilege Escalation**: Non-admin user attempts `create` on `/admins/{theirUid}` with `{ uid, role: "admin" }` -> **DENIED**.
12. **Unfiltered / Private Catalog Scraping**: Query attempts to list `/diagrams` with `isPublic == false` or list `/admins` -> **DENIED**.
