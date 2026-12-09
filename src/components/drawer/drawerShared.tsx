import { canAfford } from '../../game/constants';
import type { ResourceBag } from '../../game/types';

export const AGE_ROMAN: Record<number, string> = {
  1: 'I',
  2: 'II',
  3: 'III',
  4: 'IV',
};

export function formatCost(cost?: Partial<ResourceBag>): string {
  if (!cost) return 'Solo cofre raro';
  const labels: Record<string, string> = {
    mad: 'Mad',
    mad_adan: 'Árb. Adán',
    cht: 'Cht',
    agu: 'Agu',
    pez: 'Pez',
    veg: 'Veg',
    gui: 'Gui',
    oro: 'Oro',
    car: 'Car',
    hie: 'Hie',
    tit: 'Tit',
    cri: 'Cri',
    tec: 'Tec',
    nuc_frag: 'F.Nuc',
    cel_frag: 'F.Cel',
    alc: 'Alc',
    frag_epico: 'F.Épico',
    frag_legendario: 'F.Leg',
    frag_divino: 'F.Div',
  };
  return Object.entries(cost)
    .filter(([, v]) => (v || 0) > 0)
    .map(([k, v]) => `${v} ${labels[k] || k}`)
    .join(' · ');
}

export function UpgradeRow({
  title,
  desc,
  cost,
  bag,
  forceDisable = false,
  buttonLabel = 'Mejorar',
  onClick,
}: {
  title: string;
  desc: string;
  cost: Partial<ResourceBag>;
  bag: ResourceBag;
  forceDisable?: boolean;
  buttonLabel?: string;
  onClick: () => void;
}) {
  const affordable = !forceDisable && canAfford(bag, cost);
  return (
    <div className="rounded-lg p-2.5 bg-[#0b1f31] border border-[#1c3b56] flex items-center justify-between gap-2">
      <div className="min-w-0">
        <div className="text-xs font-bold text-amber-300">{title}</div>
        <div className="text-[11px] text-slate-300">{desc}</div>
        <div className="text-[10px] font-mono-num text-emerald-300 mt-1">
          {formatCost(cost)}
        </div>
      </div>
      <button
        type="button"
        disabled={!affordable}
        onClick={onClick}
        className="min-h-[40px] px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 text-xs font-bold whitespace-nowrap cursor-pointer shrink-0"
      >
        {buttonLabel}
      </button>
    </div>
  );
}

export function TradeRow({
  title,
  disabled,
  onClick,
}: {
  title: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <div className="rounded-lg px-3 py-2 bg-[#0b1f31] border border-[#1c3b56] flex items-center justify-between gap-2">
      <span className="text-xs font-semibold text-slate-100">{title}</span>
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        className="min-h-[38px] px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer shrink-0"
      >
        Canjear
      </button>
    </div>
  );
}
