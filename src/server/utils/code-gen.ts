import crypto from 'crypto';
import QRCode from 'qrcode';
import { eq } from 'drizzle-orm';
import { PLACEHOLDERS } from '../../config/placeholders.ts';
import { db } from '../../db/index.ts';
import { gameSessions, quizzes } from '../../db/schema.ts';

// R-26: Generate unique 6-character uppercase code excluding 0, O, 1, I, L
export async function generateUniqueCode(): Promise<string> {
  const alphabet = PLACEHOLDERS.QUIZ_CODE_ALPHABET;
  for (let attempt = 0; attempt < 25; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(PLACEHOLDERS.QUIZ_CODE_LENGTH);
    for (let i = 0; i < PLACEHOLDERS.QUIZ_CODE_LENGTH; i++) {
      code += alphabet[bytes[i] % alphabet.length];
    }

    const existingQuiz = await db
      .select({ id: quizzes.id })
      .from(quizzes)
      .where(eq(quizzes.code, code))
      .limit(1);
    if (existingQuiz.length > 0) continue;

    const existingSession = await db
      .select({ id: gameSessions.id })
      .from(gameSessions)
      .where(eq(gameSessions.joinCode, code))
      .limit(1);
    if (existingSession.length > 0) continue;

    return code;
  }
  throw new Error('Gagal membuat kode unik kuis.');
}

// R-27: QR points to full join URL, never raw code
export async function generateJoinQrDataUrl(joinUrl: string): Promise<string> {
  return QRCode.toDataURL(joinUrl, {
    width: 320,
    margin: 2,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

// R-44: Normalize short answers by ignoring case, outer whitespace, and trailing punctuation
export function normalizeShortAnswer(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[\s.,!?;:'"`~]+$/g, '')
    .replace(/\s+/g, ' ');
}

// R-48 & R-49: Server-authoritative score calculation (no negative points)
export function calculateQuestionScore(params: {
  isCorrect: boolean;
  scoringMode: 'flat' | 'speed';
  basePoints: number;
  pointsOverride: number | null;
  timeLimitSeconds: number;
  responseMs: number;
}): number {
  if (!params.isCorrect) {
    return 0;
  }

  const effectiveBase = params.pointsOverride ?? params.basePoints;
  if (params.scoringMode === 'flat') {
    return effectiveBase;
  }

  const totalMs = Math.max(1000, params.timeLimitSeconds * 1000);
  const clampedResponseMs = Math.max(0, Math.min(totalMs, params.responseMs));
  const remainingMs = Math.max(0, totalMs - clampedResponseMs);
  // R-49: floor(base * remaining / total), minimum 1 for a correct answer
  const computed = Math.floor((effectiveBase * remainingMs) / totalMs);
  return Math.max(1, computed);
}

export function getAppBaseUrl(req?: { headers: Record<string, string | string[] | undefined>; protocol?: string }): string {
  const envUrl = process.env['APP_URL']?.trim();
  if (envUrl && /^https?:\/\//.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  if (req) {
    const protoHeader = req.headers['x-forwarded-proto'];
    const proto = Array.isArray(protoHeader) ? protoHeader[0] : protoHeader || req.protocol || 'http';
    const hostHeader = req.headers['x-forwarded-host'] || req.headers['host'];
    const host = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader;
    if (host) {
      return `${proto}://${host}`;
    }
  }
  return 'http://localhost:3000';
}
