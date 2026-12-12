import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import dotenv from 'dotenv';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { createRoomsRouter } from './routes/rooms';
import { rooms, RoomParticipant } from './services/room-service';
import { logger } from './utils/logger';
import { errorHandler, notFoundHandler } from './middleware/error-handler';

dotenv.config();

const app = express();
const server = http.createServer(app);

// HTTP request logging with pino-http
// Uses existing Pino logger with redaction for sensitive data
app.use(pinoHttp({
  logger,
  // Redact sensitive information
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers.x-forwarded-for',
      'res.headers["set-cookie"]',
    ],
    censor: '[REDACTED]',
  },
  // Don't log health checks at info level (too noisy)
  // Log them at debug level instead
  customLogLevel: (req, res, err) => {
    if (req.path === '/health') {
      return 'debug';
    }
    if (res.statusCode >= 500 || err) {
      return 'error';
    }
    if (res.statusCode >= 400) {
      return 'warn';
    }
    return 'info';
  },
  // Custom message format
  customSuccessMessage: (req, res) => {
    return `${req.method} ${req.path} ${res.statusCode} - ${res.getHeader('content-length') || 0}b`;
  },
  customErrorMessage: (req, res, err) => {
    return `${req.method} ${req.path} ${res.statusCode} - ${err?.message || 'Error'}`;
  },
  // Don't log request body (can contain sensitive data)
  // Don't log response body
  // Only log essential HTTP metadata
  serializers: {
    req: (req) => ({
      method: req.method,
      url: req.url,
      path: req.path,
      query: req.query,
      headers: req.headers,
      remoteAddress: req.ip,
    }),
    res: (res) => ({
      statusCode: res.statusCode,
    }),
  },
}));

// Security headers via Helmet
// Configure CSP to allow Socket.IO and inline scripts for development
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      connectSrc: ["'self'", 'ws:', 'wss:'],
      imgSrc: ["'self'", 'data:', 'blob:'],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
    },
  },
  crossOriginEmbedderPolicy: false, // Required for WebRTC
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const corsOptions = {
  origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
};

app.use(require('cors')(corsOptions));

const rateLimit = require('express-rate-limit');

// Global rate limiter - generous for health checks and general API
// 15 min / 200 requests (allows normal browsing + API usage)
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many requests, please try again later' } },
});

// Stricter limiter for sensitive API operations (room creation/joining)
// 1 minute / 20 requests - protects against room creation spam
const sensitiveApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many room operations, please slow down' } },
});

// Apply global limiter to all routes except health
app.use((req, res, next) => {
  if (req.path === '/health') return next();
  globalLimiter(req, res, next);
});

// Apply sensitive limiter to room creation and joining endpoints
app.use('/api/rooms', sensitiveApiLimiter);
app.use('/api/rooms/:code/join', sensitiveApiLimiter);

app.use('/api', createRoomsRouter);

app.get('/health', (req: express.Request, res: express.Response) => {
  res.json({ status: 'ok', timestamp: new Date() });
});

// 404 handler for unknown routes (must be after all routes)
app.use(notFoundHandler);

// Centralized error handler (must be last middleware)
app.use(errorHandler);

// WebRTC ICE Servers configuration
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

const ICE_SERVERS = getIceServers();

const io = new Server(server, {
  cors: {
    origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    methods: ['GET', 'POST'],
  },
  // Enable WebSocket and polling transports
  transports: ['websocket', 'polling'],
  // Increase ping interval for mobile
  pingInterval: 25000,
  pingTimeout: 20000,
});

// Socket to participant mapping for WebRTC signaling
const socketToParticipant = new Map<string, { roomId: string; participantId: string; participantToken: string; role: 'A' | 'B' }>();

// ICE candidate buffer for candidates received before remote description is set
const iceCandidateBuffers = new Map<string, RTCIceCandidateInit[]>();

// Socket.IO rate limiting for WebRTC signaling
// Per-socket limits to prevent signaling abuse while allowing normal WebRTC negotiation
const signalingRateLimits = new Map<string, { count: number; windowStart: number }>();

function checkSignalingRateLimit(socketId: string, eventType: string): boolean {
  const now = Date.now();
  const windowMs = eventType === 'ice-candidate' ? 1000 : 5000; // 1s for ICE, 5s for offer/answer
  const maxEvents = eventType === 'ice-candidate' ? 30 : 10; // 30 ICE/sec, 10 offers/answers per 5s

  const record = signalingRateLimits.get(socketId);
  if (!record || now - record.windowStart > windowMs) {
    signalingRateLimits.set(socketId, { count: 1, windowStart: now });
    return true;
  }

  if (record.count >= maxEvents) {
    return false;
  }

  record.count++;
  return true;
}

// Clean up old rate limit records periodically
setInterval(() => {
  const now = Date.now();
  for (const [socketId, record] of signalingRateLimits.entries()) {
    if (now - record.windowStart > 10000) {
      signalingRateLimits.delete(socketId);
    }
  }
}, 10000).unref();

// Initialize socket handlers
io.on('connection', (socket) => {
  logger.info({ socketId: socket.id }, 'Socket connected');

  // Join room via Socket.IO (for WebRTC signaling)
  socket.on('join-room', (data: { roomId: string; participantToken: string }, callback?: (response: any) => void) => {
    const { roomId, participantToken } = data;

    // Find room by ID
    const room = rooms.get(roomId);
    if (!room) {
      const err = { message: 'Room not found', code: 'ROOM_NOT_FOUND' };
      logger.warn({ roomId, socketId: socket.id }, 'Join room failed: room not found');
      socket.emit('error', err);
      callback?.({ success: false, error: err });
      return;
    }

    // Validate room not expired
    const now = new Date();
    if (now > room.expiresAt) {
      const err = { message: 'Room has expired', code: 'ROOM_EXPIRED' };
      logger.warn({ roomId, socketId: socket.id }, 'Join room failed: room expired');
      socket.emit('room-expired', err);
      callback?.({ success: false, error: err });
      return;
    }

    // Check participant membership - verify token
    const participant = room.participants.find((p: RoomParticipant) => p.token === participantToken);
    if (!participant) {
      const err = { message: 'Invalid participant token', code: 'INVALID_TOKEN' };
      logger.warn({ roomId, socketId: socket.id }, 'Join room failed: invalid token');
      socket.emit('error', err);
      callback?.({ success: false, error: err });
      return;
    }

    // Store socket-to-participant mapping
    socketToParticipant.set(socket.id, {
      roomId,
      participantId: participant.id,
      participantToken,
      role: participant.role,
    });

    socket.join(roomId);
    (socket as any).roomId = roomId;
    (socket as any).participantId = participant.id;
    (socket as any).participantToken = participantToken;
    (socket as any).role = participant.role;

    // Mark participant as connected
    participant.connected = true;
    rooms.set(roomId, { ...room, participants: [...room.participants] });

    // Send ICE servers to client
    socket.emit('ice-servers', { iceServers: ICE_SERVERS });

    // Notify room of updated participant list
    io.to(roomId).emit('room-updated', {
      roomCode: room.roomCode,
      participants: room.participants.map((p: RoomParticipant) => ({
        id: p.id,
        name: p.name,
        role: p.role,
        connected: p.connected,
      })),
      status: room.status,
    });

    // If both participants present, room is ready
    if (room.status === 'WAITING' && room.participants.length >= 2) {
      const updatedRoom = { ...room, status: 'READY' as const };
      rooms.set(roomId, updatedRoom);
      io.to(roomId).emit('room-ready', {
        roomCode: room.roomCode,
        status: 'READY',
      });
    }

    // Flush any buffered ICE candidates for this participant
    const bufferKey = `${roomId}-${participant.id}`;
    const bufferedCandidates = iceCandidateBuffers.get(bufferKey);
    if (bufferedCandidates && bufferedCandidates.length > 0) {
      bufferedCandidates.forEach((candidate) => {
        socket.emit('webrtc-ice-candidate', { candidate });
      });
      iceCandidateBuffers.delete(bufferKey);
    }

    logger.info({ participantName: participant.name, participantRole: participant.role, roomCode: room.roomCode, socketId: socket.id }, 'Participant joined room');
    callback?.({ success: true, roomCode: room.roomCode, role: participant.role });
  });

  socket.on('leave-room', (data: { roomId: string; participantToken: string }) => {
    const { roomId, participantToken } = data;

    const room = rooms.get(roomId);
    if (!room) return;

    const participant = room.participants.find((p: RoomParticipant) => p.token === participantToken);
    if (!participant) return;

    socket.leave(roomId);
    socketToParticipant.delete(socket.id);

    const updatedRoom = {
      ...room,
      participants: room.participants.filter((p: RoomParticipant) => p.token !== participantToken),
      status: room.participants.length === 0 ? 'WAITING' : room.participants.length < 2 ? 'WAITING' : room.status,
    };

    rooms.set(roomId, updatedRoom);

    io.to(roomId).emit('room-updated', {
      roomCode: updatedRoom.roomCode,
      participants: updatedRoom.participants.map((p: RoomParticipant) => ({
        id: p.id,
        name: p.name,
        role: p.role,
        connected: p.connected,
      })),
      status: updatedRoom.status,
    });

    logger.info({ participantName: participant.name, roomId }, 'Participant left room');
  });

  socket.on('participant-ready', (data: { roomId: string; participantToken: string }) => {
    const { roomId, participantToken } = data;

    const room = rooms.get(roomId);
    if (!room) return;

    const participant = room.participants.find((p: RoomParticipant) => p.token === participantToken);
    if (!participant) return;

    participant.connected = true;

    rooms.set(roomId, {
      ...room,
      participants: [...room.participants],
    });

    io.to(roomId).emit('room-updated', {
      roomCode: room.roomCode,
      participants: room.participants.map((p: RoomParticipant) => ({
        id: p.id,
        name: p.name,
        role: p.role,
        connected: p.connected,
      })),
      status: room.status,
    });

    const allConnected = room.participants.every((p: RoomParticipant) => p.connected);
    if (allConnected && room.status === 'READY') {
      io.to(roomId).emit('room-ready', {
        roomCode: room.roomCode,
        status: 'READY',
      });
    }
  });

  // WebRTC Signaling Events with per-socket rate limiting
  socket.on('webrtc-offer', (data: { roomId: string; participantToken: string; offer: RTCSessionDescriptionInit; targetParticipantId: string }) => {
    if (!checkSignalingRateLimit(socket.id, 'offer')) {
      logger.warn({ socketId: socket.id }, 'Rate limited: webrtc-offer');
      socket.emit('error', { message: 'Rate limited', code: 'RATE_LIMITED' });
      return;
    }
    handleWebRTCOffer(socket, data);
  });

  socket.on('webrtc-answer', (data: { roomId: string; participantToken: string; answer: RTCSessionDescriptionInit; targetParticipantId: string }) => {
    if (!checkSignalingRateLimit(socket.id, 'answer')) {
      logger.warn({ socketId: socket.id }, 'Rate limited: webrtc-answer');
      socket.emit('error', { message: 'Rate limited', code: 'RATE_LIMITED' });
      return;
    }
    handleWebRTCAnswer(socket, data);
  });

  socket.on('webrtc-ice-candidate', (data: { roomId: string; participantToken: string; candidate: RTCIceCandidateInit; targetParticipantId: string }) => {
    if (!checkSignalingRateLimit(socket.id, 'ice-candidate')) {
      // Silently drop excess ICE candidates (common under normal conditions)
      return;
    }
    handleWebRTCIceCandidate(socket, data);
  });

  socket.on('heartbeat', (data: { roomId: string; participantToken: string }) => {
    const { roomId, participantToken } = data;

    const room = rooms.get(roomId);
    if (!room) return;

    const participant = room.participants.find((p: RoomParticipant) => p.token === participantToken);
    if (!participant) return;

    participant.connected = true;
    rooms.set(roomId, {
      ...room,
      participants: [...room.participants],
    });
  });

  socket.on('disconnect', () => {
    const mapping = socketToParticipant.get(socket.id);
    if (mapping) {
      handleDisconnect(socket.id, mapping);
      socketToParticipant.delete(socket.id);
    }
  });
});

function handleWebRTCOffer(socket: any, data: { roomId: string; participantToken: string; offer: RTCSessionDescriptionInit; targetParticipantId: string }) {
  const { roomId, participantToken, offer, targetParticipantId } = data;

  const room = rooms.get(roomId);
  if (!room) {
    socket.emit('error', { message: 'Room not found', code: 'ROOM_NOT_FOUND' });
    return;
  }

  const participant = room.participants.find((p: RoomParticipant) => p.token === participantToken);
  if (!participant) {
    socket.emit('error', { message: 'Invalid participant token', code: 'INVALID_TOKEN' });
    return;
  }

  // Find target participant
  const targetParticipant = room.participants.find((p: RoomParticipant) => p.id === targetParticipantId);
  if (!targetParticipant) {
    socket.emit('error', { message: 'Target participant not found', code: 'TARGET_NOT_FOUND' });
    return;
  }

  // Forward offer to target participant via their socket
  io.to(targetParticipant.id).emit('webrtc-offer', {
    offer,
    fromParticipantId: participant.id,
    fromParticipantName: participant.name,
    fromParticipantRole: participant.role,
  });

  logger.debug({ from: participant.name, to: targetParticipant.name, roomId }, 'WebRTC offer forwarded');
}

function handleWebRTCAnswer(socket: any, data: { roomId: string; participantToken: string; answer: RTCSessionDescriptionInit; targetParticipantId: string }) {
  const { roomId, participantToken, answer, targetParticipantId } = data;

  const room = rooms.get(roomId);
  if (!room) {
    socket.emit('error', { message: 'Room not found', code: 'ROOM_NOT_FOUND' });
    return;
  }

  const participant = room.participants.find((p: RoomParticipant) => p.token === participantToken);
  if (!participant) {
    socket.emit('error', { message: 'Invalid participant token', code: 'INVALID_TOKEN' });
    return;
  }

  // Find target participant
  const targetParticipant = room.participants.find((p: RoomParticipant) => p.id === targetParticipantId);
  if (!targetParticipant) {
    socket.emit('error', { message: 'Target participant not found', code: 'TARGET_NOT_FOUND' });
    return;
  }

  // Forward answer to target participant
  io.to(targetParticipant.id).emit('webrtc-answer', {
    answer,
    fromParticipantId: participant.id,
    fromParticipantName: participant.name,
    fromParticipantRole: participant.role,
  });

  logger.debug({ from: participant.name, to: targetParticipant.name, roomId }, 'WebRTC answer forwarded');
}

function handleWebRTCIceCandidate(socket: any, data: { roomId: string; participantToken: string; candidate: RTCIceCandidateInit; targetParticipantId: string }) {
  const { roomId, participantToken, candidate, targetParticipantId } = data;

  const room = rooms.get(roomId);
  if (!room) {
    socket.emit('error', { message: 'Room not found', code: 'ROOM_NOT_FOUND' });
    return;
  }

  const participant = room.participants.find((p: RoomParticipant) => p.token === participantToken);
  if (!participant) {
    socket.emit('error', { message: 'Invalid participant token', code: 'INVALID_TOKEN' });
    return;
  }

  // Find target participant
  const targetParticipant = room.participants.find((p: RoomParticipant) => p.id === targetParticipantId);
  if (!targetParticipant) {
    socket.emit('error', { message: 'Target participant not found', code: 'TARGET_NOT_FOUND' });
    return;
  }

  // Forward ICE candidate to target participant
  io.to(targetParticipant.id).emit('webrtc-ice-candidate', {
    candidate,
    fromParticipantId: participant.id,
    fromParticipantName: participant.name,
    fromParticipantRole: participant.role,
  });
}

function handleDisconnect(socketId: string, mapping: { roomId: string; participantId: string; participantToken: string; role: 'A' | 'B' }) {
  const { roomId, participantId } = mapping;

  const room = rooms.get(roomId);
  if (!room) return;

  const participant = room.participants.find((p: RoomParticipant) => p.id === participantId);
  if (!participant) return;

  participant.connected = false;

  const updatedRoom = {
    ...room,
    participants: [...room.participants],
  };

  rooms.set(roomId, updatedRoom);

  io.to(roomId).emit('room-updated', {
    roomCode: updatedRoom.roomCode,
    participants: updatedRoom.participants.map((p: RoomParticipant) => ({
      id: p.id,
      name: p.name,
      role: p.role,
      connected: p.connected,
    })),
    status: updatedRoom.status,
  });

  logger.info({ participantName: participant.name, roomId }, 'Participant disconnected');

  if (updatedRoom.participants.length === 0) {
    rooms.delete(roomId);
    io.to(roomId).emit('room-expired', {
      message: 'Room has been removed due to no participants',
    });
    logger.info({ roomId, roomCode: updatedRoom.roomCode }, 'Room removed - no participants remaining');
  }
}

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

// Automatic expired room cleanup
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
let cleanupInterval: ReturnType<typeof setInterval> | null = null;

function startCleanupInterval(): void {
  if (cleanupInterval) {
    logger.warn('Cleanup interval already running, skipping');
    return;
  }

  cleanupInterval = setInterval(() => {
    try {
      const { cleanupExpiredRooms } = require('./services/room-service');
      const cleaned = cleanupExpiredRooms();
      if (cleaned > 0) {
        logger.info({ cleanedRooms: cleaned }, 'Automatic cleanup: expired rooms removed');
      } else {
        logger.debug('Automatic cleanup: no expired rooms found');
      }
    } catch (error) {
      logger.error({ err: error }, 'Automatic cleanup failed');
    }
  }, CLEANUP_INTERVAL_MS);

  // Prevent the interval from keeping the process alive
  cleanupInterval.unref?.();
  logger.info({ intervalMs: CLEANUP_INTERVAL_MS }, 'Automatic room cleanup scheduler started');
}

function stopCleanupInterval(): void {
  if (cleanupInterval) {
    clearInterval(cleanupInterval);
    cleanupInterval = null;
    logger.info('Automatic room cleanup scheduler stopped');
  }
}

// Shared idempotent graceful shutdown function
let isShuttingDown = false;

function initiateShutdown(reason: string, isFatal = false, exitCode = 0): void {
  if (isShuttingDown) {
    logger.warn({ reason }, 'Shutdown already in progress, ignoring duplicate request');
    return;
  }
  isShuttingDown = true;

  const shutdownType = isFatal ? 'FATAL' : 'GRACEFUL';
  logger.info({ reason, type: shutdownType }, 'Initiating shutdown');

  // Stop accepting new HTTP connections and close existing ones
  server.close((err) => {
    if (err) {
      logger.error({ err }, 'Error closing HTTP server');
    } else {
      logger.info('HTTP server closed');
    }
  });

  // Close Socket.IO connections
  try {
    io.close((err) => {
      if (err) {
        logger.error({ err }, 'Error closing Socket.IO server');
      } else {
        logger.info('Socket.IO server closed');
      }
    });
  } catch (err) {
    logger.error({ err }, 'Error during Socket.IO close');
  }

  // Stop the room cleanup interval
  stopCleanupInterval();

  // Force close after timeout
  const SHUTDOWN_TIMEOUT_MS = 10000;
  const forceExit = setTimeout(() => {
    logger.error({ reason }, 'Forced shutdown after timeout');
    process.exit(isFatal ? 1 : 0);
  }, SHUTDOWN_TIMEOUT_MS);

  // Prevent the timeout from keeping the process alive
  forceExit.unref?.();
}

// Handle fatal errors: unhandled promise rejections
process.on('unhandledRejection', (reason: unknown) => {
  const error = reason instanceof Error ? reason : new Error(String(reason));
  logger.fatal({ err: error }, 'Unhandled promise rejection');
  initiateShutdown('unhandledRejection', true, 1);
});

// Handle fatal errors: uncaught exceptions
process.on('uncaughtException', (error: Error) => {
  logger.fatal({ err: error }, 'Uncaught exception');
  initiateShutdown('uncaughtException', true, 1);
});

// Graceful shutdown handling for signals
const shutdownSignals: NodeJS.Signals[] = ['SIGTERM', 'SIGINT'];

shutdownSignals.forEach((signal) => {
  process.on(signal, () => {
    initiateShutdown(`signal:${signal}`, false, 0);
  });
});

// Start cleanup interval
startCleanupInterval();

server.listen(PORT, () => {
  logger.info({ port: PORT, healthEndpoint: `/health`, iceServers: ICE_SERVERS.map(s => s.urls) }, 'Backend server running');
});