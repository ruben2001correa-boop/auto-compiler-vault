import React, { useMemo, useState } from 'react';
import {
  Bell,
  Briefcase,
  Calculator,
  Calendar,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Clock,
  Coins,
  CreditCard,
  FileBarChart,
  FolderKanban,
  Gift,
  HelpCircle,
  Home,
  KeyRound,
  LogOut,
  Plus,
  PlusCircle,
  Settings,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Star,
  Ticket,
  UserCheck,
  Users,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import { usePortfolio } from '../store/PortfolioContext';
import { DrawerFilterMode } from '../types/models';
import { STUDIO_AUTHORSHIP_SIGNATURE } from '../services/workerApi';
import { evaluateClientBehavior } from '../utils/seasonality';

import type { LegalModalTab } from './LegalPrivacyModal';

export type DrawerModalAction =
  | { type: 'filter'; mode: DrawerFilterMode; minDays?: number }
  | {
      type: 'screen';
      screen: 'cartera_general' | 'calculator' | 'client_form' | 'routing_1' | 'routing_2';
      tab?: 'SIMULATOR' | 'INTEREST';
    }
  | { type: 'admin_modal'; kind: string }
  | { type: 'settings_modal'; kind: string }
  | { type: 'inventory_modal'; kind: string }
  | { type: 'help_whatsapp' }
  | { type: 'no_pay_days_prompt' }
  | { type: 'subscription_modal' }
  | { type: 'legal_modal'; tab?: LegalModalTab }
  | { type: 'seasonal_greetings' }
  | { type: 'logout' };

interface Props {
  open: boolean;
  onClose: () => void;
  onAction: (action: DrawerModalAction) => void;
}

export const AppNavigationDrawer: React.FC<Props> = ({
  open,
  onClose,
  onAction,
}) => {
  const {
    db,
    session,
    isOwner,
    hasPermission,
    tempPaymentsCount,
    settings,
    allClientsWithLoans,
    activeSeason,
    isClientGreetedThisSeason,
  } = usePortfolio();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const canCreateClients = isOwner || hasPermission('canCreateClients');
  const canModifyClients = isOwner || hasPermission('canModifyClients');
  const canRegisterPayments = isOwner || hasPermission('canRegisterPayments');
  const canRegisterLoans = isOwner || hasPermission('canRegisterLoans');
  const canViewCash = isOwner || hasPermission('canViewCash');

  const scheduledCount = useMemo(
    () =>
      allClientsWithLoans.filter(
        (c) => !c.client.isHidden && Boolean(c.client.scheduledDate?.trim())
      ).length,
    [allClientsWithLoans]
  );

  const overdueCount = useMemo(
    () =>
      allClientsWithLoans.filter(
        (c) => !c.client.isHidden && c.totalOverdueCount > 0
      ).length,
    [allClientsWithLoans]
  );

  const pendingSeasonalCount = useMemo(() => {
    if (!activeSeason.isSeasonal) return 0;
    const payCounts = new Map<number, number>();
    for (const p of db.payments) {
      if (!p.isTemporary) {
        payCounts.set(p.clientId, (payCounts.get(p.clientId) || 0) + 1);
      }
    }
    return allClientsWithLoans.filter(
      (c) =>
        !c.client.isHidden &&
        !isClientGreetedThisSeason(c.client.id) &&
        evaluateClientBehavior(c, payCounts.get(c.client.id) || 0).isGoodClient
    ).length;
  }, [
    activeSeason.isSeasonal,
    allClientsWithLoans,
    db.payments,
    isClientGreetedThisSeason,
  ]);

  if (!open) return null;

  const toggle = (key: string) =>
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));

  const trigger = (action: DrawerModalAction) => {
    onClose();
    onAction(action);
  };

  return (
    <div className="fixed inset-0 z-50 flex">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
        onClick={onClose}
      />
      <aside className="relative z-10 flex h-full w-80 max-w-[86vw] flex-col bg-white shadow-2xl">
        {/* Header */}
        <div
          className={`${activeSeason.theme.headerBgClass} ${activeSeason.theme.headerAccentBorderClass} px-4 pb-4 pt-5 text-white`}
        >
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
                <span>{settings.appName || 'Ruta Cobro'}</span>
                {activeSeason.isSeasonal && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${activeSeason.theme.headerBadgeClass}`}
                  >
                    {activeSeason.label}
                  </span>
                )}
              </div>
              <div
                className={`mt-0.5 text-xs ${activeSeason.theme.headerSubtextClass}`}
              >
                Ruta: {session.routeCode} · {session.loggedInUser || 'Cobrador'} ·{' '}
                <strong>{isOwner ? 'Titular' : 'Cobrador'}</strong>
              </div>
            </div>
            <button
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
              aria-label="Cerrar menú"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          {canRegisterPayments && tempPaymentsCount > 0 && (
            <button
              onClick={() =>
                trigger({ type: 'admin_modal', kind: 'temp_payments' })
              }
              className="mt-3 flex w-full items-center justify-between rounded-lg bg-amber-500/95 px-3 py-1.5 text-xs font-bold text-black"
            >
              <span>Pagos temporales pendientes</span>
              <span className="rounded-full bg-black px-2 py-0.5 text-[11px] text-white">
                {tempPaymentsCount}
              </span>
            </button>
          )}
        </div>

        {/* Scrollable items */}
        <div className="flex-1 overflow-y-auto px-2 py-2.5 text-sm text-neutral-800">
          <SectionTitle label="Ruta y filtros de cobro" />
          <DrawerItem
            icon={<Home className="h-4 w-4 text-[#C62828]" />}
            label="Principal"
            subtitle="Todos los clientes en ruta"
            onClick={() => trigger({ type: 'filter', mode: 'ALL' })}
          />
          <DrawerItem
            icon={<CalendarClock className="h-4 w-4 text-indigo-600" />}
            label="Agendados"
            subtitle="Visitas y recordatorios por fecha"
            badge={scheduledCount > 0 ? String(scheduledCount) : undefined}
            badgeTone="indigo"
            onClick={() => trigger({ type: 'filter', mode: 'SCHEDULED' })}
          />
          <DrawerItem
            icon={<Calendar className="h-4 w-4 text-blue-600" />}
            label="Visita x Día"
            subtitle="Agendados para hoy y atrasados"
            onClick={() => trigger({ type: 'filter', mode: 'VISIT_BY_DAY' })}
          />
          <DrawerItem
            icon={<Bell className="h-4 w-4 text-red-600" />}
            label="Con Cuotas Atrasadas"
            badge={overdueCount > 0 ? String(overdueCount) : undefined}
            badgeTone="red"
            onClick={() => trigger({ type: 'filter', mode: 'OVERDUE' })}
          />
          <DrawerItem
            icon={<Clock className="h-4 w-4 text-orange-600" />}
            label="Hace x Días No Pagan"
            onClick={() => trigger({ type: 'no_pay_days_prompt' })}
          />
          <DrawerItem
            icon={<UserCheck className="h-4 w-4 text-emerald-600" />}
            label="Están Por Terminar de Pagar"
            onClick={() =>
              trigger({ type: 'filter', mode: 'ABOUT_TO_FINISH' })
            }
          />
          <DrawerItem
            icon={<Star className="h-4 w-4 text-amber-500" />}
            label="TM Favoritos"
            onClick={() => trigger({ type: 'filter', mode: 'FAVORITES' })}
          />
          <DrawerItem
            icon={<Users className="h-4 w-4 text-blue-600" />}
            label="Visita General"
            subtitle="Restablecer vista completa"
            onClick={() => trigger({ type: 'filter', mode: 'ALL' })}
          />

          <div className="my-2 border-t border-neutral-200" />
          <SectionTitle label="Operación diaria" />

          {canCreateClients && (
            <DrawerItem
              icon={<PlusCircle className="h-4 w-4 text-[#C62828]" />}
              label="+ Crear un Cliente"
              bold
              onClick={() =>
                trigger({ type: 'screen', screen: 'client_form' })
              }
            />
          )}
          {canRegisterPayments && (
            <DrawerItem
              icon={<Coins className="h-4 w-4 text-green-700" />}
              label="Abono Cliente"
              subtitle="Registrar pago rápido"
              onClick={() =>
                trigger({ type: 'admin_modal', kind: 'quick_payment_picker' })
              }
            />
          )}
          <DrawerItem
            icon={
              activeSeason.id === 'NAVIDAD' ? (
                <Gift className="h-4 w-4 text-emerald-700" />
              ) : (
                <Sparkles className="h-4 w-4 text-amber-600" />
              )
            }
            label={
              activeSeason.isSeasonal
                ? `Saludos · ${activeSeason.label}`
                : 'Mensajes Buenos Clientes'
            }
            subtitle={
              activeSeason.isSeasonal
                ? 'Revisar y enviar sin repetir'
                : 'Agradecimientos y recordatorios'
            }
            badge={
              activeSeason.isSeasonal && pendingSeasonalCount > 0
                ? String(pendingSeasonalCount)
                : undefined
            }
            badgeTone="indigo"
            onClick={() => trigger({ type: 'seasonal_greetings' })}
          />
          <DrawerItem
            icon={<Briefcase className="h-4 w-4 text-[#C62828]" />}
            label="Cartera General"
            subtitle="Listado total y estados de cuenta"
            bold
            onClick={() =>
              trigger({ type: 'screen', screen: 'cartera_general' })
            }
          />
          <DrawerItem
            icon={<FileBarChart className="h-4 w-4 text-emerald-700" />}
            label="Resumen"
            onClick={() => trigger({ type: 'admin_modal', kind: 'resumen' })}
          />
          {canViewCash && (
            <DrawerItem
              icon={<Wallet className="h-4 w-4 text-emerald-700" />}
              label="Caja"
              subtitle="Flujo de efectivo y base"
              onClick={() => trigger({ type: 'admin_modal', kind: 'caja' })}
            />
          )}
          <DrawerItem
            icon={<CreditCard className="h-4 w-4 text-blue-700" />}
            label="Préstamos"
            onClick={() =>
              trigger({ type: 'admin_modal', kind: 'loans_overview' })
            }
          />
          <DrawerItem
            icon={<Calculator className="h-4 w-4 text-blue-700" />}
            label="Calculadora"
            onClick={() =>
              trigger({
                type: 'screen',
                screen: 'calculator',
                tab: 'SIMULATOR',
              })
            }
          />
          <DrawerItem
            icon={<FolderKanban className="h-4 w-4 text-purple-700" />}
            label="Grupos"
            onClick={() => trigger({ type: 'admin_modal', kind: 'groups' })}
          />
          {isOwner && (
            <DrawerItem
              icon={<Users className="h-4 w-4 text-slate-700" />}
              label="Mis Usuarios"
              subtitle="Cobradores contratados y permisos"
              onClick={() => trigger({ type: 'admin_modal', kind: 'users' })}
            />
          )}
          <DrawerItem
            icon={<WifiOff className="h-4 w-4 text-orange-600" />}
            label={`Baja Señal Internet${tempPaymentsCount > 0 ? ` (${tempPaymentsCount})` : ''}`}
            subtitle="Modo offline y pagos en espera"
            onClick={() =>
              trigger({ type: 'settings_modal', kind: 'low_signal' })
            }
          />
          <DrawerItem
            icon={<KeyRound className="h-4 w-4 text-amber-600" />}
            label="Llavero"
            subtitle="Código de ruta y PIN"
            onClick={() =>
              trigger({ type: 'settings_modal', kind: 'llavero' })
            }
          />

          <div className="my-2 border-t border-neutral-200" />
          <SectionTitle label="Módulos y reportes" />

          {/* + Reportes Varios */}
          <CollapsibleGroup
            title="Reportes Varios"
            isOpen={!!expanded.reportes_varios}
            onToggle={() => toggle('reportes_varios')}
          >
            {isOwner && (
              <SubItem
                label="Centro Descargas"
                onClick={() =>
                  trigger({ type: 'admin_modal', kind: 'downloads' })
                }
              />
            )}
            {canModifyClients && (
              <SubItem
                label="Recuperar Cliente"
                onClick={() => trigger({ type: 'admin_modal', kind: 'recover' })}
              />
            )}
            <SubItem
              label="Agendados"
              onClick={() => trigger({ type: 'filter', mode: 'SCHEDULED' })}
            />
            {canViewCash && (
              <>
                <SubItem
                  label="Ganancias"
                  onClick={() => trigger({ type: 'admin_modal', kind: 'profits' })}
                />
                <SubItem
                  label="Bases"
                  onClick={() => trigger({ type: 'admin_modal', kind: 'bases' })}
                />
                <SubItem
                  label="Mis Gastos"
                  onClick={() => trigger({ type: 'admin_modal', kind: 'expenses' })}
                />
              </>
            )}
            {isOwner && (
              <SubItem
                label="Mis Usuarios"
                onClick={() => trigger({ type: 'admin_modal', kind: 'users' })}
              />
            )}
            <SubItem
              label="Notas"
              onClick={() =>
                trigger({ type: 'admin_modal', kind: 'all_notes' })
              }
            />
            {canModifyClients && (
              <>
                <SubItem
                  label="Enrutar/Ordenar #1"
                  onClick={() =>
                    trigger({ type: 'screen', screen: 'routing_1' })
                  }
                />
                <SubItem
                  label="Enrutar/Ordenar #2"
                  onClick={() =>
                    trigger({ type: 'screen', screen: 'routing_2' })
                  }
                />
              </>
            )}
            {canModifyClients && (
              <SubItem
                label="Clientes Ocultos"
                onClick={() =>
                  trigger({ type: 'admin_modal', kind: 'hidden_clients' })
                }
              />
            )}
            <SubItem
              label="Clientes Nuevos"
              onClick={() => trigger({ type: 'filter', mode: 'NEW_CLIENTS' })}
            />
            <SubItem
              label="Clientes Renovados"
              onClick={() =>
                trigger({ type: 'filter', mode: 'RENEWED_CLIENTS' })
              }
            />
          </CollapsibleGroup>

          {/* + Registros */}
          <CollapsibleGroup
            title="Registros"
            isOpen={!!expanded.registros}
            onToggle={() => toggle('registros')}
          >
            {isOwner && (
              <SubItem
                label="Agregar Usuario"
                onClick={() => trigger({ type: 'admin_modal', kind: 'add_user' })}
              />
            )}
            {canViewCash && (
              <>
                <SubItem
                  label="Nueva Base"
                  onClick={() => trigger({ type: 'admin_modal', kind: 'bases' })}
                />
                <SubItem
                  label="Registrar Gastos"
                  onClick={() => trigger({ type: 'admin_modal', kind: 'expenses' })}
                />
              </>
            )}
            <SubItem
              label="Grupos"
              onClick={() => trigger({ type: 'admin_modal', kind: 'groups' })}
            />
          </CollapsibleGroup>

          {/* + Reportes Pagos */}
          <CollapsibleGroup
            title="Reportes Pagos"
            isOpen={!!expanded.reportes_pagos}
            onToggle={() => toggle('reportes_pagos')}
          >
            {canRegisterPayments && (
              <SubItem
                label="Abono Cliente"
                onClick={() =>
                  trigger({ type: 'admin_modal', kind: 'quick_payment_picker' })
                }
              />
            )}
            <SubItem
              label="Cancelaciones x Día"
              onClick={() =>
                trigger({ type: 'admin_modal', kind: 'cancellations_by_day' })
              }
            />
            <SubItem
              label="Medio De Pago"
              onClick={() =>
                trigger({ type: 'admin_modal', kind: 'payment_methods_report' })
              }
            />
            <SubItem
              label="Abono por Día"
              onClick={() =>
                trigger({ type: 'admin_modal', kind: 'daily_query' })
              }
            />
            <SubItem
              label="Pagos"
              onClick={() =>
                trigger({ type: 'admin_modal', kind: 'payment_reports' })
              }
            />
            <SubItem
              label="Recaudo Cobrador"
              onClick={() =>
                trigger({ type: 'admin_modal', kind: 'collector_recaudo' })
              }
            />
            {canRegisterPayments && (
              <SubItem
                label="Registrados Temporariamente"
                onClick={() =>
                  trigger({ type: 'admin_modal', kind: 'temp_payments' })
                }
              />
            )}
            <SubItem
              label="Cobros Adicionales"
              onClick={() =>
                trigger({ type: 'admin_modal', kind: 'additional_charges' })
              }
            />
          </CollapsibleGroup>

          {/* + Reportes Cartera */}
          <CollapsibleGroup
            title="Reportes Cartera"
            isOpen={!!expanded.reportes_cartera}
            onToggle={() => toggle('reportes_cartera')}
          >
            <SubItem
              label="Cartera General"
              onClick={() =>
                trigger({ type: 'screen', screen: 'cartera_general' })
              }
            />
            <SubItem
              label="Préstamos"
              onClick={() =>
                trigger({ type: 'admin_modal', kind: 'loans_overview' })
              }
            />
            <SubItem
              label="Préstamos Vencidos"
              onClick={() => trigger({ type: 'filter', mode: 'OVERDUE' })}
            />
            <SubItem
              label="Cuotas Para Terminar"
              onClick={() =>
                trigger({ type: 'filter', mode: 'ABOUT_TO_FINISH' })
              }
            />
            <SubItem
              label="Hace x Días No Pagan"
              onClick={() => trigger({ type: 'no_pay_days_prompt' })}
            />
          </CollapsibleGroup>

          {/* + Configuración */}
          <CollapsibleGroup
            title="Configuración"
            isOpen={!!expanded.configuracion}
            onToggle={() => toggle('configuracion')}
          >
            {isOwner && (
              <SubItem
                label="Copia de Seguridad"
                onClick={() =>
                  trigger({ type: 'settings_modal', kind: 'backup' })
                }
              />
            )}
            {isOwner && (
              <SubItem
                label="Feriados / Festivos Colombia 2026"
                onClick={() =>
                  trigger({ type: 'settings_modal', kind: 'holidays' })
                }
              />
            )}
            <SubItem
              label="Perfil"
              onClick={() =>
                trigger({ type: 'settings_modal', kind: 'profile' })
              }
            />
            <SubItem
              label="Averiguar Interés"
              onClick={() =>
                trigger({
                  type: 'screen',
                  screen: 'calculator',
                  tab: 'INTEREST',
                })
              }
            />
            <SubItem
              label="Llavero"
              onClick={() =>
                trigger({ type: 'settings_modal', kind: 'llavero' })
              }
            />
            {isOwner && (
              <SubItem
                label="Empresa"
                onClick={() =>
                  trigger({ type: 'settings_modal', kind: 'company' })
                }
              />
            )}
            <SubItem
              label="Configuración del Sistema"
              onClick={() =>
                trigger({ type: 'settings_modal', kind: 'system' })
              }
            />
            <SubItem
              label="Ajuste Principal"
              onClick={() =>
                trigger({ type: 'settings_modal', kind: 'main_adjust' })
              }
            />
            <SubItem
              label="Plantilla Mensajes"
              onClick={() =>
                trigger({ type: 'settings_modal', kind: 'msg_templates' })
              }
            />
            <SubItem
              label="Plantilla Recibos"
              onClick={() =>
                trigger({ type: 'settings_modal', kind: 'receipt_templates' })
              }
            />
            {isOwner && (
              <SubItem
                label="Crear Cuenta A Un Amig@"
                onClick={() =>
                  trigger({ type: 'settings_modal', kind: 'friend_account' })
                }
              />
            )}
            <SubItem
              label="Términos y Condiciones"
              onClick={() => trigger({ type: 'legal_modal', tab: 'terms' })}
            />
            <SubItem
              label="Política de Privacidad"
              onClick={() => trigger({ type: 'legal_modal', tab: 'privacy' })}
            />
            <SubItem
              label="Borrar datos / Baja respaldo"
              onClick={() =>
                trigger({ type: 'legal_modal', tab: 'data_removal' })
              }
            />
          </CollapsibleGroup>

          {/* + Venta Artículos */}
          <CollapsibleGroup
            title="Venta Artículos"
            isOpen={!!expanded.venta_articulos}
            onToggle={() => toggle('venta_articulos')}
          >
            {canCreateClients && (
              <SubItem
                label="Crear un Cliente"
                onClick={() =>
                  trigger({ type: 'screen', screen: 'client_form' })
                }
              />
            )}
            {(isOwner || canRegisterLoans) && (
              <>
                <SubItem
                  label="Registrar Producto"
                  onClick={() =>
                    trigger({ type: 'inventory_modal', kind: 'new_product' })
                  }
                />
                <SubItem
                  label="Registrar Venta"
                  onClick={() =>
                    trigger({ type: 'inventory_modal', kind: 'sell_to_client' })
                  }
                />
                <SubItem
                  label="Agregar Existencias"
                  onClick={() =>
                    trigger({ type: 'inventory_modal', kind: 'stock' })
                  }
                />
                <SubItem
                  label="Marca"
                  onClick={() =>
                    trigger({ type: 'inventory_modal', kind: 'catalog_marca' })
                  }
                />
                <SubItem
                  label="Compra"
                  onClick={() =>
                    trigger({ type: 'inventory_modal', kind: 'purchases' })
                  }
                />
                <SubItem
                  label="Proveedor"
                  onClick={() =>
                    trigger({ type: 'inventory_modal', kind: 'catalog_proveedor' })
                  }
                />
                <SubItem
                  label="Categoría"
                  onClick={() =>
                    trigger({ type: 'inventory_modal', kind: 'catalog_categoria' })
                  }
                />
              </>
            )}
            <SubItem
              label="Productos"
              onClick={() =>
                trigger({ type: 'inventory_modal', kind: 'products' })
              }
            />
            <SubItem
              label="Productos Vendidos"
              onClick={() =>
                trigger({ type: 'inventory_modal', kind: 'sold_products' })
              }
            />
            <SubItem
              label="Ventas"
              onClick={() =>
                trigger({ type: 'inventory_modal', kind: 'sales_report' })
              }
            />
          </CollapsibleGroup>

          <div className="my-2 border-t border-neutral-200" />
          <SectionTitle label="Cuenta y soporte" />

          <DrawerItem
            icon={<SlidersHorizontal className="h-4 w-4 text-neutral-700" />}
            label="Configuración Rápida"
            subtitle="App, impresora y GPS"
            onClick={() =>
              trigger({ type: 'settings_modal', kind: 'system' })
            }
          />
          <DrawerItem
            icon={<ShoppingBag className="h-4 w-4 text-blue-700" />}
            label="Catálogo Venta Artículos"
            subtitle="Productos y existencias"
            onClick={() =>
              trigger({ type: 'inventory_modal', kind: 'products' })
            }
          />
          <DrawerItem
            icon={<Ticket className="h-4 w-4 text-purple-600" />}
            label="Administrar Rifas"
            bold
            onClick={() => trigger({ type: 'admin_modal', kind: 'raffles' })}
          />
          <DrawerItem
            icon={<CreditCard className="h-4 w-4 text-emerald-600" />}
            label="Suscripción ($15.000 / 30 días)"
            bold
            onClick={() => trigger({ type: 'subscription_modal' })}
          />
          <DrawerItem
            icon={<HelpCircle className="h-4 w-4 text-green-600" />}
            label="Ayuda (WhatsApp)"
            onClick={() => trigger({ type: 'help_whatsapp' })}
          />
          <DrawerItem
            icon={<KeyRound className="h-4 w-4 text-slate-600" />}
            label="Acerca de / Términos y Privacidad"
            onClick={() => trigger({ type: 'legal_modal', tab: 'terms' })}
          />
          <DrawerItem
            icon={<LogOut className="h-4 w-4 text-red-700" />}
            label="Salir"
            onClick={() => trigger({ type: 'logout' })}
          />
          <div className="mt-3 border-t border-neutral-100 px-3 pt-2.5 text-center text-[10px] font-semibold text-neutral-400">
            {STUDIO_AUTHORSHIP_SIGNATURE}
          </div>
        </div>
      </aside>
    </div>
  );
};

const SectionTitle: React.FC<{ label: string }> = ({ label }) => (
  <div className="px-3 pb-1 pt-1.5 text-[10px] font-extrabold uppercase tracking-wider text-neutral-400">
    {label}
  </div>
);

const DrawerItem: React.FC<{
  icon: React.ReactNode;
  label: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: 'indigo' | 'red';
  bold?: boolean;
  onClick: () => void;
}> = ({ icon, label, subtitle, badge, badgeTone = 'indigo', bold, onClick }) => (
  <button
    onClick={onClick}
    className="flex min-h-[42px] w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left hover:bg-red-50 active:bg-red-100"
  >
    <div className="flex min-w-0 items-center gap-3">
      <span className="shrink-0">{icon}</span>
      <div className="min-w-0">
        <div
          className={`truncate ${
            bold ? 'font-bold text-neutral-900' : 'font-medium text-neutral-800'
          }`}
        >
          {label}
        </div>
        {subtitle && (
          <div className="truncate text-[10px] text-neutral-400">
            {subtitle}
          </div>
        )}
      </div>
    </div>
    {badge && (
      <span
        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
          badgeTone === 'red'
            ? 'bg-red-100 text-[#C62828]'
            : 'bg-indigo-100 text-indigo-700'
        }`}
      >
        {badge}
      </span>
    )}
  </button>
);

const CollapsibleGroup: React.FC<{
  title: string;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}> = ({ title, isOpen, onToggle, children }) => (
  <div className="mb-1">
    <button
      onClick={onToggle}
      className="flex min-h-[42px] w-full items-center justify-between rounded-lg bg-neutral-50 px-3 py-2 text-left font-bold text-neutral-800 hover:bg-neutral-100"
    >
      <span className="flex items-center gap-2">
        <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-[#C62828] text-xs font-extrabold text-white">
          {isOpen ? '−' : '+'}
        </span>
        <span>{title}</span>
      </span>
      {isOpen ? (
        <ChevronDown className="h-4 w-4 text-neutral-500" />
      ) : (
        <ChevronRight className="h-4 w-4 text-neutral-500" />
      )}
    </button>
    {isOpen && (
      <div className="ml-4 mt-1 space-y-0.5 border-l-2 border-red-200 pl-2">
        {children}
      </div>
    )}
  </div>
);

const SubItem: React.FC<{ label: string; onClick: () => void }> = ({
  label,
  onClick,
}) => (
  <button
    onClick={onClick}
    className="flex min-h-[38px] w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] font-medium text-neutral-700 hover:bg-red-50 hover:text-[#C62828]"
  >
    <Plus className="h-3 w-3 shrink-0 text-neutral-400" />
    <span>{label}</span>
  </button>
);
