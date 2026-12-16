import {memo, useCallback, useState} from 'react';
import Spottable from '@enact/spotlight/Spottable';
import Spotlight from '@enact/spotlight';

import useRequestProgress from '../../hooks/useRequestProgress';
import {visibleRequests} from '../../services/requestProgress';
import {KEYS} from '../../utils/keys';
import RequestPanel from './RequestPanel';
import {RequestRing, episodesOf, requestLine} from './RequestRing';
import {requestNotice, summaryOf} from './requestSummary';

import css from './RequestIsland.module.less';

export {RequestRing, episodesOf, requestLine, requestNotice, summaryOf};

const SpottableDiv = Spottable('div');

// How many posters the capsule stacks before it only counts.
const STACK = 3;

// Up to three rings, the newest on top, slightly overlapped.
const RingStack = ({visible}) => {
	const shown = visible.slice(0, STACK);
	const size = shown.length > 1 ? 48 : 52;
	return (
		<div className={css.stack}>
			{shown.map((r, i) => (
				<RequestRing
					key={r.pedido_id}
					request={r}
					size={size}
					className={i ? css.stacked : ''}
					style={{zIndex: STACK - i}}
				/>
			))}
		</div>
	);
};

// Local build: the clock's capsule. With requests on their way it carries them: one request shows
// its ring, title and step; several stack their rings under a count ("3 a caminho"). OK opens the
// title when there is one, or the "Seus pedidos" list. Once the capsule has gone back to just the
// clock, finished requests from the last day still sit behind it, marked by a small dot.
// With the left sidebar the clock lives in the sidebar, so the capsule floats on its own in the
// top right corner instead (floating); Up from the top of Home reaches it.
const RequestIsland = ({clock, onOpenRequest, floating = false, hidden = false}) => {
	const requests = useRequestProgress(true);
	const visible = visibleRequests(requests, 'capsule');
	const listed = visibleRequests(requests, 'row');
	const [panelOpen, setPanelOpen] = useState(false);
	const lone = visible.length === 1 && listed.length === 1 ? visible[0] : null;

	const handleClick = useCallback(() => {
		if (lone) onOpenRequest?.(lone);
		else if (listed.length) setPanelOpen(true);
	}, [lone, listed.length, onOpenRequest]);
	const handleClose = useCallback(() => setPanelOpen(false), []);
	const handlePick = useCallback((r) => {
		setPanelOpen(false);
		onOpenRequest?.(r);
	}, [onOpenRequest]);
	const handleKeyDown = useCallback((e) => {
		if (!floating) return;
		if (e.keyCode === KEYS.DOWN) {
			if (Spotlight.focus('featured-banner')) {
				e.preventDefault();
				e.stopPropagation();
			}
		} else if (e.keyCode === KEYS.LEFT || e.keyCode === KEYS.UP || e.keyCode === KEYS.RIGHT) {
			e.preventDefault();
			e.stopPropagation();
		}
	}, [floating]);

	const summary = summaryOf(visible);
	const reachable = listed.length > 0;
	const panel = <RequestPanel open={panelOpen && reachable} requests={listed} onClose={handleClose} onPick={handlePick} />;

	if (!summary) {
		if (!clock && !reachable) return null;
		const dot = reachable ? <div className={css.dot} /> : null;
		if (floating) {
			const clockCls = `${css.capsule} ${css.floating} ${css.clockCapsule} ${hidden ? css.floatingHidden : ''}`;
			if (!reachable) return <div className={clockCls}><div className={css.clock}>{clock}</div></div>;
			return (
				<>
					<SpottableDiv className={`${clockCls} ${css.interactive}`} onClick={handleClick} onKeyDown={handleKeyDown} spotlightId="request-capsule" spotlightDisabled={hidden}>
						{dot}
						{clock ? <div className={css.clock}>{clock}</div> : null}
					</SpottableDiv>
					{panel}
				</>
			);
		}
		if (!reachable) return <div className={css.clockOnly}>{clock}</div>;
		return (
			<>
				<SpottableDiv className={`${css.capsule} ${css.clockCapsule}`} onClick={handleClick} spotlightId="navbar-requests">
					{dot}
					{clock ? <div className={css.clock}>{clock}</div> : null}
				</SpottableDiv>
				{panel}
			</>
		);
	}

	const body = (
		<>
			<RingStack visible={visible} />
			<div className={css.text}>
				<div className={css.title}>{summary.title}</div>
				<div className={css.line}>{summary.line}</div>
			</div>
			{clock ? <div className={css.divider} /> : null}
			{clock ? <div className={css.clock}>{clock}</div> : null}
		</>
	);
	const cls = floating ? `${css.capsule} ${css.floating} ${css.interactive} ${hidden ? css.floatingHidden : ''}` : css.capsule;
	return (
		<>
			<SpottableDiv
				className={cls}
				onClick={handleClick}
				onKeyDown={handleKeyDown}
				spotlightId={floating ? 'request-capsule' : 'navbar-requests'}
				spotlightDisabled={hidden}
			>
				{body}
			</SpottableDiv>
			{panel}
		</>
	);
};

export default memo(RequestIsland);
