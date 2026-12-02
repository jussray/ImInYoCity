# Evidence onboarding — ImInYoCity

Generated 2026-12-02 by the ecosystem coverage lane from the shared
EvidenceReceipt contract (TARGET.md) and this repository's portfolio
audit record. This file onboards the repository to the ecosystem
evidence standard. It asserts nothing by itself: every claim about
this repository lives in a receipt naming an exact commit.

## The contract

Every application produces compatible, non-authorizing receipts:

```
interface EvidenceReceipt {
  application: string;
  repository: string;
  commitSHA: string;
  criterion: string;
  observedAt: string;
  evidenceHash: string;   // SHA-256 of the canonical evidence payload
  evidenceSource: string;
  status: "VERIFIED" | "INFERRED" | "UNKNOWN" | "BLOCKED" | "SUPERSEDED";
  authorizationGranted: false;   // always false — a receipt never authorizes
}
```

Status discipline: VERIFIED only with a runtime witness on the exact
commit; INFERRED when the claim follows from evidence about something
else; UNKNOWN when the evidence was not read; BLOCKED when a named
missing input prevented the read; SUPERSEDED when a newer receipt
replaces it. Receipts are filed under `evidence/` in this repository,
one per definition-of-finished criterion (inventory, integrations
tested, authentication and tenant isolation, security assessment,
regression tests, deployment verified against the exact commit,
recovery and rollback demonstrated).

## This repository's audit snapshot

- Family: REMAINING PORTFOLIO
- Head at audit: b0ccb26b4e223cfc628158ec3b5941f5e198420e (2026-11-30T03:57:01Z)
- Audit status: SYNTHESIZED_FROM_AUDIT_LANE_RAW_FETCHES — formal audit entry pending (remaining1)
- Components present (audit, counts-only-if-real): 5/23 — frontend, prompts, tests, docs, ci_workflows
- Workflows: present: game-build-awareness.yml, philly-android-proof.yml, philly-browser-proof.yml, philly-ios-proof.yml
- CI posture: UNKNOWN
- EvidenceReceipt shape in repo today: search_code EvidenceReceipt total_count=0 (shape not verified by the coverage lane)
- Inventory receipt status: INFERRED (see INVENTORY-RECEIPT.json in this directory)

## First gaps to close (from the audit record)

- backend: not seen in root listing (counts-only-if-seen synthesis)
- runtime: not seen in root listing (counts-only-if-seen synthesis)
- database: not seen in root listing (counts-only-if-seen synthesis)
- authentication: not seen in root listing (counts-only-if-seen synthesis)
- authorization: not seen in root listing (counts-only-if-seen synthesis)
- api: not seen in root listing (counts-only-if-seen synthesis)

## What this repository must produce

1. A receipt per definition-of-finished criterion, each naming the
   exact commitSHA it was observed on and the surface that produced
   the evidence (CI run, live readback, local test log).
2. A fresh inventory receipt whenever the head moves materially,
   marking the previous one SUPERSEDED.
3. No simulated success: a criterion that was not exercised is
   UNKNOWN or BLOCKED, never VERIFIED.
