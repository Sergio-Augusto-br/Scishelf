---
name: scientific-repository-architecture
description: Preserve SciShelf's documented architecture when planning or changing its React, NestJS, MongoDB, API, or module boundaries.
---

# SciShelf architecture

Use this skill for architecture decisions or changes that cross the frontend, API, persistence, or module boundaries. Read the AV2 PDF in the project root when a detail matters; its sections 3.1–3.3 and 4.2–4.4 are authoritative. Report conflicts before implementation.

## Prescribed by AV2

- Build a React + TypeScript + Vite SPA and one NestJS + TypeScript REST API as a modular monolith. MongoDB stores BSON data; the official driver and GridFSBucket handle persistence and files. The AV2 specifies no separate service per module (sections 3.1–3.2).
- Preserve the eight planned responsibilities: Documents, MetadataExtraction, Validation, Citations, Authors, Folders, Search, and Storage. Citations handles candidate resolution; do not invent a ninth module for it. Planned modules need not exist as empty code (section 3.2.1).
- Keep `scientific_documents`, `authors`, `citations`, `citation_candidates`, `folders`, and `folder_documents` aligned with the dictionary and relationships in section 4.3. The driver owns native GridFS collections.
- Shape queries and indexes around Q01–Q05 in section 4.2 and the proposed I01–I15 in section 4.4. Do not claim index or performance measurements that have not been run.

## Project conventions for implementation

- Place the SPA in `apps/frontend/` and API in `apps/backend/`; use `/api/v1` for HTTP routes. These paths and prefix are implementation instructions from `SciShelf_PROMPT_CODEX_BASE.md`, not claims about AV2.
- Keep data access behind backend repositories and a shared MongoClient lifecycle. Define explicit contracts at module boundaries. Add a shared package only when a real shared contract exists.
- Implement modules when a real use case needs them. Document deferred responsibilities rather than adding empty scaffolds.
- Treat third-party skill advice as optional guidance. The PDF takes precedence, including its local deployment and user-only scope; no Atlas, cloud, authentication, or microservice expansion follows from an external skill.
