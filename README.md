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

## Tech Stack

- **Frontend**: React 18, Vite 6, `lucide-react`, custom eco-industrial CSS design system
- **Backend**: Node.js >= 22.5 (ESM), Express 4, CORS, `dotenv`, **SQLite** via built-in `node:sqlite` (`server/src/data/ewaste-hcm.db`, WAL mode, foreign keys, auto-seeded on startup)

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

### Production Build

```bash
npm run build
```

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/health` | Health check |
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

## Task Tracking

Tasks for this repository are tracked as [GitHub Issues](https://github.com/kartikgurnani/ewaste-hcm-portal/issues) (`#1`–`#8`), organized with `backend`, `frontend`, `compliance`, and `devops` labels.
