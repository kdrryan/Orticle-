import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import argon2 from 'argon2';
import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { answerKeys, questionOptions, questions, quizzes, users } from './schema.ts';

const PRIVATE_UPLOADS_DIR = path.resolve('./uploads/private');

function ensureSeedImageAsset(): string {
  fs.mkdirSync(PRIVATE_UPLOADS_DIR, { recursive: true });
  const targetName = 'official-botani-diagram.jpg';
  const targetPath = path.join(PRIVATE_UPLOADS_DIR, targetName);
  if (!fs.existsSync(targetPath)) {
    const sourcePath = path.resolve('./src/assets/images/cover_official_sains_1797250254813.jpg');
    if (fs.existsSync(sourcePath)) {
      fs.copyFileSync(sourcePath, targetPath);
    }
  }
  return `/api/uploads/${targetName}`;
}

export async function seedDatabase(): Promise<void> {
  const existingOfficial = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.usernameLower, 'orticle_official'))
    .limit(1);

  if (existingOfficial.length > 0) {
    return;
  }

  const now = new Date().toISOString();
  const officialUserId = crypto.randomUUID();
  // Non-login platform account uses random unrecoverable secret hash
  const systemHash = await argon2.hash(crypto.randomBytes(32).toString('hex'), {
    type: argon2.argon2id,
  });

  await db.insert(users).values({
    id: officialUserId,
    username: 'Orticle_Official',
    usernameLower: 'orticle_official',
    passwordHash: systemHash,
    role: 'moderator',
    balanceOrtic: 0,
    plan: 'free',
    createdAt: now,
    updatedAt: now,
  });

  const seedDiagramUrl = ensureSeedImageAsset();

  // Official Quiz 1: Biologi SMA (mix of all 4 MVP question types)
  const quiz1Id = crypto.randomUUID();
  await db.insert(quizzes).values({
    id: quiz1Id,
    ownerId: officialUserId,
    title: 'Biologi SMA: Fotosintesis & Struktur Sel',
    description:
      'Kuis resmi latihan konsep kloroplas, reaksi terang dan gelap, serta identifikasi organel tumbuhan.',
    visibility: 'public',
    isOfficial: 1,
    code: 'K3M4N7',
    status: 'published',
    version: 1,
    scoringMode: 'speed',
    basePoints: 100,
    revealMode: 'after_each',
    coverUrl: '/src/assets/images/cover_official_sains_1797250254813.jpg',
    createdAt: now,
    updatedAt: now,
  });

  const quiz1Questions = [
    {
      type: 'multiple_choice' as const,
      prompt: 'Di bagian organel kloroplas manakah reaksi terang fotosintesis berlangsung?',
      timeLimitSeconds: 30,
      options: [
        { label: 'A', text: 'Membran tilakoid', isCorrect: true },
        { label: 'B', text: 'Stroma', isCorrect: false },
        { label: 'C', text: 'Matriks mitokondria', isCorrect: false },
        { label: 'D', text: 'Retikulum endoplasma', isCorrect: false },
      ],
    },
    {
      type: 'true_false' as const,
      prompt: 'Gas oksigen yang dilepaskan tumbuhan saat fotosintesis berasal dari pemecahan molekul air (fotolisis).',
      timeLimitSeconds: 20,
      options: [
        { label: 'BENAR', text: 'Benar', isCorrect: true },
        { label: 'SALAH', text: 'Salah', isCorrect: false },
      ],
    },
    {
      type: 'short_answer' as const,
      prompt: 'Sebutkan nama enzim utama yang mengikat CO2 pada tahap fiksasi siklus Calvin!',
      timeLimitSeconds: 35,
      acceptedAnswers: ['rubisco', 'ru-bisco', 'ribulosa bifosfat karboksilase'],
    },
    {
      type: 'image' as const,
      prompt: 'Perhatikan ilustrasi klorofil pada gambar. Unsur logam apa yang berada tepat di pusat cincin porfirin (Mg-Chlorin Ring)?',
      imageUrl: seedDiagramUrl,
      timeLimitSeconds: 30,
      options: [
        { label: 'A', text: 'Magnesium (Mg)', isCorrect: true },
        { label: 'B', text: 'Besi (Fe)', isCorrect: false },
        { label: 'C', text: 'Kalsium (Ca)', isCorrect: false },
        { label: 'D', text: 'Natrium (Na)', isCorrect: false },
      ],
    },
    {
      type: 'multiple_choice' as const,
      prompt: 'Produk utama berenergi tinggi dari reaksi terang yang digunakan pada siklus Calvin adalah...',
      timeLimitSeconds: 30,
      options: [
        { label: 'A', text: 'Glukosa dan O2', isCorrect: false },
        { label: 'B', text: 'ATP dan NADPH', isCorrect: true },
        { label: 'C', text: 'NADH dan FADH2', isCorrect: false },
        { label: 'D', text: 'Asam piruvat', isCorrect: false },
      ],
    },
  ];

  for (let i = 0; i < quiz1Questions.length; i++) {
    const q = quiz1Questions[i];
    const qId = crypto.randomUUID();
    await db.insert(questions).values({
      id: qId,
      quizId: quiz1Id,
      quizVersion: 1,
      position: i + 1,
      type: q.type,
      prompt: q.prompt,
      imageUrl: 'imageUrl' in q ? q.imageUrl : null,
      timeLimitSeconds: q.timeLimitSeconds,
      needsReview: 0,
      createdAt: now,
      updatedAt: now,
    });

    if ('options' in q && q.options) {
      for (let j = 0; j < q.options.length; j++) {
        const opt = q.options[j];
        await db.insert(questionOptions).values({
          id: crypto.randomUUID(),
          questionId: qId,
          position: j + 1,
          label: opt.label,
          text: opt.text,
          isCorrect: opt.isCorrect ? 1 : 0,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    if ('acceptedAnswers' in q && q.acceptedAnswers) {
      await db.insert(answerKeys).values({
        id: crypto.randomUUID(),
        questionId: qId,
        acceptedAnswers: JSON.stringify(q.acceptedAnswers),
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  // Official Quiz 2: Geografi & Sejarah Nusantara
  const quiz2Id = crypto.randomUUID();
  await db.insert(quizzes).values({
    id: quiz2Id,
    ownerId: officialUserId,
    title: 'Wawasan Nusantara & Sejarah Kemerdekaan',
    description:
      'Latihan singkat geografi kepulauan Indonesia, pembagian zona waktu, serta peristiwa penting menuju proklamasi.',
    visibility: 'public',
    isOfficial: 1,
    code: 'G5P8R9',
    status: 'published',
    version: 1,
    scoringMode: 'flat',
    basePoints: 100,
    revealMode: 'at_end',
    coverUrl: '/src/assets/images/cover_official_nusantara_1797250252865.jpg',
    createdAt: now,
    updatedAt: now,
  });

  const quiz2Questions = [
    {
      type: 'multiple_choice' as const,
      prompt: 'Zona waktu yang berlaku untuk wilayah DKI Jakarta dan Pulau Jawa adalah...',
      timeLimitSeconds: 25,
      options: [
        { label: 'A', text: 'WIB (UTC+7)', isCorrect: true },
        { label: 'B', text: 'WITA (UTC+8)', isCorrect: false },
        { label: 'C', text: 'WIT (UTC+9)', isCorrect: false },
        { label: 'D', text: 'GMT (UTC+0)', isCorrect: false },
      ],
    },
    {
      type: 'true_false' as const,
      prompt: 'Garis Wallace memisahkan wilayah fauna tipe Asiatis dan tipe peralihan di Indonesia.',
      timeLimitSeconds: 25,
      options: [
        { label: 'BENAR', text: 'Benar', isCorrect: true },
        { label: 'SALAH', text: 'Salah', isCorrect: false },
      ],
    },
    {
      type: 'short_answer' as const,
      prompt: 'Di jalan apakah naskah Proklamasi Kemerdekaan Indonesia dibacakan pada 17 Agustus 1945? (Tulis nama jalan utama tanpa nomor)',
      timeLimitSeconds: 35,
      acceptedAnswers: ['pegangsaan timur', 'jalan pegangsaan timur', 'jl pegangsaan timur', 'jl. pegangsaan timur'],
    },
    {
      type: 'multiple_choice' as const,
      prompt: 'Selat yang memisahkan Pulau Jawa dan Pulau Sumatra adalah...',
      timeLimitSeconds: 25,
      options: [
        { label: 'A', text: 'Selat Bali', isCorrect: false },
        { label: 'B', text: 'Selat Sunda', isCorrect: true },
        { label: 'C', text: 'Selat Malaka', isCorrect: false },
        { label: 'D', text: 'Selat Makassar', isCorrect: false },
      ],
    },
  ];

  for (let i = 0; i < quiz2Questions.length; i++) {
    const q = quiz2Questions[i];
    const qId = crypto.randomUUID();
    await db.insert(questions).values({
      id: qId,
      quizId: quiz2Id,
      quizVersion: 1,
      position: i + 1,
      type: q.type,
      prompt: q.prompt,
      timeLimitSeconds: q.timeLimitSeconds,
      needsReview: 0,
      createdAt: now,
      updatedAt: now,
    });

    if ('options' in q && q.options) {
      for (let j = 0; j < q.options.length; j++) {
        const opt = q.options[j];
        await db.insert(questionOptions).values({
          id: crypto.randomUUID(),
          questionId: qId,
          position: j + 1,
          label: opt.label,
          text: opt.text,
          isCorrect: opt.isCorrect ? 1 : 0,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    if ('acceptedAnswers' in q && q.acceptedAnswers) {
      await db.insert(answerKeys).values({
        id: crypto.randomUUID(),
        questionId: qId,
        acceptedAnswers: JSON.stringify(q.acceptedAnswers),
        createdAt: now,
        updatedAt: now,
      });
    }
  }
}
