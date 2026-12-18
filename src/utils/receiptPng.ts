/**
 * Generador y compartidor de Comprobantes PNG de Ruta Cobro (1080px ancho, scale = 2)
 * © Marea Mutante Studio — Dirigido por Rubén Correa | Ruta Cobro
 */
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import {
  ClientEntity,
  DisplaySettings,
  LoanEntity,
  PaymentEntity,
} from '../types/models';
import { STUDIO_AUTHORSHIP_SIGNATURE } from '../services/workerApi';
import { SeasonId } from './seasonality';
import { formatMoney, loanTotalBalance, roundCop, todayString } from './formatters';

export interface ReceiptPngInput {
  settings: DisplaySettings;
  client: ClientEntity;
  loan: LoanEntity;
  payments: PaymentEntity[];
  collectorName: string;
  receiptCode?: string;
  issuedDate?: string;
  seasonId?: SeasonId;
}

export interface ReceiptPaymentRow {
  fecha: string;
  detalle: string;
  saldo: string;
}

export interface ReceiptPngPayload {
  businessName: string;
  nit: string;
  phone: string;
  address: string;
  cardCode: string;
  receiptCode: string;
  collectorName: string;
  date: string;
  startDate: string;
  clientName: string;
  clientId: string;
  clientPhone: string;
  routeLabel: string;
  statusLabel: 'Al día' | 'En mora' | 'Paz y salvo';
  modality: string;
  installmentAmount: string;
  paidInstallments: number;
  totalInstallments: number;
  totalCredit: string;
  totalPaid: string;
  currentBalance: string;
  payments: ReceiptPaymentRow[];
  footerNote?: string;
}

export interface GeneratedReceiptPng {
  blob: Blob;
  dataUrl: string;
  base64Raw: string;
  fileName: string;
  width: number;
  height: number;
  receiptCode: string;
}

const LOGICAL_WIDTH = 1080;
const EXPORT_SCALE = 2; // 1080 * 2 = 2160px PNG output

interface Palette {
  accent: string;
  headerTintTop: string;
  pillBg: string;
  pillText: string;
}

function resolvePalette(seasonId?: SeasonId): Palette {
  switch (seasonId) {
    case 'ANO_NUEVO':
      return {
        accent: '#0F172A',
        headerTintTop: '#FFFBEB',
        pillBg: '#0F172A',
        pillText: '#FCD34D',
      };
    case 'DIA_DE_REYES':
      return {
        accent: '#312E81',
        headerTintTop: '#EEF2FF',
        pillBg: '#312E81',
        pillText: '#FFFFFF',
      };
    case 'NAVIDAD':
      return {
        accent: '#B71C1C',
        headerTintTop: '#ECFDF5',
        pillBg: '#1B5E20',
        pillText: '#FFFFFF',
      };
    case 'SEMANA_SANTA':
      return {
        accent: '#4A1D5A',
        headerTintTop: '#FAF5FF',
        pillBg: '#4A1D5A',
        pillText: '#FFFFFF',
      };
    default:
      return {
        accent: '#C62828',
        headerTintTop: '#FEF2F2',
        pillBg: '#C62828',
        pillText: '#FFFFFF',
      };
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | CanvasGradient,
  stroke?: string,
  lineWidth = 1.5
) {
  drawRoundedRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3
): string[] {
  const raw = String(text || '').trim();
  if (!raw) return [''];
  const words = raw.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (lines.length >= maxLines) break;
      current = word;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.length > 1) {
    const last = lines[maxLines - 1];
    if (ctx.measureText(last).width > maxWidth) {
      let trimmed = last;
      while (trimmed.length > 3 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
        trimmed = trimmed.slice(0, -1);
      }
      lines[maxLines - 1] = `${trimmed}…`;
    }
  }
  return lines;
}

export function buildShortReceiptSummaryText(input: ReceiptPngInput): string {
  const issuedDate = input.issuedDate || todayString();
  const receiptCode =
    input.receiptCode ||
    `COMP-${input.loan.code}-${issuedDate.replace(/-/g, '')}`;
  const totalPaid = roundCop(
    input.payments.reduce((s, p) => s + p.amount, 0)
  );
  const currentBalance = roundCop(loanTotalBalance(input.loan));
  const totalLoanWithInterest = roundCop(totalPaid + currentBalance);
  const isOverdue =
    input.loan.overdueInstallments > 0 ||
    input.loan.daysOverdue > 0 ||
    input.loan.moraRemaining > 0;
  const statusLabel = isOverdue
    ? `Mora (${input.loan.overdueInstallments || 1} venc.)`
    : 'Al día';

  return [
    `${input.settings.companyName || 'Ruta Cobro'} (NIT ${input.settings.companyNit || '-'})`,
    `Comprobante: ${receiptCode} · Fecha: ${issuedDate}`,
    `Cliente: ${input.client.name} · Estado: ${statusLabel}`,
    `Crédito ${input.loan.code} (${input.loan.paidInstallments}/${input.loan.totalInstallments} cuotas)`,
    `Total Crédito: ${formatMoney(totalLoanWithInterest)} | Abonado: ${formatMoney(totalPaid)} | Saldo: ${formatMoney(currentBalance)}`,
    input.settings.receiptNote || 'Gracias por su pago puntual.',
    STUDIO_AUTHORSHIP_SIGNATURE,
  ].join('\n');
}

export async function renderCollectionReceiptPng(
  input: ReceiptPngInput
): Promise<GeneratedReceiptPng> {
  const { settings, client, loan, payments, collectorName, seasonId } = input;
  const palette = resolvePalette(seasonId);
  const issuedDate = input.issuedDate || todayString();
  const receiptCode =
    input.receiptCode || `COMP-${loan.code}-${issuedDate.replace(/-/g, '')}`;

  const sortedPayments = payments
    .filter((p) => !p.isTemporary)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  const totalPaid = roundCop(sortedPayments.reduce((s, p) => s + p.amount, 0));
  const currentBalance = roundCop(loanTotalBalance(loan));
  const totalLoanWithInterest = roundCop(totalPaid + currentBalance);
  const progressPct =
    loan.totalInstallments > 0
      ? Math.min(
          100,
          Math.round((loan.paidInstallments / loan.totalInstallments) * 100)
        )
      : 0;

  const isPaidOff = currentBalance <= 0;
  const isMora =
    !isPaidOff &&
    (loan.overdueInstallments > 0 ||
      loan.daysOverdue > 0 ||
      loan.moraRemaining > 0);
  const statusText = isPaidOff
    ? 'PAZ Y SALVO'
    : isMora
      ? loan.overdueInstallments > 0
        ? `MORA · ${loan.overdueInstallments} VENCIDA(S)`
        : 'EN MORA'
      : 'AL DÍA';

  // Condensed payment history (up to 10 recent entries + older summary line)
  const MAX_VISIBLE_ROWS = 10;
  const hasOlderSummary = sortedPayments.length > MAX_VISIBLE_ROWS;
  const olderPayments = hasOlderSummary
    ? sortedPayments.slice(0, sortedPayments.length - MAX_VISIBLE_ROWS)
    : [];
  const olderPaidSum = roundCop(olderPayments.reduce((s, p) => s + p.amount, 0));
  const visiblePayments = hasOlderSummary
    ? sortedPayments.slice(sortedPayments.length - MAX_VISIBLE_ROWS)
    : sortedPayments;

  // Measure dynamic text blocks on temporary context first
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) {
    throw new Error('No se pudo inicializar el generador PNG');
  }

  const cardX = 36;
  const cardW = LOGICAL_WIDTH - cardX * 2; // 1008
  const innerX = cardX + 36;
  const innerW = cardW - 72; // 936
  const colGap = 20;
  const halfCardW = (innerW - colGap) / 2;

  mCtx.font = '600 22px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  const companySubLine = [
    settings.companyNit ? `NIT ${settings.companyNit}` : '',
    settings.companyPhone ? `Tel ${settings.companyPhone}` : '',
    settings.companyAddress || '',
  ]
    .filter(Boolean)
    .join(' · ');
  const companySubLines = wrapTextLines(mCtx, companySubLine, innerW - 40, 2);

  mCtx.font = '500 21px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  const addressText = `Ruta ${client.routeCode} · ${client.address || 'Sin dirección registrada'}`;
  const addressLines = wrapTextLines(mCtx, addressText, halfCardW - 44, 2);

  mCtx.font = 'italic 600 22px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  const noteLines = wrapTextLines(
    mCtx,
    settings.receiptNote || 'Gracias por su pago puntual.',
    innerW - 40,
    2
  );

  // Compute exact section heights cleanly
  const topAccentH = 14;
  const headerH = 175 + companySubLines.length * 30;
  const stripH = 64;
  const detailsBoxH = Math.max(206, 146 + addressLines.length * 28);
  const kpiH = 132;
  const ledgerHeaderH = 54;
  const ledgerTheadH = 46;
  const rowH = 68;
  const olderSummaryH = hasOlderSummary ? 54 : 0;
  const rowsAreaH =
    visiblePayments.length > 0
      ? olderSummaryH + visiblePayments.length * rowH
      : 112;
  const ledgerFooterH = 58;
  const ledgerH = ledgerHeaderH + ledgerTheadH + rowsAreaH + ledgerFooterH;
  const footerH = 104 + noteLines.length * 28;

  const cardH =
    topAccentH +
    headerH +
    stripH +
    28 +
    detailsBoxH +
    24 +
    kpiH +
    28 +
    ledgerH +
    26 +
    footerH;

  const totalHeight = Math.ceil(cardH + 72);

  const canvas = document.createElement('canvas');
  canvas.width = LOGICAL_WIDTH * EXPORT_SCALE;
  canvas.height = totalHeight * EXPORT_SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D no disponible');
  }
  ctx.scale(EXPORT_SCALE, EXPORT_SCALE);

  // Outer neutral background
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(0, 0, LOGICAL_WIDTH, totalHeight);

  const cardY = 36;

  // Card drop shadow + crisp container
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.08)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  fillRoundedRect(ctx, cardX, cardY, cardW, cardH, 28, '#FFFFFF');
  ctx.restore();

  fillRoundedRect(ctx, cardX, cardY, cardW, cardH, 28, '#FFFFFF', '#E2E8F0', 2);

  // Clip inside card radius for top accent & header gradient
  ctx.save();
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 28);
  ctx.clip();

  // Top accent bar
  ctx.fillStyle = palette.accent;
  ctx.fillRect(cardX, cardY, cardW, topAccentH);

  // Header subtle gradient
  const grad = ctx.createLinearGradient(
    0,
    cardY + topAccentH,
    0,
    cardY + topAccentH + headerH
  );
  grad.addColorStop(0, palette.headerTintTop);
  grad.addColorStop(1, '#FFFFFF');
  ctx.fillStyle = grad;
  ctx.fillRect(cardX, cardY + topAccentH, cardW, headerH);

  let y = cardY + topAccentH + 46;

  // Business Name
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0F172A';
  ctx.font = '900 38px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(
    (settings.companyName || 'Ruta Cobro').slice(0, 42),
    LOGICAL_WIDTH / 2,
    y
  );

  y += 38;
  ctx.fillStyle = '#475569';
  ctx.font = '600 21px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  for (const line of companySubLines) {
    ctx.fillText(line, LOGICAL_WIDTH / 2, y);
    y += 29;
  }

  // Pills row: TARJETA | RECEIPT CODE | STATUS BADGE
  y += 16;
  ctx.font = '800 19px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  const pill1Text = `TARJETA ${loan.code}`;
  const pill2Text = receiptCode;
  const pill3Text = statusText;
  const pill1W = Math.ceil(ctx.measureText(pill1Text).width) + 34;
  const pill2W = Math.ceil(ctx.measureText(pill2Text).width) + 34;
  const pill3W = Math.ceil(ctx.measureText(pill3Text).width) + 34;
  const pillGap = 14;
  const pillsTotalW = pill1W + pill2W + pill3W + pillGap * 2;
  let px = (LOGICAL_WIDTH - pillsTotalW) / 2;
  const pillH = 40;

  fillRoundedRect(ctx, px, y, pill1W, pillH, 20, palette.pillBg);
  ctx.fillStyle = palette.pillText;
  ctx.fillText(pill1Text, px + pill1W / 2, y + pillH / 2 + 1);
  px += pill1W + pillGap;

  fillRoundedRect(ctx, px, y, pill2W, pillH, 20, '#F1F5F9', '#CBD5E1', 1.5);
  ctx.fillStyle = '#334155';
  ctx.fillText(pill2Text, px + pill2W / 2, y + pillH / 2 + 1);
  px += pill2W + pillGap;

  fillRoundedRect(
    ctx,
    px,
    y,
    pill3W,
    pillH,
    20,
    isPaidOff ? '#DBEAFE' : isMora ? '#FEE2E2' : '#DCFCE7',
    isPaidOff ? '#93C5FD' : isMora ? '#FCA5A5' : '#86EFAC',
    1.5
  );
  ctx.fillStyle = isPaidOff ? '#1D4ED8' : isMora ? '#B91C1C' : '#166534';
  ctx.fillText(pill3Text, px + pill3W / 2, y + pillH / 2 + 1);

  // Dashed divider below header
  const stripY = cardY + topAccentH + headerH;
  ctx.save();
  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cardX, stripY);
  ctx.lineTo(cardX + cardW, stripY);
  ctx.stroke();
  ctx.restore();

  // Collector & Date strip
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(cardX, stripY + 1, cardW, stripH);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cardX, stripY + stripH);
  ctx.lineTo(cardX + cardW, stripY + stripH);
  ctx.stroke();

  ctx.textBaseline = 'middle';
  const stripCenterY = stripY + stripH / 2;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#334155';
  ctx.font = '600 22px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(`Cobrador: `, innerX, stripCenterY);
  const cobLabelW = ctx.measureText('Cobrador: ').width;
  ctx.font = '800 22px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = '#0F172A';
  ctx.fillText(collectorName.slice(0, 26), innerX + cobLabelW, stripCenterY);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#0F172A';
  ctx.font = '800 22px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  const dateValW = ctx.measureText(issuedDate).width;
  ctx.fillText(issuedDate, innerX + innerW, stripCenterY);
  ctx.font = '600 22px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = '#334155';
  ctx.fillText('Fecha de emisión: ', innerX + innerW - dateValW, stripCenterY);

  ctx.restore(); // end inner clip

  // Section 1: Client Info Card + Loan Progress Card
  y = stripY + stripH + 28;

  // Left: Client Box
  fillRoundedRect(
    ctx,
    innerX,
    y,
    halfCardW,
    detailsBoxH,
    18,
    '#F8FAFC',
    '#E2E8F0',
    1.5
  );
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#64748B';
  ctx.font = '800 17px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText('DATOS DEL CLIENTE', innerX + 22, y + 20);

  ctx.fillStyle = '#0F172A';
  ctx.font = '900 25px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  const clientNameFit = wrapTextLines(ctx, client.name, halfCardW - 44, 1)[0];
  ctx.fillText(clientNameFit, innerX + 22, y + 48);

  ctx.fillStyle = '#334155';
  ctx.font = '600 21px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  const clientIdFit = wrapTextLines(
    ctx,
    `${client.idType}: ${client.identification} · Tel: ${client.phone}`,
    halfCardW - 44,
    1
  )[0];
  ctx.fillText(clientIdFit, innerX + 22, y + 86);

  ctx.fillStyle = '#475569';
  ctx.font = '500 20px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  let ay = y + 120;
  for (const line of addressLines) {
    ctx.fillText(line, innerX + 22, ay);
    ay += 28;
  }

  // Right: Loan Status & Installment Progress Box
  const rightX = innerX + halfCardW + colGap;
  fillRoundedRect(
    ctx,
    rightX,
    y,
    halfCardW,
    detailsBoxH,
    18,
    '#F8FAFC',
    '#E2E8F0',
    1.5
  );

  ctx.fillStyle = '#64748B';
  ctx.font = '800 17px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText('ESTADO DEL CRÉDITO', rightX + 22, y + 20);

  // Small status badge top-right inside card
  ctx.font = '800 17px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  const shortBadge = isPaidOff ? 'PAZ Y SALVO' : isMora ? 'MORA' : 'AL DÍA';
  const sbW = Math.ceil(ctx.measureText(shortBadge).width) + 26;
  fillRoundedRect(
    ctx,
    rightX + halfCardW - 22 - sbW,
    y + 14,
    sbW,
    30,
    15,
    isPaidOff ? '#DBEAFE' : isMora ? '#FEE2E2' : '#DCFCE7'
  );
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isPaidOff ? '#1D4ED8' : isMora ? '#B91C1C' : '#166534';
  ctx.fillText(shortBadge, rightX + halfCardW - 22 - sbW / 2, y + 29);

  // Modality & Cuota
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#334155';
  ctx.font = '600 21px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(`Modalidad: `, rightX + 22, y + 60);
  const modLabelW = ctx.measureText('Modalidad: ').width;
  ctx.font = '800 21px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = '#0F172A';
  ctx.fillText(loan.modality, rightX + 22 + modLabelW, y + 60);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#0F172A';
  ctx.font = '800 21px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  const cuotaVal = formatMoney(loan.installmentAmount);
  const cuotaValW = ctx.measureText(cuotaVal).width;
  ctx.fillText(cuotaVal, rightX + halfCardW - 22, y + 60);
  ctx.font = '600 21px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = '#334155';
  ctx.fillText('Cuota: ', rightX + halfCardW - 22 - cuotaValW, y + 60);

  // Progress bar label
  ctx.textAlign = 'left';
  ctx.fillStyle = '#334155';
  ctx.font = '700 20px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText('Progreso cuotas', rightX + 22, y + 108);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#0F172A';
  ctx.font = '800 20px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(
    `${loan.paidInstallments}/${loan.totalInstallments} (${progressPct}%)`,
    rightX + halfCardW - 22,
    y + 108
  );

  // Progress bar track + fill
  const barX = rightX + 22;
  const barY = y + 142;
  const barW = halfCardW - 44;
  const barH = 18;
  fillRoundedRect(ctx, barX, barY, barW, barH, 9, '#E2E8F0');
  if (progressPct > 0) {
    const fillW = Math.max(barH, Math.round((barW * progressPct) / 100));
    fillRoundedRect(
      ctx,
      barX,
      barY,
      fillW,
      barH,
      9,
      isMora ? '#DC2626' : '#16A34A'
    );
  }

  // Section 2: 3 Financial KPI Boxes (Total Crédito, Total Abonado, Saldo Actual)
  y += detailsBoxH + 24;
  const kpiGap = 18;
  const kpiW = (innerW - kpiGap * 2) / 3;
  const kpiItems = [
    {
      label: 'TOTAL CRÉDITO',
      value: formatMoney(totalLoanWithInterest),
      bg: '#F8FAFC',
      border: '#CBD5E1',
      labelColor: '#475569',
      valueColor: '#0F172A',
    },
    {
      label: 'TOTAL ABONADO',
      value: formatMoney(totalPaid),
      bg: '#F0FDF4',
      border: '#86EFAC',
      labelColor: '#166534',
      valueColor: '#15803D',
    },
    {
      label: 'SALDO ACTUAL',
      value: formatMoney(currentBalance),
      bg: '#FEF2F2',
      border: '#FCA5A5',
      labelColor: '#991B1B',
      valueColor: '#B91C1C',
    },
  ];

  kpiItems.forEach((kpi, i) => {
    const bx = innerX + i * (kpiW + kpiGap);
    fillRoundedRect(ctx, bx, y, kpiW, kpiH, 18, kpi.bg, kpi.border, 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = kpi.labelColor;
    ctx.font = '800 18px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.fillText(kpi.label, bx + kpiW / 2, y + 40);

    ctx.fillStyle = kpi.valueColor;
    ctx.font = '900 32px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.fillText(kpi.value, bx + kpiW / 2, y + 86);
  });

  // Section 3: Historial Resumido de Abonos
  y += kpiH + 28;
  const ledgerY = y;

  ctx.save();
  drawRoundedRectPath(ctx, innerX, ledgerY, innerW, ledgerH, 18);
  ctx.clip();

  // Dark Table Title Bar
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(innerX, ledgerY, innerW, ledgerHeaderH);
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 20px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(
    `HISTORIAL RESUMIDO DE ABONOS (${sortedPayments.length})`,
    innerX + 24,
    ledgerY + ledgerHeaderH / 2
  );
  ctx.textAlign = 'right';
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '700 19px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(
    `INICIO: ${loan.startDate}`,
    innerX + innerW - 24,
    ledgerY + ledgerHeaderH / 2
  );

  // Column Header
  let ty = ledgerY + ledgerHeaderH;
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(innerX, ty, innerW, ledgerTheadH);
  ctx.fillStyle = '#475569';
  ctx.font = '800 19px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('FECHA', innerX + 24, ty + ledgerTheadH / 2);
  ctx.fillText('ABONO / MEDIO', innerX + 280, ty + ledgerTheadH / 2);
  ctx.textAlign = 'right';
  ctx.fillText('SALDO', innerX + innerW - 24, ty + ledgerTheadH / 2);
  ty += ledgerTheadH;

  if (visiblePayments.length === 0) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(innerX, ty, innerW, rowsAreaH);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 21px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.fillText(
      'Sin abonos registrados todavía para este crédito.',
      innerX + innerW / 2,
      ty + rowsAreaH / 2
    );
    ty += rowsAreaH;
  } else {
    if (hasOlderSummary) {
      ctx.fillStyle = '#FFFBEB';
      ctx.fillRect(innerX, ty, innerW, olderSummaryH);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#92400E';
      ctx.font = '700 19px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
      ctx.fillText(
        `${olderPayments.length} abono(s) anteriores resumidos`,
        innerX + 24,
        ty + olderSummaryH / 2
      );
      ctx.fillText(
        `+${formatMoney(olderPaidSum)}`,
        innerX + 280,
        ty + olderSummaryH / 2
      );
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(innerX, ty + olderSummaryH);
      ctx.lineTo(innerX + innerW, ty + olderSummaryH);
      ctx.stroke();
      ty += olderSummaryH;
    }

    visiblePayments.forEach((p, idx) => {
      ctx.fillStyle = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
      ctx.fillRect(innerX, ty, innerW, rowH);

      // Date
      ctx.textAlign = 'left';
      ctx.fillStyle = '#334155';
      ctx.font = '600 21px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
      ctx.fillText(p.date, innerX + 24, ty + rowH / 2);

      // Amount + Payment Method
      ctx.fillStyle = '#15803D';
      ctx.font = '800 22px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
      ctx.fillText(formatMoney(p.amount), innerX + 280, ty + 23);
      ctx.fillStyle = '#64748B';
      ctx.font = '600 17px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
      ctx.fillText(p.paymentMethod, innerX + 280, ty + 47);

      // Balance after
      ctx.textAlign = 'right';
      ctx.fillStyle = '#0F172A';
      ctx.font = '800 22px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
      ctx.fillText(
        formatMoney(p.balanceAfter),
        innerX + innerW - 24,
        ty + rowH / 2
      );

      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(innerX, ty + rowH);
      ctx.lineTo(innerX + innerW, ty + rowH);
      ctx.stroke();
      ty += rowH;
    });
  }

  // Table Totals Row
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(innerX, ty, innerW, ledgerFooterH);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(innerX, ty);
  ctx.lineTo(innerX + innerW, ty);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#0F172A';
  ctx.font = '900 21px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText('TOTALES', innerX + 24, ty + ledgerFooterH / 2);

  ctx.fillStyle = '#15803D';
  ctx.fillText(formatMoney(totalPaid), innerX + 280, ty + ledgerFooterH / 2);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#B91C1C';
  ctx.fillText(
    formatMoney(currentBalance),
    innerX + innerW - 24,
    ty + ledgerFooterH / 2
  );

  ctx.restore();

  // Outer border on ledger table
  drawRoundedRectPath(ctx, innerX, ledgerY, innerW, ledgerH, 18);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Section 4: Footer (Receipt Note + Marea Mutante Studio)
  y = ledgerY + ledgerH + 28;
  ctx.save();
  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(innerX, y);
  ctx.lineTo(innerX + innerW, y);
  ctx.stroke();
  ctx.restore();

  y += 30;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#475569';
  ctx.font = 'italic 600 22px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  for (const line of noteLines) {
    ctx.fillText(line, LOGICAL_WIDTH / 2, y);
    y += 28;
  }

  y += 14;
  ctx.fillStyle = '#64748B';
  ctx.font = '700 18px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(STUDIO_AUTHORSHIP_SIGNATURE, LOGICAL_WIDTH / 2, y);

  const dataUrl = canvas.toDataURL('image/png');
  const base64Raw = dataUrl.includes('base64,')
    ? dataUrl.split('base64,')[1]
    : dataUrl;

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('No se pudo generar la imagen PNG'));
      },
      'image/png',
      1.0
    );
  });

  const cleanFileName = `comprobante-${loan.code.replace(/[^a-zA-Z0-9._-]/g, '_')}-${Date.now()}.png`;

  return {
    blob,
    dataUrl,
    base64Raw,
    fileName: cleanFileName,
    width: canvas.width,
    height: canvas.height,
    receiptCode,
  };
}

function triggerBrowserPngDownload(receipt: GeneratedReceiptPng): void {
  const url = URL.createObjectURL(receipt.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = receipt.fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function downloadReceiptPng(
  receipt: GeneratedReceiptPng
): Promise<'android_bridge' | 'capacitor' | 'web_download'> {
  if (
    Capacitor.isNativePlatform() &&
    Capacitor.isPluginAvailable('Filesystem')
  ) {
    try {
      await Filesystem.writeFile({
        path: receipt.fileName,
        data: receipt.base64Raw,
        directory: Directory.Documents,
        recursive: true,
      });
      return 'capacitor';
    } catch {
      // Fallback to share/browser below
    }
  }

  const w = window as unknown as {
    AndroidFileBridge?: {
      savePngFile?: (name: string, base64: string) => boolean;
    };
  };
  if (w.AndroidFileBridge?.savePngFile) {
    const ok = w.AndroidFileBridge.savePngFile(
      receipt.fileName,
      receipt.base64Raw
    );
    if (ok) return 'android_bridge';
  }

  triggerBrowserPngDownload(receipt);
  return 'web_download';
}

export async function shareReceiptPng(options: {
  receipt: GeneratedReceiptPng;
  title: string;
  summaryText: string;
  target?: 'chooser' | 'whatsapp';
}): Promise<
  'capacitor' | 'android_bridge' | 'web_share' | 'downloaded' | 'cancelled'
> {
  const { receipt, title, summaryText, target = 'chooser' } = options;

  // 1. Standard Capacitor runtime (Filesystem + Share)
  if (
    Capacitor.isNativePlatform() &&
    Capacitor.isPluginAvailable('Filesystem') &&
    Capacitor.isPluginAvailable('Share')
  ) {
    const written = await Filesystem.writeFile({
      path: receipt.fileName,
      data: receipt.base64Raw,
      directory: Directory.Cache,
      recursive: true,
    });
    await Share.share({
      title,
      text: summaryText,
      files: [written.uri],
      dialogTitle:
        target === 'whatsapp'
          ? 'Enviar Comprobante por WhatsApp'
          : 'Compartir Comprobante PNG',
    });
    return 'capacitor';
  }

  // 2. Android WebView APK bridge (FileProvider + Intent.ACTION_SEND image/png)
  const w = window as unknown as {
    AndroidFileBridge?: {
      sharePngFile?: (
        filename: string,
        base64Data: string,
        captionText: string,
        targetMode: string
      ) => boolean;
    };
  };
  if (w.AndroidFileBridge?.sharePngFile) {
    const sent = w.AndroidFileBridge.sharePngFile(
      receipt.fileName,
      receipt.base64Raw,
      summaryText,
      target === 'whatsapp' ? 'whatsapp' : ''
    );
    if (sent) return 'android_bridge';
  }

  // 3. Web Share API with PNG File
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const file = new File([receipt.blob], receipt.fileName, {
      type: 'image/png',
    });
    const canShareFiles =
      typeof navigator.canShare === 'function'
        ? navigator.canShare({ files: [file] })
        : false;
    if (canShareFiles) {
      try {
        await navigator.share({
          files: [file],
          title,
          text: summaryText,
        });
        return 'web_share';
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return 'cancelled';
        }
        // Other share error -> fall back to downloading PNG
      }
    }
  }

  // 4. Web fallback: automatic PNG download
  triggerBrowserPngDownload(receipt);
  return 'downloaded';
}

function formatMoneyCop(value: string): string {
  return value.startsWith('$') ? value : `$${value}`;
}

export async function generateReceiptPngBlob(
  payload: ReceiptPngPayload
): Promise<Blob> {
  const width = LOGICAL_WIDTH;
  const visiblePayments = payload.payments.slice(0, 10);
  const historyRowsHeight = Math.max(120, visiblePayments.length * 64 + 20);
  const height = 1320 + historyRowsHeight;
  const scale = EXPORT_SCALE;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el canvas para el comprobante.');
  }
  ctx.scale(scale, scale);

  ctx.fillStyle = '#eef2f6';
  ctx.fillRect(0, 0, width, height);

  const padX = 48;
  const cardW = width - padX * 2;
  fillRoundedRect(ctx, padX, 44, cardW, height - 88, 32, '#ffffff');

  drawRoundedRectPath(ctx, padX, 44, cardW, 240, 32);
  ctx.fillStyle = '#8f141b';
  ctx.fill();
  ctx.fillRect(padX, 210, cardW, 74);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 44px system-ui, -apple-system, sans-serif';
  ctx.fillText(payload.businessName, width / 2, 118);
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = '500 25px system-ui, -apple-system, sans-serif';
  ctx.fillText(`NIT ${payload.nit} · Tel ${payload.phone}`, width / 2, 166);
  ctx.fillText(payload.address, width / 2, 204);

  const drawPill = (
    x: number,
    y: number,
    w: number,
    h: number,
    bg: string,
    fg: string,
    text: string
  ) => {
    fillRoundedRect(ctx, x, y, w, h, h / 2, bg);
    ctx.fillStyle = fg;
    ctx.font = '700 25px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, x + w / 2, y + h / 2 + 9);
  };

  drawPill(92, 256, 310, 56, '#166534', '#ffffff', `TARJETA ${payload.cardCode}`);
  drawPill(424, 256, 564, 56, '#f1f5f9', '#1e293b', payload.receiptCode);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#334155';
  ctx.font = '600 27px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Cobrador: ${payload.collectorName}`, 96, 372);
  ctx.textAlign = 'right';
  ctx.fillText(`Fecha: ${payload.date}`, width - 96, 372);

  fillRoundedRect(ctx, 92, 412, cardW - 88, 195, 22, '#f8fafc');
  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748b';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('CLIENTE', 128, 458);
  ctx.fillStyle = '#0f172a';
  ctx.font = '800 38px system-ui, -apple-system, sans-serif';
  ctx.fillText(payload.clientName.toUpperCase(), 128, 506);
  ctx.fillStyle = '#475569';
  ctx.font = '500 26px system-ui, -apple-system, sans-serif';
  ctx.fillText(`DNI: ${payload.clientId} · Tel: ${payload.clientPhone}`, 128, 548);
  ctx.fillText(`Ruta ${payload.routeLabel}`, 128, 584);

  fillRoundedRect(ctx, 92, 636, cardW - 88, 220, 22, '#f8fafc');
  ctx.fillStyle = '#64748b';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('ESTADO DEL CRÉDITO', 128, 682);

  const badgeBg =
    payload.statusLabel === 'Al día'
      ? '#dcfce7'
      : payload.statusLabel === 'Paz y salvo'
        ? '#dbeafe'
        : '#fee2e2';
  const badgeFg =
    payload.statusLabel === 'Al día'
      ? '#166534'
      : payload.statusLabel === 'Paz y salvo'
        ? '#1d4ed8'
        : '#991b1b';
  drawPill(width - 285, 650, 192, 46, badgeBg, badgeFg, payload.statusLabel);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#1e293b';
  ctx.font = '600 28px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Modalidad: ${payload.modality}`, 128, 738);
  ctx.textAlign = 'right';
  ctx.fillText(`Cuota: ${formatMoneyCop(payload.installmentAmount)}`, width - 96, 738);

  const pct =
    payload.totalInstallments > 0
      ? Math.min(100, Math.round((payload.paidInstallments / payload.totalInstallments) * 100))
      : 0;
  ctx.textAlign = 'left';
  ctx.fillText('Progreso cuotas', 128, 788);
  ctx.textAlign = 'right';
  ctx.fillText(`${payload.paidInstallments}/${payload.totalInstallments} (${pct}%)`, width - 96, 788);

  const barX = 128;
  const barY = 810;
  const barW = width - 256;
  fillRoundedRect(ctx, barX, barY, barW, 20, 10, '#e2e8f0');
  if (pct > 0) {
    fillRoundedRect(ctx, barX, barY, Math.max(20, (barW * pct) / 100), 20, 10, '#16a34a');
  }

  const boxGap = 20;
  const boxW = (cardW - 88 - boxGap * 2) / 3;
  const boxY = 888;
  const boxes = [
    { label: 'Total Crédito', value: formatMoneyCop(payload.totalCredit), bg: '#f8fafc', fg: '#0f172a' },
    { label: 'Total Abonado', value: formatMoneyCop(payload.totalPaid), bg: '#f0fdf4', fg: '#15803d' },
    { label: 'Saldo Actual', value: formatMoneyCop(payload.currentBalance), bg: '#fef2f2', fg: '#b91c1c' },
  ];
  boxes.forEach((b, idx) => {
    const bx = 92 + idx * (boxW + boxGap);
    fillRoundedRect(ctx, bx, boxY, boxW, 152, 20, b.bg);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#475569';
    ctx.font = '600 24px system-ui, -apple-system, sans-serif';
    ctx.fillText(b.label, bx + boxW / 2, boxY + 52);
    ctx.fillStyle = b.fg;
    ctx.font = '800 36px system-ui, -apple-system, sans-serif';
    ctx.fillText(b.value, bx + boxW / 2, boxY + 112);
  });

  const histY = 1076;
  fillRoundedRect(ctx, 92, histY, cardW - 88, historyRowsHeight + 90, 22, '#ffffff', '#cbd5e1', 2);
  fillRoundedRect(ctx, 92, histY, cardW - 88, 62, 22, '#0f172a');
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(`HISTORIAL DE ABONOS (${payload.payments.length})`, 122, histY + 40);
  ctx.textAlign = 'right';
  ctx.fillText(`INICIO: ${payload.startDate}`, width - 122, histY + 40);

  if (visiblePayments.length === 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#64748b';
    ctx.font = '500 26px system-ui, -apple-system, sans-serif';
    ctx.fillText('Sin abonos registrados todavía para este crédito.', width / 2, histY + 145);
  } else {
    visiblePayments.forEach((row, i) => {
      const ry = histY + 106 + i * 64;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#0f172a';
      ctx.font = '600 24px system-ui, -apple-system, sans-serif';
      ctx.fillText(`${row.fecha} · ${row.detalle}`, 122, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#15803d';
      ctx.font = '700 24px system-ui, -apple-system, sans-serif';
      ctx.fillText(formatMoneyCop(row.saldo), width - 122, ry);
    });
  }

  const totalRowY = histY + historyRowsHeight + 34;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0f172a';
  ctx.font = '800 25px system-ui, -apple-system, sans-serif';
  ctx.fillText('TOTALES', 122, totalRowY);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#15803d';
  ctx.fillText(formatMoneyCop(payload.totalPaid), width / 2, totalRowY);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#b91c1c';
  ctx.fillText(formatMoneyCop(payload.currentBalance), width - 122, totalRowY);

  const footerY = histY + historyRowsHeight + 150;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#334155';
  ctx.font = 'italic 600 28px system-ui, -apple-system, sans-serif';
  ctx.fillText('Gracias por su pago puntual.', width / 2, footerY);
  ctx.fillStyle = '#64748b';
  ctx.font = '500 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(payload.footerNote || STUDIO_AUTHORSHIP_SIGNATURE, width / 2, footerY + 46);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('No se pudo generar el archivo PNG.'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });
}
