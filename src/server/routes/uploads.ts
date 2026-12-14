import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { Router } from 'express';
import { and, eq } from 'drizzle-orm';
import { PLACEHOLDERS } from '../../config/placeholders.ts';
import { db } from '../../db/index.ts';
import { attempts, questions, quizzes } from '../../db/schema.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { fail, ok } from '../utils/response.ts';

const router = Router();

const PRIVATE_UPLOADS_DIR = path.resolve('./uploads/private');
fs.mkdirSync(PRIVATE_UPLOADS_DIR, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: PLACEHOLDERS.MAX_IMAGE_UPLOAD_BYTES,
    files: 1,
  },
});

// R-23, R-45: Inspect actual file magic bytes, not extension or mimetype header alone
function detectImageType(buffer: Buffer): { ext: 'jpg' | 'png' | 'webp'; mime: string } | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }

  return null;
}

// R-45: Upload question image to private disk directory outside public/
router.post('/question-image', requireAuth, (req: AuthRequest, res) => {
  upload.single('image')(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        fail(res, 'FILE_TOO_LARGE', 'Ukuran gambar maksimal 2 MB.', 400);
        return;
      }
      fail(res, 'UPLOAD_ERROR', 'Gagal mengunggah gambar.', 400);
      return;
    }

    if (!req.file) {
      fail(res, 'MISSING_FILE', 'File gambar wajib dipilih.', 400);
      return;
    }

    const detected = detectImageType(req.file.buffer);
    if (!detected) {
      fail(res, 'INVALID_IMAGE_TYPE', 'Format gambar harus JPG, PNG, atau WebP yang valid.', 400);
      return;
    }

    const ownerTag = req.user!.id.replace(/[^a-zA-Z0-9-]/g, '');
    const filename = `${ownerTag}_${crypto.randomUUID()}.${detected.ext}`;
    const targetPath = path.resolve(PRIVATE_UPLOADS_DIR, filename);

    if (!targetPath.startsWith(PRIVATE_UPLOADS_DIR + path.sep)) {
      fail(res, 'INVALID_PATH', 'Jalur berkas tidak sah.', 400);
      return;
    }

    fs.writeFileSync(targetPath, req.file.buffer);
    ok(res, { imageUrl: `/api/uploads/${filename}` }, 201);
  });
});

// Permission-checked private file serving (never exposed directly as static files)
router.get('/:filename', async (req: AuthRequest, res) => {
  const { filename } = req.params;
  if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(filename)) {
    fail(res, 'INVALID_FILENAME', 'Nama berkas tidak valid.', 400);
    return;
  }

  const resolvedPath = path.resolve(PRIVATE_UPLOADS_DIR, filename);
  if (!resolvedPath.startsWith(PRIVATE_UPLOADS_DIR + path.sep)) {
    fail(res, 'FORBIDDEN', 'Akses ditolak.', 403);
    return;
  }

  if (!fs.existsSync(resolvedPath)) {
    fail(res, 'NOT_FOUND', 'Gambar tidak ditemukan.', 404);
    return;
  }

  const imageUrl = `/api/uploads/${filename}`;
  const attachedRows = await db
    .select({
      quizId: quizzes.id,
      ownerId: quizzes.ownerId,
      visibility: quizzes.visibility,
      status: quizzes.status,
    })
    .from(questions)
    .innerJoin(quizzes, eq(questions.quizId, quizzes.id))
    .where(eq(questions.imageUrl, imageUrl));

  let allowed = false;

  // Unattached draft image preview for the uploader
  if (attachedRows.length === 0 && req.user) {
    const ownerPrefix = `${req.user.id.replace(/[^a-zA-Z0-9-]/g, '')}_`;
    if (filename.startsWith(ownerPrefix)) {
      allowed = true;
    }
  }

  for (const row of attachedRows) {
    if (row.status === 'removed') continue;
    if (row.status === 'published' && row.visibility === 'public') {
      allowed = true;
      break;
    }
    if (req.user && (req.user.role === 'moderator' || req.user.id === row.ownerId)) {
      allowed = true;
      break;
    }
    if (req.user) {
      const [attempt] = await db
        .select({ id: attempts.id })
        .from(attempts)
        .where(and(eq(attempts.quizId, row.quizId), eq(attempts.userId, req.user.id)))
        .limit(1);
      if (attempt) {
        allowed = true;
        break;
      }
    }
    if (req.guestSession) {
      const [attempt] = await db
        .select({ id: attempts.id })
        .from(attempts)
        .where(and(eq(attempts.quizId, row.quizId), eq(attempts.guestSessionId, req.guestSession.id)))
        .limit(1);
      if (attempt) {
        allowed = true;
        break;
      }
    }
  }

  if (!allowed) {
    fail(res, 'FORBIDDEN', 'Anda tidak memiliki izin untuk mengakses gambar ini.', 403);
    return;
  }

  const ext = path.extname(filename).toLowerCase();
  const contentType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.sendFile(resolvedPath);
});

export default router;
