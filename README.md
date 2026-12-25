# EcoRecycle HCM — E-Waste Management HCM Portal

Full-stack **Human Capital Management (HCM) Portal** tailored for E-Waste recycling and IT Asset Disposition (ITAD) organizations. Built with **React + Vite** on the frontend and **Node.js + Express** on the backend.

## Features

- **Workforce & EHS Dashboard**: Live KPIs for active employees, EHS certification compliance rate, daily shift attendance, pending leave approvals, recycling hubs, and monthly payroll.
- **Employees Directory**: Searchable and filterable workforce directory by department and facility site, with full add/remove employee workflows.
- **Attendance & Shifts**: Morning, afternoon, night, and general shift tracking with quick clock-in and clock-out actions plus overtime visibility.
- **Leave Requests**: Submit and review annual, sick, casual, and post-HazMat **Safety Rest** leave requests with automatic leave balance deduction upon approval.
- **EHS Safety Certifications**: Track **R2v3**, **e-Stewards**, **OSHA HAZWOPER**, **NIST 800-88**, and lithium-ion battery handling certifications with expiry detection and one-click renewal.
- **Recycling Sites**: Manage processing plants, refurbishment centers, HazMat vaults, and reverse logistics depots with throughput utilization and assigned staff counts.
- **Payroll & Hazard Pay**: Monthly payroll breakdown combining base salary, hazard pay allowances, overtime pay, and deductions.
- **Edge, WAF & Bot Security**: Built-in header parsing, telemetry, audit logging, and policy support for **Akamai GTM**, **Akamai WAF (App & API Protector)**, **Cloudflare CDN** (including cache purge adapter), **Azure Front Door** (`X-Azure-FDID` origin lockdown), **Azure WAF**, **GCP Cloud Armor (WAF)**, and **GCP reCAPTCHA Enterprise / v3**, plus rate limiting and defense-in-depth OWASP signature rules.
- **Cloud Storage & Documents Vault**: Unified compliance document management supporting **Amazon S3**, **Google Cloud Storage (GCS project bucket)**, **Cloudflare R2** (zero-dependency AWS SigV4 + GCS RS256 OAuth2), and a safe **Local Fallback Vault**.
- **AI Agents (Claude & Microsoft 365 Copilot)**: Built-in **Model Context Protocol (MCP) JSON-RPC 2.0 server** (`/api/ai/mcp`) and **Anthropic Messages API** proxy for Claude, plus **OpenAPI 3.1 spec**, **Declarative Agent manifest**, and **Adaptive Card v1.5** handler for Microsoft 365 Copilot / Teams agents.

## Tech Stack

- **Frontend**: React 18, Vite 6, `lucide-react`, custom eco-industrial CSS design system
- **Backend**: Node.js >= 22.5 (ESM), Express 4, CORS, `dotenv`, **SQLite** via built-in `node:sqlite` (`server/src/data/ewaste-hcm.db`, WAL mode, foreign keys, auto-seeded on startup), zero-dependency `node:crypto` signing (AWS SigV4 & GCP RS256 JWT)

## Getting Started

```bash
# 1. Install dependencies for both server and client
npm run install:all

# 2. (Optional) Seed or re-seed the SQLite database explicitly
npm run seed

# 3. Start the Node.js API server (http://localhost:4000)
npm run dev:server

# 4. In a second terminal, start the React client (http://localhost:5173)
npm run dev:client
```

The Vite dev server automatically proxies `/api` requests to `http://localhost:4000`.

### Environment Variables

See [`server/.env.example`](server/.env.example) and [`client/.env.example`](client/.env.example) for optional credentials covering Akamai GTM/WAF, Cloudflare CDN/R2, Azure Front Door/WAF, GCP Cloud Armor/reCAPTCHA/GCS, Amazon S3, Anthropic Claude, and Microsoft 365 Entra ID.

### Tests & Production Build

```bash
npm test
npm run build
```

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/health` | Health check with detected edge provider & request ID |
| `GET` | `/api/health/gtm` | Akamai GTM / Azure Front Door liveness & datacenter probe |
| `GET` | `/api/dashboard` | Aggregated KPIs, department breakdown, sites, and compliance alerts |
| `GET` | `/api/employees` | List/filter employees (`?search=&department=&siteId=&status=`) |
| `POST` | `/api/employees` | Create a new employee |
| `PUT` | `/api/employees/:id` | Update employee details |
| `DELETE` | `/api/employees/:id` | Remove an employee |
| `GET` | `/api/sites` | List recycling sites with staff headcount |
| `POST` | `/api/sites` | Register a new recycling site |
| `GET` | `/api/attendance` | List shift attendance records |
| `POST` | `/api/attendance/clock-in` | Clock in an employee for a shift |
| `POST` | `/api/attendance/:id/clock-out` | Clock out an active shift |
| `GET` | `/api/leaves` | List leave requests |
| `POST` | `/api/leaves` | Submit a new leave request |
| `PATCH` | `/api/leaves/:id` | Approve or reject a leave request |
| `GET` | `/api/certifications` | List EHS safety certifications with computed expiry status |
| `POST` | `/api/certifications` | Add a certification record |
| `PATCH` | `/api/certifications/:id/renew` | Renew a certification |
| `GET` | `/api/payroll` | Monthly payroll run summary with hazard pay & overtime |
| `GET` | `/api/security/providers` | Edge, GTM, CDN, WAF, and reCAPTCHA status & telemetry |
| `PUT` | `/api/security/providers/:id` | Update provider enabled/mode/config (secrets masked) |
| `GET` | `/api/security/events` | Query WAF & edge security audit log |
| `POST` | `/api/security/recaptcha/verify` | Verify GCP reCAPTCHA Enterprise / v3 token |
| `POST` | `/api/security/cloudflare/purge` | Purge Cloudflare CDN cache (live API or dry-run) |
| `POST` | `/api/security/waf/inspect` | Run sample payload against WAF signature rules |
| `GET` | `/api/storage/providers` | Status & usage for Amazon S3, GCS, Cloudflare R2, and Local Vault |
| `POST` | `/api/storage/test` | Test storage provider connectivity |
| `GET` | `/api/documents` | List compliance documents across storage backends |
| `POST` | `/api/documents` | Upload a document to S3, GCS, Cloudflare R2, or Local Vault |
| `GET` | `/api/documents/:id/download` | Download a stored document |
| `DELETE` | `/api/documents/:id` | Delete a document record and stored object |
| `GET` | `/api/ai/agents/status` | Status, tool catalog, and config snippets for Claude & M365 |
| `POST` | `/api/ai/mcp` | Model Context Protocol (MCP) JSON-RPC 2.0 server for Claude |
| `POST` | `/api/ai/claude/chat` | Anthropic Messages API proxy with live HCM tool grounding |
| `GET` | `/api/ai/m365/openapi.json` | OpenAPI 3.1 schema for Microsoft 365 Copilot plugin import |
| `GET` | `/api/ai/m365/manifest.json` | Microsoft 365 Declarative Agent manifest |
| `POST` | `/api/ai/m365/agent` | M365 Copilot / Teams webhook returning Adaptive Card v1.5 JSON |
| `GET` | `/api/ai/activity` | AI agent tool execution audit log |

## Infrastructure Blueprints

Reference templates are located in [`infra/`](infra/):

- [`infra/edge-waf-blueprint.json`](infra/edge-waf-blueprint.json) — Akamai GTM/WAF, Cloudflare CDN/R2, Azure Front Door/WAF, GCP Cloud Armor/reCAPTCHA/GCS policy blueprint
- [`infra/ai/claude-mcp-config.json`](infra/ai/claude-mcp-config.json) — Claude Desktop / Claude Code MCP configuration
- [`infra/ai/m365-declarative-agent.json`](infra/ai/m365-declarative-agent.json) — Microsoft 365 Declarative Agent manifest

## Task Tracking

Tasks for this repository are tracked as [GitHub Issues](https://github.com/kartikgurnani/ewaste-hcm-portal/issues) (`#1`–`#8`), organized with `backend`, `frontend`, `compliance`, and `devops` labels.
