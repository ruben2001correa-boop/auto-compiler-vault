import React, { useState } from 'react';
import { ArrowLeft, Calculator, Percent } from 'lucide-react';
import {
  formatMoney,
  parseCopAmount,
  round2,
  roundCop,
} from '../utils/formatters';

interface Props {
  initialTab?: 'SIMULATOR' | 'INTEREST';
  onBack: () => void;
}

export const CalculatorScreen: React.FC<Props> = ({
  initialTab = 'SIMULATOR',
  onBack,
}) => {
  const [tab, setTab] = useState<'SIMULATOR' | 'INTEREST'>(initialTab);

  // Simulator state (COP)
  const [capital, setCapital] = useState('200000');
  const [rate, setRate] = useState('20');
  const [installments, setInstallments] = useState('20');
  const [modality, setModality] = useState('DIARIO');

  // Reverse Interest Finder state (COP)
  const [revCapital, setRevCapital] = useState('200000');
  const [revQuota, setRevQuota] = useState('12000');
  const [revInstallments, setRevInstallments] = useState('20');

  const capNum = parseCopAmount(capital);
  const rateNum = parseFloat(rate.replace(',', '.')) || 0;
  const instNum = Math.max(1, parseInt(installments, 10) || 1);
  const interestAmt = roundCop(capNum * (rateNum / 100));
  const totalPay = roundCop(capNum + interestAmt);
  const quotaPay = roundCop(totalPay / instNum);

  const rCap = parseCopAmount(revCapital);
  const rQuota = parseCopAmount(revQuota);
  const rInst = Math.max(1, parseInt(revInstallments, 10) || 1);
  const rTotal = roundCop(rQuota * rInst);
  const rGain = roundCop(rTotal - rCap);
  const rRate = rCap > 0 ? round2((rGain / rCap) * 100) : 0;

  return (
    <div className="flex min-h-screen flex-col bg-neutral-100">
      <header className="sticky top-0 z-20 flex items-center gap-2 bg-[#C62828] px-3 py-3 text-white shadow">
        <button
          onClick={onBack}
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="text-base font-extrabold">
          Calculadora y Simulador
        </h1>
      </header>

      <div className="p-3">
        <div className="mb-3 grid grid-cols-2 gap-2 rounded-xl bg-white p-1 shadow-sm">
          <button
            onClick={() => setTab('SIMULATOR')}
            className={`flex h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-extrabold ${
              tab === 'SIMULATOR'
                ? 'bg-[#C62828] text-white'
                : 'text-neutral-600'
            }`}
          >
            <Calculator className="h-4 w-4" /> Simulador Cuota
          </button>
          <button
            onClick={() => setTab('INTEREST')}
            className={`flex h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-extrabold ${
              tab === 'INTEREST'
                ? 'bg-[#C62828] text-white'
                : 'text-neutral-600'
            }`}
          >
            <Percent className="h-4 w-4" /> Averiguar Interés
          </button>
        </div>

        {tab === 'SIMULATOR' ? (
          <div className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-neutral-700">
                  Capital (COP $)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={capital}
                  onChange={(e) => setCapital(e.target.value)}
                  placeholder="Ej: 200.000"
                  className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3 text-sm font-bold outline-none focus:border-[#C62828]"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-neutral-700">
                  Interés (%)
                </label>
                <input
                  type="number"
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3 text-sm font-bold outline-none focus:border-[#C62828]"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-neutral-700">
                  Número Cuotas
                </label>
                <input
                  type="number"
                  value={installments}
                  onChange={(e) => setInstallments(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-3 text-sm font-bold outline-none focus:border-[#C62828]"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-neutral-700">
                  Modalidad
                </label>
                <select
                  value={modality}
                  onChange={(e) => setModality(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-neutral-300 bg-white px-2 text-xs font-bold outline-none"
                >
                  <option value="DIARIO">DIARIO</option>
                  <option value="SEMANAL">SEMANAL</option>
                  <option value="QUINCENAL">QUINCENAL</option>
                  <option value="MENSUAL">MENSUAL</option>
                </select>
              </div>
            </div>

            <div className="mt-4 rounded-xl bg-red-50 p-4">
              <div className="flex justify-between text-xs text-neutral-700">
                <span>Interés ({rateNum}%):</span>
                <strong className="text-[#1565C0]">
                  {formatMoney(interestAmt)}
                </strong>
              </div>
              <div className="mt-1.5 flex justify-between text-xs text-neutral-700">
                <span>Total a Pagar ({modality}):</span>
                <strong className="text-neutral-900">
                  {formatMoney(totalPay)}
                </strong>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-red-200 pt-2">
                <span className="text-sm font-extrabold text-[#C62828]">
                  Valor de Cuota:
                </span>
                <span className="text-xl font-black text-[#C62828]">
                  {formatMoney(quotaPay)}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
            <p className="text-xs text-neutral-500">
              Calcula el porcentaje de interés real a partir de capital, cuota y
              plazo.
            </p>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[11px] font-bold text-neutral-700">
                  Capital (COP)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={revCapital}
                  onChange={(e) => setRevCapital(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-2.5 text-sm font-bold outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-neutral-700">
                  Valor Cuota
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={revQuota}
                  onChange={(e) => setRevQuota(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-2.5 text-sm font-bold outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-neutral-700">
                  Cuotas
                </label>
                <input
                  type="number"
                  value={revInstallments}
                  onChange={(e) => setRevInstallments(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-neutral-300 px-2.5 text-sm font-bold outline-none"
                />
              </div>
            </div>

            <div className="rounded-xl bg-blue-50 p-4">
              <div className="flex justify-between text-xs text-neutral-700">
                <span>Total recaudado:</span>
                <strong>{formatMoney(rTotal)}</strong>
              </div>
              <div className="mt-1.5 flex justify-between text-xs text-neutral-700">
                <span>Ganancia neta:</span>
                <strong className="text-[#2E7D32]">{formatMoney(rGain)}</strong>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-blue-200 pt-2">
                <span className="text-sm font-extrabold text-[#1565C0]">
                  Tasa de Interés:
                </span>
                <span className="text-xl font-black text-[#1565C0]">
                  {rRate}%
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
