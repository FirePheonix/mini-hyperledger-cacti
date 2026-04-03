<div align="center">

<h2>Cacti Interoperability Bridge</h2>

</div>

<div align="center">
  <img width="500" height="360" alt="interporability" src="https://github.com/user-attachments/assets/46e7370e-c46d-435d-b100-7ae93b6a6cc9" />
</div>

<div align="center">
<img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" />
<img src="https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" />
<img src="https://img.shields.io/badge/pnpm-F69220?style=for-the-badge&logo=pnpm&logoColor=white" />
<img src="https://img.shields.io/badge/Workspaces-000000?style=for-the-badge&logo=monorepo&logoColor=white" />
<img src="https://img.shields.io/badge/Express.js-000000?style=for-the-badge&logo=express&logoColor=white" />
<img src="https://img.shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white" />
<img src="https://img.shields.io/badge/better--sqlite3-003B57?style=for-the-badge" />
<img src="https://img.shields.io/badge/Zod-3E67B1?style=for-the-badge" />
<img src="https://img.shields.io/badge/Pino-FFCA28?style=for-the-badge" />
<img src="https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white" />
<img src="https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white" />
<img src="https://img.shields.io/badge/Hyperledger-Cacti-2F3134?style=for-the-badge&logo=hyperledger&logoColor=white" />
<img src="https://img.shields.io/badge/Interoperability-Cross--Ledger-6A5ACD?style=for-the-badge" />
<img src="https://img.shields.io/badge/Web3-Bridge%20Architecture-121D33?style=for-the-badge" />
<img src="https://img.shields.io/badge/Linux%20Foundation-LFDT-003778?style=for-the-badge&logo=linuxfoundation&logoColor=white" />
<img src="https://img.shields.io/badge/LFX-Mentorship-FF6F00?style=for-the-badge" />
<img src="https://img.shields.io/badge/Open%20Source-Contribution-3DA639?style=for-the-badge&logo=opensourceinitiative&logoColor=white" />
<img src="https://img.shields.io/badge/Architecture-Plugin%20Based-8A2BE2?style=for-the-badge" />
<img src="https://img.shields.io/badge/Pattern-Orchestrator%20Driven-FF1493?style=for-the-badge" />
<img src="https://img.shields.io/badge/Design-Adapter%20Pattern-20B2AA?style=for-the-badge" />
<img src="https://img.shields.io/badge/Simulation-Fully%20Mocked-708090?style=for-the-badge" />
<img src="https://img.shields.io/badge/Testing-Deterministic%20Flows-556B2F?style=for-the-badge" />
<img src="https://img.shields.io/badge/Ethereum-Ready-3C3C3D?style=for-the-badge&logo=ethereum&logoColor=white" />
<img src="https://img.shields.io/badge/Hyperledger%20Fabric-Ready-2F3134?style=for-the-badge&logo=hyperledger&logoColor=white" />
<img src="https://img.shields.io/badge/Solana-Connector%20Ready-9945FF?style=for-the-badge&logo=solana&logoColor=white" />

</div>

A production-style cross-ledger asset transfer bridge inspired by [Hyperledger Cacti](https://github.com/hyperledger/cacti).

The bridge solves a fundamental problem in multi-chain ecosystems: moving assets between blockchains that have no native awareness of each other. It does this through a pluggable connector model — each ledger gets an adapter that speaks a common interface, and a central orchestrator drives the full transfer lifecycle from policy check to proof verification to minting on the target chain.

Everything here is fully simulated (no real blockchain nodes required), but the architecture is designed so that swapping in real connectors — ethers.js for Ethereum, the Fabric Node SDK for Hyperledger — requires only implementing the `ILedgerConnector` interface.

<img width="1325" height="1476" alt="architecture" src="https://github.com/user-attachments/assets/fe5d70ba-119d-48cd-ae47-ecfe40e8dca8" />


## What it does

- Accepts cross-ledger transfer requests via a REST API
- Runs transfers through a 10-state lifecycle: policy approval → source lock → proof generation → verification → target mint → completion
- Retries failed transfers automatically, with configurable backoff and retry limits
- Enforces pluggable policy rules (allowed pairs, max amount, asset type, caller auth, rate limit) before any transfer proceeds
- Persists all transfer state and a full audit trail to SQLite
- Exposes Prometheus-compatible metrics and a Swagger UI
- Ships with Docker Compose for one-command local deployment


## Architecture

```
┌──────────────────────────────────────────────────────────────────────┐
│                          Client / Admin                              │
└─────────────────────────────┬────────────────────────────────────────┘
                              │ HTTP REST
┌─────────────────────────────▼────────────────────────────────────────┐
│                       API Gateway  :3000                             │
│   POST /transfers   GET /transfers/:id   POST /transfers/:id/retry   │
│   GET  /health      GET /connectors      GET  /metrics               │
└──────────┬──────────────────────────────────────┬────────────────────┘
           │ initiates / queries                  │ reads
┌──────────▼──────────────────────────────────────▼────────────────────┐
│                     Transfer Orchestrator (core)                     │
│  ┌─────────────┐  ┌─────────────────┐  ┌──────────────────────────┐  │
│  │   Policy    │  │  Proof Verifier │  │  Connector Registry      │  │
│  │   Engine    │  │  (abstraction)  │  │  (pluggable adapters)    │  │
│  └─────────────┘  └─────────────────┘  └──────────────────────────┘  │
└──────────┬───────────────────────────────────────────────────────────┘
           │ reads/writes
┌──────────▼───────────────────────────────────────────────────────────┐
│               SQLite Persistence  (better-sqlite3)                   │
│              transfers table │ audit_log table                       │
└──────────────────────────────────────────────────────────────────────┘
           ▲
           │ polls (interval)
┌──────────┴───────────────────────────────────────────────────────────┐
│                    Relay Worker  :3001                               │
│         Finds pending transfers → drives them to completion          │
└──────────────────────────────────────────────────────────────────────┘
```

---

## Transfer Lifecycle

```
REQUESTED
   │
   ▼  (policy evaluation)
POLICY_APPROVED ──── FAILED
   │
   ▼  (lock asset on source ledger)
SOURCE_LOCKED ─────── FAILED
   │
   ▼  (generate cross-chain proof)
PROOF_GENERATED ───── FAILED
   │
   ▼  (verify proof)
VERIFIED ──────────── FAILED
   │
   ▼  (mint representation on target ledger)
TARGET_MINTED ─────── FAILED
   │
   ▼  (finalize)
COMPLETED

FAILED ──────────────► ROLLBACK_PENDING ──► ROLLED_BACK
       (manual rollback)
```

---


## Stack

TypeScript · Node.js · pnpm workspaces · Express · better-sqlite3 · Zod · Pino · Vitest · Docker

## Docs

See [diagrams.md](diagrams.md) for architecture diagrams, transfer lifecycle, monorepo structure, API reference, setup guide, failure simulation, policy configuration, and testing instructions.
