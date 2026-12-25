// Local build: the words the request capsule and its banners use, apart from the drawing.
import {isOpen, lineOf, stageShort, titleOf} from '../../services/requestProgress';

export const requestLine = (r) => lineOf(r);

// Series the homelab counts episode by episode carry how many have arrived.
export const episodesOf = (r) => {
	const e = r.episodios;
	return e && e.total > 0 ? {done: Math.min(e.prontos || 0, e.total), total: e.total} : null;
};


const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// The capsule's two lines for whatever is in view: the title and step of a lone request, or a
// count with the one still moving named after it.
export const summaryOf = (visible) => {
	if (!visible.length) return null;
	if (visible.length === 1) {
		const r = visible[0];
		const lone = episodesOf(r);
		if (lone && r.etapa !== 'pronto') return {title: titleOf(r), line: `${lone.done} de ${lone.total} episódios`};
		return {title: titleOf(r), line: r.etapa === 'pronto' ? 'Pronto para assistir' : requestLine(r)};
	}
	const open = visible.filter(isOpen);
	const ready = visible.filter((r) => r.etapa === 'pronto');
	if (!open.length) {
		const two = ready.slice(0, 2).map(titleOf).join(', ');
		return {title: count(ready.length, 'pronto', 'prontos'), line: ready.length > 2 ? `${two} +${ready.length - 2}` : two};
	}
	const lead = open[0];
	const eps = episodesOf(lead);
	// eslint-disable-next-line no-nested-ternary
	const leadLine = lead.etapa === 'legenda' ? stageShort(lead.etapa) : eps ? `${titleOf(lead)} ${eps.done}/${eps.total}` : `${titleOf(lead)} ${stageShort(lead.etapa).toLowerCase()}`;
	return {
		title: [`${open.length} a caminho`, ready.length ? count(ready.length, 'pronto', 'prontos') : null].filter(Boolean).join(' · '),
		line: leadLine
	};
};

const kindOf = (list) => {
	if (list.every((r) => r.tipo === 'movie')) return ['filme', 'filmes'];
	if (list.every((r) => r.tipo !== 'movie')) return ['série', 'séries'];
	return ['título', 'títulos'];
};

const names = (list) => {
	const t = list.slice(0, 2).map(titleOf).join(', ');
	return list.length > 2 ? `${t} e mais ${list.length - 2}` : t;
};

// One passing notice for a burst of request news: several requests moving at once (a batch just
// sent, two films finishing together) read as one line instead of a queue of banners.
export const requestNotice = (news) => {
	// Something ready to play outranks a subtitle that arrived for another.
	const someReady = news.some((e) => e.request.etapa === 'pronto' && !e.subtitleArrived);
	const events = someReady ? news.filter((e) => !e.subtitleArrived) : news;
	const byId = new Map();
	events.forEach((e) => byId.set(e.request.pedido_id, e));
	const list = [...byId.values()];
	if (!list.length) return null;
	const key = `${list.map((e) => `${e.request.pedido_id}-${e.request.etapa}`).join('|')}-${Date.now()}`;
	if (list.length === 1) {
		const {request, subtitleArrived} = list[0];
		let body = requestLine(request);
		const eps = episodesOf(request);
		if (subtitleArrived) body = 'Legenda em português pronta';
		else if (request.etapa === 'pronto') body = 'Pronto para assistir';
		else if (eps) body = `${eps.done} de ${eps.total} episódios`;
		else if (request.detalhe) body = `${requestLine(request)} · ${request.detalhe}`;
		return {key, title: titleOf(request), body};
	}
	const reqs = list.map((e) => e.request);
	const ready = list.filter((e) => e.request.etapa === 'pronto' && !e.subtitleArrived).map((e) => e.request);
	const fresh = list.filter((e) => !e.previous).map((e) => e.request);
	const subs = list.filter((e) => e.subtitleArrived).map((e) => e.request);
	if (ready.length === list.length) {
		const [one, many] = kindOf(ready);
		return {key, title: `${ready.length} ${ready.length === 1 ? `${one} pronto` : `${many} prontos`}`, body: names(ready)};
	}
	if (fresh.length === list.length) return {key, title: `${fresh.length} pedidos recebidos`, body: names(fresh)};
	if (subs.length === list.length) return {key, title: 'Legendas em português prontas', body: names(subs)};
	const parts = [];
	if (ready.length) parts.push(count(ready.length, 'pronto', 'prontos'));
	if (fresh.length) parts.push(count(fresh.length, 'recebido', 'recebidos'));
	const moving = list.length - ready.length - fresh.length - subs.length;
	if (moving > 0) parts.push(count(moving, 'andou', 'andaram'));
	if (subs.length) parts.push(count(subs.length, 'legenda', 'legendas'));
	return {key, title: `${reqs.length} pedidos`, body: parts.join(' · ')};
};
