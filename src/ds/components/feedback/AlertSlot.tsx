'use client';
import React from 'react';

/**
 * Page-level error and warning banners (`<Banner page>`) render into a full-width bar
 * under the top bar. AppShell provides the slot; Modal and other overlays mark their
 * content as inline so banners there stay in place.
 */
export const AlertSlotContext = React.createContext<HTMLElement | null>(null);
export const InlineAlertContext = React.createContext(false);

/** Wrap overlay content so banners inside it stay inline. */
export function InlineAlerts({ children }: { children?: React.ReactNode }) {
  return <InlineAlertContext.Provider value>{children}</InlineAlertContext.Provider>;
}
