'use client';

import type { ReactNode } from 'react';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Logo } from './Logo';

export interface SidebarItem {
  id: string;
  label: string;
  icon: ReactNode;
  active?: boolean;
  badge?: number | string;
  onClick: () => void;
}

export function Sidebar({
  collapsed,
  onToggleCollapse,
  items,
  footerSlot,
  brandHref,
  sectionLabel,
}: {
  collapsed: boolean;
  onToggleCollapse: () => void;
  items: SidebarItem[];
  footerSlot?: ReactNode;
  brandHref: string;
  sectionLabel?: string;
}) {
  return (
    <aside className={`cf-sidebar${collapsed ? ' is-collapsed' : ''}`}>
      <div className="cf-sidebar-head">
        <Logo href={brandHref} inverted compact={collapsed} />
        <button
          type="button"
          className="cf-sidebar-toggle"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? (
            <PanelLeftOpen size={18} className="cf-flip-rtl" aria-hidden />
          ) : (
            <PanelLeftClose size={18} className="cf-flip-rtl" aria-hidden />
          )}
        </button>
      </div>

      {sectionLabel && !collapsed && (
        <div className="cf-sidebar-label">{sectionLabel}</div>
      )}

      <nav className="cf-sidebar-nav" aria-label={sectionLabel ?? 'Workspace'}>
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            title={collapsed ? item.label : undefined}
            aria-current={item.active ? 'page' : undefined}
            onClick={item.onClick}
            className={`cf-sidebar-item${item.active ? ' is-active' : ''}`}
          >
            <span className="cf-sidebar-icon" aria-hidden="true">
              {item.icon}
            </span>
            {!collapsed && (
              <>
                <span className="cf-sidebar-text">{item.label}</span>
                {item.badge !== undefined && (
                  <span className="cf-sidebar-badge">{item.badge}</span>
                )}
              </>
            )}
          </button>
        ))}
      </nav>

      {footerSlot && <div className="cf-sidebar-foot">{footerSlot}</div>}
    </aside>
  );
}
