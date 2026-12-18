import React from 'react';
import { OnboardingJourney } from '@/components/onboarding/OnboardingJourney';

/** Replay of the first-run walkthrough from Profile. Demo only. */
export default function WalkthroughScreen() {
  return <OnboardingJourney mode="replay" />;
}
