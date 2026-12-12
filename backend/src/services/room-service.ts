import { randomBytes } from 'crypto';

export type RoomStatus = 'WAITING' | 'READY' | 'ACTIVE' | 'COMPLETED';
export type ParticipantRole = 'A' | 'B';

export interface RoomParticipant {
  id: string;
  name: string;
  role: ParticipantRole;
  connected: boolean;
  joinedAt: Date;
  token: string;
  // Camera state
  cameraReady?: boolean;
  cameraError?: string;
}

export interface Room {
  id: string;
  roomCode: string;
  participants: RoomParticipant[];
  status: RoomStatus;
  createdAt: Date;
  expiresAt: Date;
  // Session state
  currentPose?: number;
  photosTaken?: number;
}

export interface CreateRoomRequest {
  displayName: string;
}

export interface JoinRoomRequest {
  roomCode: string;
  displayName: string;
}

export enum ErrorCode {
  InvalidRoomCode = 'INVALID_ROOM_CODE',
  RoomNotFound = 'ROOM_NOT_FOUND',
  RoomExpired = 'ROOM_EXPIRED',
  RoomFull = 'ROOM_FULL',
  DuplicateJoin = 'DUPLICATE_JOIN',
  InvalidToken = 'INVALID_TOKEN',
}

// In-memory room storage
export const rooms = new Map<string, Room>();

// TTL configuration (1 hour expiration)
const ROOM_TTL_MS = 60 * 60 * 1000;

// Generate a unique 6-character room code
export function generateRoomCode(): string {
  const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += characters.charAt(Math.floor(Math.random() * characters.length));
  }
  return code;
}

// Generate a secure participant token
export function generateParticipantToken(): string {
  return randomBytes(32).toString('hex');
}

// Check if room code already exists
function roomCodeExists(code: string): boolean {
  return Array.from(rooms.values()).some((room) => room.roomCode === code);
}

// Create a new room
export function createRoom(request: CreateRoomRequest): { room: Room; token: string } {
  const roomId = `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

  const roomCode = generateRoomCode();

  // Ensure unique room code
  while (roomCodeExists(roomCode)) {
    // Regenerate if collision (extremely unlikely)
  }

  const participantToken = generateParticipantToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ROOM_TTL_MS);

  const participant: RoomParticipant = {
    id: roomId,
    name: request.displayName,
    role: 'A',
    connected: true,
    joinedAt: now,
    token: participantToken,
    cameraReady: false,
  };

  const room: Room = {
    id: roomId,
    roomCode,
    participants: [participant],
    status: 'WAITING',
    createdAt: now,
    expiresAt,
    currentPose: 1,
    photosTaken: 0,
  };

  rooms.set(roomId, room);

  return { room, token: participantToken };
}

// Get room by ID
export function getRoomById(roomId: string): Room | undefined {
  return rooms.get(roomId);
}

// Get room by code
export function getRoomByCode(roomCode: string): Room | undefined {
  return Array.from(rooms.values()).find((room) => room.roomCode === roomCode);
}

// Validate room exists and not expired
export function validateRoom(room: Room | undefined): { valid: boolean; error?: ErrorCode } {
  if (!room) {
    return { valid: false, error: ErrorCode.RoomNotFound };
  }

  const now = new Date();
  if (now > room.expiresAt) {
    return { valid: false, error: ErrorCode.RoomExpired };
  }

  return { valid: true };
}

// Join a room as participant B (or reconnect as existing participant)
export function joinRoom(request: JoinRoomRequest): {
  room: Room;
  token: string;
  error?: ErrorCode;
  isReconnect?: boolean;
} {
  // Find room by code
  const room = getRoomByCode(request.roomCode);

  if (!room) {
    return { room: {} as Room, token: '', error: ErrorCode.InvalidRoomCode };
  }

  // Validate room not expired
  const validation = validateRoom(room);
  if (!validation.valid) {
    return { room: {} as Room, token: '', error: validation.error! };
  }

  // Check for existing participant with same name (reconnection)
  const existingParticipant = room.participants.find(
    (p) => p.name.toLowerCase() === request.displayName.toLowerCase()
  );
  if (existingParticipant) {
    // Reconnection - return existing token
    existingParticipant.connected = true;
    existingParticipant.cameraReady = false;
    rooms.set(room.id, { ...room, participants: [...room.participants] });
    return {
      room: { ...room, participants: [...room.participants] },
      token: existingParticipant.token,
      isReconnect: true
    };
  }

  // Check if room has available slot (max 2 participants)
  if (room.participants.length >= 2) {
    return { room: {} as Room, token: '', error: ErrorCode.RoomFull };
  }

  const participantToken = generateParticipantToken();
  const now = new Date();

  const participant: RoomParticipant = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`,
    name: request.displayName,
    role: room.participants.length === 0 ? 'A' : 'B',
    connected: true,
    joinedAt: now,
    token: participantToken,
    cameraReady: false,
  };

  // Update room - READY only when 2 participants present
  const willHaveTwo = room.participants.length + 1 >= 2;
  const updatedRoom: Room = {
    ...room,
    participants: [...room.participants, participant],
    status: willHaveTwo ? 'READY' : 'WAITING',
  };

  // Replace old room with updated one
  rooms.set(room.id, updatedRoom);

  return { room: updatedRoom, token: participantToken };
}

// Update participant camera readiness
export function setParticipantCameraReady(roomId: string, participantToken: string, ready: boolean, error?: string): Room | undefined {
  const room = rooms.get(roomId);
  if (!room) return undefined;

  const participant = room.participants.find((p) => p.token === participantToken);
  if (!participant) return undefined;

  participant.cameraReady = ready;
  if (error) participant.cameraError = error;
  else delete participant.cameraError;

  rooms.set(roomId, { ...room, participants: [...room.participants] });
  return rooms.get(roomId);
}

// Update participant connection status
export function setParticipantConnected(roomId: string, participantToken: string, connected: boolean): Room | undefined {
  const room = rooms.get(roomId);
  if (!room) return undefined;

  const participant = room.participants.find((p) => p.token === participantToken);
  if (!participant) return undefined;

  participant.connected = connected;
  if (!connected) {
    participant.cameraReady = false;
  }

  rooms.set(roomId, { ...room, participants: [...room.participants] });
  return rooms.get(roomId);
}

// Update session state (pose, photos taken)
export function updateSessionState(roomId: string, updates: { currentPose?: number; photosTaken?: number }): Room | undefined {
  const room = rooms.get(roomId);
  if (!room) return undefined;

  const updatedRoom = { ...room, ...updates };
  rooms.set(roomId, updatedRoom);
  return updatedRoom;
}

// Expire and remove a room
export function expireRoom(roomCode: string): Room | null {
  const room = getRoomByCode(roomCode);
  if (!room) return null;

  const now = new Date();
  if (now > room.expiresAt) {
    rooms.delete(room.id);
    return room;
  }
  return null;
}

// Cleanup expired rooms
export function cleanupExpiredRooms(): number {
  let cleaned = 0;
  for (const [roomId, room] of rooms) {
    const now = new Date();
    if (now > room.expiresAt) {
      rooms.delete(roomId);
      cleaned++;
    }
  }
  return cleaned;
}

// Get all rooms for debugging/listing
export function getAllRooms(): Room[] {
  return Array.from(rooms.values());
}

// Find participant by token
export function getParticipantByToken(roomId: string, token: string): RoomParticipant | undefined {
  const room = rooms.get(roomId);
  if (!room) return undefined;
  return room.participants.find((p) => p.token === token);
}

// Get other participant in room
export function getOtherParticipant(roomId: string, participantToken: string): RoomParticipant | undefined {
  const room = rooms.get(roomId);
  if (!room) return undefined;
  return room.participants.find((p) => p.token !== participantToken);
}