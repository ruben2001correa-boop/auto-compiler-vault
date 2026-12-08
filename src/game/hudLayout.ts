import type { HudLayoutMode } from '../components/HudBar';

export interface HudLayoutInput {
  viewportWidth: number;
  viewportHeight: number;
  orientation: 'portrait' | 'landscape';
  consumablesCollapsed: boolean;
  hotbarExpanded: boolean;
  rightClusterSize: { width: number; height: number };
  hasConqBtn: boolean;
  hasAegisBtn: boolean;
  hasHakiOrAegis: boolean;
  joystickScale: number;
  twinStickMobile: boolean;
  warActive: boolean;
  hasActiveCrew: boolean;
}

export interface HudLayoutPlan {
  isPortrait: boolean;
  isCompactHeight: boolean;
  hudLayoutMode: HudLayoutMode;
  minimapSizePx: number;
  consumablesAtRight: boolean;
  consumablesHorizontal: boolean;
  consumablesCompactBtns: boolean;
  consumablesMaxW: number;
  useHorizontalActions: boolean;
  totalActionBtns: number;
  edgePad: number;
  rightClusterH: number;
  aimJoystickBottomPx: number;
  hotbarBottomPx: number;
  hotbarLeftPx: number;
  toastTopPx: number;
  stripTopPx: number;
  drawerBtnTopPx: number;
  drawerBtnRightPx: number;
  crewHudTopPx: number;
  crewHudLeftPx: number;
  crewHudWidthPx: number;
  crewHudMaxHeightPx: number;
}

export function computeHudLayoutPlan(input: HudLayoutInput): HudLayoutPlan {
  const {
    viewportWidth,
    viewportHeight,
    orientation,
    consumablesCollapsed,
    hotbarExpanded,
    rightClusterSize,
    hasConqBtn,
    hasAegisBtn,
    joystickScale,
    twinStickMobile,
    warActive,
    hasActiveCrew,
  } = input;

  const isPortrait = orientation === 'portrait';
  const isCompactHeight = viewportHeight < 520;
  const hudLayoutMode: HudLayoutMode = isPortrait
    ? 'portrait'
    : isCompactHeight || viewportWidth < 1180
      ? 'landscape-compact'
      : 'landscape-wide';

  const edgePad = isCompactHeight ? 10 : 12;
  const minimapSizePx = !isPortrait && isCompactHeight ? 84 : 98;
  const crewHudWidthPx = !isPortrait && (isCompactHeight || viewportWidth < 860) ? 130 : 144;

  // In landscape (!isPortrait): Minimap + Log Pose occupy top-left, CrewHud sits right beside Minimap,
  // and Consumables ("Bolsa") sits in one straight horizontal row at the top-right.
  // In portrait: preserve top-left consumables + top-right minimap.
  const consumablesAtRight = !isPortrait;
  const consumablesHorizontal = !isPortrait;
  const consumablesCompactBtns = !isPortrait && (isCompactHeight || viewportWidth < 980);

  const leftTopBandReservedPx =
    10 + minimapSizePx + 8 + (hasActiveCrew ? crewHudWidthPx + 8 : 0);
  const consumablesMaxW = isPortrait
    ? Math.max(152, viewportWidth - 126)
    : Math.max(180, viewportWidth - leftTopBandReservedPx - 10);

  // Action cluster now holds 2 base buttons (Atacar, Esquivar) + optional Haki / Aegis above Interactuar
  const totalActionBtns = 2 + (hasConqBtn ? 1 : 0) + (hasAegisBtn ? 1 : 0);
  const useHorizontalActions = !isPortrait && viewportWidth >= 560;
  const joystickW = 86;
  const leftEdge = edgePad + joystickW + 12;
  const actionRows = useHorizontalActions
    ? totalActionBtns >= 4 && viewportWidth < 680
      ? 2
      : 1
    : Math.ceil(totalActionBtns / 2);
  const rightClusterW = useHorizontalActions
    ? actionRows === 1
      ? Math.max(158, Math.min(340, totalActionBtns * 80))
      : 176
    : 172;
  const actionGapY = useHorizontalActions ? 4 : 6;
  const estimatedRightClusterH =
    32 + 6 + actionRows * 32 + Math.max(0, actionRows - 1) * actionGapY + 2;
  const measuredRightClusterH =
    rightClusterSize.height > 20
      ? Math.max(estimatedRightClusterH, rightClusterSize.height)
      : estimatedRightClusterH;
  const rightClusterH = measuredRightClusterH;
  const aimJoystickBottomPx = edgePad + rightClusterH + 12;
  const aimJoystickSizePx = Math.round(86 * Math.max(0.75, (joystickScale || 1) * 0.9));
  const effectiveRightClusterW =
    rightClusterSize.width > 40
      ? Math.max(rightClusterW, rightClusterSize.width)
      : rightClusterW;
  const rightEdge = viewportWidth - effectiveRightClusterW - edgePad - 12;
  const freeBottomGap = rightEdge - leftEdge;

  const neededHotbarW = hotbarExpanded ? 336 : 142;
  const hotbarFitsAtBottom = freeBottomGap >= neededHotbarW;
  const hotbarTouchesAimJoy =
    Boolean(twinStickMobile) &&
    viewportWidth / 2 + neededHotbarW / 2 + 8 > viewportWidth - edgePad - aimJoystickSizePx;
  const hotbarBottomPx = hotbarFitsAtBottom
    ? edgePad
    : hotbarTouchesAimJoy
      ? aimJoystickBottomPx + aimJoystickSizePx + 8
      : aimJoystickBottomPx;
  const hotbarLeftPx = hotbarFitsAtBottom
    ? Math.round(leftEdge + freeBottomGap / 2)
    : Math.round(viewportWidth / 2);

  // Banners (toast / village / animal / antenna / alliance) clear top HUD items cleanly
  const topNeedsClearance = isPortrait || viewportWidth < 640;
  const toastTopPx = isPortrait
    ? topNeedsClearance
      ? consumablesCollapsed
        ? 48
        : 116
      : 52
    : 52;
  const stripTopPx = isPortrait
    ? topNeedsClearance
      ? consumablesCollapsed
        ? 80
        : 146
      : 84
    : 82;

  const stageApproxH = Math.max(240, viewportHeight - (isPortrait ? 86 : 44));

  // Drawer ("escudito") sits cleanly below top-right consumables with safe right margin and clear of APUNTAR / rightCluster
  const drawerBtnH = 34;
  let drawerBtnTopPx: number;
  let drawerBtnRightPx: number = edgePad;

  if (isPortrait) {
    drawerBtnTopPx = isCompactHeight ? 164 : 168;
  } else {
    const consumablesBottomPx = consumablesCollapsed ? 40 : 46;
    const preferredTopPx = consumablesBottomPx + 14;
    const aimLabelBufferPx = 18;
    const bottomObstacleH = twinStickMobile
      ? aimJoystickBottomPx + aimJoystickSizePx + aimLabelBufferPx
      : edgePad + rightClusterH;
    const bottomObstacleTopPx = stageApproxH - bottomObstacleH;
    const maxSafeTopPx = bottomObstacleTopPx - drawerBtnH - 14;

    if (maxSafeTopPx >= consumablesBottomPx + 10) {
      drawerBtnTopPx = Math.min(preferredTopPx, maxSafeTopPx);
    } else {
      drawerBtnTopPx = consumablesBottomPx + 10;
      if (twinStickMobile) {
        drawerBtnRightPx = edgePad + aimJoystickSizePx + 12;
      }
    }
  }

  const moveJoySizePx = Math.round(86 * Math.max(0.75, joystickScale || 1));
  const joystickReservePx = edgePad + moveJoySizePx + (isPortrait ? 26 : 16);

  let crewHudTopPx: number;
  let crewHudLeftPx: number;
  let crewHudMaxHeightPx: number;

  if (isPortrait) {
    const consumablesHeightPx = consumablesCollapsed ? 32 : warActive ? 92 : 122;
    crewHudTopPx = 10 + consumablesHeightPx + 8;
    crewHudLeftPx = 10;
    crewHudMaxHeightPx = Math.max(40, stageApproxH - crewHudTopPx - joystickReservePx);
  } else {
    crewHudTopPx = 10;
    crewHudLeftPx = 10 + minimapSizePx + 8;
    const availCrewH = Math.max(40, stageApproxH - crewHudTopPx - joystickReservePx);
    crewHudMaxHeightPx = isCompactHeight ? Math.min(126, availCrewH) : Math.min(188, availCrewH);
  }

  return {
    isPortrait,
    isCompactHeight,
    hudLayoutMode,
    minimapSizePx,
    consumablesAtRight,
    consumablesHorizontal,
    consumablesCompactBtns,
    consumablesMaxW,
    useHorizontalActions,
    totalActionBtns,
    edgePad,
    rightClusterH,
    aimJoystickBottomPx,
    hotbarBottomPx,
    hotbarLeftPx,
    toastTopPx,
    stripTopPx,
    drawerBtnTopPx,
    drawerBtnRightPx,
    crewHudTopPx,
    crewHudLeftPx,
    crewHudWidthPx,
    crewHudMaxHeightPx,
  };
}
