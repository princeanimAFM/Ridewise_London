import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '@/lib/auth';
import { friendlyError } from '@/lib/supabase';
import { type LiveMessage, type LiveSession, sendLiveMessage, useLiveMessages } from '@/lib/liveService';
import { agreeToRules, blockAuthor, moderateComment, REPORT_REASONS, reportComment, rulesAgreed, stopCommenter, useMyFilters, useReportedComments } from '@/lib/liveModeration';
import { Notice } from './form';
import { Body, Button, Chip } from './ui';
import { radius, space, useTheme } from '@/theme';

/** Comments and private prayer requests under the live video, while a service is live. */
export function LiveChat({ session }: { session: LiveSession }) {
  const t = useTheme();
  const { session: auth, profile } = useAuth();
  const { messages, add, remove } = useLiveMessages(session.id);
  const [tab, setTab] = useState<'comment' | 'prayer'>('comment');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [menu, setMenu] = useState<number | null>(null); // the comment whose menu is open
  const [note, setNote] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showBlocked, setShowBlocked] = useState(false);
  const isTeam = !!profile?.is_admin;
  const me = auth?.user.id;
  const mine = useMyFilters(me);
  const { waiting, reload: reloadReported } = useReportedComments(isTeam);

  useEffect(() => {
    rulesAgreed().then(setAgreed);
  }, []);

  const comments = messages
    .filter((m) => m.kind === 'comment' && !m.hidden && !mine.blocked.some((b) => b.blocked === m.user_id) && !mine.reported.includes(m.id))
    .slice(-60);
  const myPrayers = messages.filter((m) => m.kind === 'prayer' && m.user_id === me);

  const post = async () => {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    setError('');
    setNote('');
    setSent(false);
    try {
      add(await sendLiveMessage(session.id, tab, body));
      setText('');
      if (tab === 'prayer') setSent(true);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  // The rules come up once, before the first comment (prayer requests are private).
  const send = () => {
    if (!text.trim()) return;
    if (tab === 'comment' && !agreed) return setShowRules(true);
    return post();
  };

  /** Runs something from a comment's menu, then closes the menu. */
  const act = async (fn: () => Promise<unknown>, done: string) => {
    setError('');
    setNote('');
    try {
      await fn();
      setNote(done);
      setMenu(null);
    } catch (e) {
      setError(friendlyError(e));
    }
  };

  return (
    <View style={[styles.box, { backgroundColor: t.surface, borderColor: t.border }]}>
      <View style={styles.tabs}>
        <Chip label="Comments" active={tab === 'comment'} onPress={() => { setTab('comment'); setError(''); }} />
        <Chip label="Prayer request" active={tab === 'prayer'} onPress={() => { setTab('prayer'); setError(''); setNote(''); setShowRules(false); }} />
      </View>

      {tab === 'comment' ? (
        <View style={styles.list}>
          {isTeam && waiting > 0 && (
            <Button label={`${waiting} reported comment${waiting === 1 ? '' : 's'} to check`} icon="flag-outline" variant="outline" onPress={() => router.push('/live-reports')} style={{ marginBottom: space.xs }} />
          )}
          {comments.length === 0 && <Body muted>No comments yet. Say hello and where you're watching from.</Body>}
          {comments.map((m) => (
            <View key={m.id} style={styles.comment}>
              <View style={styles.commentRow}>
                <Pressable onLongPress={m.user_id === me ? undefined : () => setMenu(m.id)} style={{ flex: 1 }}>
                  <Text style={{ color: t.text, lineHeight: 21 }}>
                    <Text style={{ fontWeight: '700', color: m.is_team ? t.accent : t.text }}>{m.name}</Text>
                    {m.is_team ? <Text style={{ color: t.accent, fontSize: 12, fontWeight: '700' }}> · AFM TEAM</Text> : null}
                    {'  '}
                    {m.body}
                  </Text>
                </Pressable>
                {m.user_id !== me && (
                  <Pressable onPress={() => setMenu(menu === m.id ? null : m.id)} hitSlop={12} accessibilityRole="button" accessibilityLabel={isTeam ? `Hide or stop ${m.name}` : `Report or block ${m.name}`}>
                    <Ionicons name="ellipsis-horizontal" size={18} color={t.textMuted} />
                  </Pressable>
                )}
              </View>
              {menu === m.id && (
                <CommentMenu
                  m={m}
                  isTeam={isTeam}
                  signedIn={!!auth}
                  onClose={() => setMenu(null)}
                  onReport={(reason) => act(async () => { await reportComment(m.id, reason); await mine.reload(); }, 'Thank you. The ministry team will check that comment, and you won’t see it any more.')}
                  onBlock={() => act(async () => { await blockAuthor(m.id); await mine.reload(); }, `You won’t see comments from ${m.name} any more. You can undo this below.`)}
                  onHide={() => act(async () => { await moderateComment(m.id, true); remove(m.id); await reloadReported(); }, 'Hidden from everyone.')}
                  onStop={() => act(async () => {
                    await stopCommenter(m.id);
                    for (const x of messages) if (x.kind === 'comment' && x.user_id === m.user_id) remove(x.id);
                    await reloadReported();
                  }, `${m.name} can’t comment any more. To undo this, open Reported comments in the Owner Dashboard.`)}
                />
              )}
            </View>
          ))}
          {mine.blocked.length > 0 && (
            <View style={{ marginTop: space.xs }}>
              <Text onPress={() => setShowBlocked((v) => !v)} accessibilityRole="button" style={{ color: t.textMuted, fontSize: 13 }}>
                You’ve blocked {mine.blocked.length} {mine.blocked.length === 1 ? 'person' : 'people'} · <Text style={{ fontWeight: '700' }}>{showBlocked ? 'Close' : 'Change'}</Text>
              </Text>
              {showBlocked && mine.blocked.map((b) => (
                <View key={b.blocked} style={styles.blockedRow}>
                  <Text style={{ color: t.text, flex: 1 }}>{b.name}</Text>
                  <Chip label="Unblock" active={false} onPress={() => act(() => mine.unblock(b.blocked), `You’ll see comments from ${b.name} again.`)} />
                </View>
              ))}
            </View>
          )}
        </View>
      ) : (
        <View style={styles.list}>
          <View style={styles.privacy}>
            <Ionicons name="lock-closed" size={14} color={t.textMuted} />
            <Text style={{ color: t.textMuted, flex: 1 }}>Only the ministry team sees your prayer request. They'll pray with you during the service.</Text>
          </View>
          {sent && <Notice kind="success">Sent. The ministry team will pray with you.</Notice>}
          {myPrayers.map((m) => (
            <View key={m.id} style={[styles.mine, { borderColor: t.border }]}>
              <Text style={{ color: t.text }}>{m.body}</Text>
              <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 2 }}>Sent ✓</Text>
            </View>
          ))}
        </View>
      )}

      {!!note && <Notice kind="success">{note}</Notice>}
      {!!error && <Notice kind="error">{error}</Notice>}

      {showRules && tab === 'comment' && (
        <View style={[styles.panel, { borderColor: t.accent }]}>
          <Text style={{ color: t.text, fontWeight: '700', fontSize: 16 }}>Before your first comment</Text>
          <Body style={{ marginVertical: space.xs }}>
            Everyone watching sees comments, with your first name. Please be kind: no insults, hate, sexual content, scams or adverts. The ministry team removes comments like that and stops people who post them.
          </Body>
          <View style={styles.row}>
            <Button label="Cancel" variant="outline" onPress={() => setShowRules(false)} style={{ flex: 1 }} />
            <Button label="I agree" onPress={() => { agreeToRules(); setAgreed(true); setShowRules(false); post(); }} style={{ flex: 1 }} />
          </View>
        </View>
      )}

      {auth ? (
        <View style={styles.inputRow}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={tab === 'comment' ? 'Write a comment…' : 'Write your prayer request…'}
            placeholderTextColor={t.textMuted}
            maxLength={500}
            multiline={tab === 'prayer'}
            returnKeyType={tab === 'comment' ? 'send' : 'default'}
            onSubmitEditing={tab === 'comment' ? send : undefined}
            style={[styles.input, { color: t.text, borderColor: t.border, backgroundColor: t.background }, tab === 'prayer' && { minHeight: 80, textAlignVertical: 'top' }]}
          />
          <Pressable onPress={send} disabled={busy || !text.trim()} accessibilityLabel="Send" style={[styles.send, { backgroundColor: t.primary, opacity: busy || !text.trim() ? 0.5 : 1 }]}>
            <Ionicons name="send" size={18} color="#FFFFFF" />
          </Pressable>
        </View>
      ) : (
        <Button label="Sign in to comment or send a prayer request" icon="person-circle-outline" variant="outline" onPress={() => router.push('/account')} style={{ marginTop: space.sm }} />
      )}
    </View>
  );
}

/** What can be done about someone else's comment: report or block, or for the ministry team, hide it or stop the person. */
function CommentMenu({ m, isTeam, signedIn, onClose, onReport, onBlock, onHide, onStop }: {
  m: LiveMessage;
  isTeam: boolean;
  signedIn: boolean;
  onClose: () => void;
  onReport: (reason: (typeof REPORT_REASONS)[number]['id']) => void;
  onBlock: () => void;
  onHide: () => void;
  onStop: () => void;
}) {
  const t = useTheme();
  const [step, setStep] = useState<'menu' | 'reason' | 'stop'>('menu');
  const chip = (label: string, onPress: () => void) => <Chip key={label} label={label} active={false} onPress={onPress} />;
  const say = (words: string) => <Text style={{ color: t.text, marginBottom: space.xs, lineHeight: 21 }}>{words}</Text>;
  return (
    <View style={[styles.panel, { borderColor: t.border }]}>
      {!signedIn ? (
        <>
          {say('Sign in to report a comment or block someone.')}
          <View style={styles.wrap}>{chip('Sign in', () => router.push('/account'))}{chip('Close', onClose)}</View>
        </>
      ) : step === 'reason' ? (
        <>
          {say('What’s wrong with this comment?')}
          <View style={styles.wrap}>{REPORT_REASONS.map((r) => chip(r.label, () => onReport(r.id)))}{chip('Cancel', onClose)}</View>
        </>
      ) : step === 'stop' ? (
        <>
          {say(`Stop ${m.name} commenting? Their comments disappear for everyone and they can’t post more. They can still send prayer requests.`)}
          <View style={styles.wrap}>{chip('Stop them', onStop)}{chip('Cancel', onClose)}</View>
        </>
      ) : isTeam ? (
        <View style={styles.wrap}>
          {chip('Hide for everyone', onHide)}
          {!m.is_team && chip(`Stop ${m.name} commenting`, () => setStep('stop'))}
          {chip('Close', onClose)}
        </View>
      ) : (
        <View style={styles.wrap}>{chip('Report', () => setStep('reason'))}{chip(`Block ${m.name}`, onBlock)}{chip('Close', onClose)}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.md, marginTop: space.md },
  tabs: { flexDirection: 'row', gap: space.sm, marginBottom: space.sm },
  list: { gap: 6, marginBottom: space.sm },
  comment: { paddingVertical: 2 },
  commentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  row: { flexDirection: 'row', gap: space.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  panel: { borderWidth: 1, borderRadius: radius.sm, padding: space.sm, marginTop: space.xs, marginBottom: space.sm },
  blockedRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xs },
  privacy: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  mine: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.sm, padding: space.sm },
  inputRow: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-end' },
  input: { flex: 1, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: 10, fontSize: 16 },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
