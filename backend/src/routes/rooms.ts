import express from 'express';
import {
  CreateRoomResponse,
  JoinRoomResponse,
  ErrorResponse,
  ErrorCode,
  ApiResponse,
} from '../types';
import * as roomService from '../services/room-service';
import { logger } from '../utils/logger';
import { asyncHandler, OperationalError } from '../middleware/error-handler';

const router = express.Router();

function getErrorMessage(error: ErrorCode): string {
  switch (error) {
    case ErrorCode.InvalidRoomCode:
      return 'Invalid room code';
    case ErrorCode.RoomNotFound:
      return 'Room not found';
    case ErrorCode.RoomExpired:
      return 'Room has expired';
    case ErrorCode.RoomFull:
      return 'Room is full';
    case ErrorCode.DuplicateJoin:
      return 'Display name already in room';
    case ErrorCode.InvalidToken:
      return 'Invalid participant token';
    default:
      return 'Unknown error';
  }
}

// POST /api/rooms - Create a new room
router.post(
  '/rooms',
  asyncHandler(async (req: express.Request, res: express.Response) => {
    const { displayName } = req.body;

    if (!displayName || displayName.trim().length === 0) {
      throw new OperationalError(ErrorCode.InvalidRoomCode, 'Display name is required', 400);
    }

    const result = roomService.createRoom({ displayName: displayName.trim() });

    logger.info({ roomCode: result.room.roomCode, roomId: result.room.id, participantRole: 'A' }, 'Room created');

    const response: CreateRoomResponse = {
      roomCode: result.room.roomCode,
      roomId: result.room.id,
      invitationUrl: `${process.env.PUBLIC_URL || 'http://localhost:5173'}/join/${result.room.roomCode}`,
      participantToken: result.token,
      participantRole: 'A' as const,
      status: result.room.status,
    };

    const apiResponse: ApiResponse<CreateRoomResponse> = {
      success: true,
      data: response,
      timestamp: new Date(),
    };

    return res.status(201).json(apiResponse);
  })
);

// POST /api/rooms/:code/join - Join a room
router.post(
  '/rooms/:code/join',
  asyncHandler(async (req: express.Request, res: express.Response) => {
    const { roomCode, displayName } = req.body;

    if (!roomCode || roomCode.trim().length !== 6) {
      throw new OperationalError(ErrorCode.InvalidRoomCode, 'Room code must be 6 characters', 400);
    }

    if (!displayName || displayName.trim().length === 0) {
      throw new OperationalError(ErrorCode.InvalidRoomCode, 'Display name is required', 400);
    }

    const result = roomService.joinRoom({
      roomCode: roomCode.trim().toUpperCase(),
      displayName: displayName.trim(),
    });

    if (result.error) {
      // Map service errors to appropriate HTTP status codes
      const statusCode = result.error === ErrorCode.RoomNotFound ? 404 :
                         result.error === ErrorCode.RoomExpired ? 410 :
                         result.error === ErrorCode.RoomFull ? 409 :
                         result.error === ErrorCode.DuplicateJoin ? 409 :
                         400;
      throw new OperationalError(result.error, getErrorMessage(result.error), statusCode);
    }

    const otherParticipant = result.room.participants.length >= 2
      ? {
          name: result.room.participants.find((p: any) => p.role === 'A')?.name || '',
          role: 'A' as const,
        }
      : undefined;

    const response: JoinRoomResponse = {
      roomCode: result.room.roomCode,
      participantToken: result.token,
      participantRole: result.room.participants.find((p: any) => p.role === 'B')?.role || 'A' as const,
      status: result.room.status,
      otherParticipant,
    };

    const apiResponse: ApiResponse<JoinRoomResponse> = {
      success: true,
      data: response,
      timestamp: new Date(),
    };

    logger.info({ roomCode: result.room.roomCode, participantRole: result.room.participants.find((p: any) => p.token === result.token)?.role, isReconnect: result.isReconnect }, 'Participant joined room via API');

    return res.status(200).json(apiResponse);
  })
);

// GET /api/rooms/:code - Get room status
router.get(
  '/rooms/:code',
  asyncHandler(async (req: express.Request, res: express.Response) => {
    const code = req.params.code;
    const room = roomService.getRoomByCode(code);

    if (!room) {
      throw new OperationalError(ErrorCode.RoomNotFound, 'Room not found', 404);
    }

    const apiResponse = {
      success: true,
      data: {
        roomCode: room.roomCode,
        participantCount: room.participants.length,
        status: room.status,
        createdAt: room.createdAt,
        expiresAt: room.expiresAt,
      },
      timestamp: new Date(),
    };

    return res.status(200).json(apiResponse);
  })
);

// POST /api/rooms/cleanup - Cleanup expired rooms
router.post(
  '/rooms/cleanup',
  asyncHandler(async (req: express.Request, res: express.Response) => {
    const cleaned = roomService.cleanupExpiredRooms();
    logger.info({ cleanedRooms: cleaned }, 'Expired rooms cleaned up');
    const apiResponse = {
      success: true,
      data: { cleanedRooms: cleaned },
      timestamp: new Date(),
    };
    return res.status(200).json(apiResponse);
  })
);

export { router as createRoomsRouter };