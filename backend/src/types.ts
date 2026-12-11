export type RoomStatus = 'WAITING' | 'READY' | 'ACTIVE' | 'COMPLETED';

export type ParticipantRole = 'A' | 'B';

export interface RoomParticipant {
  id: string;
  name: string;
  role: ParticipantRole;
  connected: boolean;
  joinedAt: Date;
  token: string;
}

export interface Room {
  id: string;
  roomCode: string;
  participants: RoomParticipant[];
  status: RoomStatus;
  createdAt: Date;
  expiresAt: Date;
}

export interface CreateRoomRequest {
  displayName: string;
}

export interface JoinRoomRequest {
  roomCode: string;
  displayName: string;
}

export enum SocketEvent {
  JoinRoom = 'join-room',
  LeaveRoom = 'leave-room',
  ParticipantReady = 'participant-ready',
  Heartbeat = 'heartbeat',
}

export enum SocketResponse {
  RoomUpdated = 'room-updated',
  ParticipantJoined = 'participant-joined',
  ParticipantLeft = 'participant-left',
  RoomReady = 'room-ready',
  RoomExpired = 'room-expired',
  Error = 'error',
}

export enum ErrorCode {
  InvalidRoomCode = 'INVALID_ROOM_CODE',
  RoomNotFound = 'ROOM_NOT_FOUND',
  RoomExpired = 'ROOM_EXPIRED',
  RoomFull = 'ROOM_FULL',
  DuplicateJoin = 'DUPLICATE_JOIN',
  InvalidToken = 'INVALID_TOKEN',
}

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: {
    code: ErrorCode;
    message: string;
  };
  timestamp: Date;
}

export interface CreateRoomResponse {
  roomCode: string;
  roomId: string;
  invitationUrl: string;
  participantToken: string;
  participantRole: ParticipantRole;
  status: RoomStatus;
}

export interface JoinRoomResponse {
  roomCode: string;
  participantToken: string;
  participantRole: ParticipantRole;
  status: RoomStatus;
  otherParticipant?: {
    name: string;
    role: ParticipantRole;
  };
}

export interface ErrorResponse {
  success: boolean;
  error: {
    code: ErrorCode;
    message: string;
  };
  timestamp: Date;
}