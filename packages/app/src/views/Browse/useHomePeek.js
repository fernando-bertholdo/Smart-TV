import {useCallback, useEffect, useRef, useState} from 'react';
import Spotlight from '@enact/spotlight';
import {rootScale} from '../../utils/rootScale';
import {canPeek, drawerPlacement, peekCardRect, peekDwellMs} from './homePeekLayout';

const useHomePeek = ({enabled, isVisible, browseMode, mainContentRef, contentRowsRef, rowTitleAt, onPlay, onOpen}) => {
	const [peek, setPeek] = useState(null);
	const [drawer, setDrawer] = useState(null);
	const timerRef = useRef(null);
	const stillRef = useRef(null);
	const drawerRef = useRef(null);
	drawerRef.current = drawer;

	const clearPeek = useCallback(() => {
		clearTimeout(timerRef.current);
		setPeek((current) => (current ? null : current));
	}, []);

	// Any focus move drops the card at once and starts the wait for the next one.
	const onFocusItem = useCallback((item) => {
		clearPeek();
		// Focus back on the rows, by pointer or any other way, closes a drawer left open.
		if (drawerRef.current) {
			setDrawer(null);
			drawerRef.current = null;
		}
		if (!enabled || !canPeek(item) || Spotlight.getPointerMode()) return;
		const cardEl = typeof document !== 'undefined' ? document.activeElement : null;
		timerRef.current = setTimeout(() => {
			const area = mainContentRef.current;
			const rows = contentRowsRef.current;
			if (!area || !rows || !cardEl || document.activeElement !== cardEl || !rows.contains(cardEl)) return;
			stillRef.current = null;
			// Kept to the right of where the row's title starts, so it never covers the side bar.
			const areaRect = area.getBoundingClientRect();
			const rowEl = cardEl.closest ? cardEl.closest('[data-row-index]') : null;
			const titleEl = rowEl && rowEl.querySelector('h2');
			const startX = titleEl ? titleEl.getBoundingClientRect().left : areaRect.left;
			const bounds = {left: startX, top: areaRect.top, width: areaRect.right - startX, height: areaRect.height};
			const rect = peekCardRect(cardEl.getBoundingClientRect(), bounds, rootScale(), 0);
			setPeek({item, rect: {...rect, left: rect.left + startX - areaRect.left}});
		}, peekDwellMs());
	}, [enabled, clearPeek, mainContentRef, contentRowsRef]);

	const closeDrawer = useCallback((direction) => {
		const current = drawerRef.current;
		if (!current) return;
		setDrawer(null);
		drawerRef.current = null;
		if (!direction || !current.cardEl) return;
		Spotlight.focus(current.cardEl);
		if (direction === 'down') Spotlight.move('down');
	}, []);

	// OK on a card that can peek opens the drawer, unless it was asked to play.
	const trySelect = useCallback((item, autoPlay) => {
		if (!enabled || autoPlay || !canPeek(item)) return false;
		const area = mainContentRef.current;
		const cardEl = typeof document !== 'undefined' ? document.activeElement : null;
		const rowEl = cardEl && cardEl.closest ? cardEl.closest('[data-row-index]') : null;
		if (!area || !rowEl) return false;
		const areaRect = area.getBoundingClientRect();
		const placement = drawerPlacement(rowEl.getBoundingClientRect(), areaRect, rootScale());
		if (!placement) return false;
		// Starts where the row's title starts, so the side bar never sits on top of it.
		const titleEl = rowEl.querySelector('h2');
		const left = titleEl ? Math.max(0, Math.round(titleEl.getBoundingClientRect().left - areaRect.left)) : 0;
		clearPeek();
		const rowIndex = Number(rowEl.getAttribute('data-row-index'));
		setDrawer({item, cardEl, stillUrl: stillRef.current, rowTitle: rowTitleAt(rowIndex), left, ...placement});
		return true;
	}, [enabled, clearPeek, mainContentRef, rowTitleAt]);

	const handleBack = useCallback(() => {
		if (!drawerRef.current) return false;
		closeDrawer('up');
		return true;
	}, [closeDrawer]);

	const onStill = useCallback((url) => {
		stillRef.current = url;
	}, []);

	const playFromDrawer = useCallback(() => {
		const current = drawerRef.current;
		closeDrawer();
		if (current) onPlay(current.item);
	}, [closeDrawer, onPlay]);

	const openFromDrawer = useCallback(() => {
		const current = drawerRef.current;
		closeDrawer();
		if (current) onOpen(current.item);
	}, [closeDrawer, onOpen]);

	// Leaving the rows, the screen or the feature takes both away.
	useEffect(() => {
		if (enabled && isVisible && browseMode === 'rows') return;
		clearPeek();
		if (drawerRef.current) closeDrawer();
	}, [enabled, isVisible, browseMode, clearPeek, closeDrawer]);

	useEffect(() => () => clearTimeout(timerRef.current), []);

	return {peek, drawer, onFocusItem, trySelect, handleBack, closeDrawer, onStill, playFromDrawer, openFromDrawer};
};

export default useHomePeek;
