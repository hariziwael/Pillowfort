import pino from 'pino';

const isProduction = process.env.NODE_ENV === 'production';

// Create logger with appropriate configuration for environment
export const logger = pino({
  level: process.env.LOG_LEVEL || (isProduction ? 'info' : 'debug'),
  transport: isProduction
    ? undefined
    : {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'HH:MM:ss Z',
          ignore: 'pid,hostname',
        },
      },
  redact: {
    paths: [
      '*.token',
      '*.participantToken',
      '*.TURN_CREDENTIAL',
      '*.TURN_USERNAME',
      '*.password',
      '*.secret',
      '*.authorization',
      '*.cookie',
      'req.headers.authorization',
      'req.headers.cookie',
    ],
    censor: '[REDACTED]',
  },
  base: {
    service: 'pillowfort-backend',
  },
});

// Create child logger for HTTP requests (optional, using pino-http)
export const httpLogger = pino({
  level: process.env.LOG_LEVEL || (isProduction ? 'info' : 'debug'),
  transport: isProduction
    ? undefined
    : {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'HH:MM:ss Z',
          ignore: 'pid,hostname',
        },
      },
  redact: {
    paths: [
      '*.token',
      '*.participantToken',
      '*.TURN_CREDENTIAL',
      '*.TURN_USERNAME',
      '*.password',
      '*.secret',
      '*.authorization',
      '*.cookie',
      'req.headers.authorization',
      'req.headers.cookie',
    ],
    censor: '[REDACTED]',
  },
  base: {
    service: 'pillowfort-backend',
  },
});

export default logger;