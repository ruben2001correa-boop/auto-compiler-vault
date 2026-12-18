/**
 * Ruta Cobro — Aplicación Principal
 * © Marea Mutante Studio — Dirigido por Ruben Dario Correa Cuellar
 */
import React, { useEffect, useMemo, useState } from 'react';
import { PortfolioProvider, usePortfolio } from './store/PortfolioContext';
import { LoanEntity, ScreenRoute } from './types/models';
import { openWhatsApp } from './utils/formatters';
import { LoginScreen } from './screens/LoginScreen';
import { RouteScreen } from './screens/RouteScreen';
import { CarteraGeneralScreen } from './screens/CarteraGeneralScreen';
import { CalculatorScreen } from './screens/CalculatorScreen';
import { RoutingOrderScreen } from './screens/RoutingOrderScreen';
import { ClientDetailScreen } from './screens/ClientDetailScreen';
import { ClientFormScreen } from './screens/ClientFormScreen';
import { PaymentScreen } from './screens/PaymentScreen';
import { SaleScreen } from './screens/SaleScreen';
import { CollectionCardReportScreen } from './screens/CollectionCardReportScreen';
import {
  AppNavigationDrawer,
  DrawerModalAction,
} from './components/AppNavigationDrawer';
import { VoiceClientModal } from './modals/VoiceClientModal';
import {
  ClientActionModals,
  ClientModalKind,
} from './modals/ClientActionModals';
import { AdminReportsModals } from './modals/AdminReportsModals';
import { SettingsModals } from './modals/SettingsModals';
import { InventorySalesModals } from './modals/InventorySalesModals';
import {
  SubscriptionBar,
  SubscriptionModal,
  puedeOperarRutaCobro,
  useSubscriptionManager,
} from './components/SubscriptionComponents';
import {
  LegalModalTab,
  LegalPrivacyModal,
} from './components/LegalPrivacyModal';
import { SeasonalGreetingsModal } from './modals/SeasonalGreetingsModal';

const RutaCobroShell: React.FC = () => {
  const {
    session,
    isOwner,
    hasPermission,
    settings,
    toast,
    allClientsWithLoans,
    setDrawerFilterMode,
    logout,
    syncStatus,
    lastSyncAt,
    lastAutoSyncCheckAt,
    lastSyncError,
    syncNow,
    showToast,
  } = usePortfolio();

  const [screenStack, setScreenStack] = useState<ScreenRoute[]>(() => [
    session.loggedInUser ? { name: 'route' } : { name: 'login' },
  ]);

  const currentScreen = screenStack[screenStack.length - 1] || {
    name: 'login',
  };

  const navigate = (route: ScreenRoute) => {
    setScreenStack((prev) => [...prev, route]);
  };

  const replaceRoot = (route: ScreenRoute) => {
    setScreenStack([route]);
  };

  const goBack = () => {
    setScreenStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  };

  useEffect(() => {
    document.title = settings.appName || 'Ruta Cobro';
  }, [settings.appName]);

  useEffect(() => {
    if (!session.loggedInUser && currentScreen.name !== 'login') {
      replaceRoot({ name: 'login' });
    }
  }, [session.loggedInUser, currentScreen.name]);

  // Modals & Drawer State
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [noPayPromptOpen, setNoPayPromptOpen] = useState(false);
  const [noPayDaysInput, setNoPayDaysInput] = useState('3');

  const [clientModalKind, setClientModalKind] =
    useState<ClientModalKind>(null);
  const [clientModalLoan, setClientModalLoan] = useState<LoanEntity | null>(
    null
  );
  const [modalClientId, setModalClientId] = useState<number | null>(null);
  const [adminModalKind, setAdminModalKind] = useState<string | null>(null);
  const [settingsModalKind, setSettingsModalKind] = useState<string | null>(
    null
  );
  const [inventoryModalKind, setInventoryModalKind] = useState<string | null>(
    null
  );
  const [subscriptionModalOpen, setSubscriptionModalOpen] = useState(false);
  const [legalModalOpen, setLegalModalOpen] = useState(false);
  const [legalModalTab, setLegalModalTab] = useState<LegalModalTab>('terms');
  const [seasonalModalOpen, setSeasonalModalOpen] = useState(false);

  const openLegalModal = (tab: LegalModalTab = 'terms') => {
    setLegalModalTab(tab);
    setLegalModalOpen(true);
  };

  const subscription = useSubscriptionManager();

  useEffect(() => {
    const onOpenSub = () => setSubscriptionModalOpen(true);
    window.addEventListener('rc-open-subscription-modal', onOpenSub);
    return () =>
      window.removeEventListener('rc-open-subscription-modal', onOpenSub);
  }, []);

  // Android WebView / Capacitor hardware Back button handler (state-only, zero URL mutations)
  useEffect(() => {
    const handleBack = (ev?: Event) => {
      if (drawerOpen) {
        ev?.preventDefault?.();
        setDrawerOpen(false);
        return;
      }
      if (voiceModalOpen) {
        ev?.preventDefault?.();
        setVoiceModalOpen(false);
        return;
      }
      if (legalModalOpen) {
        ev?.preventDefault?.();
        setLegalModalOpen(false);
        return;
      }
      if (seasonalModalOpen) {
        ev?.preventDefault?.();
        setSeasonalModalOpen(false);
        return;
      }
      if (subscriptionModalOpen) {
        ev?.preventDefault?.();
        setSubscriptionModalOpen(false);
        return;
      }
      if (noPayPromptOpen) {
        ev?.preventDefault?.();
        setNoPayPromptOpen(false);
        return;
      }
      if (clientModalKind) {
        ev?.preventDefault?.();
        setClientModalKind(null);
        setClientModalLoan(null);
        setModalClientId(null);
        return;
      }
      if (adminModalKind) {
        ev?.preventDefault?.();
        setAdminModalKind(null);
        return;
      }
      if (settingsModalKind) {
        ev?.preventDefault?.();
        setSettingsModalKind(null);
        return;
      }
      if (inventoryModalKind) {
        ev?.preventDefault?.();
        setInventoryModalKind(null);
        return;
      }
      if (screenStack.length > 1) {
        ev?.preventDefault?.();
        goBack();
      }
    };

    document.addEventListener('backbutton', handleBack);
    return () => document.removeEventListener('backbutton', handleBack);
  }, [
    drawerOpen,
    voiceModalOpen,
    noPayPromptOpen,
    clientModalKind,
    adminModalKind,
    settingsModalKind,
    inventoryModalKind,
    subscriptionModalOpen,
    legalModalOpen,
    seasonalModalOpen,
    screenStack.length,
  ]);

  const activeClientForDetail = useMemo(() => {
    const targetId =
      modalClientId ??
      (currentScreen.name === 'client_detail' ? currentScreen.clientId : null);
    if (targetId === null) return null;
    return allClientsWithLoans.find((c) => c.client.id === targetId) || null;
  }, [allClientsWithLoans, currentScreen, modalClientId]);

  const handleDrawerAction = (action: DrawerModalAction) => {
    switch (action.type) {
      case 'filter':
        setDrawerFilterMode(action.mode, action.minDays ?? 3);
        replaceRoot({ name: 'route' });
        break;
      case 'no_pay_days_prompt':
        setNoPayPromptOpen(true);
        break;
      case 'screen':
        if (action.screen === 'cartera_general') {
          navigate({ name: 'cartera_general' });
        } else if (action.screen === 'calculator') {
          navigate({ name: 'calculator', initialTab: action.tab || 'SIMULATOR' });
        } else if (action.screen === 'client_form') {
          if (!isOwner && !hasPermission('canCreateClients')) {
            showToast('No tienes permiso para crear clientes.');
            return;
          }
          if (!puedeOperarRutaCobro()) return;
          navigate({ name: 'client_form', clientId: null });
        } else if (action.screen === 'routing_1') {
          if (!isOwner) {
            showToast('Solo el titular puede enrutar la cartera.');
            return;
          }
          if (!puedeOperarRutaCobro()) return;
          navigate({ name: 'routing_order', mode: 1 });
        } else if (action.screen === 'routing_2') {
          if (!isOwner) {
            showToast('Solo el titular puede enrutar la cartera.');
            return;
          }
          if (!puedeOperarRutaCobro()) return;
          navigate({ name: 'routing_order', mode: 2 });
        }
        break;
      case 'admin_modal': {
        const cashRestricted = [
          'caja',
          'profits',
          'bases',
          'expenses',
          'gastos',
        ];
        if (
          cashRestricted.includes(action.kind) &&
          !isOwner &&
          !hasPermission('canViewCash')
        ) {
          showToast('No tienes permiso para ver caja o reportes financieros.');
          return;
        }
        const ownerOnlyAdmin = ['users', 'add_user', 'downloads'];
        if (ownerOnlyAdmin.includes(action.kind) && !isOwner) {
          showToast('Opción exclusiva del titular de la cartera.');
          return;
        }
        const paymentRestricted = [
          'quick_payment_picker',
          'abono_cliente',
          'temp_payments',
        ];
        if (
          paymentRestricted.includes(action.kind) &&
          !isOwner &&
          !hasPermission('canRegisterPayments')
        ) {
          showToast('No tienes permiso para registrar abonos.');
          return;
        }
        const gatedAdmin = [
          'caja',
          'loans_overview',
          'prestamos',
          'expenses',
          'gastos',
          'bases',
          'quick_payment_picker',
          'abono_cliente',
          'temp_payments',
          'raffles',
        ];
        if (gatedAdmin.includes(action.kind) && !puedeOperarRutaCobro()) return;
        setAdminModalKind(action.kind);
        break;
      }
      case 'settings_modal': {
        const ownerOnlySettings = [
          'backup',
          'friend_account',
          'company',
          'holidays',
        ];
        if (ownerOnlySettings.includes(action.kind) && !isOwner) {
          showToast('Configuración exclusiva del titular.');
          return;
        }
        setSettingsModalKind(action.kind);
        break;
      }
      case 'inventory_modal': {
        const loanOrInventoryRestricted = [
          'new_product',
          'stock',
          'purchases',
          'catalog_meta',
          'catalog_marca',
          'catalog_proveedor',
          'catalog_categoria',
          'sell_to_client',
        ];
        if (
          loanOrInventoryRestricted.includes(action.kind) &&
          !isOwner &&
          !hasPermission('canRegisterLoans')
        ) {
          showToast('No tienes permiso para gestionar inventario o ventas.');
          return;
        }
        setInventoryModalKind(action.kind);
        break;
      }
      case 'help_whatsapp':
        openWhatsApp(
          settings.helpWhatsAppNumber || '573001234567',
          `Hola Soporte RutaCobro, necesito ayuda con mi ruta ${session.routeCode} (Usuario: ${session.loggedInUser || 'Cobrador'}).`
        );
        break;
      case 'subscription_modal':
        setSubscriptionModalOpen(true);
        break;
      case 'legal_modal':
        openLegalModal(action.tab || 'terms');
        break;
      case 'seasonal_greetings':
        setSeasonalModalOpen(true);
        break;
      case 'logout':
        logout();
        replaceRoot({ name: 'login' });
        break;
    }
  };

  return (
    <div className="relative mx-auto min-h-[100dvh] w-full max-w-md overflow-x-hidden bg-neutral-100 shadow-2xl">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-20 left-1/2 z-[100] -translate-x-1/2 whitespace-nowrap rounded-full bg-neutral-900/95 px-4 py-2 text-xs font-extrabold text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* Screens */}
      {currentScreen.name === 'login' && (
        <LoginScreen
          onLoggedIn={(phone, fullName) => {
            replaceRoot({ name: 'route' });
            void subscription.checkSubscription(phone, fullName, false);
          }}
          onOpenLegal={(tab) => openLegalModal(tab || 'terms')}
        />
      )}

      {currentScreen.name === 'route' && (
        <RouteScreen
          onOpenDrawer={() => setDrawerOpen(true)}
          onSelectClient={(clientId) =>
            navigate({ name: 'client_detail', clientId })
          }
          onAddClient={() => {
            if (!isOwner && !hasPermission('canCreateClients')) {
              showToast('No tienes permiso para crear clientes.');
              return;
            }
            if (!puedeOperarRutaCobro()) return;
            navigate({ name: 'client_form', clientId: null });
          }}
          onOpenVoiceModal={() => {
            if (!isOwner && !hasPermission('canCreateClients')) {
              showToast('No tienes permiso para crear clientes.');
              return;
            }
            if (!puedeOperarRutaCobro()) return;
            setVoiceModalOpen(true);
          }}
          onOpenQuickShortcuts={() => setAdminModalKind('quick_shortcuts')}
          onOpenSettingsModal={(k) => {
            if (
              ['backup', 'friend_account', 'company', 'holidays'].includes(k) &&
              !isOwner
            ) {
              showToast('Configuración exclusiva del titular.');
              return;
            }
            setSettingsModalKind(k);
          }}
          onOpenAdminModal={(k) => {
            if (
              [
                'caja',
                'profits',
                'bases',
                'expenses',
                'gastos',
              ].includes(k) &&
              !isOwner &&
              !hasPermission('canViewCash')
            ) {
              showToast('Sin permiso para ver caja o reportes financieros.');
              return;
            }
            if (['users', 'add_user', 'downloads'].includes(k) && !isOwner) {
              showToast('Opción exclusiva del titular.');
              return;
            }
            setAdminModalKind(k);
          }}
          onQuickPay={(clientId) => {
            if (!isOwner && !hasPermission('canRegisterPayments')) {
              showToast('No tienes permiso para registrar abonos.');
              return;
            }
            if (!puedeOperarRutaCobro()) return;
            navigate({ name: 'payment', clientId });
          }}
          onQuickSchedule={(clientId) => {
            if (!isOwner && !hasPermission('canModifyClients')) {
              showToast('No tienes permiso para agendar clientes.');
              return;
            }
            if (!puedeOperarRutaCobro()) return;
            setModalClientId(clientId);
            setClientModalLoan(null);
            setClientModalKind('schedule');
          }}
          onQuickAction={(clientId, kind) => {
            setModalClientId(clientId);
            setClientModalLoan(null);
            setClientModalKind(kind);
          }}
          onOpenSeasonalGreetings={() => setSeasonalModalOpen(true)}
          subscriptionBar={
            <SubscriptionBar
              status={subscription.status}
              checking={subscription.checking}
              verifyingPayment={subscription.verifyingPayment}
              amountCop={subscription.montoCop}
              overrideDetail={subscription.overrideDetail}
              syncStatus={syncStatus}
              lastSyncAt={lastSyncAt}
              lastAutoSyncCheckAt={lastAutoSyncCheckAt}
              lastSyncError={lastSyncError}
              isOwner={isOwner}
              isOffline={subscription.isOffline}
              onSyncNow={async () => {
                const ok = await syncNow(session.ownerPhone);
                if (ok) {
                  showToast('Cartera sincronizada en la nube.');
                } else if (!session.ownerPhone && !subscription.savedPhone) {
                  setSubscriptionModalOpen(true);
                  showToast('Ingresa tu celular para sincronizar en la nube.');
                }
              }}
              onOpenModal={() => setSubscriptionModalOpen(true)}
            />
          }
        />
      )}

      {currentScreen.name === 'cartera_general' && (
        <CarteraGeneralScreen
          onBack={goBack}
          onSelectClient={(clientId) =>
            navigate({ name: 'client_detail', clientId })
          }
        />
      )}

      {currentScreen.name === 'calculator' && (
        <CalculatorScreen
          initialTab={currentScreen.initialTab}
          onBack={goBack}
        />
      )}

      {currentScreen.name === 'routing_order' && (
        <RoutingOrderScreen mode={currentScreen.mode} onBack={goBack} />
      )}

      {currentScreen.name === 'client_detail' && (
        <ClientDetailScreen
          clientId={currentScreen.clientId}
          onBack={goBack}
          onEditClient={() => {
            if (!isOwner && !hasPermission('canModifyClients')) {
              showToast('No tienes permiso para modificar clientes.');
              return;
            }
            if (!puedeOperarRutaCobro()) return;
            navigate({ name: 'client_form', clientId: currentScreen.clientId });
          }}
          onPayLoan={(loanId) => {
            if (!isOwner && !hasPermission('canRegisterPayments')) {
              showToast('No tienes permiso para registrar abonos.');
              return;
            }
            if (!puedeOperarRutaCobro()) return;
            navigate({
              name: 'payment',
              clientId: currentScreen.clientId,
              loanId,
            });
          }}
          onOpenSale={() => {
            if (!isOwner && !hasPermission('canRegisterLoans')) {
              showToast('No tienes permiso para registrar ventas a crédito.');
              return;
            }
            if (!puedeOperarRutaCobro()) return;
            navigate({ name: 'sale', clientId: currentScreen.clientId });
          }}
          onOpenReport={(loanId) =>
            navigate({
              name: 'report',
              clientId: currentScreen.clientId,
              loanId,
            })
          }
          onOpenActionModal={(kind, loan) => {
            if ((kind === 'new_loan' || kind === 'additional') && !isOwner && !hasPermission('canRegisterLoans')) {
              showToast('No tienes permiso para crear o ampliar créditos.');
              return;
            }
            if (
              (kind === 'schedule' || kind === 'geolocate' || kind === 'new_note') &&
              !isOwner &&
              !hasPermission('canModifyClients')
            ) {
              showToast('No tienes permiso para modificar datos o notas del cliente.');
              return;
            }
            if (kind === 'transfer' && !isOwner) {
              showToast('Solo el titular puede trasladar clientes.');
              return;
            }
            if (
              (kind === 'new_loan' ||
                kind === 'additional' ||
                kind === 'schedule' ||
                kind === 'transfer' ||
                kind === 'new_note') &&
              !puedeOperarRutaCobro()
            ) {
              return;
            }
            setClientModalLoan(loan || null);
            setClientModalKind(kind);
          }}
        />
      )}

      {currentScreen.name === 'client_form' && (
        <ClientFormScreen
          clientId={currentScreen.clientId}
          onBack={goBack}
          onSaved={(savedId) => {
            if (currentScreen.clientId) {
              goBack();
            } else {
              setScreenStack((prev) => [
                ...prev.slice(0, -1),
                { name: 'client_detail', clientId: savedId },
              ]);
            }
          }}
        />
      )}

      {currentScreen.name === 'payment' && (
        <PaymentScreen
          clientId={currentScreen.clientId}
          initialLoanId={currentScreen.loanId}
          onBack={goBack}
        />
      )}

      {currentScreen.name === 'sale' && (
        <SaleScreen clientId={currentScreen.clientId} onBack={goBack} />
      )}

      {currentScreen.name === 'report' && (
        <CollectionCardReportScreen
          clientId={currentScreen.clientId}
          loanId={currentScreen.loanId}
          onBack={goBack}
        />
      )}

      {/* Navigation Drawer */}
      <AppNavigationDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onAction={handleDrawerAction}
      />

      {/* Voice Client Modal */}
      <VoiceClientModal
        open={voiceModalOpen}
        onClose={() => setVoiceModalOpen(false)}
        onClientCreated={(id) => navigate({ name: 'client_detail', clientId: id })}
      />

      {/* Client Action Modals */}
      <ClientActionModals
        kind={clientModalKind}
        clientItem={activeClientForDetail}
        selectedLoan={clientModalLoan}
        onClose={() => {
          setClientModalKind(null);
          setClientModalLoan(null);
          setModalClientId(null);
        }}
      />

      {/* Admin & Reports Modals */}
      <AdminReportsModals
        kind={adminModalKind}
        onClose={() => setAdminModalKind(null)}
        onSetKind={(k) => setAdminModalKind(k)}
        onSelectClient={(clientId) =>
          navigate({ name: 'client_detail', clientId })
        }
        onPayClient={(clientId) => {
          if (!isOwner && !hasPermission('canRegisterPayments')) {
            showToast('No tienes permiso para registrar abonos.');
            return;
          }
          if (!puedeOperarRutaCobro()) return;
          navigate({ name: 'payment', clientId });
        }}
      />

      {/* Settings Modals */}
      <SettingsModals
        kind={settingsModalKind}
        onClose={() => setSettingsModalKind(null)}
        onOpenLegal={(tab) => openLegalModal(tab || 'terms')}
      />

      {/* Inventory & Sales Modals */}
      <InventorySalesModals
        kind={inventoryModalKind}
        onClose={() => setInventoryModalKind(null)}
        onOpenSaleForClient={(clientId) => {
          if (!isOwner && !hasPermission('canRegisterLoans')) {
            showToast('No tienes permiso para registrar ventas a crédito.');
            return;
          }
          if (!puedeOperarRutaCobro()) return;
          navigate({ name: 'sale', clientId });
        }}
      />

      {/* Subscription Modal ($15.000 COP / $5.000 promo · 30 días) */}
      <SubscriptionModal
        open={subscriptionModalOpen}
        deviceId={subscription.deviceId}
        savedPhone={subscription.savedPhone}
        savedName={subscription.savedName}
        isOwner={isOwner}
        isOffline={subscription.isOffline}
        ownerPhone={session.ownerPhone}
        status={subscription.status}
        checking={subscription.checking}
        paying={subscription.paying}
        verifyingPayment={subscription.verifyingPayment}
        checkoutStarted={subscription.checkoutStarted}
        lastCheckoutUrl={subscription.lastCheckoutUrl}
        appliedPromo={subscription.appliedPromo}
        overrideDetail={subscription.overrideDetail}
        lastError={subscription.lastError}
        lastDiagnostic={subscription.lastDiagnostic}
        onClose={() => setSubscriptionModalOpen(false)}
        onCheck={subscription.checkSubscription}
        onPay={subscription.startPayment}
        onApplyPromo={subscription.applyPromoCode}
        onClearPromo={subscription.clearPromoCode}
        onOpenCloudBackup={() => {
          if (!isOwner) {
            showToast('Solo el titular puede restaurar copias en la nube.');
            return;
          }
          setSettingsModalKind('backup');
        }}
        onOpenLegal={() => openLegalModal('terms')}
        onManualExternalOpen={subscription.onManualExternalOpen}
        onModalOpened={subscription.onModalOpened}
      />

      {/* Acerca de / Términos y Política de Privacidad */}
      <LegalPrivacyModal
        open={legalModalOpen}
        initialTab={legalModalTab}
        onClose={() => setLegalModalOpen(false)}
        onLocalDataWiped={() => {
          setLegalModalOpen(false);
          setSettingsModalKind(null);
        }}
      />

      {/* Mensajes y Saludos de Temporada */}
      <SeasonalGreetingsModal
        open={seasonalModalOpen}
        onClose={() => setSeasonalModalOpen(false)}
        onOpenWhatsAppForClient={(clientId) => {
          setModalClientId(clientId);
          setClientModalLoan(null);
          setClientModalKind('whatsapp');
        }}
      />

      {/* Hace x Dias No Pagan Prompt */}
      {noPayPromptOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xs rounded-2xl bg-white p-4 shadow-xl">
            <h3 className="text-sm font-extrabold text-neutral-900">
              Hace x Días No Pagan
            </h3>
            <p className="mt-1 text-xs text-neutral-500">
              Ingresa mínimo de días de atraso:
            </p>
            <input
              type="number"
              value={noPayDaysInput}
              onChange={(e) => setNoPayDaysInput(e.target.value)}
              className="mt-2 h-10 w-full rounded-xl border border-neutral-300 px-3 text-sm font-bold"
            />
            <div className="mt-3 flex justify-end gap-2">
              <button
                onClick={() => setNoPayPromptOpen(false)}
                className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  const days = Math.max(1, parseInt(noPayDaysInput, 10) || 3);
                  setDrawerFilterMode('NO_PAY_DAYS', days);
                  setNoPayPromptOpen(false);
                  replaceRoot({ name: 'route' });
                }}
                className="rounded-lg bg-[#C62828] px-3 py-1.5 text-xs font-bold text-white"
              >
                Filtrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export function App() {
  return (
    <PortfolioProvider>
      <RutaCobroShell />
    </PortfolioProvider>
  );
}

export default App;
