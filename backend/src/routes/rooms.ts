import express from 'express';
import {
  CreateRoomResponse,
  JoinRoomResponse,
  ErrorResponse,
  ErrorCode,
  ApiResponse,
} from '../types';
import * as roomService from '../services/room-service';

const router = express.Router();

function getErrorMessage(error: any): string {
  switch (error) {
    case 'INVALID_ROOM_CODE':
      return 'Invalid room code';
    case 'ROOM_NOT_FOUND':
      return 'Room not found';
    case 'ROOM_EXPIRED':
      return 'Room has expired';
    case 'ROOM_FULL':
      return 'Room is full';
    case 'DUPLICATE_JOIN':
      return 'Display name already in room';
    case 'INVALID_TOKEN':
      return 'Invalid participant token';
    default:
      return 'Unknown error';
  }
}

// POST /api/rooms - Create a new room
router.post(
  '/rooms',
  async (req: express.Request, res: express.Response) => {
    try {
      const { displayName } = req.body;

      if (!displayName || displayName.trim().length === 0) {
        const errorResponse: ErrorResponse = {
          success: false,
          error: {
            code: ErrorCode.InvalidRoomCode,
            message: 'Display name is required',
          },
          timestamp: new Date(),
        };
        return res.status(400).json(errorResponse);
      }

      const result = roomService.createRoom({ displayName: displayName.trim() });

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
    } catch (error) {
      console.error('Create room error:', error);
      const errorResponse: ErrorResponse = {
        success: false,
        error: {
          code: ErrorCode.RoomNotFound,
          message: 'Failed to create room',
        },
        timestamp: new Date(),
      };
      return res.status(500).json(errorResponse);
    }
  }
);

// POST /api/rooms/:code/join - Join a room
router.post(
  '/rooms/:code/join',
  async (req: express.Request, res: express.Response) => {
    try {
      const { roomCode, displayName } = req.body;

      if (!roomCode || roomCode.trim().length !== 6) {
        const errorResponse: ErrorResponse = {
          success: false,
          error: {
            code: ErrorCode.InvalidRoomCode,
            message: 'Room code must be 6 characters',
          },
          timestamp: new Date(),
        };
        return res.status(400).json(errorResponse);
      }

      if (!displayName || displayName.trim().length === 0) {
        const errorResponse: ErrorResponse = {
          success: false,
          error: {
            code: ErrorCode.InvalidRoomCode,
            message: 'Display name is required',
          },
          timestamp: new Date(),
        };
        return res.status(400).json(errorResponse);
      }

      const result = roomService.joinRoom({
        roomCode: roomCode.trim().toUpperCase(),
        displayName: displayName.trim(),
      });

      if (result.error) {
        const errorResponse: ErrorResponse = {
          success: false,
          error: {
            code: result.error,
            message: getErrorMessage(result.error),
          },
          timestamp: new Date(),
        };
        return res.status(400).json(errorResponse);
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

      return res.status(200).json(apiResponse);
    } catch (error) {
      console.error('Join room error:', error);
      const errorResponse: ErrorResponse = {
        success: false,
        error: {
          code: ErrorCode.RoomNotFound,
          message: 'Failed to join room',
        },
        timestamp: new Date(),
      };
      return res.status(500).json(errorResponse);
    }
  }
);

// GET /api/rooms/:code - Get room status
router.get(
  '/rooms/:code',
  async (req: express.Request, res: express.Response) => {
    try {
      const code = req.params.code;
      const room = roomService.getRoomByCode(code);

      if (!room) {
        const errorResponse: ErrorResponse = {
          success: false,
          error: {
            code: ErrorCode.RoomNotFound,
            message: 'Room not found',
          },
          timestamp: new Date(),
        };
        return res.status(404).json(errorResponse);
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
    } catch (error) {
      console.error('Get room error:', error);
      const errorResponse: ErrorResponse = {
        success: false,
        error: {
          code: ErrorCode.RoomNotFound,
          message: 'Failed to get room',
        },
        timestamp: new Date(),
      };
      return res.status(500).json(errorResponse);
    }
  }
);

// POST /api/rooms/cleanup - Cleanup expired rooms
router.post(
  '/rooms/cleanup',
  async (req: express.Request, res: express.Response) => {
    try {
      const cleaned = roomService.cleanupExpiredRooms();
      const apiResponse = {
        success: true,
        data: { cleanedRooms: cleaned },
        timestamp: new Date(),
      };
      return res.status(200).json(apiResponse);
    } catch (error) {
      console.error('Cleanup error:', error);
      const errorResponse: ErrorResponse = {
        success: false,
        error: {
          code: ErrorCode.RoomNotFound,
          message: 'Failed to cleanup rooms',
        },
        timestamp: new Date(),
      };
      return res.status(500).json(errorResponse);
    }
  }
);

export { router as createRoomsRouter };