---
name: nestjs-backend-conventions
description: Guide SciShelf NestJS API changes with clear controllers, services, repositories, DTO validation, errors, and focused tests.
---

# SciShelf NestJS conventions

Use this skill when creating or changing `apps/backend/` code. These are proposed implementation conventions, not additional AV2 product requirements. Before coding domain fields, states, or endpoints, read the relevant AV2 PDF section and the SciShelf business-rules skill. The PDF wins on conflicts.

- Keep controllers thin: parse and validate HTTP input, call a use-case service, and return an explicit response DTO. Services own orchestration and domain decisions. Repositories encapsulate MongoDB calls and never leak connection setup into requests.
- Validate input at the boundary, then evaluate bibliographic eligibility and human approval separately. Represent expected invalid input and domain conflicts with useful error responses; do not silently approve or invent DOI confirmation.
- Give one MongoClient a managed startup and shutdown lifecycle. Keep credentials in configuration, never source files. Use the official `mongodb` driver and `GridFSBucket` only when file handling is implemented (AV2 section 3.2).
- Preserve the documented collection, field, enum, and state names from AV2 section 4.3. Keep API versioning at `/api/v1` as specified by the project prompt. Avoid an ORM or data model that silently renames the documented schema.
- Write focused tests for domain boundaries and repository behavior where failure would affect quarantine, uniqueness, visibility, or history. Use meaningful assertions; do not add placeholder services or tests.
- Record implementation choices and any deviation in `docs/implementation-decisions.md`, citing the applicable PDF section. Swagger, DTO layout, and repository class structure are conventions of the implementation prompt unless AV2 explicitly specifies them.
