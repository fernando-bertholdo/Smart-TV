// Local build: awards on the title page. The seal sits above the title (the same one the Home
// drawer can show), and an "Awards" tab lists every ceremony with what the title won and was
// nominated for. Both come from the companion's awards cache; a title without awards shows neither.
import {useEffect, useState} from 'react';
import {awardsFor, fetchAwardsFull, requestAwards, subscribeAwards} from '../../services/premios';
import {AwardSeal} from '../Browse/HomePeek';
import css from './DetailAwards.module.less';

export const useTitleAwards = (item) => {
	const [, setTick] = useState(0);
	const [full, setFull] = useState(null);
	const id = item && item.Id;
	useEffect(() => {
		setFull(null);
		if (!item) return undefined;
		let live = true;
		requestAwards([item]);
		const off = subscribeAwards(() => setTick((n) => n + 1));
		fetchAwardsFull(item).then((data) => live && setFull(data));
		return () => { live = false; off(); };
	}, [id]); // eslint-disable-line react-hooks/exhaustive-deps
	const short = item ? awardsFor(item) : null;
	return {short, full: full || short};
};

export const DetailAwardSeal = ({awards}) => (awards && awards.card ? <div className={css.sealRow}><AwardSeal awards={awards} big /></div> : null);

export const DetailAwardsTab = ({full}) => {
	if (!full || !full.groups || !full.groups.length) return null;
	return (
		<div className={css.tab} data-testid="detail-awards-tab">
			{full.line1 && <div className={css.summary}>{full.line1}</div>}
			<div className={css.groups}>
				{full.groups.map((g) => {
					const won = g.awards.filter((a) => a.won);
					const nom = g.awards.filter((a) => !a.won);
					return (
						<div key={g.ceremony + (g.year || '')} className={css.group}>
							<div className={css.groupHead}>
								<span className={css.ceremony}>{g.ceremony}</span>
								{g.year && <span className={css.year}>{g.year}</span>}
							</div>
							{won.map((a) => <div key={'w' + a.name} className={css.won}><i className={css.trophy} />{a.name}</div>)}
							{nom.map((a) => <div key={'n' + a.name} className={css.nom}><i className={css.dot} />{a.name}<span className={css.nomTag}>indicação</span></div>)}
						</div>
					);
				})}
			</div>
		</div>
	);
};
