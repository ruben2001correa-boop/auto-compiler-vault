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

const RutaCobroShell: React.FC = () => {
  const {
    session,
    settings,
    toast,
    allClientsWithLoans,
    setDrawerFilterMode,
    logout,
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
  const [adminModalKind, setAdminModalKind] = useState<string | null>(null);
  const [settingsModalKind, setSettingsModalKind] = useState<string | null>(
    null
  );
  const [inventoryModalKind, setInventoryModalKind] = useState<string | null>(
    null
  );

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
      if (noPayPromptOpen) {
        ev?.preventDefault?.();
        setNoPayPromptOpen(false);
        return;
      }
      if (clientModalKind) {
        ev?.preventDefault?.();
        setClientModalKind(null);
        setClientModalLoan(null);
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
    screenStack.length,
  ]);

  const activeClientForDetail = useMemo(() => {
    if (currentScreen.name !== 'client_detail') return null;
    return (
      allClientsWithLoans.find(
        (c) => c.client.id === currentScreen.clientId
      ) || null
    );
  }, [allClientsWithLoans, currentScreen]);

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
          navigate({ name: 'client_form', clientId: null });
        } else if (action.screen === 'routing_1') {
          navigate({ name: 'routing_order', mode: 1 });
        } else if (action.screen === 'routing_2') {
          navigate({ name: 'routing_order', mode: 2 });
        }
        break;
      case 'admin_modal':
        setAdminModalKind(action.kind);
        break;
      case 'settings_modal':
        setSettingsModalKind(action.kind);
        break;
      case 'inventory_modal':
        setInventoryModalKind(action.kind);
        break;
      case 'help_whatsapp':
        openWhatsApp(
          settings.helpWhatsAppNumber || '573001234567',
          `Hola Soporte RutaCobro, necesito ayuda con mi ruta ${session.routeCode} (Usuario: ${session.loggedInUser || 'Cobrador'}).`
        );
        break;
      case 'logout':
        logout();
        replaceRoot({ name: 'login' });
        break;
    }
  };

  return (
    <div className="relative mx-auto min-h-screen w-full max-w-md overflow-x-hidden bg-neutral-100 shadow-2xl">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-20 left-1/2 z-[100] -translate-x-1/2 whitespace-nowrap rounded-full bg-neutral-900/95 px-4 py-2 text-xs font-extrabold text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* Screens */}
      {currentScreen.name === 'login' && (
        <LoginScreen onLoggedIn={() => replaceRoot({ name: 'route' })} />
      )}

      {currentScreen.name === 'route' && (
        <RouteScreen
          onOpenDrawer={() => setDrawerOpen(true)}
          onSelectClient={(clientId) =>
            navigate({ name: 'client_detail', clientId })
          }
          onAddClient={() => navigate({ name: 'client_form', clientId: null })}
          onOpenVoiceModal={() => setVoiceModalOpen(true)}
          onOpenQuickShortcuts={() => setAdminModalKind('quick_shortcuts')}
          onOpenSettingsModal={(k) => setSettingsModalKind(k)}
          onOpenAdminModal={(k) => setAdminModalKind(k)}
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
          onEditClient={() =>
            navigate({ name: 'client_form', clientId: currentScreen.clientId })
          }
          onPayLoan={(loanId) =>
            navigate({
              name: 'payment',
              clientId: currentScreen.clientId,
              loanId,
            })
          }
          onOpenSale={() =>
            navigate({ name: 'sale', clientId: currentScreen.clientId })
          }
          onOpenReport={(loanId) =>
            navigate({
              name: 'report',
              clientId: currentScreen.clientId,
              loanId,
            })
          }
          onOpenActionModal={(kind, loan) => {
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
        onPayClient={(clientId) => navigate({ name: 'payment', clientId })}
      />

      {/* Settings Modals */}
      <SettingsModals
        kind={settingsModalKind}
        onClose={() => setSettingsModalKind(null)}
      />

      {/* Inventory & Sales Modals */}
      <InventorySalesModals
        kind={inventoryModalKind}
        onClose={() => setInventoryModalKind(null)}
        onOpenSaleForClient={(clientId) => navigate({ name: 'sale', clientId })}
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
