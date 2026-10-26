# SITEPOINT — Construction Site Management SaaS

**Phase 1: Foundation Setup**

SITEPOINT is a modern, reliable SaaS platform designed for construction site management, field reporting, task tracking, and resource management.

This repository represents the completed **Phase 1: Foundation Setup**, establishing a clean, decoupled full-stack architecture, comprehensive TypeScript configuration, server health verification, and production readiness for Render.

---

## Tech Stack (Phase 1)

| Layer | Technology | Details |
|---|---|---|
| **Frontend** | React 19 + TypeScript | Single Page Application (SPA) |
| **Bundler / Dev** | Vite 8 + Tailwind CSS v4 | High-performance bundling and modern styling |
| **Backend** | Node.js + Express + TypeScript | Modular API server (`/server/routes`) |
| **Server Runner** | `server.ts` via `tsx` | Unified development and production entry point |
| **Database & Auth** | Supabase *(Prepared for Phase 2)* | Configuration and client/server secret boundary prepared |
| **Version Control** | GitHub | Comprehensive `.gitignore` protecting secrets |
| **Deployment Target**| Render | Web Service deployment ready |

---

## Project Structure

```
├── .env.example            # Environment variables template (placeholder values only)
├── .gitignore              # Git ignore rules for node_modules, dist, logs, and secrets
├── index.html              # HTML entry point with synchronized metadata
├── metadata.json           # AI Studio applet metadata & permissions
├── package.json            # Scripts, dependencies, and project metadata
├── README.md               # Project documentation and setup guide
├── render.yaml             # Render Blueprint configuration for automated deployment
├── server.ts               # Express server entry point (Vite middleware in dev, static in prod)
├── tsconfig.json           # Unified TypeScript configuration (DOM + Node types)
├── vite.config.ts          # Vite build and plugin configuration
├── server/                 # Backend source directory
│   └── routes/
│       └── health.ts       # Modular GET /api/health endpoint
└── src/                    # Frontend source directory
    ├── components/
    │   ├── ArchitectureCard.tsx  # Stack pillars breakdown
    │   ├── Header.tsx            # Application shell header and brand badges
    │   ├── HealthChecker.tsx     # Live /api/health test component with latency diagnostics
    │   └── PhaseRoadmap.tsx      # Phase 1 verification checklist and scripts
    ├── types/
    │   └── health.ts             # TypeScript interfaces for API contracts
    ├── App.tsx                   # Main application shell & placeholder page
    ├── index.css                 # Global Tailwind CSS imports
    └── main.tsx                  # React DOM mount
```

---

## Prerequisites

- **Node.js**: `v20.x` or higher (LTS recommended)
- **npm**: `v10.x` or higher

---

## Installation & Setup

1. **Clone the repository:**
   ```bash
   git clone https://github.com/your-username/sitepoint-2.git
   cd sitepoint-2
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure Environment Variables:**
   Copy the `.env.example` template to `.env`:
   ```bash
   cp .env.example .env
   ```
   *Note: `.env.example` contains only placeholder variable names. Never commit real keys or private service-role tokens.*

---

## Local Development

Start the full-stack development server:
```bash
npm run dev
```

- **Application URL:** [http://localhost:3000](http://localhost:3000)
- **Health-Check API:** [http://localhost:3000/api/health](http://localhost:3000/api/health)

In development mode, `server.ts` mounts Vite as middleware, giving you instant Hot Module Replacement (HMR) for frontend components alongside live backend Express API routes on a single port (`3000`).

---

## Available Scripts

| Script | Command | Purpose |
|---|---|---|
| `npm run dev` | `tsx server.ts` | Starts the full-stack development server with Vite middleware |
| `npm run build` | `vite build` | Compiles optimized static assets into `/dist` |
| `npm start` | `tsx server.ts` | Starts the Express server in production mode serving `/dist` |
| `npm run typecheck` | `tsc --noEmit` | Runs full-codebase TypeScript validation |
| `npm run lint` | `tsc --noEmit` | Alias for TypeScript linting / type validation |
| `npm run clean` | `rm -rf dist` | Cleans production build output directory |

---

## API Documentation

### Health Check Endpoint
- **URL:** `/api/health`
- **Method:** `GET`
- **Description:** Returns real-time service availability, uptime, memory consumption, and runtime environment.
- **Sample Response:**
  ```json
  {
    "status": "ok",
    "service": "SITEPOINT API",
    "version": "1.0.0-phase1",
    "phase": "Phase 1 - Foundation Setup",
    "timestamp": "2026-10-26T10:04:22.000Z",
    "uptimeSeconds": 42,
    "environment": "development",
    "system": {
      "nodeVersion": "v22.14.0",
      "platform": "linux",
      "memoryUsedMb": 38.45
    }
  }
  ```

---

## Deployment Target: Render

This project is configured for deployment as a **Render Web Service**.

### Configuration on Render:
1. **Environment:** Node
2. **Build Command:** `npm install && npm run build`
3. **Start Command:** `npm start`
4. **Health Check Path:** `/api/health`
5. **Environment Variables:**
   - `NODE_ENV`: `production`
   - `PORT`: `10000` (Render will inject this automatically or use default)

A `render.yaml` blueprint file is included in the root directory for automated one-click deploys.

---

## Security & Architecture Discipline

- **Zero-Secret Boundary:** Supabase service-role keys bypass Row Level Security (RLS) and must **never** be prefixed with `VITE_` or imported in frontend files.
- **Frontend vs Backend Separation:** Frontend code lives in `/src`, backend logic lives in `/server`. All client requests to internal services flow through `/api/*` proxies.
- **Scope Integrity:** In strict accordance with Phase 1 constraints, no mock auth, hardcoded credentials, or premature database tables are included. Real authentication and database schemas will be provisioned in Phase 2.
