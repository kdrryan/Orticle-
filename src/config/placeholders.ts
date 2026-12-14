// Centralized placeholder and policy constants for Orticle Kuis (Open Items & Binding Rules)

export const PLACEHOLDERS = {
  // Open Item #1: Default timer per question (seconds), configurable per question
  DEFAULT_QUESTION_TIME_SECONDS: 30,

  // R-48: Default flat points per correct answer and allowed range
  DEFAULT_BASE_POINTS: 100,
  MIN_BASE_POINTS: 10,
  MAX_BASE_POINTS: 1000,

  // Open Item #6: Placeholder capacity per live session
  MAX_LIVE_PLAYERS: 100,

  // R-34: Host disconnect grace period before closing live session (10 minutes)
  HOST_DISCONNECT_TIMEOUT_MS: 10 * 60 * 1000,

  // Technical rule: WebSocket heartbeat interval (30 seconds)
  WS_HEARTBEAT_INTERVAL_MS: 30 * 1000,

  // R-08: Guest session inactivity expiration (24 hours)
  GUEST_SESSION_TTL_MS: 24 * 60 * 60 * 1000,

  // Auth session lifetime (7 days)
  AUTH_SESSION_TTL_MS: 7 * 24 * 60 * 60 * 1000,

  // R-06: Password reset token expiration (60 minutes)
  RESET_TOKEN_TTL_MS: 60 * 60 * 1000,

  // R-45: Maximum question image size (2 MB)
  MAX_IMAGE_UPLOAD_BYTES: 2 * 1024 * 1024,

  // R-26: Unambiguous 6-character uppercase code alphabet (excludes 0, O, 1, I, L)
  QUIZ_CODE_ALPHABET: 'ABCDEFGHJKMNPQRSTUVWXYZ23456789',
  QUIZ_CODE_LENGTH: 6,

  // Safety / UU 27/2022: Current consent document version
  CONSENT_DOCUMENT_VERSION: '2026-12-14-v1',

  // R-73: Display timezone
  DISPLAY_TIMEZONE: 'Asia/Jakarta',
} as const;
