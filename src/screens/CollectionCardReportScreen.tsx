import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Copy,
  Download,
  Loader2,
  MessageCircle,
  Printer,
  Share2,
  UserCheck,
} from 'lucide-react';
import { usePortfolio } from '../store/PortfolioContext';
import {
  copyToClipboard,
  formatMoney,
  loanTotalBalance,
  roundCop,
  todayString,
} from '../utils/formatters';
import {
  buildShortReceiptSummaryText,
  downloadReceiptPng,
  renderCollectionReceiptPng,
  shareReceiptPng,
} from '../utils/receiptPng';
import { STUDIO_AUTHORSHIP_SIGNATURE } from '../services/workerApi';

interface Props {
  clientId: number;
  loanId: number;
  onBack: () => void;
}

export const CollectionCardReportScreen: React.FC<Props> = ({
  clientId,
  loanId,
  onBack,
}) => {
  const { db, session, settings, activeSeason, allClientsWithLoans, showToast } =
    usePortfolio();
  const [exportingAction, setExportingAction] = useState<
    'share' | 'whatsapp' | 'download' | null
  >(null);

  const item = useMemo(
    () => allClientsWithLoans.find((c) => c.client.id === clientId),
    [allClientsWithLoans, clientId]
  );
  const loan = item?.loans.find((l) => l.id === loanId) || item?.loans[0];
  const payments = useMemo(
    () =>
      db.payments
        .filter((p) => p.loanId === (loan?.id ?? -1) && !p.isTemporary)
        .slice()
        .sort((a, b) => a.date.localeCompare(b.date)),
    [db.payments, loan]
  );

  if (!item || !loan) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-neutral-100 p-6 text-center">
        <p className="text-sm font-bold text-neutral-700">
          Tarjeta de cobro no disponible.
        </p>
        <button
          onClick={onBack}
          className="mt-3 rounded-xl bg-[#C62828] px-4 py-2 text-xs font-bold text-white"
        >
          Volver
        </button>
      </div>
    );
  }

  const totalPaid = roundCop(payments.reduce((s, p) => s + p.amount, 0));
  const currentBalance = roundCop(loanTotalBalance(loan));
  const totalLoanWithInterest = roundCop(totalPaid + currentBalance);
  const progressPct =
    loan.totalInstallments > 0
      ? Math.min(
          100,
          Math.round((loan.paidInstallments / loan.totalInstallments) * 100)
        )
      : 0;
  const issuedDate = todayString();
  const collectorName = session.loggedInUser || 'Cobrador';
  const receiptCode = `COMP-${loan.code}-${issuedDate.replace(/-/g, '')}`;

  const pngInput = {
    settings,
    client: item.client,
    loan,
    payments,
    collectorName,
    receiptCode,
    issuedDate,
    seasonId: activeSeason.id,
  };
  const shortSummaryText = buildShortReceiptSummaryText(pngInput);

  const handleSharePng = async (target: 'chooser' | 'whatsapp') => {
    if (exportingAction) return;
    setExportingAction(target === 'whatsapp' ? 'whatsapp' : 'share');
    try {
      const receipt = await renderCollectionReceiptPng(pngInput);
      const outcome = await shareReceiptPng({
        receipt,
        title: `Comprobante ${loan.code} · ${item.client.name}`,
        summaryText: shortSummaryText,
        target,
      });
      if (outcome === 'downloaded') {
        showToast('Comprobante PNG descargado (navegador sin compartición directa)');
      } else if (outcome !== 'cancelled') {
        showToast(
          target === 'whatsapp'
            ? 'Comprobante PNG listo para enviar'
            : 'Comprobante PNG compartido'
        );
      }
    } catch {
      showToast('No se pudo generar o compartir el comprobante PNG');
    } finally {
      setExportingAction(null);
    }
  };

  const handleDownloadPng = async () => {
    if (exportingAction) return;
    setExportingAction('download');
    try {
      const receipt = await renderCollectionReceiptPng(pngInput);
      await downloadReceiptPng(receipt);
      showToast('Comprobante PNG guardado');
    } catch {
      showToast('No se pudo guardar el comprobante PNG');
    } finally {
      setExportingAction(null);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-neutral-100">
      <header
        className={`no-print sticky top-0 z-20 flex items-center justify-between ${activeSeason.theme.headerBgClass} ${activeSeason.theme.headerAccentBorderClass} px-3 py-3 text-white shadow`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <button
            onClick={onBack}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15"
            aria-label="Volver"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-base font-extrabold">
              Tarjeta de Cobro · {loan.code}
            </h1>
            <p
              className={`truncate text-[11px] ${activeSeason.theme.headerSubtextClass}`}
            >
              Comprobante PNG 1080px · {settings.receiptStyle}
            </p>
          </div>
        </div>
        <button
          onClick={() => window.print()}
          className="flex h-9 items-center gap-1 rounded-xl bg-white/15 px-2.5 text-xs font-extrabold text-white hover:bg-white/25"
          aria-label="Imprimir comprobante"
        >
          <Printer className="h-4 w-4" />
          <span>Imprimir</span>
        </button>
      </header>

      <div className="flex flex-1 flex-col justify-between gap-4 p-3.5 pb-6">
        {/* Balanced Receipt / Collection Card */}
        <div className="flex flex-1 flex-col justify-between overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
          <div>
            {/* Top Commercial Header */}
            <div
              className={`border-b border-dashed border-neutral-300 ${activeSeason.theme.receiptHeaderBgClass} px-4 py-3.5 text-center`}
            >
              <div className="text-base font-black tracking-tight text-neutral-900">
                {settings.companyName}
              </div>
              <div className="mt-0.5 text-[11px] font-medium text-neutral-600">
                NIT {settings.companyNit} · Tel {settings.companyPhone}
                {settings.companyAddress ? ` · ${settings.companyAddress}` : ''}
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${activeSeason.theme.receiptPillClass}`}
                >
                  TARJETA {loan.code}
                </span>
                <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-bold text-neutral-700">
                  {receiptCode}
                </span>
              </div>
            </div>

            {/* Collector & Date Strip */}
            <div className="grid grid-cols-2 gap-2 border-b border-neutral-100 bg-neutral-50/70 px-4 py-2.5 text-[11px]">
              <div className="flex items-center gap-1.5 text-neutral-700">
                <UserCheck className="h-3.5 w-3.5 shrink-0 text-[#C62828]" />
                <span className="truncate">
                  Cobrador: <strong>{collectorName}</strong>
                </span>
              </div>
              <div className="flex items-center justify-end gap-1.5 text-neutral-700">
                <Calendar className="h-3.5 w-3.5 shrink-0 text-[#1565C0]" />
                <span>
                  Fecha: <strong>{issuedDate}</strong>
                </span>
              </div>
            </div>

            {/* Client & Loan Details Grid */}
            <div className="grid grid-cols-1 gap-2.5 border-b border-neutral-100 px-4 py-3 text-xs sm:grid-cols-2">
              <div className="space-y-1 rounded-xl bg-neutral-50 p-2.5">
                <div className="text-[10px] font-extrabold uppercase tracking-wide text-neutral-400">
                  Cliente
                </div>
                <div className="font-extrabold text-neutral-900">
                  {item.client.name}
                </div>
                <div className="text-[11px] text-neutral-600">
                  {item.client.idType}: {item.client.identification} · Tel:{' '}
                  {item.client.phone}
                </div>
                <div className="text-[11px] text-neutral-500">
                  Ruta {item.client.routeCode} ·{' '}
                  {item.client.address || 'Sin dirección'}
                </div>
              </div>

              <div className="space-y-1.5 rounded-xl bg-neutral-50 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold uppercase tracking-wide text-neutral-400">
                    Estado del Crédito
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                      loan.overdueInstallments > 0
                        ? 'bg-red-100 text-[#C62828]'
                        : 'bg-green-100 text-[#2E7D32]'
                    }`}
                  >
                    {loan.overdueInstallments > 0
                      ? `${loan.overdueInstallments} vencida(s)`
                      : 'Al día'}
                  </span>
                </div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-neutral-600">
                    Modalidad: <strong>{loan.modality}</strong>
                  </span>
                  <span className="text-neutral-600">
                    Cuota: <strong>{formatMoney(loan.installmentAmount)}</strong>
                  </span>
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-[11px] font-bold text-neutral-700">
                    <span>Progreso cuotas</span>
                    <span>
                      {loan.paidInstallments}/{loan.totalInstallments} (
                      {progressPct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-200">
                    <div
                      className="h-full rounded-full bg-[#2E7D32]"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 3 Financial KPI Cards */}
            <div className="grid grid-cols-3 gap-2 px-4 pt-3">
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-2.5 text-center">
                <div className="text-[10px] font-bold text-neutral-500">
                  Total Crédito
                </div>
                <div className="mt-0.5 text-xs font-black text-neutral-900">
                  {formatMoney(totalLoanWithInterest)}
                </div>
              </div>
              <div className="rounded-xl border border-green-200 bg-green-50 p-2.5 text-center">
                <div className="text-[10px] font-bold text-green-800">
                  Total Abonado
                </div>
                <div className="mt-0.5 text-xs font-black text-[#2E7D32]">
                  {formatMoney(totalPaid)}
                </div>
              </div>
              <div className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-center">
                <div className="text-[10px] font-bold text-red-800">
                  Saldo Actual
                </div>
                <div className="mt-0.5 text-xs font-black text-[#C62828]">
                  {formatMoney(currentBalance)}
                </div>
              </div>
            </div>
          </div>

          {/* Ledger Table (stretches comfortably to avoid awkward empty void) */}
          <div className="flex flex-1 flex-col justify-between px-4 py-3.5">
            <div className="overflow-hidden rounded-xl border border-neutral-200">
              <div className="flex items-center justify-between bg-neutral-900 px-3 py-2 text-[11px] font-extrabold text-white">
                <span>HISTORIAL DE ABONOS ({payments.length})</span>
                <span>INICIO: {loan.startDate}</span>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-neutral-100 text-[11px] text-neutral-600">
                  <tr>
                    <th className="px-3 py-2 font-bold">Fecha</th>
                    <th className="px-3 py-2 font-bold">Abono / Medio</th>
                    <th className="px-3 py-2 text-right font-bold">Saldo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {payments.map((p, idx) => (
                    <tr
                      key={p.id}
                      className={idx % 2 === 0 ? 'bg-white' : 'bg-neutral-50/70'}
                    >
                      <td className="px-3 py-2.5 font-medium text-neutral-700">
                        {p.date}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-extrabold text-[#2E7D32]">
                          {formatMoney(p.amount)}
                        </div>
                        <div className="text-[10px] font-semibold text-neutral-500">
                          {p.paymentMethod}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-extrabold text-neutral-900">
                        {formatMoney(p.balanceAfter)}
                      </td>
                    </tr>
                  ))}
                  {payments.length === 0 && (
                    <tr>
                      <td
                        colSpan={3}
                        className="px-3 py-8 text-center text-xs font-medium text-neutral-400"
                      >
                        Sin abonos registrados todavía para este crédito.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot className="border-t-2 border-neutral-200 bg-neutral-50 font-extrabold">
                  <tr>
                    <td className="px-3 py-2.5 text-neutral-800">TOTALES</td>
                    <td className="px-3 py-2.5 text-[#2E7D32]">
                      {formatMoney(totalPaid)}
                    </td>
                    <td className="px-3 py-2.5 text-right text-[#C62828]">
                      {formatMoney(currentBalance)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Receipt Footer */}
            <div className="mt-4 border-t border-dashed border-neutral-300 pt-3 text-center">
              <p className="text-xs font-semibold italic text-neutral-600">
                {settings.receiptNote}
              </p>
              <p className="mt-1 text-[10px] font-medium text-neutral-400">
                {STUDIO_AUTHORSHIP_SIGNATURE}
              </p>
            </div>
          </div>
        </div>

        {/* Bottom Action Dock */}
        <div className="no-print space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={exportingAction !== null}
              onClick={() => handleSharePng('whatsapp')}
              className="flex h-12 items-center justify-center gap-1.5 rounded-xl bg-[#2E7D32] px-3 text-xs font-extrabold text-white shadow-sm disabled:opacity-60"
            >
              {exportingAction === 'whatsapp' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <MessageCircle className="h-4 w-4" />
              )}
              <span>
                {exportingAction === 'whatsapp'
                  ? 'Generando PNG...'
                  : 'WhatsApp (PNG)'}
              </span>
            </button>
            <button
              type="button"
              disabled={exportingAction !== null}
              onClick={() => handleSharePng('chooser')}
              className="flex h-12 items-center justify-center gap-1.5 rounded-xl bg-[#1565C0] px-3 text-xs font-extrabold text-white shadow-sm disabled:opacity-60"
            >
              {exportingAction === 'share' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Share2 className="h-4 w-4" />
              )}
              <span>
                {exportingAction === 'share'
                  ? 'Generando PNG...'
                  : 'Compartir PNG'}
              </span>
            </button>
            <button
              type="button"
              disabled={exportingAction !== null}
              onClick={handleDownloadPng}
              className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-neutral-900 px-3 text-xs font-extrabold text-white shadow-sm disabled:opacity-60"
            >
              {exportingAction === 'download' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>
                {exportingAction === 'download'
                  ? 'Guardando PNG...'
                  : 'Descargar PNG'}
              </span>
            </button>
            <button
              type="button"
              disabled={exportingAction !== null}
              onClick={async () => {
                await copyToClipboard(shortSummaryText);
                showToast('Resumen corto copiado');
              }}
              className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-3 text-xs font-extrabold text-neutral-800 shadow-sm disabled:opacity-60"
            >
              <Copy className="h-4 w-4" />
              <span>Copiar texto</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
