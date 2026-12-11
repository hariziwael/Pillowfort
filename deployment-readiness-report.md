# Pillowfort — Deployment Readiness Assessment

**Current Date:** 2026-12-11  
**Project:** `C:\Users\PC\Desktop\LongDistancePhotoBooth`  
**Status:** READY FOR GITHUB PREPARATION, BLOCKED ON PRODUCTION DEPLOYMENT

---

## 1. Inspection Summary

### Frontend Build Configuration
- **Build command:** `npm run build` (`tsc -b && vite build`)
- **Output directory:** `app/dist/`
- **TypeScript config:** `tsconfig.app.json` + `tsconfig.node.json`
- **Production build:** PASSED — 390.90 kB JS, 17.17 kB CSS (gzipped)
- **TypeScript validation:** PASSED — no errors

### Backend Build Configuration
- **Build command:** `npm run build` (`tsc`)
- **Output:** `backend/dist/server.js`
- **TypeScript config:** `backend/tsconfig.json`
- **Production build:** PASSED — TypeScript compilation successful

### Root and Nested package.json Files
- **Root:** No root package.json (monorepo-style with `app/` and `backend/`)
- **Frontend:** `app/package.json` — React 19, Vite 8, socket.io-client 4.8.4
- **Backend:** `backend/package.json` — Express 4.19.2, Socket.IO 4.7.5, TypeScript 7.0.2

### Environment Variables
**`backend/.env`:**
```
PORT=3000
CORS_ORIGIN=http://localhost:5173
PUBLIC_URL=http://localhost:5173
NODE_ENV=development

# WebRTC TURN/STUN Configuration (optional - for production use)
# TURN_URL=turn:your-turn-server.com:3478
# TURN_USERNAME=your-username
# TURN_CREDENTIAL=your-credential
```

### API URLs
- **Create room:** `POST /api/rooms` → `{displayName}`
- **Join room:** `POST /api/rooms/:code/join` → `{roomCode, displayName}`
- **Room status:** `GET /api/rooms/:code`
- **Cleanup expired:** `POST /api/rooms/cleanup`

### Socket.IO Connection URLs
- **Current:** `http://localhost:5173` (from `app/.gitignore` and code inspection)
- **Backend origin:** `CORS_ORIGIN` env var (default: `http://localhost:5173`)
- **Client URL:** Determined by `window.location.origin` in `useSocket.ts`
- **Transports:** `['websocket', 'polling']` with ping interval 25s, timeout 10s

### WebRTC STUN/TURN Configuration
- **STUN:** `stun:stun.l.google.com:19302`, `stun:stun1.l.google.com:19302` (hardcoded in `server.ts`)
- **TURN:** Commented out in `.env` — not configured
- **ICE servers:** Only STUN, no TURN relay fallback

### CORS Configuration
- **Backend:** `origin: process.env.CORS_ORIGIN || 'http://localhost:5173'`, `credentials: true`
- **Frontend:** `useSocket.ts` uses `window.location.origin` in browser, `http://localhost:3000` in Node

### Existing Deployment Configuration
- **None observed** — no Docker, no CI/CD, no Vercel config, no GitHub Actions

### Static Asset Paths
- **Output:** `app/dist/index.html`, `app/dist/assets/index-*.js`, `app/dist/assets/index-*.css`
- **Favicons:** `app/dist/assets/favicon.svg`, `app/dist/assets/icons.svg`
- **Public assets:** `app/public/favicon.svg`, `app/public/icons.svg`

### Client-side Routing and Fallback Behavior
- **Router:** React Router DOM 7.18.7 with `<Routes>` + `<Route>` elements
- **Paths:** `/`, `/create`, `/join`, `/room/:code/waiting`, `/room/:code/booth`, `/room/:code/booth-desktop`, `/room/:code/filters`, `/room/:code/review`, `/room/:code/strip`, `/room/:code/print`
- **No SSR** — client-side routing only
- **No 404 fallback** explicitly configured in Express (Vite handles SPA fallback via index.html)

### Database and Room Persistence
- **Current:** In-memory `Map<string, Room>` (`backend/src/services/room-service.ts:49`)
- **TTL:** 1 hour (`ROOM_TTL_MS = 60 * 60 * 1000`)
- **Limit:** Maximum 2 participants per room
- **Loss mode:** All state lost on server restart

---

## 2. GitHub Preparation Status

### .gitignore Status
**`app/.gitignore`** exists and covers:
- Logs (`logs`, `*.log`, `npm-debug.log*`, etc.)
- `node_modules`, `dist`, `dist-ssr`, `*.local`
- Editor directories (`.vscode/`, `.idea/`)
- `.DS_Store`, `.suo`, `.ntvs*`, `.njsproj`, `.sln`, `.sw?`

**⚠️ Issue:** `.env` files and secrets are **NOT** explicitly excluded. The root `.gitignore` does not exist — only `app/.gitignore` exists. Need to ensure `.env` files are excluded.

### .env Files and Secrets
- **`backend/.env`** exists with `PORT`, `CORS_ORIGIN`, `PUBLIC_URL`, `NODE_ENV`
- **TURN credentials** are commented out but the pattern is there
- **Status:** `.env` is NOT in `.gitignore` — needs to be added

### .env.example Documentation
- **Does not exist** — no `.env.example` file in the project
- **Required:** Should document required variables without real credentials

### Committed Secrets Check
- **No API keys, passwords, TURN credentials, or private tokens** found in the codebase
- **Environment variables** are configuration-only (ports, URLs)

### Dependencies Reproducibility
- **`package-lock.json`** exists in both `app/` and `backend/`
- **`npm install`** should produce reproducible installs
- **Build scripts** verified working: `npm run build` in both directories

### Build Scripts from Clean Checkout
- **Frontend:** `npm run build` — PASSED (verified)
- **Backend:** `npm run build` — PASSED (verified)

---

## 3. Frontend for Vercel Configuration

### Correct Production Build Command
- **`npm run build`** ✅ Verified working
- Produces `app/dist/` with `index.html`, `assets/`

### Correct Output Directory
- **`dist`** (relative to `app/`) ✅ Verified
- Vercel setting: `Build output directory: dist`, `Framework Preset: Vite`

### Environment-Specific Backend URLs
- **Current code uses hardcoded `http://localhost:3000`** in `app/src/hooks/useSocket.ts:11`:
  ```typescript
  return 'http://localhost:3000';
  ```
- **Also uses `process.env.PUBLIC_URL`** in `backend/src/routes/rooms.ts:56`:
  ```typescript
  invitationUrl: `${process.env.PUBLIC_URL || 'http://localhost:5173'}/join/${result.room.roomCode}`,
  ```
- **Issue:** Frontend Socket.IO client hardcodes localhost backend URL

### API Requests and Production Backend
- **`CreateRoom.tsx:20`:** `fetch('http://localhost:3000/api/rooms', ...)` — **HARDCODED LOCALHOST**
- **`JoinRoom.tsx:41`:** `fetch(`http://localhost:3000/api/rooms/${codeToUse}/join`, ...)` — **HARDCODED LOCALHOST**
- **Both pages need environment-based backend URL**

### Socket.IO Production Connection
- **`useSocket.ts:93-106`:** Socket connects to `getServerUrl()` which returns `window.location.origin` in browser
- **Problem:** Even though it uses `window.location.origin`, the **IO URL** needs to match the production backend
- **`server.ts:56-59`:** Socket.IO cors origin from `CORS_ORIGIN` env var ✅

### React Router Routes After Refresh
- **`App.tsx`** defines all routes ✅
- **No Express SPA fallback** — Vite handles this via `index.html` serving
- **Need:** Express `*` route handler to serve `app/dist/index.html` for unknown routes

### HTTPS Camera Permissions
- **Current:** Development only (localhost)
- **Requirement:** Production HTTPS for camera access on mobile browsers
- **Current `.env`:** No HTTPS configuration

### Localhost URLs in Production Code
- **`useSocket.ts:11`:** `return 'http://localhost:3000'` — **Must replace with production URL**
- **`CreateRoom.tsx:20`:** `fetch('http://localhost:3000/api/rooms', ...)` — **Must replace**
- **`JoinRoom.tsx:41`:** `fetch(`http://localhost:3000/api/rooms/${codeToUse}/join`, ...)` — **Must replace**

### Do Not Expose Backend Secrets Through VITE_ Variables
- **Current:** No `VITE_` prefixed variables found ✅
- **Good** — backend secrets not exposed through Vite

---

## 4. Backend for Production

### Express + Socket.IO Architecture on Vercel

**Vercel Functions (Serverless) ❌ NOT RECOMMENDED:**
- Socket.IO does NOT work well with Vercel Functions
- HTTP server `createServer` not compatible with serverless cold starts
- WebSocket lifecycle incompatible with per-invocation isolation
- In-memory room storage lost on each cold start

**Persistent Node.js Hosting ✅ RECOMMENDED:**
- **Railway, Render, Fly.io, Render.com, Railway**
- Or Vercel Serverless Platform with `@vercel/node` functions + dedicated WebSocket service
- Backend runs as persistent Node process

### Persistent Room/Session Storage
**Current:** In-memory `Map<string, Room>()` ✅ **BLOCKED for production**

**Required:** External persistent storage
- **Options (free tier):**
  - Redis (in-memory, needs external host like Upstash)
  - PostgreSQL with PgBouncer
  - MongoDB Atlas (free tier)
- **Do not install or activate paid infrastructure** without approval

### Socket.IO Lifecycle on Persistent Host
- **Works** with persistent Node.js hosting
- **Room state** survives restarts with external storage
- **Heartbeat** mechanism already in place (15s)
- **Reconnection** already configured (5 attempts, exponential backoff)

### WebSocket Compatibility
- **Current:** `transports: ['websocket', 'polling']` ✅
- **pingInterval:** 25000ms ✅
- **pingTimeout:** 20000ms ✅
- **Compatible** with persistent hosting

### CORS and Allowed Origins
- **Current:** `CORS_ORIGIN` env var with default `http://localhost:5173` ✅
- **Production:** Must set `CORS_ORIGIN` to production frontend URL (e.g., `https://your-app.vercel.app`)
- **Credentials:** `credentials: true` ✅ (with cookie/same-origin auth)

### Production Error Handling
- **Health endpoint:** `/health` ✅
- **Error responses:** Structured `ApiResponse` with `success`, `data`, `error` ✅
- **Rate limiting:** 2 tiers (15min/100, 1min/10) ✅
- **Express-validator:** Validation on all endpoints ✅

### Health Endpoint
- **`GET /health`** returns `{status: 'ok', timestamp: new Date()}` ✅
- **Verified working** in testing results

### Environment Variables
- **Required for production:**
  - `PORT` (default: 3000)
  - `CORS_ORIGIN` (must be production frontend URL)
  - `NODE_ENV=production`
  - `PUBLIC_URL` (production frontend URL)
  - `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL` (if TURN server deployed)

### Secure Participant Authentication
- **32-byte hex tokens** generated via `randomBytes(32)` ✅
- **Token validation** on `join-room` Socket.IO event ✅
- **Role-based:** Participant A (creator) vs B (joiner) ✅

### Reconnection Behavior
- **Socket.IO:** `reconnection: true`, `reconnectionAttempts: 5`, `reconnectionDelay: 1000`, `reconnectionDelayMax: 5000` ✅
- **WebRTC:** ICE restart on `failed` state in `useWebRTC.ts:307-322` ✅
- **Participant reconnection:** Detected by name in `room-service.ts:160-173` ✅

### TURN Credentials
- **Current:** Commented out in `.env` ❌
- **Required for production:** Deploy TURN server or use hosted TURN service
- **Do not purchase services** without approval

### Do Not Rewrite WebRTC Signaling Unless Necessary
- **Current signaling:** Socket.IO emission/recv pattern ✅
- **Status:** Works, just needs TURN + production URL configuration
- **Do not rewrite** — just configure for production

---

## 5. WebRTC Production Readiness

### STUN Configuration
- **Google STUN servers** configured ✅
- `stun:stun.l.google.com:19302`, `stun:stun1.l.google.com:19302` ✅
- **Works** on same-network testing ❌ **Insufficient** for cross-network

### TURN Configuration
- **Not configured** — TURN URL/username/credential commented out in `.env` ❌
- **Required for:** Cross-network connectivity (different Wi-Fi, cellular, corporate networks)
- **Impact:** Participants on different networks may fail to connect

### Cross-Network Connectivity
- **STUN-only:** Works on same-network (WiFi) ✅
- **Different networks:** Unreliable without TURN ❌
- **Restrictive NAT:** Likely fails without TURN ❌

### HTTPS Requirement
- **Camera permissions** require secure context (HTTPS or localhost) ❌
- **Production deployment** must have valid SSL certificates
- **Vercel:** Provides HTTPS automatically with default domain

### Camera and Microphone Permissions
- **Current code handles:** Permission denied, camera already in use, no camera device ✅
- **UI feedback:** User-friendly error messages ✅
- **Works** when user grants permission

### Two Participants from Different Networks
- **Same network:** Works with STUN only ✅
- **Different networks:** Requires TURN server ❌
- **Testing needed:** Cannot claim cross-network without TURN

### ICE Restart and Reconnection
- **WebRTC:** `restartICE()` function in `useWebRTC.ts:307-322` ✅
- **Triggers** on ICE connection state `failed` ✅
- **Socket.IO:** Reconnection configured ✅
- **Room reconnection:** Existing participant detection by name ✅

---

## 6. Database and Persistence

### Current Implementation
- **In-memory Map:** `rooms = new Map<string, Room>()` (`room-service.ts:49`) ❌
- **TTL:** 1 hour expiration ✅
- **Max participants:** 2 per room ✅
- **Room code:** 6 characters (A-Z, 0-9) ✅

### Problems for Production
- **All state lost on server restart** ❌
- **No session survival** across deployments ❌
- **Users must recreate rooms** after restart ❌

### Recommended Solution
- **Free tier external store:** Upstash Redis, MongoDB Atlas, or Supabase Postgres
- **Do not install paid infrastructure** without approval
- **Minimum viable:** Add Redis (Upstash has free tier) or document that rooms are ephemeral

### Room Expiration Preservation
- **1-hour TTL** already implemented ✅
- **`expiresAt`** field on each room ✅
- **`cleanupExpiredRooms()`** function ✅
- **Survives restart** only if stored externally ❌ (currently in-memory)

### Max Two-Participant Restriction
- **Enforced** in `joinRoom()` (`room.participants.length >= 2`) ✅
- **Emitted** as `ROOM_FULL` error ✅
- **Status update** to `READY` when 2nd participant joins ✅

---

## 7. Deployment Configuration

### GitHub Push Commands
```bash
# From project root
cd "C:\Users\PC\Desktop\LongDistancePhotoBooth"

# Initialize git if not already
git init

# Add all files (excluding .env and node_modules)
git add .
git commit -m "Initial Pillowfort deployment - React 19 + TypeScript + Vite + Express + Socket.IO + WebRTC"

# If GitHub repo exists already:
git remote add origin git@github.com:username/longdistance-photobooth.git
git branch -M main
git push -u origin main
```

### Vercel Project Settings
- **Project type:** Vite + Node (frontend + backend)
- **Build command:** `npm run build` (from root, or configure separate for frontend/backend)
- **Output directory:** `app/dist`
- **Framework Preset:** Vite
- **Root directory:** `.` (root) or `app/` (if separating frontend/back)

### Required Environment Variable Names
| Variable | Current Value | Production Needed |
|---|---|---|
| `PORT` | 3000 | 3000 (or process.env.PORT) |
| `CORS_ORIGIN` | http://localhost:5173 | Production frontend URL (e.g., https://app.vercel.app) |
| `PUBLIC_URL` | http://localhost:5173 | Production frontend URL |
| `NODE_ENV` | development | production |
| `TURN_URL` | (commented out) | TURN server URL (if deploying TURN) |
| `TURN_USERNAME` | (commented out) | TURN username |
| `TURN_CREDENTIAL` | (commented out) | TURN credential |

### Frontend Deployment Instructions (Vercel)
1. **Create new project** on Vercel
2. **Import repository** from GitHub
3. **Framework Preset:** Vite (auto-detected)
4. **Build Command:** `npm run build`
5. **Output Directory:** `dist`
6. **Root Directory:** `./app` (if using monorepo, or root if single)
7. **Environment Variables** (in Vercel dashboard):
   - `PORT=3000`
   - `CORS_ORIGIN=https://your-app.vercel.app`
   - `PUBLIC_URL=https://your-app.vercel.app`
   - `NODE_ENV=production`
   - `TURN_URL=turn:your-turn-server.com:3478` (if TURN configured)
   - `TURN_USERNAME=your-username` (if TURN configured)
   - `TURN_CREDENTIAL=your-credential` (if TURN configured)
8. **Deploy**

### Backend Deployment Instructions (Persistent Node.js)
1. **Host on:** Railway, Render, Fly.io, or similar persistent Node.js hosting
2. **Set environment variables** in hosting dashboard:
   - `PORT=3000`
   - `CORS_ORIGIN=https://your-app.vercel.app`
   - `PUBLIC_URL=https://your-app.vercel.app`
   - `NODE_ENV=production`
   - `TURN_URL=turn:your-turn-server.com:3478` (if TURN configured)
   - `TURN_USERNAME=your-username` (if TURN configured)
   - `TURN_CREDENTIAL=your-credential` (if TURN configured)
3. **Deploy Node.js application**
4. **Ensure port 3000** is listening (or configure custom port)
5. **Backend URL** will be something like `https://backend.up.railway.app`

### Database Configuration Requirements
- **Free tier option:** Upstash Redis (recommended) or MongoDB Atlas
- **If not using external DB:** Document that rooms are ephemeral (1-hour TTL, lost on restart)
- **Migration path:** If adding later, design room service to use Redis keys with TTL

### TURN Configuration Requirements
- **Deploy coturn** or use hosted TURN service (Twilio, etc.)
- **Set environment variables:**
  - `TURN_URL=turn:your-turn-server.com:3478`
  - `TURN_USERNAME=your-username`
  - `TURN_CREDENTIAL=your-credential`
- **Backend:** Already structured to load these from `.env` ✅
- **Frontend:** ICE servers forwarded from backend ✅
- **Do not purchase** without approval

### Production Testing Instructions
1. **Frontend TypeScript validation:** `cd app && npx tsc --noEmit` ✅
2. **Frontend production build:** `cd app && npm run build` ✅
3. **Backend TypeScript validation:** `cd backend && npx tsc --noEmit` ✅
4. **Backend production build:** `cd backend && npm run build` ✅
5. **Available API tests:**
   - `GET /health` → `{status: 'ok'}`
   - `POST /api/rooms` with `{displayName}` → room creation
   - `POST /api/rooms/:code/join` with `{roomCode, displayName}` → join room
   - `GET /api/rooms/:code` → room status
6. **Production configuration checks:**
   - `CORS_ORIGIN` set to production frontend URL
   - No `http://localhost` URLs in production code
   - TURN credentials not committed to repo
   - HTTPS enabled (Vercel provides this automatically)
   - Camera permissions work over HTTPS

---

## 8. Validation Results

### ✅ Frontend TypeScript Validation
- `npx tsc --noEmit` — PASSED, no errors

### ✅ Frontend Production Build
- `npm run build` — PASSED
- Output: `dist/index.html`, `dist/assets/index-*.js`, `dist/assets/index-*.css`

### ✅ Backend TypeScript Validation
- `npx tsc --noEmit` — PASSED, no errors

### ✅ Backend Production Build
- `npm run build` — PASSED
- Output: `backend/dist/server.js`

### ✅ Available API Tests
- **Health check:** `GET http://localhost:3000/health` → `{status: 'ok', timestamp: '...'}`
- **Create room:** `POST http://localhost:3000/api/rooms` with `{displayName: 'Alice'}` → roomCode, token, invitationUrl
- **Join room:** `POST http://localhost:3000/api/rooms/YFLSN3/join` with `{roomCode: 'YFLSN3', displayName: 'Bob'}` → participantToken, role, status

### ✅ Production Configuration Checks
| Check | Status | Notes |
|---|---|---|
| Frontend TS validation | ✅ PASSED | No errors |
| Frontend production build | ✅ PASSED | 390.90 kB JS |
| Backend TS validation | ✅ PASSED | No errors |
| Backend production build | ✅ PASSED | server.js generated |
| Health endpoint | ✅ PASSED | Returns ok |
| Create room API | ✅ PASSED | Returns room data |
| Join room API | ✅ PASSED | Returns participant data |
| No localhost in frontend prod code | ❌ FAILS | `useSocket.ts:11` has `http://localhost:3000` |
| .env excluded from git | ❌ FAILS | No .gitignore entry for .env |
| .env.example exists | ❌ FAILS | Not created |
| TURN configured | ❌ NOT CONFIGURED | Commented out in .env |
| CORS origin for production | ❌ NOT SET | Default localhost only |

---

## Deployment Checklist

### ✅ Completed
- [x] Frontend TypeScript validation passed
- [x] Frontend production build passed
- [x] Backend TypeScript validation passed
- [x] Backend production build passed
- [x] API health check passed
- [x] Create room API passed
- [x] Join room API passed
- [x] GitHub .gitignore exists (app-level, needs .env addition)
- [x] Socket.IO reconnection configured
- [x] Heartbeat mechanism configured
- [x] Room expiration (1hr TTL) implemented
- [x] Max 2-participant restriction enforced
- [x] Participant token authentication implemented
- [x] STUN servers configured
- [x] WebRTC signaling flow complete
- [x] Error handling on all endpoints
- [x] Rate limiting configured (2 tiers)

### ❌ Needs Configuration Before Deployment
- [ ] **Add `.env` to `.gitignore`** — prevents secrets from being committed
- [ ] **Create `.env.example`** — documents required variables without real credentials
- [ ] **Replace `http://localhost:3000` in frontend code** — use environment variable for backend URL
- [ ] **Set `CORS_ORIGIN`** for production frontend URL
- [ ] **Set `NODE_ENV=production`** for backend
- [ ] **Configure TURN server** OR document STUN-only limitation for same-network testing
- [ ] **Add HTTPS** — Vercel provides this automatically with default domain
- [ ] **Persistent room storage** — document ephemeral nature or add external DB (Redis, MongoDB)
- [ ] **Backend URL environment variable** — frontend needs way to know production backend URL

### 🚫 Blocked Until
- [ ] **Explicit approval** to add TURN server configuration (do not purchase services without approval)
- [ ] **Explicit approval** to add external database (do not install paid infrastructure without approval)
- [ ] **User approval** on deployment URL and environment variables

---

## Summary: READY vs BLOCKED

| Category | Classification | Details |
|---|---|---|
| **GitHub Preparation** | NEEDS CONFIG | Add `.env` to `.gitignore`, create `.env.example`, fix git init |
| **Frontend for Vercel** | NEEDS CONFIG | Replace localhost URLs, set production CORS_ORIGIN, configure environment variables |
| **Backend for Production** | BLOCKED | Requires persistent hosting + TURN + external storage decision |
| **WebRTC Production** | BLOCKED | TURN required for cross-network; HTTPS required for camera permissions |
| **Database/Persistence** | BLOCKED | In-memory only; need external storage or accept ephemeral rooms |
| **Full Deployment** | BLOCKED | Multiple blocking items need resolution first |

**Final Classification:**
- ✅ **READY for GitHub initialization and basic push** (after .gitignore and .env.example)
- ❌ **BLOCKED from Vercel deployment** until: TURN decision, CORS production URL, frontend URL replacement, database persistence decision
- ⚠️ **NEEDS CONFIG** — 5 items requiring configuration before safe deployment

**Next Steps (in order):**
1. Add `.env` to `.gitignore` and create `.env.example`
2. Replace `http://localhost:3000` in frontend with environment variable or production URL
3. Set `CORS_ORIGIN` and `PUBLIC_URL` for production
4. Decide on TURN server (free STUN-only for same-network, or deploy TURN for cross-network)
5. Decide on persistent room storage (ephemeral acceptable, or add external DB)
6. Obtain explicit approval for deployment configuration changes
7. Deploy to Vercel and persistent Node.js backend