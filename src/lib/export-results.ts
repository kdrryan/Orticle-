import { jsPDF } from 'jspdf';
import { formatDurationMs, formatWibDateForFilename, formatWibDateTime } from './api';

export interface ExportQuizResultsPayload {
  quiz: {
    title: string;
    code: string;
    scoringMode: 'flat' | 'speed';
  };
  questions: Array<{
    questionId: string;
    position: number;
    accuracyPercent: number;
  }>;
  leaderboard: Array<{
    rank: number;
    nickname: string;
    mode: 'live' | 'self_paced';
    score: number;
    correctCount: number;
    totalTimeMs: number;
    cells: Array<{
      questionId: string;
      answered: boolean;
      isCorrect: boolean;
    }>;
  }>;
}

function sanitizeFilenameSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'hasil-kuis'
  );
}

// R-52: Export results as PNG with quiz title, WIB date, leaderboard, and per-question matrix
export function downloadResultsAsPng(data: ExportQuizResultsPayload): void {
  const rowCount = Math.max(1, data.leaderboard.length);
  const qCount = data.questions.length;
  const colWidth = 34;
  const nameColWidth = 220;
  const rankColWidth = 56;
  const scoreColWidth = 96;
  const timeColWidth = 104;
  const tableWidth = rankColWidth + nameColWidth + scoreColWidth + timeColWidth + qCount * colWidth;
  const width = Math.max(960, tableWidth + 96);
  const rowHeight = 36;
  const headerTop = 128;
  const height = headerTop + 56 + rowCount * rowHeight + 80;

  const canvas = document.createElement('canvas');
  canvas.width = width * 2;
  canvas.height = height * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(2, 2);

  // Canvas background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Header block
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(data.quiz.title, 48, 52);

  ctx.fillStyle = '#475569';
  ctx.font = '500 13px "DM Sans", system-ui, sans-serif';
  const exportedStr = formatWibDateTime(new Date().toISOString());
  ctx.fillText(
    `Orticle Kuis · Kode ${data.quiz.code} · Mode ${data.quiz.scoringMode === 'speed' ? 'Skor Cepat' : 'Skor Flat'} · Diekspor ${exportedStr}`,
    48,
    80,
  );

  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(48, 100);
  ctx.lineTo(width - 48, 100);
  ctx.stroke();

  // Table header
  let x = 48;
  const y = headerTop;
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(48, y, width - 96, 40);

  ctx.fillStyle = '#0F172A';
  ctx.font = '600 12px "DM Sans", system-ui, sans-serif';
  ctx.fillText('#', x + 14, y + 25);
  x += rankColWidth;
  ctx.fillText('Pemain', x + 8, y + 25);
  x += nameColWidth;
  ctx.fillText('Skor', x + 8, y + 25);
  x += scoreColWidth;
  ctx.fillText('Waktu', x + 8, y + 25);
  x += timeColWidth;

  for (const q of data.questions) {
    ctx.fillText(`S${q.position}`, x + 8, y + 25);
    x += colWidth;
  }

  // Rows
  if (data.leaderboard.length === 0) {
    ctx.fillStyle = '#64748B';
    ctx.font = '400 14px "DM Sans", system-ui, sans-serif';
    ctx.fillText('Belum ada peserta yang menyelesaikan kuis ini.', 60, y + 72);
  } else {
    data.leaderboard.forEach((row, idx) => {
      const rowY = y + 40 + idx * rowHeight;
      if (idx % 2 === 1) {
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(48, rowY, width - 96, rowHeight);
      }

      let rx = 48;
      ctx.fillStyle = '#0F172A';
      ctx.font = '600 13px "IBM Plex Mono", monospace';
      ctx.fillText(String(row.rank), rx + 14, rowY + 23);
      rx += rankColWidth;

      ctx.font = '500 13px "DM Sans", system-ui, sans-serif';
      const clippedName = row.nickname.length > 22 ? `${row.nickname.slice(0, 21)}…` : row.nickname;
      ctx.fillText(clippedName, rx + 8, rowY + 23);
      rx += nameColWidth;

      ctx.font = '600 13px "IBM Plex Mono", monospace';
      ctx.fillText(String(row.score), rx + 8, rowY + 23);
      rx += scoreColWidth;

      ctx.fillStyle = '#475569';
      ctx.font = '400 12px "IBM Plex Mono", monospace';
      ctx.fillText(formatDurationMs(row.totalTimeMs), rx + 8, rowY + 23);
      rx += timeColWidth;

      for (const cell of row.cells) {
        if (!cell.answered) {
          ctx.fillStyle = '#94A3B8';
          ctx.fillText('—', rx + 10, rowY + 23);
        } else if (cell.isCorrect) {
          ctx.fillStyle = '#059669';
          ctx.fillText('✓', rx + 10, rowY + 23);
        } else {
          ctx.fillStyle = '#DC2626';
          ctx.fillText('✕', rx + 10, rowY + 23);
        }
        rx += colWidth;
      }

      ctx.strokeStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.moveTo(48, rowY + rowHeight);
      ctx.lineTo(width - 48, rowY + rowHeight);
      ctx.stroke();
    });
  }

  // Accuracy summary footer
  const summaryY = y + 48 + rowCount * rowHeight;
  ctx.fillStyle = '#475569';
  ctx.font = '500 12px "DM Sans", system-ui, sans-serif';
  const accSummary = data.questions
    .map((q) => `S${q.position}: ${q.accuracyPercent}%`)
    .slice(0, 12)
    .join(' · ');
  ctx.fillText(`Persentase Benar per Soal: ${accSummary}`, 48, summaryY + 14);

  const filename = `${sanitizeFilenameSlug(data.quiz.title)}-${formatWibDateForFilename()}.png`;
  const link = document.createElement('a');
  link.download = filename;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

// R-52: Export results as PDF with quiz title, WIB date, leaderboard, and per-question matrix
export function downloadResultsAsPdf(data: ExportQuizResultsPayload): void {
  const doc = new jsPDF({
    orientation: data.questions.length > 8 ? 'landscape' : 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;
  let y = 48;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text(data.quiz.title, margin, y);
  y += 20;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Orticle Kuis | Kode: ${data.quiz.code} | Mode: ${data.quiz.scoringMode === 'speed' ? 'Skor Cepat' : 'Skor Flat'} | Diekspor: ${formatWibDateTime(new Date().toISOString())}`,
    margin,
    y,
  );
  y += 18;

  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 20;

  // Section 1: Leaderboard & Matrix
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('Daftar Skor & Matriks Jawaban', margin, y);
  y += 14;

  const renderHeader = () => {
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, pageWidth - margin * 2, 22, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('#', margin + 8, y + 14);
    doc.text('Pemain', margin + 32, y + 14);
    doc.text('Skor', margin + 170, y + 14);
    doc.text('Benar', margin + 220, y + 14);
    doc.text('Waktu', margin + 268, y + 14);

    let qx = margin + 332;
    const maxCols = Math.min(data.questions.length, Math.floor((pageWidth - margin - qx) / 22));
    for (let i = 0; i < maxCols; i++) {
      doc.text(`S${data.questions[i].position}`, qx, y + 14);
      qx += 22;
    }
    y += 22;
    return maxCols;
  };

  const maxCols = renderHeader();

  if (data.leaderboard.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text('Belum ada percobaan.', margin + 8, y + 18);
    y += 28;
  } else {
    for (const row of data.leaderboard) {
      if (y > pageHeight - 64) {
        doc.addPage();
        y = 48;
        renderHeader();
      }

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      doc.text(String(row.rank), margin + 8, y + 15);
      doc.text(row.nickname.slice(0, 22), margin + 32, y + 15);
      doc.text(String(row.score), margin + 170, y + 15);
      doc.text(`${row.correctCount}/${data.questions.length}`, margin + 220, y + 15);
      doc.text(formatDurationMs(row.totalTimeMs), margin + 268, y + 15);

      let qx = margin + 332;
      for (let i = 0; i < maxCols; i++) {
        const cell = row.cells[i];
        if (!cell?.answered) {
          doc.setTextColor(148, 163, 184);
          doc.text('-', qx + 4, y + 15);
        } else if (cell.isCorrect) {
          doc.setTextColor(5, 150, 105);
          doc.text('B', qx + 3, y + 15);
        } else {
          doc.setTextColor(220, 38, 38);
          doc.text('S', qx + 3, y + 15);
        }
        qx += 22;
      }

      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + 21, pageWidth - margin, y + 21);
      y += 22;
    }
  }

  // Section 2: Accuracy per question
  y += 18;
  if (y > pageHeight - 80) {
    doc.addPage();
    y = 48;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Persentase Benar per Soal (B = Benar, S = Salah)', margin, y);
  y += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  for (const q of data.questions) {
    if (y > pageHeight - 40) {
      doc.addPage();
      y = 48;
    }
    doc.text(`Soal ${q.position}: ${q.accuracyPercent}% benar`, margin, y);
    y += 14;
  }

  const filename = `${sanitizeFilenameSlug(data.quiz.title)}-${formatWibDateForFilename()}.pdf`;
  doc.save(filename);
}
