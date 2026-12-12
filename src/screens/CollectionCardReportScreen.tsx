import React, { useMemo } from 'react';
import {
  ArrowLeft,
  Copy,
  Download,
  MessageCircle,
  Printer,
  Share2,
} from 'lucide-react';
import { usePortfolio } from '../store/PortfolioContext';
import {
  buildWhatsAppUrl,
  copyToClipboard,
  downloadTextFile,
  formatMoney,
  loanTotalBalance,
  shareOrCopyText,
} from '../utils/formatters';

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
  const { db, settings, allClientsWithLoans, showToast } = usePortfolio();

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
      <div className="p-6 text-center">
        <p className="text-sm font-bold text-neutral-600">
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

  const totalPaid = payments.reduce((s, p) => s + p.amount, 0);
  const currentBalance = loanTotalBalance(loan);

  const reportText = [
    `${settings.companyName} (${settings.companyNit})`,
    `TARJETA DE COBRO (COP) - ${loan.code}`,
    `Cliente: ${item.client.name}`,
    `Tel: ${item.client.phone} · Ruta: ${item.client.routeCode}`,
    `Modalidad: ${loan.modality} · Cuota: ${formatMoney(loan.installmentAmount)} (${loan.paidInstallments}/${loan.totalInstallments})`,
    `Saldo Actual: ${formatMoney(currentBalance)}`,
    '---',
    'FECHA | ABONO | SALDO',
    ...(payments.length > 0
      ? payments.map(
          (p) =>
            `${p.date} | ${formatMoney(p.amount)} (${p.paymentMethod}) | ${formatMoney(p.balanceAfter)}`
        )
      : ['Sin abonos registrados todavía']),
    '---',
    `Total Abonado: ${formatMoney(totalPaid)}`,
    settings.receiptNote,
  ].join('\n');

  return (
    <div className="flex min-h-screen flex-col bg-neutral-100 pb-8">
      <header className="no-print sticky top-0 z-20 flex items-center justify-between bg-[#C62828] px-3 py-3 text-white shadow">
        <div className="flex items-center gap-2">
          <button
            onClick={onBack}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="text-base font-extrabold">
            Tarjeta de Cobro · {loan.code}
          </h1>
        </div>
      </header>

      <div className="space-y-3 p-3">
        {/* Receipt Card */}
        <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
          <div className="border-b border-dashed border-neutral-300 pb-3 text-center">
            <div className="text-sm font-black text-neutral-900">
              {settings.companyName}
            </div>
            <div className="text-[11px] text-neutral-500">
              NIT {settings.companyNit} · Tel {settings.companyPhone}
            </div>
            <div className="mt-1 inline-block rounded bg-red-50 px-2.5 py-0.5 text-xs font-extrabold text-[#C62828]">
              TARJETA {loan.code} · {settings.receiptStyle}
            </div>
          </div>

          <div className="mt-3 space-y-1 text-xs">
            <div className="flex justify-between">
              <span className="text-neutral-500">Cliente:</span>
              <strong className="text-neutral-900">{item.client.name}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Modalidad / Cuota:</span>
              <strong>
                {loan.modality} · {formatMoney(loan.installmentAmount)}
              </strong>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Progreso:</span>
              <strong>
                {loan.paidInstallments}/{loan.totalInstallments} cuotas (Venc:{' '}
                {loan.overdueInstallments})
              </strong>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Saldo Actual:</span>
              <strong className="text-sm font-black text-[#C62828]">
                {formatMoney(currentBalance)}
              </strong>
            </div>
          </div>

          {/* Ledger Table */}
          <div className="mt-4 overflow-hidden rounded-xl border border-neutral-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-900 text-white">
                <tr>
                  <th className="px-2.5 py-2">Fecha</th>
                  <th className="px-2.5 py-2">Abonos</th>
                  <th className="px-2.5 py-2 text-right">Saldo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {payments.map((p) => (
                  <tr key={p.id} className="bg-white">
                    <td className="px-2.5 py-2">{p.date}</td>
                    <td className="px-2.5 py-2 font-bold text-[#2E7D32]">
                      {formatMoney(p.amount)}{' '}
                      <span className="text-[10px] font-normal text-neutral-500">
                        ({p.paymentMethod})
                      </span>
                    </td>
                    <td className="px-2.5 py-2 text-right font-bold">
                      {formatMoney(p.balanceAfter)}
                    </td>
                  </tr>
                ))}
                {payments.length === 0 && (
                  <tr>
                    <td
                      colSpan={3}
                      className="px-3 py-4 text-center text-neutral-400"
                    >
                      Sin abonos registrados todavía
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot className="bg-neutral-50 font-extrabold">
                <tr>
                  <td className="px-2.5 py-2">TOTALES</td>
                  <td className="px-2.5 py-2 text-[#2E7D32]">
                    {formatMoney(totalPaid)}
                  </td>
                  <td className="px-2.5 py-2 text-right text-[#C62828]">
                    {formatMoney(currentBalance)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <p className="mt-3 text-center text-[11px] italic text-neutral-500">
            {settings.receiptNote}
          </p>
        </div>

        {/* Share & Copy Actions */}
        <div className="no-print grid grid-cols-2 gap-2">
          <button
            onClick={async () => {
              await copyToClipboard(reportText);
              showToast('Tarjeta de cobro copiada');
            }}
            className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-neutral-300 bg-white text-xs font-extrabold text-neutral-800"
          >
            <Copy className="h-4 w-4" /> Copiar Texto
          </button>
          <a
            href={buildWhatsAppUrl(item.client.phone, reportText)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#2E7D32] text-xs font-extrabold text-white"
          >
            <MessageCircle className="h-4 w-4" /> Enviar WhatsApp
          </a>
          <button
            onClick={async () => {
              const res = await shareOrCopyText(
                `Tarjeta ${loan.code}`,
                reportText
              );
              showToast(
                res === 'shared' ? 'Tarjeta compartida' : 'Texto copiado'
              );
            }}
            className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#1565C0] text-xs font-extrabold text-white"
          >
            <Share2 className="h-4 w-4" /> Compartir
          </button>
          <button
            onClick={() => {
              downloadTextFile(`tarjeta_${loan.code}.txt`, reportText);
              showToast('Recibo descargado');
            }}
            className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-neutral-900 text-xs font-extrabold text-white"
          >
            <Download className="h-4 w-4" /> Descargar
          </button>
        </div>
        <button
          onClick={() => window.print()}
          className="no-print flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-neutral-300 bg-white text-xs font-bold text-neutral-700"
        >
          <Printer className="h-4 w-4" /> Imprimir Tarjeta
        </button>
      </div>
    </div>
  );
};
