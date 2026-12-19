import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { KeyboardScreen } from '@/components/KeyboardScreen';
import { Input, PrimaryButton } from '@/components/ui';
import { Colors, Radii, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { api, type CustomTopicDto, type RefinedTopicDto } from '@/lib/api';
import { getApiToken } from '@/lib/circleAuth';

const RAW_MAX = 200;
const RULES_MAX = 400;

const FLAG_COPY: Record<string, string> = {
  vague: 'A bit vague',
  too_broad: 'Too broad: almost anything would get in.',
  too_narrow: 'Very narrow: few people could write.',
  duplicate_builtin: 'Same as a built-in topic',
};

type Step = 'idle' | 'typing' | 'review' | 'rules';

export default function OpenToTopicsScreen() {
  const router = useRouter();
  const { showToast } = useApp();
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [max, setMax] = useState(3);
  const [topics, setTopics] = useState<CustomTopicDto[]>([]);
  const [step, setStep] = useState<Step>('idle');
  const [raw, setRaw] = useState('');
  const [refined, setRefined] = useState<RefinedTopicDto | null>(null);
  const [rules, setRules] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editingRules, setEditingRules] = useState<string | null>(null);
  const [rulesDraft, setRulesDraft] = useState('');

  const load = useCallback(async () => {
    const token = await getApiToken();
    if (!token) {
      setLoading(false);
      return;
    }
    const res = await api.customTopics(token);
    if (res.ok) {
      setEnabled(res.enabled);
      setTopics(res.topics);
      setMax(res.max || 3);
    }
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const resetAdd = () => {
    setStep('idle');
    setRaw('');
    setRefined(null);
    setRules('');
    setError('');
  };

  const refine = async () => {
    const text = raw.trim();
    if (text.length < 3 || busy) return;
    setBusy(true);
    setError('');
    try {
      const token = await getApiToken();
      if (!token) return;
      const res = await api.refineCustomTopic(token, text);
      if (!res.ok) {
        setError(res.error || 'Couldn’t tidy that up. Try again.');
        return;
      }
      setRefined(res.topic);
      setStep('review');
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!refined || busy) return;
    setBusy(true);
    setError('');
    try {
      const token = await getApiToken();
      if (!token) return;
      const res = await api.createCustomTopic(token, {
        raw: refined.raw,
        label: refined.label,
        definition: refined.definition,
        inScope: refined.inScope,
        outOfScope: refined.outOfScope,
        rulesText: rules.trim(),
      });
      if (!res.ok) {
        setError(res.error || 'Couldn’t save. Try again.');
        return;
      }
      setTopics((prev) => [...prev, res.topic]);
      showToast(`Now open to ${res.topic.label}.`, { tone: 'warm' });
      resetAdd();
    } finally {
      setBusy(false);
    }
  };

  const saveRules = async (topic: CustomTopicDto) => {
    if (busy) return;
    setBusy(true);
    try {
      const token = await getApiToken();
      if (!token) return;
      const res = await api.updateCustomTopic(token, topic.id, { rulesText: rulesDraft.trim() });
      if (!res.ok) {
        showToast(res.error || 'Couldn’t save your rules.', { tone: 'error' });
        return;
      }
      setTopics((prev) => prev.map((t) => (t.id === topic.id ? res.topic : t)));
      setEditingRules(null);
      showToast('Rules saved', { tone: 'warm' });
    } finally {
      setBusy(false);
    }
  };

  const remove = (topic: CustomTopicDto) => {
    Alert.alert('Remove topic?', `People won’t be able to write to you about ${topic.label} anymore.`, [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            const token = await getApiToken();
            if (!token) return;
            const res = await api.deleteCustomTopic(token, topic.id);
            if (!res.ok) {
              showToast(res.error || 'Couldn’t remove it.', { tone: 'error' });
              return;
            }
            setTopics((prev) => prev.filter((t) => t.id !== topic.id));
          })();
        },
      },
    ]);
  };

  if (loading) {
    return (
      <View style={[styles.screen, styles.center]}>
        <ActivityIndicator color={Colors.accent} />
      </View>
    );
  }

  if (!enabled) {
    return (
      <View style={[styles.screen, styles.center, { padding: Spacing.lg }]}>
        <Text style={styles.sub}>Your own Pulse topics aren’t on for your account yet.</Text>
      </View>
    );
  }

  const canAdd = topics.length < max;

  return (
    <KeyboardScreen
      style={styles.screen}
      contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 48, gap: 14 }}
    >
      <Text style={styles.sub}>
        Say what people outside your Circle can write to you about, in your own words. Notes that don’t
        fit are held for you instead of delivered.
      </Text>

      <Pressable
        onPress={() => router.push('/pulse-held')}
        style={styles.heldRow}
        accessibilityRole="button"
        accessibilityLabel="Held for you"
      >
        <Ionicons name="file-tray-outline" size={18} color={Colors.accent} />
        <Text style={styles.heldTxt}>Held for you</Text>
        <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
      </Pressable>

      {topics.map((t) => (
        <View key={t.id} style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>{t.label}</Text>
            <Pressable
              onPress={() => remove(t)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${t.label}`}
            >
              <Ionicons name="trash-outline" size={17} color={Colors.textMuted} />
            </Pressable>
          </View>
          <Text style={styles.def}>{t.definition}</Text>
          <ScopeList title="Good notes" items={t.inScope} good />
          <ScopeList title="Not for" items={t.outOfScope} />
          {editingRules === t.id ? (
            <>
              <Text style={styles.fieldLabel}>Anything to add? Who should and shouldn’t write?</Text>
              <Input
                value={rulesDraft}
                onChangeText={setRulesDraft}
                multiline
                maxLength={RULES_MAX}
                placeholder="Seed founders only. No fund LP asks."
                style={styles.multi}
              />
              <Text style={styles.helper}>Your words are used as written.</Text>
              <View style={styles.row}>
                <PrimaryButton
                  title="Cancel"
                  variant="ghost"
                  onPress={() => setEditingRules(null)}
                  style={styles.flex}
                />
                <PrimaryButton
                  title={busy ? 'Saving…' : 'Save rules'}
                  onPress={() => void saveRules(t)}
                  disabled={busy}
                  style={styles.flex}
                />
              </View>
            </>
          ) : (
            <Pressable
              onPress={() => {
                setEditingRules(t.id);
                setRulesDraft(t.rulesText || '');
              }}
              style={styles.rulesRow}
              accessibilityRole="button"
              accessibilityLabel="Edit my rules"
            >
              <Text style={styles.fieldLabel}>My rules</Text>
              <Text style={[styles.rulesTxt, !t.rulesText && styles.rulesEmpty]}>
                {t.rulesText || 'None yet. Tap to add who should and shouldn’t write.'}
              </Text>
            </Pressable>
          )}
        </View>
      ))}

      {step === 'idle' ? (
        canAdd ? (
          <PrimaryButton
            title="Add your own topic"
            icon="add"
            variant="secondary"
            onPress={() => setStep('typing')}
          />
        ) : (
          <Text style={styles.helper}>You can have up to {max} of your own topics.</Text>
        )
      ) : null}

      {step === 'typing' ? (
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>What are you open to?</Text>
          <Input
            value={raw}
            onChangeText={setRaw}
            maxLength={RAW_MAX}
            multiline
            placeholder="e.g. angel checks for climate hardware founders"
            style={styles.multi}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.row}>
            <PrimaryButton title="Cancel" variant="ghost" onPress={resetAdd} style={styles.flex} />
            <PrimaryButton
              title={busy ? 'Tidying…' : 'Next'}
              onPress={() => void refine()}
              disabled={busy || raw.trim().length < 3}
              style={styles.flex}
            />
          </View>
        </View>
      ) : null}

      {(step === 'review' || step === 'rules') && refined ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{refined.label}</Text>
          <Text style={styles.def}>{refined.definition}</Text>
          {refined.flags
            .filter((f) => FLAG_COPY[f])
            .map((f) => (
              <Text key={f} style={styles.flag}>
                {f === 'too_broad' ? FLAG_COPY[f] : refined.why || FLAG_COPY[f]}
              </Text>
            ))}
          <ScopeList title="Good notes" items={refined.inScope.slice(0, 3)} good />
          <ScopeList title="Not for" items={refined.outOfScope.slice(0, 3)} />
          {step === 'review' ? (
            <View style={styles.row}>
              <PrimaryButton
                title="Edit"
                variant="ghost"
                onPress={() => setStep('typing')}
                style={styles.flex}
              />
              <PrimaryButton title="Looks right" onPress={() => setStep('rules')} style={styles.flex} />
            </View>
          ) : (
            <>
              <Text style={styles.fieldLabel}>Anything to add? Who should and shouldn’t write?</Text>
              <Input
                value={rules}
                onChangeText={setRules}
                multiline
                maxLength={RULES_MAX}
                placeholder="Optional"
                style={styles.multi}
              />
              <Text style={styles.helper}>
                Your words are used as written. Example: Seed founders only. No fund LP asks.
              </Text>
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <View style={styles.row}>
                <PrimaryButton title="Back" variant="ghost" onPress={() => setStep('review')} style={styles.flex} />
                <PrimaryButton
                  title={busy ? 'Saving…' : 'Save'}
                  onPress={() => void save()}
                  disabled={busy}
                  style={styles.flex}
                />
              </View>
            </>
          )}
        </View>
      ) : null}
    </KeyboardScreen>
  );
}

function ScopeList({ title, items, good }: { title: string; items: string[]; good?: boolean }) {
  if (!items.length) return null;
  return (
    <View style={styles.scope}>
      <Text style={styles.scopeTitle}>{title}</Text>
      {items.map((x) => (
        <View key={x} style={styles.scopeItem}>
          <Ionicons
            name={good ? 'checkmark' : 'close'}
            size={13}
            color={good ? Colors.success : Colors.textMuted}
            style={styles.scopeIcon}
          />
          <Text style={styles.scopeTxt}>{x}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  sub: { color: Colors.textSecondary, fontSize: 14, lineHeight: 20 },
  heldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: Radii.md,
    backgroundColor: Colors.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  heldTxt: { flex: 1, color: Colors.text, fontSize: 15, fontWeight: '600' },
  card: {
    padding: 14,
    borderRadius: Radii.md,
    backgroundColor: Colors.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderStrong,
    gap: 10,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { color: Colors.accent, fontSize: 16, fontWeight: '700', flexShrink: 1 },
  def: { color: Colors.text, fontSize: 14, lineHeight: 20 },
  flag: { color: Colors.warning, fontSize: 13 },
  scope: { gap: 4 },
  scopeTitle: {
    color: Colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  scopeItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  scopeIcon: { marginTop: 3 },
  scopeTxt: { flex: 1, color: Colors.textSecondary, fontSize: 13, lineHeight: 19 },
  fieldLabel: { color: Colors.textSecondary, fontSize: 13, fontWeight: '600' },
  multi: { minHeight: 64, textAlignVertical: 'top' },
  helper: { color: Colors.textMuted, fontSize: 12, lineHeight: 17 },
  error: { color: Colors.danger, fontSize: 13 },
  row: { flexDirection: 'row', gap: 10 },
  rulesRow: { gap: 4, paddingTop: 2 },
  rulesTxt: { color: Colors.text, fontSize: 14, lineHeight: 20 },
  rulesEmpty: { color: Colors.textMuted },
});
