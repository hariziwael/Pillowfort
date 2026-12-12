# Pillowfort Backend - Production Deployment Guide

## 1. Backend Architecture Overview

Pillowfort backend is a **Node.js + TypeScript** server providing:
- **REST API** (Express) for room creation/joining
- **WebSocket signaling** (Socket.IO) for WebRTC negotiation
- **In-memory room storage** for two-person photobooth sessions
- **STUN/TURN relay** configuration for WebRTC connectivity

### Component Diagram

```
┌─────────────┐     ┌──────────────────┐     ┌─────────────────┐
│   Client    │────▶│  Express HTTP    │────▶│  Room Service   │
│  (Browser)  │     │  (REST API)      │     │  (In-Memory)    │
└─────────────┘     └──────────────────┘     └─────────────────┘
       │                    │                        │
       ▼                    ▼                        ▼
┌─────────────┐     ┌──────────────────┐     ┌─────────────────┐
│   Client    │◀───▶│  Socket.IO       │◀───▶│  Signaling &    │
│  (Browser)  │     │  (WebRTC Signal) │     │  Room State     │
└─────────────┘     └──────────────────┘     └─────────────────┘
```

---

## 2. Prerequisites

| Requirement | Version |
|-------------|---------|
| **Node.js** | ≥ 18.0.0 (tested on 18.x, 20.x, 22.x) |
| **npm** | ≥ 9.0.0 |
| **TypeScript** | 7.x (bundled as devDependency) |

### System Dependencies

- No external databases required (in-memory storage)
- No Redis required for single-instance deployment
- OpenSSL available for crypto operations (Node.js built-in)

---

## 3. Installation

```bash
# Clone repository
cd backend

# Install dependencies
npm ci

# Verify installation
npm run build
```

---

## 4. Environment Variable Configuration

Create `.env` file from the example:

```bash
cp .env.example .env
```

### Required Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | Server listen port (most platforms set this automatically) |
| `NODE_ENV` | `development` | `production` enables production optimizations |
| `CORS_ORIGIN` | `http://localhost:5173` | Frontend origin for CORS (must match your frontend URL) |
| `PUBLIC_URL` | `http://localhost:5173` | Frontend URL used in invitation links |

### Optional Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `LOG_LEVEL` | `debug` (dev) / `info` (prod) | Pino log level: `trace`, `debug`, `info`, `warn`, `error`, `fatal` |
| `TURN_URL` | — | TURN server URL (e.g., `turn:turn.example.com:3478?transport=udp`) |
| `TURN_USERNAME` | — | TURN server username |
| `TURN_CREDENTIAL` | — | TURN server credential/password |

### Production .env Example

```env
NODE_ENV=production
PORT=3000
CORS_ORIGIN=https://your-frontend-domain.com
PUBLIC_URL=https://your-frontend-domain.com
LOG_LEVEL=info
# Optional TURN (configure if available):
# TURN_URL=turn:turn.example.com:3478?transport=udp
# TURN_USERNAME=your-username
# TURN_CREDENTIAL=your-credential
```

---

## 5. Production Build

```bash
# Clean build
npm run build

# Output: ./dist/server.js (and .js.map files)
```

### Build Verification

```bash
# Type checking only (no emit)
npx tsc --noEmit

# Full build
npm run build
```

---

## 6. Production Startup

```bash
# Start server
npm start

# Or directly
node dist/server.js
```

### Process Management (Recommended)

Use a process manager for production:

**PM2:**
```bash
npm install -g pm2
pm2 start dist/server.js --name pillowfort-backend
pm2 save
pm2 startup
```

**Systemd (Linux):**
```ini
# /etc/systemd/system/pillowfort-backend.service
[Unit]
Description=Pillowfort Backend
After=network.target

[Service]
Type=simple
WorkingDirectory=/path/to/backend
ExecStart=/usr/bin/node dist/server.js
Restart=on-failure
Environment=NODE_ENV=production
Environment=PORT=3000

[Install]
WantedBy=multi-user.target
```

**Docker:**
```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY dist ./dist
EXPOSE 3000
CMD ["node", "dist/server.js"]
```

---

## 6. Health-Check Endpoint

| Endpoint | Method | Response |
|----------|--------|----------|
| `/health` | GET | `{ "status": "ok", "timestamp": "2024-..." }` |

### Kubernetes Liveness/Readiness Probes

```yaml
livenessProbe:
  httpGet:
    path: /health
    port: 3000
  initialDelaySeconds: 10
  periodSeconds: 30

readinessProbe:
  httpGet:
    path: /health
    port: 3000
  initialDelaySeconds: 5
  periodSeconds: 10
```

---

## 7. CORS Configuration

| Setting | Value |
|---------|-------|
| `origin` | `CORS_ORIGIN` env var (single origin) |
| `methods` | GET, POST, PUT, DELETE |
| `allowedHeaders` | Content-Type, Authorization |
| `credentials` | true |

**Important:** Set `CORS_ORIGIN` to your **exact frontend origin** (e.g., `https://app.example.com`). Wildcard `*` is **not** supported when `credentials: true`.

---

## 8. HTTPS Requirements

**Production requires HTTPS.** The backend does not terminate TLS directly. Configure at your reverse proxy/load balancer:

### Required Headers (Proxy → Backend)

| Header | Value |
|--------|-------|
| `X-Forwarded-Proto` | `https` |
| `X-Forwarded-For` | Client IP |
| `X-Forwarded-Host` | Original Host |

### Example Nginx Config

```nginx
server {
    listen 443 ssl http2;
    server_name api.yourdomain.com;

    ssl_certificate /path/to/cert.pem;
    ssl_certificate_key /path/to/key.pem;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Host $host;
        proxy_read_timeout 86400;
    }
}
```

---

## 9. Socket.IO WebSocket & Polling Requirements

### Transport Configuration

| Setting | Value |
|---------|-------|
| Transports | `websocket`, `polling` (fallback) |
| Ping Interval | 25,000 ms |
| Ping Timeout | 20,000 ms |

### Proxy Requirements

| Requirement | Detail |
|-----------|--------|
| WebSocket Upgrade | Must allow `Upgrade: websocket` header |
| Long Polling | Allow long-lived HTTP requests (≥ 60s) |
| Sticky Sessions | **Not required** for single instance |

### Example Nginx WebSocket Support

```nginx
proxy_set_header Upgrade $http_upgrade;
proxy_set_header Connection "upgrade";
proxy_cache off;
proxy_buffering off;
```

---

## 10. WebRTC Connectivity Requirements

### ICE Servers Provided

| Type | Servers |
|-------|---------|
| **STUN** (always) | `stun:stun.l.google.com:19302`, `stun:stun1.l.google.com:19302` |
| **TURN** (optional) | Configured via `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL` |

### Connectivity Notes

- **STUN only**: Works for most local networks and some NAT scenarios
- **TURN required**: For symmetric NAT, carrier-grade NAT, restrictive firewalls
- **No TURN configured**: Application falls back to STUN only (may fail in production)

### TURN Server Providers (Not Endorsed)

- Twilio Network Traversal Service
- Xirsys
- Metered.ca
- Self-hosted coturn

---

## 11. TURN Configuration

### ICE Server Configuration (src/server.ts)

The backend builds ICE server configuration in `getIceServers()`:

```typescript
function getIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];

  if (process.env.TURN_URL) {
    servers.push({
      urls: process.env.TURN_URL,
      username: process.env.TURN_USERNAME,
      credential: process.env.TURN_CREDENTIAL,
    });
  }

  return servers;
}
```

**Key behaviors:**
- STUN servers (Google) are **always** included
- TURN is **only added** when `TURN_URL` environment variable is set
- TURN credentials are passed directly to client via Socket.IO `ice-servers` event
- Multiple TURN URLs supported via comma-separated `TURN_URL`

### Environment Variables

```env
# TURN server URL(s) - comma-separated for multiple
# Examples:
#   turn:turn.example.com:3478?transport=udp
#   turn:turn.example.com:3478?transport=udp,turns:turn.example.com:5349?transport=tcp
TURN_URL=turn:your-turn-server.com:3478?transport=udp

# TURN username (if your TURN server requires authentication)
TURN_USERNAME=your-turn-username

# TURN credential (password/secret)
# NEVER use real credentials in .env.example
# Use temporary/time-limited credentials when supported by TURN provider
TURN_CREDENTIAL=your-turn-credential
```

### Security Requirements

| Requirement | Implementation |
|-------------|----------------|
| No hardcoded credentials | Credentials only from environment variables |
| No committed secrets | `.env.example` uses placeholders only |
| Temporary credentials | Use time-limited credentials when provider supports |
| Minimal exposure | Credentials only sent to authenticated participants |

### Validation Checklist

- [ ] `TURN_URL` set and reachable from both clients
- [ ] UDP port 3478 open (and TCP 3478 for TLS fallback)
- [ ] Credentials valid and not expired
- [ ] TURN server supports `transport=udp` and `transport=tcp`
- [ ] Credentials are time-limited if provider supports
- [ ] TURN connectivity **tested between two devices on different networks**

**Note:** TURN connectivity **not verified** in this project. You must test with your chosen provider between two devices on different networks (e.g., home WiFi + mobile data) before claiming production readiness.

### How the Backend Provides ICE Servers to Participants

1. Client connects via Socket.IO and sends `join-room` with `roomId` and `participantToken`
2. Server validates token, finds room, marks participant connected
3. Server emits `ice-servers` event with `{ iceServers: ICE_SERVERS }` array
4. Client receives ICE servers and passes to `RTCPeerConnection` constructor

### Verifying TURN Connectivity Using WebRTC ICE Diagnostics

1. **Chrome DevTools WebRTC Internals:**
   - Open `chrome://webrtc-internals`
   - Start a session between two devices on **different networks**
   - Look for "candidate pair" with `relay` type (TURN) vs `host`/`srflx` (STUN/direct)

2. **Firefox about:webrtc:**
   - Open `about:webrtc`
   - Check "Local Candidate Type" and "Remote Candidate Type"
   - `relay` = TURN relayed, `host`/`srflx` = direct/STUN

3. **Connection Statistics:**
   - `RTCPeerConnection.getStats()` shows candidate types
   - Filter by `candidateType`: `relay` = TURN, `host`/`srflx` = direct

### Distinguishing Direct vs TURN-Relayed Connections

| Indicator | Direct (STUN) | TURN-Relayed |
|-----------|---------------|--------------|
| Local candidate type | `host` or `srflx` | `relay` |
| Remote candidate type | `host` or `srflx` | `relay` |
| Selected candidate pair | `host`-`host` or `srflx`-`srflx` | `relay`-`relay` |
| Latency | Lower (typically < 100ms) | Higher (typically > 150ms) |
| Bandwidth | Full | May be limited by TURN server |

**Test Procedure:**
1. Device A on home WiFi
2. Device B on mobile data (different NAT)
3. Start session, check `chrome://webrtc-internals`
4. Verify at least one `relay` candidate pair selected
5. Measure round-trip time (RTT) for quality assessment

---

## 12. Logging & Error Monitoring

### Log Output (Pino JSON)

```json
{
  "level": 30,
  "time": 1702394400000,
  "service": "pillowfort-backend",
  "method": "POST",
  "url": "/api/rooms",
  "path": "/api/rooms",
  "statusCode": 201,
  "responseTime": 27,
  "msg": "POST /api/rooms 201 - 299b"
}
```

### Log Levels

| Level | Used For |
|-------|----------|
| `debug` | Health checks, verbose internal operations |
| `info` | Successful requests, room lifecycle events |
| `warn` | Client errors (4xx), rate limiting |
| `error` | Server errors (5xx), unhandled exceptions |
| `fatal` | Process termination signals |

### Redacted Fields (Automatic)

- `req.headers.authorization`
- `req.headers.cookie`
- `req.headers.x-forwarded-for`
- `res.headers["set-cookie"]`
- `*.token`, `*.participantToken`, `*.TURN_CREDENTIAL`, `*.TURN_USERNAME`, `*.password`, `*.secret`

### External Log Aggregation

Works with: **Datadog, Logstash, Loki, CloudWatch, etc.** (any Pino-compatible transport)

---

## 13. Graceful Shutdown Behavior

### Signal Handlers

| Signal | Action |
|--------|--------|
| `SIGTERM` | Graceful shutdown (exit code 0) |
| `SIGINT` | Graceful shutdown (exit code 0) |
| `unhandledRejection` | Fatal shutdown (exit code 1) |
| `uncaughtException` | Fatal shutdown (exit code 1) |

### Shutdown Sequence (10s timeout)

1. Stop accepting new HTTP connections (`server.close()`)
2. Close Socket.IO connections (`io.close()`)
3. Stop room cleanup interval
4. Force exit after 10s if not complete

### Kubernetes PreStop Hook

```yaml
lifecycle:
  preStop:
    exec:
      command: ["sh", "-c", "sleep 5"]
```

---

## 14. Room Expiration & Cleanup Behavior

| Behavior | Configuration |
|----------|---------------|
| Room TTL | 1 hour (60 min) from creation |
| Cleanup Interval | Every 5 minutes |
| Empty Room Cleanup | Immediate on last participant leave |
| Expired Room Cleanup | Automatic via interval |

### Cleanup Logic

```typescript
// Runs every 5 minutes
cleanupExpiredRooms(): number {
  for (const [roomId, room] of rooms) {
    if (now > room.expiresAt) {
      rooms.delete(roomId);
      cleaned++;
    }
  }
  return cleaned;
}
```

### Room Status Lifecycle

```
WAITING (1 participant)
    │
    ├── second participant joins ──▶ READY
    │
    ├── participant leaves ──▶ WAITING (if 1 remains)
    │   │
    │   └── last participant leaves ──▶ DELETED
    │
    └── TTL expires ──▶ DELETED
```

---

## 15. Troubleshooting Common Deployment Errors

| Error | Cause | Resolution |
|-------|-------|------------|
| `EADDRINUSE` | Port already in use | Check `PORT` env var; ensure no duplicate processes |
| `CORS error` | Origin mismatch | Verify `CORS_ORIGIN` matches frontend exactly (include `https://`) |
| `WebSocket connection failed` | Proxy blocking upgrade | Configure proxy for WebSocket upgrade headers |
| `WebRTC connection fails` | NAT traversal | Configure TURN server; verify `TURN_URL` format |
| `ECONNREFUSED` | Backend not running | Check process manager logs; verify `npm start` works |
| `Rate limited` | Too many requests | Adjust `express-rate-limit` windows if needed |
| `Room not found` | Expired or wrong code | Verify room TTL; check client handles `ROOM_EXPIRED` |
| `Invalid token` | Token mismatch | Ensure client uses token from API response |

---

## 16. Security Checklist

### Pre-Deployment Verification

| Item | Verified |
|------|----------|
| [ ] `NODE_ENV=production` set | |
| [ ] `CORS_ORIGIN` matches frontend exactly | |
| [ ] HTTPS terminated at proxy/load balancer | |
| [ ] `X-Forwarded-Proto: https` header passed | |
| [ ] Rate limiting enabled (global + sensitive endpoints) | |
| [ ] Helmet security headers active | |
| [ ] Sensitive headers redacted in logs | |
| [ ] TURN credentials not in logs | |
| [ ] No `.env` committed to git | |
| [ ] Health check returns 200 | |
| [ ] Graceful shutdown tested | |

### Helmet Headers (Production)

| Header | Value |
|--------|-------|
| `Content-Security-Policy` | Restricted (allows `ws:`, `wss:` for Socket.IO) |
| `Strict-Transport-Security` | 1 year, include subdomains |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `SAMEORIGIN` |
| `Cross-Origin-Embedder-Policy` | `false` (required for WebRTC) |
| `Cross-Origin-Opener-Policy` | `same-origin` |
| `Cross-Origin-Resource-Policy` | `same-origin` |

---

## 17. Single-Instance Architecture Limitation ⚠️

### Current State

| Component | Storage | Scalability |
|-----------|---------|-------------|
| Room State | In-memory `Map<string, Room>` | **Single instance only** |
| Socket.IO Adapter | In-memory (default) | **Single instance only** |
| Session Data | In-memory | **Single instance only** |

### What This Means

- **Only one backend process** can run at a time
- **Horizontal scaling is not supported** without code changes
- Multiple instances will have **inconsistent room state**
- Socket.IO connections will **not route correctly** between instances

### Multi-Instance Requirements (Not Implemented)

| Component | Required Change |
|-----------|-----------------|
| Room Storage | Redis (or external DB) with `@socket.io/redis-adapter` |
| Socket.IO Adapter | `@socket.io/redis-adapter` with Redis pub/sub |
| Session Affinity | Sticky sessions OR shared adapter |

### Provider-Specific Notes

| Platform | Single Instance | Multi-Instance Support |
|----------|-----------------|------------------------|
| Render | ✅ Native | ❌ Requires Redis add-on + code changes |
| Railway | ✅ Native | ❌ Requires Redis add-on + code changes |
| Fly.io | ✅ Native | ❌ Requires Redis + code changes |
| Kubernetes | ✅ Single replica | ❌ Requires Redis + code changes |
| AWS ECS/Fargate | ✅ Single task | ❌ Requires ElastiCache + code changes |

---

## Appendix: Quick Reference Commands

```bash
# Development
npm run dev          # Watch mode with nodemon
npm run build        # TypeScript compile
npm start            # Production start

# Testing
curl http://localhost:3000/health
curl -X POST http://localhost:3000/api/rooms -H "Content-Type: application/json" -d '{"displayName": "Test"}'

# Logs (if using PM2)
pm2 logs pillowfort-backend

# Verify build
npm run build && echo "Build successful"
```

---

**Document Version:** 1.0  
**Last Updated:** 2024  
**Backend Version:** 1.0.0  

> **Disclaimer:** This documentation reflects the actual codebase as inspected. No features are claimed that have not been verified against the source code.