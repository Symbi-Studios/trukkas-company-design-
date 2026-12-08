import React from 'react';
import { Icon } from '../../assets/icons/Icon';
import { Avatar } from '../core/Avatar';
import { SearchField } from '../forms/SearchField';
import { DropdownMenu } from '../feedback/DropdownMenu';
import { ThemeToggle } from './ThemeToggle';
import { WorkspaceSearchResults } from './WorkspaceSearchResults';

const RESULTS_ID = 'tk-global-search-results';

/**
 * Sticky application bar: menu toggle, global search, system health, notifications, account.
 * `searchResults` ([{ section, total, items: [{ key, icon, label, meta, tag }] }]) opens a
 * results dropdown under the search while it has text; picking a row calls `onSearchSelect(item)`.
 */
export function TopBar({ onMenu, searchPlaceholder = 'Search jobs, trucks, companies, exporters...',
                         health = 'System Health', notifications = 0, user, role, style,
                         searchValue, onSearch, searchResults, searchLoading, searchUnavailable, onSearchSelect,
                         onNotifications, onViewProfile, onFeedback, onLogout, avatarSrc }: TopBarProps) {
  const [accountOpen, setAccountOpen] = React.useState(false);
  const accountRef = React.useRef<HTMLDivElement>(null);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [active, setActive] = React.useState(0);
  const searchRef = React.useRef<HTMLDivElement>(null);
  const hasQuery = !!searchValue?.trim();
  const hits = searchLoading ? [] : (searchResults || []).flatMap((group) => group.items);
  const showResults = searchOpen && hasQuery && (!!searchResults || !!searchLoading);

  React.useEffect(() => { setActive(0); }, [searchValue, searchResults]);

  React.useEffect(() => {
    function focusOnShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchRef.current?.querySelector('input')?.focus();
      }
    }
    function closeOnOutsideClick(event: PointerEvent) {
      if (!searchRef.current?.contains(event.target as Node | null)) setSearchOpen(false);
    }
    document.addEventListener('keydown', focusOnShortcut);
    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => {
      document.removeEventListener('keydown', focusOnShortcut);
      document.removeEventListener('pointerdown', closeOnOutsideClick);
    };
  }, []);

  function pick(item?: TopBarSearchItem) {
    if (!item) return;
    setSearchOpen(false);
    searchRef.current?.querySelector('input')?.blur();
    onSearchSelect?.(item);
  }

  function onSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') { setSearchOpen(false); return; }
    if (!showResults || hits.length === 0) return;
    if (event.key === 'ArrowDown') { event.preventDefault(); setActive((i) => (i + 1) % hits.length); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive((i) => (i - 1 + hits.length) % hits.length); }
    else if (event.key === 'Enter') { event.preventDefault(); pick(hits[active] ?? hits[0]); }
  }

  React.useEffect(() => {
    if (!accountOpen) return undefined;
    function closeOnOutsideClick(event: PointerEvent) {
      if (!accountRef.current?.contains(event.target as Node | null)) setAccountOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setAccountOpen(false);
    }
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [accountOpen]);

  return (
    <header className="tk-topbar" style={{
      display: 'flex', alignItems: 'center', gap: 16, height: 'var(--tk-h-topbar)',
      padding: '0 var(--tk-page-gutter)', background: 'var(--tk-surface)',
      borderBottom: '1px solid var(--tk-line)', ...style,
    }}>
      {onMenu && (
        <button className="tk-topbar-menu" type="button" onClick={onMenu} aria-label="Toggle navigation"
          style={{ width: 34, height: 34, display: 'grid', placeItems: 'center', cursor: 'pointer',
                   borderRadius: 'var(--tk-r-sm)', border: '1px solid var(--tk-line-strong)',
                   background: 'var(--tk-surface)', color: 'var(--tk-ink-500)' }}>
          <Icon name="menu" size={16} />
        </button>
      )}
      <div ref={searchRef} className="tk-global-search" style={{ position: 'relative', flex: '0 1 440px', minWidth: 0 }}>
        <SearchField variant="global" placeholder={searchPlaceholder} value={searchValue}
          onChange={(event) => { setSearchOpen(true); onSearch?.(event); }}
          onFocus={() => setSearchOpen(true)} onKeyDown={onSearchKeyDown}
          role="combobox" aria-expanded={showResults} aria-controls={RESULTS_ID} aria-autocomplete="list"
          aria-activedescendant={showResults && hits.length ? `${RESULTS_ID}-${Math.min(active, hits.length - 1)}` : undefined} />
        {showResults && <WorkspaceSearchResults id={RESULTS_ID} groups={searchResults || []} query={searchValue ?? ''} loading={searchLoading}
          unavailable={searchUnavailable} active={active} onActivate={setActive} onSelect={pick} />}
      </div>
      <div className="tk-topbar-spacer" style={{ flex: 1 }} />
      <button className="tk-topbar-notifications" type="button" aria-label={notifications > 0 ? `Notifications, ${notifications} unread` : 'Notifications'} onClick={onNotifications}
        style={{ position: 'relative', width: 38, height: 38, display: 'grid', placeItems: 'center',
                 border: 0, background: 'transparent', cursor: 'pointer', color: 'var(--tk-ink-500)' }}>
        <Icon name="bell" size={20} aria-hidden="true" />
        {notifications > 0 && (
          <span aria-hidden="true" style={{ position: 'absolute', top: 2, right: 2, minWidth: 17, height: 17, padding: '0 4px',
                         borderRadius: 999, background: 'var(--tk-danger-solid)', color: '#fff',
                         font: '600 10px/17px var(--tk-font-sans)', textAlign: 'center', fontVariantNumeric: 'tabular-nums', boxShadow: '0 0 0 2px var(--tk-surface)' }}>{notifications > 99 ? '99+' : notifications}</span>
        )}
      </button>
      {health && (
        <span className="tk-topbar-health" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, height: 36, padding: '0 14px',
                       borderRadius: 'var(--tk-r-md)', border: '1px solid var(--tk-line-strong)',
                       font: '500 13px/1 var(--tk-font-sans)', color: 'var(--tk-ink-700)' }}>
          <span style={{ width: 8, height: 8, borderRadius: 999, background: 'var(--tk-success)' }} />
          {health}
        </span>
      )}
      <ThemeToggle compact />
      <div ref={accountRef} className="tk-topbar-account-wrap" style={{ position: 'relative' }}>
        <button className="tk-topbar-account" type="button" onClick={() => setAccountOpen((open) => !open)}
          aria-label={user ? `Account menu for ${user}` : 'Account menu'} aria-haspopup="menu" aria-expanded={accountOpen}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 10, border: 0,
                   background: accountOpen ? 'var(--tk-surface-sunk)' : 'transparent', cursor: 'pointer',
                   padding: '5px 7px', borderRadius: 'var(--tk-r-md)' }}>
          <Avatar name={user} src={avatarSrc} square size={34} tone="var(--tk-blue-solid)" />
          <span className="tk-topbar-account-copy" style={{ textAlign: 'left', lineHeight: 1.25 }}>
            <span style={{ display: 'block', font: '600 14px var(--tk-font-sans)', color: 'var(--tk-ink-900)' }}>{user}</span>
            <span style={{ display: 'block', font: '400 12px var(--tk-font-sans)', color: 'var(--tk-ink-400)' }}>{role}</span>
          </span>
          <Icon name={accountOpen ? 'chevron-up' : 'chevron-down'} size={16} color="var(--tk-ink-400)" />
        </button>
        {accountOpen && (
          <div style={{ position: 'absolute', right: 0, top: 'calc(100% + 8px)' }}>
            <DropdownMenu width={224} label="Account" onClose={() => setAccountOpen(false)} items={[
              { section: 'Account' },
              { label: 'View profile', icon: 'user-round', onClick: () => { setAccountOpen(false); onViewProfile?.(); } },
              ...(onFeedback ? [{ label: 'Send feedback', icon: 'message-square-heart', onClick: () => { setAccountOpen(false); onFeedback(); } }] : []),
              { divider: true },
              { label: 'Log out', icon: 'log-out', tone: 'danger', onClick: () => { setAccountOpen(false); onLogout?.(); } },
            ]} />
          </div>
        )}
      </div>
    </header>
  );
}

/**
 * @startingPoint section="Navigation" subtitle="Console top bar" viewport="700x90"
 */
export interface TopBarSearchItem {
  key: string;
  label: string;
  meta?: string;
  /** short status shown at the row's right edge */
  tag?: string;
  icon?: string;
  [extra: string]: unknown;
}
export interface TopBarSearchGroup { section: string; total: number; items: TopBarSearchItem[] }
export interface TopBarProps {
  onMenu?: () => void;
  onNotifications?: () => void;
  onViewProfile?: () => void;
  onFeedback?: () => void;
  onLogout?: () => void;
  searchPlaceholder?: string;
  searchValue?: string;
  onSearch?: (event: React.ChangeEvent<HTMLInputElement>) => void;
  /** grouped hits shown in a dropdown under the search while it has text */
  searchResults?: TopBarSearchGroup[];
  /** nothing has come back yet: the dropdown says "Searching…" */
  searchLoading?: boolean;
  /** one or more sources failed: the dropdown says some results couldn't be loaded */
  searchUnavailable?: boolean;
  onSearchSelect?: (item: TopBarSearchItem) => void;
  /** label beside the green dot; pass null to hide the pill */
  health?: React.ReactNode;
  notifications?: number;
  user?: string;
  role?: string;
  /** optional photo URL for the account avatar; initials are shown when omitted */
  avatarSrc?: string;
  style?: React.CSSProperties;
}
