import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MarketCard, MarketingShell } from '@/components/web/MarketingShell';
import { BRAND } from '@/lib/brand';

export default function AboutPage() {
  return (
    <MarketingShell kicker="Product" title="About Circle">
      <Text style={styles.lede}>
        {BRAND.tagline} Circle makes invisible connections visible — mutuals, shared interests,
        communities, and real-world interactions — so discovering and building relationships feels
        natural.
      </Text>

      <MarketCard
        title="The problem"
        body="People have extensive networks but limited visibility into them. They don’t know who their friends know, where opportunities exist, or how to connect with people who share their interests."
      />
      <MarketCard
        title="What we built"
        body="Discover people through mutual connections. See how you’re connected. Ask for a trusted introduction. Grow your circle through real-world interactions — without a content feed, likes, or follower counts."
        accent="#22D3EE"
      />
      <MarketCard
        title="Privacy by design"
        body="Ghost mode lets friends-of-friends see Confidential instead of your name and profession — until a warm intro lands. You stay in control of your connections."
      />
      <MarketCard
        title="Open source"
        body="The client is public on GitHub so anyone can inspect how Circle works."
      />

      <View style={styles.quote}>
        <Text style={styles.quoteTxt}>“{BRAND.tagline} {BRAND.close}”</Text>
      </View>
    </MarketingShell>
  );
}

const styles = StyleSheet.create({
  lede: {
    color: '#CBD5E1',
    fontSize: 17,
    lineHeight: 27,
    marginBottom: 28,
  },
  quote: {
    marginTop: 18,
    borderLeftWidth: 3,
    borderLeftColor: '#22D3EE',
    paddingLeft: 16,
  },
  quoteTxt: {
    color: '#E2E8F0',
    fontSize: 18,
    fontStyle: 'italic',
    fontWeight: '600',
    lineHeight: 28,
  },
});
