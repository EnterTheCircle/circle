import React from 'react';
import { CircleQuickGuide } from '@/components/CircleQuickGuide';
import { WelcomeOverlay } from '@/components/web/CircleGuide';
import { useApp } from '@/context/AppContext';

/**
 * Help host — ? opens a pictorial guide (orbit + Known→Circle + tabs).
 * Welcome overlay still used for first-run when tourMode === 'welcome'.
 */
export function TourHost() {
  const { tourMode, profile, startTour, dismissTour } = useApp();

  if (tourMode === 'welcome') {
    const name = profile.name?.trim().split(/\s+/)[0] || 'there';
    return <WelcomeOverlay name={name} onTour={startTour} onSkip={dismissTour} />;
  }

  if (tourMode !== 'tour') return null;

  return <CircleQuickGuide onClose={dismissTour} />;
}
