# PeopleSphere HRMS API Documentation Notes

Swagger UI is served at `/docs` and generated from route annotations plus `src/utils/swagger.js`.

Base URL: `VITE_API_BASE_URL` (default `https://api.peoplesphere.local/v1` — mounted at `/v1` and aliased at `/api/v1`).

## Exposed Route Groups

- `/auth` — Login, refresh (`{ accessToken }`), forgot-password, verify-otp, reset-password, me, logout
- `/users` — User administration
- `/employees` — Employee directory CRUD (`EMP-XXXX`) & documents
- `/org-chart` — Hierarchy tree grouped by manager & department
- `/attendance` — Records, check-in, check-out, regularization, status verification
- `/timesheets` — Project hours logging & manager approval
- `/shifts` — Shift schedules
- `/leave` — Balance (`{ annual, sick, casual }`), requests (atomic balance update), holiday calendar
- `/payroll` — Summary, cycles, records, verify, run disbursement, payslips, statutory (EPF/TDS 24Q/PT + CSV challan)
- `/expenses` — Expense claims & reimbursements
- `/assets` — IT hardware assets & assignment
- `/onboarding` — New hire onboarding checklists & stage progression
- `/offboarding` — Exit clearance checklists & status progression
- `/recruitment` — Job requisitions & candidate pipeline
- `/performance` — OKR goals & 360° feedback
- `/tasks` — Task board & status transitions
- `/documents` — Policy documents & e-acknowledgement
- `/lms` — LMS courses & progress tracking
- `/helpdesk` — HR support tickets & SLA tracking
- `/announcements` — Organization & department announcements
- `/notifications` — In-app notifications & read status
- `/reports` — People analytics (`chartData`, `departmentBreakdown`), attendance/payroll/employee reports
- `/settings` — Organization, policies & security configuration
- `/dashboard` — Executive KPI summary
