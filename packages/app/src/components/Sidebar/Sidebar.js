import {memo, useCallback, useMemo} from 'react';
import $L from '@enact/i18n/$L';
import SpotlightContainerDecorator, {spotlightDefaultClass} from '@enact/spotlight/SpotlightContainerDecorator';
import {useSettings} from '../../context/SettingsContext';
import {useSeerr} from '../../context/SeerrContext';
import {useSyncPlay} from '../../context/SyncPlayContext';
import useWatchParty from '../../hooks/useWatchParty';
import {useServerMessages} from '../../context/ServerMessagesContext';
import {useAchievements} from '../../context/AchievementsContext';
import SeerrIcon from '../icons/SeerrIcon';
import SyncPlayIcon from '../icons/SyncPlayIcon';
import {CalendarIcon, FavoritesIcon, FriendsIcon, MyListIcon, GenresIcon, HomeIcon, LiveTvIcon, MessagesIcon, SearchIcon, SettingsIcon, ShuffleIcon, libraryNavIcon} from '../icons/navIcons';
import useClock from '../../hooks/useClock';
import {librariesForNav} from '../../utils/liveTvLibrary';
import {isKidsMode} from '../../utils/kidsMode';
import {shadowToCss, toCssColor, toCssColorWithAlpha} from '../../theme/themeSpec';
import {resolveOverlayColor} from '../../theme/overlayColors';
import {focusContentFromSidebar, rememberSidebarReturn} from '../../utils/navFocusTargets';
import {KEYS} from '../../utils/keys';
import SidebarItem from './SidebarItem';
import SidebarLibraries from './SidebarLibraries';
import SidebarUserButton from './SidebarUserButton';
import useSidebarExpansion from './useSidebarExpansion';
import {SidebarMusicCard} from '../MiniMusicPlayer/MiniMusicPlayer';

import css from './Sidebar.module.less';

// A library as a row of its own, for Show Libraries Individually. It holds the library itself
// rather than its id, since two servers, or two users of one server, can list the same id.
const SidebarLibraryItem = ({library, slot, onSelectLibrary}) => {
	const handleClick = useCallback(() => onSelectLibrary?.(library), [library, onSelectLibrary]);
	return <SidebarItem Icon={libraryNavIcon(library)} slot={slot} label={library.Name} onClick={handleClick} />;
};

const SidebarContainer = SpotlightContainerDecorator({
	enterTo: 'default-element',
	preserveId: true
}, 'nav');


// Up and down at the ends of the rail would otherwise leak out to whatever sits
// behind it, so those two presses get swallowed.
const trapVerticalEdges = (e) => {
	const items = Array.from(e.currentTarget.querySelectorAll('[data-spotlight-id], .spottable'))
		.filter(el => el.offsetParent !== null);
	if (items.length === 0) return;
	const focused = document.activeElement;
	const edge = e.keyCode === KEYS.UP ? items[0] : items[items.length - 1];
	if (focused === edge || edge.contains(focused)) {
		e.preventDefault();
		e.stopPropagation();
	}
};

const Sidebar = ({
	libraries = [],
	hasLiveTv = false,
	onHome,
	onSearch,
	onShuffle,
	onGenres,
	onFavorites,
	onMyList,
	onLiveTv,
	onDiscover,
	onCalendar,
	onSettings,
	onSelectLibrary,
	activeView = '',
	onUserMenu,
	onSyncPlay,
	onMessages,
	onFriends,
	music,
	onOpenMusic,
	hideForTrailer
}) => {
	const {settings, activeTheme} = useSettings();
	const {isEnabled: seerrEnabled, displayName, pluginInfo} = useSeerr();
	const {isInGroup} = useSyncPlay();
	const {room: watchPartyRoom} = useWatchParty();
	const {messages, unreadCount} = useServerMessages();
	const {socialAvailable, badgeCount: friendsBadge} = useAchievements();
	// The nav bar has always honoured this; the sidebar rendered the clock
	// whatever the setting said, and kept it ticking too.
	// Local build: the modern rail marks the current screen, focuses with a round chip and leaves
	// the clock to the corner capsule.
	const focusStyle = settings.sidebarRailStyle !== 'classic';
	const showClock = settings.showClock !== false && !focusStyle;
	const clock = useClock(showClock);
	const {expanded, librariesExpanded, toggleLibraries, handlers} = useSidebarExpansion();

	const showShuffle = settings.showShuffleButton !== false;
	const showGenres = settings.showGenresButton !== false;
	const showFavorites = settings.showFavoritesButton !== false;
	const kidsMode = isKidsMode(settings);
	// Local build: the per-profile watchlist (kept in Seerr) gets its own entry.
	const showMyList = !kidsMode && seerrEnabled && Boolean(onMyList) && settings.showMyListButton !== false;
	const showLiveTv = !kidsMode && settings.showLiveTvButton !== false && hasLiveTv;
	const showSeerr = !kidsMode && seerrEnabled && settings.showSeerrButton !== false;
	const showCalendar = !kidsMode && settings.showCalendarButton !== false && pluginInfo?.calendarAvailable === true;
	const showSyncPlay = !kidsMode && settings.syncplayEnabled !== false && settings.showSyncPlayButton !== false;
	const navLibraries = librariesForNav(libraries, showLiveTv, {hideLiveTv: kidsMode});
	const showLibraries = !kidsMode && settings.showLibrariesInToolbar !== false && navLibraries.length > 0;
	// Only with something to show, so the rail never has a row that does nothing.
	const showMessages = settings.showServerMessagesButton === true && messages.length > 0;
	// Only where the Achievement Badges plugin has friends switched on, so it never takes a
	// colour slot for a button that cant open.
	const showFriends = !kidsMode && socialAvailable && settings.showFriendsButton === true;

	const navStyle = useMemo(() => {
		// The rail paints the overlay color on every theme. Only the top bar clears
		// itself for themes that ask for a transparent nav surface.
		return {
			background: focusStyle ? 'linear-gradient(90deg, rgba(14, 16, 20, 0.9) 0%, rgba(14, 16, 20, 0.55) 55%, rgba(14, 16, 20, 0) 100%)' : 'transparent',
			backdropFilter: 'none',
			WebkitBackdropFilter: 'none',
			borderBottom: activeTheme.borders.navBorder
				? `${activeTheme.borders.navBorder.width}px solid ${toCssColor(activeTheme.borders.navBorder.color)}`
				: 'none',
			color: toCssColor(activeTheme.colors.onSurface),
			textShadow: activeTheme.textGlow.length ? activeTheme.textGlow.map(shadowToCss).join(', ') : 'none'
		};
	}, [activeTheme, focusStyle]);

	// The open rail is its own layer under the items, so it can fade and slide in on the compositor
	// instead of the whole rail repainting at once. The nav color tints a dark base rather than
	// standing alone, so even at a low opacity the labels never sit on the busy art behind.
	const railStyle = useMemo(() => {
		// The modern rail fades all the way out by its own edge, where the sidebar clips it, and the
		// scrim behind carries the dark on past it, so the panel melts into the screen with no line.
		if (focusStyle) return {background: 'linear-gradient(90deg, rgba(14, 16, 20, 0.98) 0%, rgba(14, 16, 20, 0.9) 60%, rgba(14, 16, 20, 0) 100%)'};
		const overlay = toCssColorWithAlpha(resolveOverlayColor(settings.navbarColor), (settings.navbarOpacity ?? 50) / 100);
		return {background: `linear-gradient(${overlay}, ${overlay}), rgba(10, 12, 20, 0.96)`};
	}, [focusStyle, settings.navbarColor, settings.navbarOpacity]);

	const handleNavKeyDown = useCallback((e) => {
		if (e.keyCode === KEYS.RIGHT) {
			e.preventDefault();
			e.stopPropagation();
			focusContentFromSidebar();
		} else if (e.keyCode === KEYS.UP || e.keyCode === KEYS.DOWN) {
			trapVerticalEdges(e);
		}
	}, []);

	// Focus arriving from outside the rail marks where right should bring it back to.
	const {onFocus: expandOnFocus} = handlers;
	const handleFocus = useCallback((e) => {
		if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) rememberSidebarReturn(e.relatedTarget);
		expandOnFocus(e);
	}, [expandOnFocus]);

	// Slots hand out the theme's nav color cycle in the order items actually
	// render, so hiding a button never doubles a color on its neighbours.
	let slot = 0;
	const nextSlot = () => {
		slot += 1;
		return slot;
	};

	return (
		<>
		<div className={`${css.scrim} ${focusStyle ? css.scrimFocus : ''} ${expanded && !hideForTrailer ? css.scrimShown : ''}`} aria-hidden="true" />
		<SidebarContainer
			className={`${css.sidebar} ${focusStyle ? css.focusStyle : ''} ${expanded ? css.expanded : ''} ${hideForTrailer ? css.trailerHidden : ''}`}
			style={navStyle}
			onKeyDown={handleNavKeyDown}
			onMouseEnter={handlers.onMouseEnter}
			onMouseLeave={handlers.onMouseLeave}
			onFocus={handleFocus}
			onBlur={handlers.onBlur}
			spotlightId="navbar"
		>
			<div className={css.rail} style={railStyle} aria-hidden="true" />
			<div className={css.userSection}>
				<SidebarUserButton onClick={onUserMenu} />
			</div>

			<div className={css.navSection}>
				<div className={css.navItems}>
					<SidebarItem Icon={HomeIcon} slot={nextSlot()} label={$L('Home')} current={activeView === 'home'} onClick={onHome} spotlightId="navbar-home" className={spotlightDefaultClass} />
					<SidebarItem Icon={SearchIcon} slot={nextSlot()} label={$L('Search')} current={activeView === 'search'} onClick={onSearch} />

					{showMyList && (
						<SidebarItem Icon={MyListIcon} slot={nextSlot()} label={$L('My List')} current={activeView === 'mylist'} onClick={onMyList} spotlightId="navbar-mylist" />
					)}

					{showShuffle && (
						<SidebarItem Icon={ShuffleIcon} slot={nextSlot()} label={$L('Shuffle')} onClick={onShuffle} />
					)}

					{showGenres && (
						<SidebarItem Icon={GenresIcon} slot={nextSlot()} label={$L('Genres')} current={activeView === 'genres'} onClick={onGenres} />
					)}

					{showFavorites && (
						<SidebarItem Icon={FavoritesIcon} slot={nextSlot()} label={$L('Favorites')} current={activeView === 'favorites'} onClick={onFavorites} />
					)}

					{showLiveTv && (
						<SidebarItem Icon={LiveTvIcon} slot={nextSlot()} label={$L('Live TV')} onClick={onLiveTv} />
					)}

					{showSeerr && (
						<SidebarItem Icon={SeerrIcon} slot={nextSlot()} label={displayName} current={activeView === 'discover'} onClick={onDiscover} />
					)}

					{showCalendar && (
						<SidebarItem Icon={CalendarIcon} slot={nextSlot()} label={$L('Calendar')} current={activeView === 'calendar'} onClick={onCalendar} />
					)}

					{showSyncPlay && (
						<SidebarItem Icon={SyncPlayIcon} slot={nextSlot()} label={$L('Watch Parties')} onClick={onSyncPlay} active={Boolean(watchPartyRoom) || isInGroup} />
					)}

					{showLibraries && (settings.showLibrariesIndividually === true ? (
						navLibraries.map((library) => (
							<SidebarLibraryItem
								key={`${library._serverId || ''}:${library._serverUserId || ''}:${library.Id}`}
								library={library}
								slot={nextSlot()}
								onSelectLibrary={onSelectLibrary}
							/>
						))
					) : (
						<SidebarLibraries
							libraries={navLibraries}
							slot={nextSlot()}
							expanded={librariesExpanded}
							onToggle={toggleLibraries}
							onSelectLibrary={onSelectLibrary}
						/>
					))}

					{showMessages && (
						<SidebarItem Icon={MessagesIcon} slot={nextSlot()} label={$L('Messages')} onClick={onMessages} spotlightId="navbar-messages" badge={unreadCount} />
					)}
					{showFriends && (
						<SidebarItem Icon={FriendsIcon} slot={nextSlot()} label={$L('Friends')} onClick={onFriends} spotlightId="navbar-friends" badge={friendsBadge} />
					)}

					<SidebarItem Icon={SettingsIcon} slot={nextSlot()} label={$L('Settings')} current={activeView === 'settings'} onClick={onSettings} spotlightId="navbar-settings" />

					{music && <SidebarMusicCard item={music.item} paused={music.paused} expanded={expanded} onOpen={onOpenMusic} />}
				</div>
			</div>

			{showClock && (
				<div className={css.footerSection}>
					<div className={css.clock}>{clock}</div>
				</div>
			)}
		</SidebarContainer>
		</>
	);
};

export default memo(Sidebar);
