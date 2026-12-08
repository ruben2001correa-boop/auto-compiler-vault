export type SupportedLanguage = 'es' | 'en';

export interface UpcomingLanguageOption {
  code: string;
  label: string;
  statusLabel: Record<SupportedLanguage, string>;
}

export const UPCOMING_LANGUAGES: UpcomingLanguageOption[] = [
  { code: 'pt', label: 'Português', statusLabel: { es: 'Próximamente', en: 'Coming Soon' } },
  { code: 'fr', label: 'Français', statusLabel: { es: 'Próximamente', en: 'Coming Soon' } },
  { code: 'it', label: 'Italiano', statusLabel: { es: 'Próximamente', en: 'Coming Soon' } },
  { code: 'de', label: 'Deutsch', statusLabel: { es: 'Próximamente', en: 'Coming Soon' } },
  { code: 'ja', label: '日本語', statusLabel: { es: 'Próximamente', en: 'Coming Soon' } },
];

const DICTIONARY: Record<SupportedLanguage, Record<string, string>> = {
  es: {
    gameTitle: 'One Pice',
    subtitle: 'La Gran Era Pirata · Rumbo al Tesoro del Horizonte',
    underworldMenu: 'Menú del Gran Mar',
    newGame: 'Nueva Partida',
    continueGame: 'Continuar Partida',
    saveGame: 'Guardar Partida',
    resumeGame: 'Reanudar Partida',
    settings: 'Configuraciones',
    account: 'Cuenta de Usuario',
    languages: 'Idiomas',
    donations: 'Apoyos Bre-B & Vida Extra',
    credits: 'Créditos',
    installApp: 'Instalar App / APK',
    comingSoon: 'Próximamente',
    languageEs: 'Español (Activo)',
    languageEn: 'English',
    hudScale: 'Escala del HUD',
    joystickScale: 'Tamaño del Joystick',
    joystickOpacity: 'Opacidad de Controles',
    actionScale: 'Tamaño Botones de Acción',
    orientation: 'Orientación de Pantalla',
    orientationAuto: 'Automática (Girar Horizontal / Vertical)',
    orientationLandscape: 'Preferir Horizontal',
    orientationPortrait: 'Preferir Vertical',
    twinStick: 'Doble Joystick Táctil (Mover + Apuntar)',
    saveSuccess: '¡Partida guardada en el diario de a bordo!',
    deleteAccount: 'Eliminar cuenta',
    gamepadConnected: 'Control Bluetooth conectado',
    fullscreen: 'Pantalla Completa',
    exitFullscreen: 'Salir Pantalla Completa',
    autoFullscreen: 'Pantalla Completa Automática (Ocultar barra móvil)',
  },
  en: {
    gameTitle: 'One Pice',
    subtitle: 'The Great Pirate Era · Voyage to the Horizon Treasure',
    underworldMenu: 'Grand Sea Menu',
    newGame: 'New Game',
    continueGame: 'Continue Game',
    saveGame: 'Save Game',
    resumeGame: 'Resume Game',
    settings: 'Settings',
    account: 'User Account',
    languages: 'Languages',
    donations: 'Bre-B Support & Extra Life',
    credits: 'Credits',
    installApp: 'Install App / APK',
    comingSoon: 'Coming Soon',
    languageEs: 'Español',
    languageEn: 'English (Active)',
    hudScale: 'HUD Scale',
    joystickScale: 'Joystick Size',
    joystickOpacity: 'Controls Opacity',
    actionScale: 'Action Buttons Size',
    orientation: 'Screen Orientation',
    orientationAuto: 'Automatic (Portrait ↔ Landscape)',
    orientationLandscape: 'Prefer Landscape',
    orientationPortrait: 'Prefer Portrait',
    twinStick: 'Twin-Stick Touch (Move + Aim)',
    saveSuccess: 'Game saved to captain logbook!',
    deleteAccount: 'Delete Account',
    gamepadConnected: 'Bluetooth Controller Connected',
    fullscreen: 'Fullscreen',
    exitFullscreen: 'Exit Fullscreen',
    autoFullscreen: 'Auto Fullscreen (Hide Mobile Nav Bar)',
  },
};

export function t(lang: SupportedLanguage | undefined, key: string): string {
  const safeLang: SupportedLanguage = lang === 'en' ? 'en' : 'es';
  return DICTIONARY[safeLang][key] || DICTIONARY.es[key] || key;
}
