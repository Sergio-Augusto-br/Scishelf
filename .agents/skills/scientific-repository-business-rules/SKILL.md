---
name: scientific-repository-business-rules
description: Apply SciShelf's AV2 validation, quarantine, DOI, citation, folder, visibility, and deletion rules when changing domain behavior.
---

# SciShelf business rules

Use this skill for document validation, catalog queries, identifiers, citations, folders, or deletion. The AV2 PDF is authoritative, especially sections 1.4, 2.2, 4.2, and 4.3; consult the exact matrix or dictionary before coding a validator or field. Do not add requirements inferred from an example.

## Prescribed by AV2

- The only human actor is the Pesquisador. Ingestion and extraction do not approve records. Approval requires human review and applicable criteria; incomplete records stay in `quarantine` with `restricted` visibility (sections 1.3–1.4, 2.2.3, 4.3.4).
- Every approved type requires a nonempty title and an identifiable author or responsible party. Journal and conference articles also require a valid DOI. Syntax alone does not establish DOI existence; record external result and human evidence separately. Other types may omit DOI but must satisfy their type-specific fields in section 1.4 (RN01, RN05–RN06).
- Use an immutable internal identity independent of DOI. An accepted normalized DOI is unique across active records and tombstones; duplicate title, author name, or SHA-256 hash does not merge works automatically (RN04, RN07; section 2.2.3).
- The main catalog requires all three predicates: `validationStatus=approved`, `visibility=public`, and `deletedAt=null`. Enforce them in the backend. Quarantine has separate access; network expansion must filter visibility before adding or expanding nodes (RN11; Q01–Q03, Q05).
- A document may belong to several folders through `folder_documents`, with a unique folder–document pair and one current file. Quarantine may be in a folder; deleted records may not. Removing a folder association does not delete the document (RN03, RN08; Q04).
- Extracted references are candidates until reviewed. Confirmed citations retain bibliographic snapshots, even when unresolved or after the cited work is deleted. Confirmation and destination resolution are separate decisions. Coauthorship derives from authorship, not advisor metadata (RN02, RN09–RN10; sections 4.2–4.3).
- Logical deletion preserves identity, citation edges, and snapshots. File cleanup is coordinated later and can retain a retryable pending state. Do not use TTL to erase necessary tombstones or history (sections 2.2.3, 4.3.4).

## Project convention

Keep request format checks, bibliographic eligibility, and the Pesquisador's approval decision separate. Return actionable validation issues. This separation is an implementation choice from `SciShelf_PROMPT_CODEX_BASE.md`; the actual required fields and states come from AV2.
