import React from 'react';
import { OnboardingJourney } from '@/components/onboarding/OnboardingJourney';

/** After profile setup: profile reveal and the interactive orbit walkthrough. */
export default function LayersIntroScreen() {
  return <OnboardingJourney mode="first" />;
}
