// R-36: Guest nickname filter for profanity and links/URLs

const BLOCKED_WORDS = [
  'anjing',
  'bangsat',
  'bajingan',
  'kontol',
  'memek',
  'jembut',
  'ngentot',
  'pantek',
  'perek',
  'pelacur',
  'tolol',
  'bego',
  'goblok',
  'asu',
  'jancok',
  'jancuk',
  'kampret',
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'porn',
  'xxx',
];

const URL_PATTERN = /(https?:\/\/|www\.|\.[a-z]{2,4}\b|t\.me\/|wa\.me\/|bit\.ly)/i;

export function validateNicknameClean(raw: string): { valid: boolean; nickname: string; reason?: string } {
  const nickname = raw.trim().replace(/\s+/g, ' ');
  if (nickname.length < 2 || nickname.length > 20) {
    return { valid: false, nickname, reason: 'Nickname harus 2 sampai 20 karakter.' };
  }

  if (URL_PATTERN.test(nickname)) {
    return { valid: false, nickname, reason: 'Nickname tidak boleh mengandung tautan atau alamat web.' };
  }

  const normalized = nickname.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const word of BLOCKED_WORDS) {
    if (normalized.includes(word)) {
      return { valid: false, nickname, reason: 'Nickname mengandung kata yang tidak pantas.' };
    }
  }

  return { valid: true, nickname };
}
