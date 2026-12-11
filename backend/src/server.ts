import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import dotenv from 'dotenv';
import { createRoomsRouter } from './routes/rooms';
import { rooms, RoomParticipant } from './services/room-service';

dotenv.config();

const app = express();
const server = http.createServer(app);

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
app.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 100, standardHeaders: true, legacyHeaders: false }));
app.use(rateLimit({ windowMs: 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false }));

app.use('/api', createRoomsRouter);

app.get('/health', (req: express.Request, res: express.Response) => {
  res.json({ status: 'ok', timestamp: new Date() });
});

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

// Initialize socket handlers
io.on('connection', (socket) => {
  console.log(`Socket connected: ${socket.id}`);

  // Join room via Socket.IO (for WebRTC signaling)
  socket.on('join-room', (data: { roomId: string; participantToken: string }, callback?: (response: any) => void) => {
    const { roomId, participantToken } = data;

    // Find room by ID
    const room = rooms.get(roomId);
    if (!room) {
      const err = { message: 'Room not found', code: 'ROOM_NOT_FOUND' };
      socket.emit('error', err);
      callback?.({ success: false, error: err });
      return;
    }

    // Validate room not expired
    const now = new Date();
    if (now > room.expiresAt) {
      const err = { message: 'Room has expired', code: 'ROOM_EXPIRED' };
      socket.emit('room-expired', err);
      callback?.({ success: false, error: err });
      return;
    }

    // Check participant membership - verify token
    const participant = room.participants.find((p: RoomParticipant) => p.token === participantToken);
    if (!participant) {
      const err = { message: 'Invalid participant token', code: 'INVALID_TOKEN' };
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

    console.log(`Participant ${participant.name} (${participant.role}) joined room ${room.roomCode} via socket ${socket.id}`);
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
      status: room.participants.length <= 1 ? 'WAITING' : room.status,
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

    console.log(`Participant ${participant.name} left room ${roomId}`);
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

  // WebRTC Signaling Events
  socket.on('webrtc-offer', (data: { roomId: string; participantToken: string; offer: RTCSessionDescriptionInit; targetParticipantId: string }) => {
    handleWebRTCOffer(socket, data);
  });

  socket.on('webrtc-answer', (data: { roomId: string; participantToken: string; answer: RTCSessionDescriptionInit; targetParticipantId: string }) => {
    handleWebRTCAnswer(socket, data);
  });

  socket.on('webrtc-ice-candidate', (data: { roomId: string; participantToken: string; candidate: RTCIceCandidateInit; targetParticipantId: string }) => {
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

  console.log(`WebRTC offer from ${participant.name} to ${targetParticipant.name} in room ${roomId}`);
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

  console.log(`WebRTC answer from ${participant.name} to ${targetParticipant.name} in room ${roomId}`);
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

  console.log(`Participant ${participant.name} disconnected from room ${roomId}`);

  if (updatedRoom.participants.length === 0) {
    rooms.delete(roomId);
    io.to(roomId).emit('room-expired', {
      message: 'Room has been removed due to no participants',
    });
  }
}

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

server.listen(PORT, () => {
  console.log(`Backend server running on http://localhost:${PORT}`);
  console.log(`Health check: http://localhost:${PORT}/health`);
  console.log(`ICE Servers: ${JSON.stringify(ICE_SERVERS.map(s => s.urls))}`);
});