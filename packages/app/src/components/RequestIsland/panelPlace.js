// The list hangs from the two pills wherever the menu puts them: right edges flush, never narrower.
const PANEL_WIDTH = 680;
const PANEL_GAP = 14;
export const panelPlace = (rect, screenWidth) => (rect && rect.width ? {
	top: Math.round(rect.bottom + PANEL_GAP),
	right: Math.max(24, Math.round(screenWidth - rect.right)),
	width: Math.max(PANEL_WIDTH, Math.round(rect.width))
} : undefined);
