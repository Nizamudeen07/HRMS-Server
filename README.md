# PeopleSphere HRMS Backend

High-security, production-grade HRMS backend built with Express 5, PostgreSQL, Prisma, pinned HS256 JWT + refresh sessions, brute-force account lockout, RBAC (`admin`, `hr`, `manager`, `employee`), XSS input sanitization, authenticated file downloads, Redis-backed rate limiting, Socket.IO, BullMQ, Helmet, and Swagger.

## Quick Start

```bash
npm install
cp .env.example .env
# Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD in .env
npm run prisma:deploy
npm run seed
npm run dev
```

- **Base API URL**: `http://localhost:5000/v1` (also aliased at `/api/v1`)
- **Health**: `GET /health` and `GET /health/ready`
- **Swagger docs**: `GET /docs` (disabled automatically when `NODE_ENV=production` unless `ENABLE_SWAGGER=true`)

## Initial Admin Bootstrap

The seed script creates **only** RBAC roles/permissions, baseline system settings, and the initial administrator account from `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` (zero dummy employee/payroll/HR records).

## Testing

```bash
npm test
```
# HRMS-Server
