import {memo, useCallback, useRef, useState} from 'react';
import Spottable from '@enact/spotlight/Spottable';
import Spotlight from '@enact/spotlight';

import {panelPlace} from './panelPlace';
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
			{visible.length > STACK ? <div className={css.more}>{`+${visible.length - STACK}`}</div> : null}
		</div>
	);
};

// Local build: the requests pill beside the clock. One request shows its ring, title and step;
// several stack their rings under a count ("3 a caminho"). OK opens the title when there is one,
// or the "Pedidos" list. After the first hour a finished request shrinks to a small pill with
// just its ring, for up to a day. With the left sidebar both pills float in the top right corner
// (floating); Up from the top of Home reaches the requests pill.
const RequestIsland = ({clock, onOpenRequest, floating = false, hidden = false}) => {
	const requests = useRequestProgress(true);
	const listed = visibleRequests(requests, 'row');
	// Words for the first hour after something finished; the rings are always all the list has.
	const fresh = visibleRequests(requests, 'capsule').length > 0;
	const [panelOpen, setPanelOpen] = useState(false);
	const [place, setPlace] = useState();
	const pairRef = useRef(null);
	const lone = fresh && listed.length === 1 ? listed[0] : null;

	const handleClick = useCallback(() => {
		if (lone) onOpenRequest?.(lone);
		else if (listed.length) {
			setPlace(panelPlace(pairRef.current?.getBoundingClientRect(), window.innerWidth));
			setPanelOpen(true);
		}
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

	const summary = fresh || panelOpen ? summaryOf(listed) : null;
	const reachable = listed.length > 0;
	const panel = <RequestPanel open={panelOpen && reachable} place={place} requests={listed} onClose={handleClose} onPick={handlePick} />;

	// The clock keeps a pill of its own whose width never changes with the digits; the requests
	// get a second pill to its left, drawn the same way, that comes and goes without moving it.
	const clockNode = clock ? (
		floating
			? <div className={`${css.capsule} ${css.clockCapsule}`}><div className={css.clock}>{clock}</div></div>
			: <div className={`${css.clockOnly} ${css.clock}`}>{clock}</div>
	) : null;

	let requestsNode = null;
	if (summary) {
		requestsNode = (
			<>
				<RingStack visible={listed} />
				<div className={css.text}>
					<div className={css.title}>{summary.title}</div>
					<div className={css.line}>{summary.line}</div>
				</div>
			</>
		);
	} else if (reachable) {
		// After the capsule's hour: a small pill with just the finished rings.
		requestsNode = <RingStack visible={listed} />;
	}

	if (!requestsNode && !clockNode) return null;
	const pill = requestsNode ? (
		<SpottableDiv
			className={`${css.capsule} ${css.requestsPill} ${summary ? '' : css.compact}`}
			onClick={handleClick}
			onKeyDown={handleKeyDown}
			spotlightId={floating ? 'request-capsule' : 'navbar-requests'}
			spotlightDisabled={hidden}
		>
			{requestsNode}
		</SpottableDiv>
	) : null;
	return (
		<>
			<div
				ref={pairRef}
				className={`${css.pair} ${floating ? css.floating : ''} ${floating && hidden ? css.floatingHidden : ''} ${panelOpen ? css.pairOpen : ''}`}
				style={floating && panelOpen && place ? {width: place.width} : undefined}
			>
				{pill}
				{clockNode}
			</div>
			{panel}
		</>
	);
};

export default memo(RequestIsland);
