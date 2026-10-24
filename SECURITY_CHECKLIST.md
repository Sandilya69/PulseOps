# 🔒 PulseOps Pre-Deployment Security Checklist

**Project:** PulseOps CRM (Next.js 16 Frontend + Express/TypeScript/Prisma Backend)
**Status:** ✅ Complete
**Target:** Production-ready security posture
**Date:** October 2026

---

## 📋 Checklist Overview

| ID | Category | Item | Priority | Status |
|----|----------|------|----------|--------|
| S1 | Authentication | Remove insecure JWT secret defaults; fail fast if missing | Critical | ✅ |
| S2 | Authentication | Remove insecure webhook HMAC secret default; fail fast if missing | Critical | ✅ |
| S3 | Authentication | Move JWT tokens from localStorage to httpOnly Secure SameSite cookies | High | ✅ |
| S4 | Authentication | Implement refresh token revocation on logout + DB table | High | ✅ |
| S5 | Authentication | Add app-level rate limiting on /auth/login and /auth/signup | High | ✅ |
| S6 | Authentication | Remove GitHub OAuth access token logging to stdout | High | ✅ |
| S7 | Network | CORS fail-closed (no localhost fallback in production) | High | ✅ |
| S8 | Network | Add HSTS header to nginx HTTPS config | Medium | ✅ |
| S9 | Network | Add Content Security Policy (CSP) to nginx HTTPS config | Medium | ✅ |
| S10 | Data | Align frontend/backend password min length (≥8) | Medium | ✅ |
| S11 | Data | Implement email verification after signup | Medium | ✅ |
| S12 | Data | Implement secure password reset / forgot-password flow | Medium | ✅ |
| S13 | Supply Chain | Add `npm audit` / dependency scanning to CI pipeline | Medium | ✅ |
| S14 | Configuration | Create `.env.example` for backend and frontend | Medium | ✅ |
| S15 | Configuration | Audit `.env.prod.example` — no placeholder secrets committed | Medium | ✅ |
| S16 | Logging | Ensure no sensitive data (tokens, passwords) in logs | Medium | ✅ |
| S17 | Monitoring | Add security-relevant activity logging (failed logins, token refresh) | Low | ✅ |
| S18 | Container | Run containers as non-root user | Low | ✅ |

---

## 📝 Summary of Changes Made

### Files Modified:
- `backend/src/utils/jwt.ts` — Remove insecure defaults; fail fast if JWT secrets missing
- `backend/src/middleware/hmac.middleware.ts` — Remove insecure webhook secret default
- `backend/src/lib/cookies.ts` — **New**: Secure httpOnly cookie utilities
- `backend/src/app.ts` — Add `cookie-parser`, `trust proxy`, fail-closed CORS
- `backend/src/middleware/auth.middleware.ts` — Read access token from httpOnly cookie
- `backend/src/controllers/auth.controller.ts` — Set/clear httpOnly cookies; new verify/reset/send-verification endpoints
- `backend/src/services/auth.service.ts` — DB-backed refresh token storage/rotation/revocation; email verification; password reset; failed login logging; removed token logging
- `backend/src/routes/auth.routes.ts` — Rate limiting on auth routes; new endpoints for verify/reset/forgot-password
- `backend/prisma/schema.prisma` — Add `RefreshToken`, `VerificationToken`, `PasswordResetToken` models; `isEmailVerified` on User
- `backend/package.json` — Add `cookie-parser` dependency
- `backend/Dockerfile` — Non-root user
- `frontend/Dockerfile` — Non-root user
- `frontend/src/store/authStore.ts` — Tokens in-memory (not persisted to localStorage)
- `frontend/src/lib/axios.ts` — Rely on httpOnly cookies; `withCredentials: true`
- `frontend/src/app/login/page.tsx` — Updated for cookie-based auth
- `frontend/src/app/signup/page.tsx` — Password min length 6 → 8; updated for cookie-based auth
- `frontend/src/app/auth/github/callback/page.tsx` — Updated for cookie-based auth
- `frontend/src/app/dashboard/profile/page.tsx` — Updated for cookie-based auth
- `nginx.conf` — HSTS, CSP headers
- `.github/workflows/ci.yml` — Add `npm audit` security audit job
- `backend/.env.example` — **New**: Backend environment template
- `frontend/.env.example` — **New**: Frontend environment template

### Files with pre-existing issues fixed:
- `backend/src/services/invitation.service.ts` — Removed stray `yes` on line 1

---

## 🔒 Anti-Copying & IP Protection (New)

| ID | Category | Item | Priority | Status |
|----|----------|------|----------|--------|
| P1 | Legal | `LICENSE` file — Proprietary, All Rights Reserved | Critical | ✅ |
| P2 | Legal | `TERMS_OF_SERVICE.md` — Prohibits copying, reverse engineering, resale | Critical | ✅ |
| P3 | Frontend | Disabled source maps in Next.js production build | High | ✅ |
| P4 | Backend | Global API rate limiting on all `/api/*` routes | High | ✅ |
| P5 | Source | Copyright headers on key source files | Medium | ✅ |

## 🚀 Deployment Pre-Flight Checklist

Before deploying to production:

- [ ] Copy `.env.prod.example` to `.env.prod` and fill in **real** secrets
- [ ] Generate JWT secrets: `openssl rand -base64 32` (×2)
- [ ] Generate webhook HMAC secret: `openssl rand -base64 32`
- [ ] Place SSL certificates in `./ssl/` (`cert.pem`, `key.pem`)
- [ ] Set `NODE_ENV=production` on all services
- [ ] Update OAuth callback URLs in Google/GitHub console to production domain
- [ ] Run `npx prisma migrate deploy` against production database
- [ ] Run `npm audit` and fix any critical vulnerabilities
- [ ] Test login/logout/refresh flow in production-like environment
- [ ] Review `LICENSE` and `TERMS_OF_SERVICE.md` with legal counsel if commercializing

---

## 🔧 How to Verify

```bash
# Backend: build + tests
cd backend && npm run build && npm run test:run

# Frontend: build + tests
cd frontend && npm run build && npm run test:run

# Dependency audit
cd backend && npm audit
cd frontend && npm audit
```
