# VyaparMantra Firestore Security Specification

## 1. Data Invariants
1. User profiles (`/users/{userId}`) belong strictly to `userId == request.auth.uid` (or bootstrapped Admin). Users cannot self-assign `role: 'admin'` during creation or escalate `role` during updates.
2. Business transactions (`/businesses/{ownerId}/transactions/{txId}`) and inventory (`/businesses/{ownerId}/inventory/{itemId}`) require the caller to own `ownerId` (`request.auth.uid == ownerId`) AND hold the `owner` role in `/users/{request.auth.uid}` (or be Admin).
3. Accountant clients (`/accountants/{accountantId}/clients/{clientId}`) and invoices (`/accountants/{accountantId}/invoices/{invoiceId}`) require the caller to own `accountantId` (`request.auth.uid == accountantId`) AND hold the `accountant` role in `/users/{request.auth.uid}` (or be Admin).
4. All document IDs must match `^[a-zA-Z0-9_\-]+$` (max 128 chars), every string must have explicit `.size()` bounds, and timestamps (`createdAt`/`updatedAt`) must equal `request.time`.

## 2. Adversarial Payloads Blocked ("Dirty Dozen")
1. Self-assigning `role: "admin"` in `/users/{uid}` create -> PERMISSION_DENIED.
2. Updating `role` from `"owner"` to `"admin"` in `/users/{uid}` -> PERMISSION_DENIED.
3. Unverified email (`email_verified == false`) attempting write -> PERMISSION_DENIED.
4. Adding shadow field `isVerified: true` on transaction create -> PERMISSION_DENIED.
5. Reading another user's `/users/{otherUid}` profile -> PERMISSION_DENIED.
6. Accountant attempting to write into `/businesses/{ownerId}/transactions/{txId}` -> PERMISSION_DENIED.
7. Business Owner attempting to list `/accountants/{accountantId}/clients` -> PERMISSION_DENIED.
8. Injecting 1KB string in `{txId}` document ID -> PERMISSION_DENIED.
9. Supplying forged past `createdAt` timestamp instead of `request.time` -> PERMISSION_DENIED.
10. Modifying immutable `ownerId` or `createdAt` on update -> PERMISSION_DENIED.
11. Negative `amount: -500` on transaction or invoice -> PERMISSION_DENIED.
12. Blanket `list` query on `/users` by non-admin -> PERMISSION_DENIED.
