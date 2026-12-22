import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { RequireOwner } from '@/components/RequireOwner';
import { Notice } from '@/components/form';
import { Body, Chip, Screen, SectionHeader } from '@/components/ui';
import { friendlyError } from '@/lib/supabase';
import { allowCommenter, moderateComment, REPORT_REASONS, stopCommenter, useReportedComments } from '@/lib/liveModeration';
import { radius, space, useTheme } from '@/theme';

/** Ministry team: comments people reported during live services, and the people stopped from commenting. */
export default function LiveReports() {
  return (
    <RequireOwner title="Reported comments">
      <Reports />
    </RequireOwner>
  );
}

const count = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

function Reports() {
  const t = useTheme();
  const { items, stopped, error, reload } = useReportedComments(true);
  const [problem, setProblem] = useState('');
  const [stopping, setStopping] = useState<number | null>(null);

  const run = async (fn: () => Promise<unknown>) => {
    setProblem('');
    try {
      await fn();
      setStopping(null);
      await reload();
    } catch (e) {
      setProblem(friendlyError(e));
    }
  };

  return (
    <Screen>
      <Body muted style={{ marginBottom: space.md }}>
        You see what was reported and why, not who reported it. A comment reported by three people is hidden until you decide.
      </Body>
      {!!(problem || error) && <Notice kind="error">{problem || friendlyError(error)}</Notice>}
      {!items && !error && <ActivityIndicator color={t.accent} />}
      {items?.length === 0 && <Body muted>No reported comments.</Body>}
      {items?.map((c) => (
        <View key={c.id} style={[styles.item, { backgroundColor: t.surface, borderColor: c.waiting ? '#C62828' : t.border }]}>
          <View style={styles.head}>
            <Text style={{ color: t.text, fontWeight: '700', flex: 1 }}>{c.name}{c.is_team ? ' · AFM TEAM' : ''}</Text>
            <Text style={{ color: t.textMuted, fontSize: 13 }}>
              {new Date(c.created_at).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
            </Text>
          </View>
          <Text style={{ color: t.text, fontSize: 16, lineHeight: 23 }}>{c.body}</Text>
          <Text style={{ color: t.textMuted, fontSize: 13, marginTop: 4 }}>
            {[
              c.reports > 0 && `Reported by ${count(c.reports)}: ${REPORT_REASONS.filter((r) => c.reasons.includes(r.id)).map((r) => r.label.toLowerCase()).join(', ')}`,
              c.blocks > 0 && `Blocked by ${count(c.blocks)}`,
              c.hidden ? 'Hidden' : 'Showing',
            ].filter(Boolean).join(' · ')}
          </Text>
          <View style={styles.actions}>
            {(c.waiting || c.hidden) && <Chip label={c.hidden ? 'Show it again' : 'Keep it'} active={false} onPress={() => run(() => moderateComment(c.id, false))} />}
            {(c.waiting || !c.hidden) && <Chip label={c.hidden ? 'Keep it hidden' : 'Hide it'} active={false} onPress={() => run(() => moderateComment(c.id, true))} />}
            {!c.is_team && !c.stopped && stopping !== c.id && <Chip label={`Stop ${c.name} commenting`} active={false} onPress={() => setStopping(c.id)} />}
          </View>
          {stopping === c.id && (
            <View style={{ marginTop: space.sm }}>
              <Body>Stop {c.name} commenting? Their comments disappear for everyone and they can’t post more. They can still send prayer requests.</Body>
              <View style={styles.actions}>
                <Chip label="Stop them" active={false} onPress={() => run(() => stopCommenter(c.id))} />
                <Chip label="Cancel" active={false} onPress={() => setStopping(null)} />
              </View>
            </View>
          )}
        </View>
      ))}

      {stopped.length > 0 && <SectionHeader title="Stopped from commenting" />}
      {stopped.map((p) => (
        <View key={p.user_id} style={[styles.item, styles.person, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text style={{ color: t.text, fontWeight: '700', flex: 1 }}>{p.name}</Text>
          <Chip label="Allow again" active={false} onPress={() => run(() => allowCommenter(p.user_id))} />
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  item: { borderWidth: 1, borderRadius: radius.md, padding: space.md, marginBottom: space.sm },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  head: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm, marginBottom: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.sm },
});
