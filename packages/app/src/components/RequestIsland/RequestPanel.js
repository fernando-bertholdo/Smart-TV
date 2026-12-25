import {memo, useCallback, useEffect} from 'react';
import Spottable from '@enact/spotlight/Spottable';

import {portal, useDialogLayer} from '../CoreDialog/CoreDialog';
import {ModalContainer} from '../../utils/spotlightContainers';
import {colorOf, hhmm, lineOf, titleOf} from '../../services/requestProgress';
import {RequestRing, episodesOf} from './RequestRing';

import css from './RequestIsland.module.less';

const SpottableDiv = Spottable('div');

const kindLabel = (r) => (r.tipo === 'movie' ? 'Filme' : 'Série');

const stepLine = (r) => {
	if (r.etapa === 'pronto') return `${kindLabel(r)} · ${r.legenda === 'nao_veio' ? 'Pronto, sem legenda em português' : 'Pronto para assistir'}`;
	return `${kindLabel(r)} · ${lineOf(r)}`;
};

// The second line while on its way: the chosen version, the request time and a short why.
const detailLine = (r) => {
	if (r.etapa === 'pronto') return null;
	const parts = [];
	if (r.versao) parts.push(`Versão escolhida: ${r.versao}`);
	if (r.pedidoEm) parts.push(`pedido às ${hhmm(r.pedidoEm)}`);
	if (r.detalhe && r.etapa !== 'legenda') parts.push(r.detalhe.replace(/\.$/, ''));
	return parts.length ? parts.join(' · ') : null;
};

const Row = memo(({request, first, onPick}) => {
	const handleClick = useCallback(() => onPick(request), [onPick, request]);
	const eps = episodesOf(request);
	const ready = request.etapa === 'pronto';
	return (
		<SpottableDiv className={css.panelRow} onClick={handleClick} data-selected={first ? 'true' : undefined}>
			<RequestRing request={request} size={64} />
			<div className={css.panelText}>
				<div className={css.panelTitle}>{titleOf(request)}</div>
				<div className={css.panelLine} style={request.lento && !ready ? {color: colorOf(request)} : undefined}>{stepLine(request)}</div>
				{detailLine(request) ? <div className={css.panelDetail}>{detailLine(request)}</div> : null}
				{eps ? (
					<div className={css.episodes}>
						<div className={css.episodesBar}><div className={css.episodesFill} style={{width: `${(100 * eps.done) / eps.total}%`}} /></div>
						<div className={css.episodesText}>{`${eps.done} de ${eps.total} episódios`}</div>
					</div>
				) : null}
			</div>
			{ready ? <div className={css.watch}>Assistir</div> : null}
			{request.etapa === 'legenda' ? <div className={`${css.watch} ${css.watchEarly}`}>Assistir sem legenda</div> : null}
		</SpottableDiv>
	);
});

// Whether the list is open. The app's own Back handler shares the window with the list's, and
// stopPropagation doesn't reach a sibling listener, so it checks this before asking to exit.
let openCount = 0;
export const isRequestPanelOpen = () => openCount > 0;

// Local build: "Pedidos", opened from the capsule. One row per request still on its way or
// finished in the last day; OK opens the title, Back closes.
const RequestPanel = ({open, place, requests, onClose, onPick}) => {
	const handleScrimClick = useDialogLayer({open, onClose, spotlightId: 'request-panel'});
	useEffect(() => {
		if (!open) return undefined;
		openCount += 1;
		return () => {
			openCount -= 1;
		};
	}, [open]);
	if (!open) return null;
	return portal(
		<div className={css.panelScrim} onClick={handleScrimClick}>
			<ModalContainer spotlightId="request-panel" className={css.panel} style={place}>
				<div className={css.panelHeader}>Pedidos</div>
				<div className={css.panelList}>
					{requests.map((r, i) => <Row key={r.pedido_id} request={r} first={i === 0} onPick={onPick} />)}
				</div>
			</ModalContainer>
		</div>
	);
};

export default memo(RequestPanel);
