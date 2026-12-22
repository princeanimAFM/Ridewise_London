import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

/**
 * Protections for live comments, which Apple requires wherever people post for others to see (App Review Guideline 1.2):
 * report a comment, block the person who wrote it, and the ministry team's tools. The database does the enforcing
 * (migration 0013), and refuses offensive words there too, so older app versions are covered as well.
 */
export const REPORT_REASONS = [
  { id: 'rude', label: 'Rude or hateful' },
  { id: 'sexual', label: 'Sexual' },
  { id: 'scam', label: 'Scam or spam' },
  { id: 'other', label: 'Something else' },
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number]['id'];
export type Blocked = { blocked: string; name: string };
export type Stopped = { user_id: string; name: string };
export type ReportedComment = {
  id: number;
  user_id: string;
  name: string;
  is_team: boolean;
  body: string;
  created_at: string;
  service: string;
  hidden: boolean;
  /** The team hasn't looked at it since the latest report. */
  waiting: boolean;
  reports: number;
  blocks: number;
  reasons: ReportReason[];
  stopped: boolean;
};

async function call(fn: string, args: Record<string, unknown>) {
  const { error } = await supabase!.rpc(fn, args);
  if (error) throw error;
}
export const reportComment = (id: number, reason: ReportReason) => call('report_live_comment', { p_message: id, p_reason: reason });
export const blockAuthor = (id: number) => call('block_live_author', { p_message: id });
/** Ministry team: hide a comment from everyone, or keep it (show it again). */
export const moderateComment = (id: number, hide: boolean) => call('moderate_live_comment', { p_message: id, p_hide: hide });
/** Ministry team: stop the person who wrote this comment from commenting, and hide their comments. */
export const stopCommenter = (id: number) => call('stop_live_commenter', { p_message: id });
export const allowCommenter = (userId: string) => call('allow_live_commenter', { p_user: userId });

/** The people this member has blocked and the comments they reported, so neither shows for them. */
export function useMyFilters(userId: string | undefined) {
  const [blocked, setBlocked] = useState<Blocked[]>([]);
  const [reported, setReported] = useState<number[]>([]);
  const reload = useCallback(async () => {
    if (!supabase || !userId) return;
    const [b, r] = await Promise.all([
      supabase.from('live_blocks').select('blocked, name').order('created_at'),
      supabase.from('live_reports').select('message_id').neq('reason', 'blocked').order('created_at', { ascending: false }).limit(500),
    ]);
    if (b.data) setBlocked(b.data as Blocked[]);
    if (r.data) setReported((r.data as { message_id: number }[]).map((x) => x.message_id));
  }, [userId]);
  useEffect(() => {
    reload();
  }, [reload]);
  const unblock = async (person: string) => {
    const { error } = await supabase!.from('live_blocks').delete().eq('blocked', person);
    if (error) throw error;
    await reload();
  };
  // signed out: nothing of the last person's shows
  return { blocked: userId ? blocked : [], reported: userId ? reported : [], reload, unblock };
}

/** Ministry team: reported comments, those still to check first, refreshed while the screen is open. */
export function useReportedComments(enabled: boolean) {
  const [items, setItems] = useState<ReportedComment[] | null>(null);
  const [stopped, setStopped] = useState<Stopped[]>([]);
  const [error, setError] = useState<unknown>(null);
  const reload = useCallback(async () => {
    if (!supabase || !enabled) return;
    const [list, bans] = await Promise.all([
      supabase.rpc('reported_live_comments'),
      supabase.from('live_bans').select('user_id, name').order('created_at', { ascending: false }),
    ]);
    setError(list.error);
    if (!list.error) setItems((list.data as ReportedComment[]) ?? []);
    if (bans.data) setStopped(bans.data as Stopped[]);
  }, [enabled]);
  useEffect(() => {
    reload();
    if (!enabled) return;
    const timer = setInterval(reload, 20000);
    return () => clearInterval(timer);
  }, [reload, enabled]);
  return { items, stopped, error, waiting: (items ?? []).filter((x) => x.waiting).length, reload };
}

// The comment rules, agreed to once on each phone before the first comment.
const RULES_KEY = 'afm:comment-rules';
export async function rulesAgreed(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(RULES_KEY)) === '1';
  } catch {
    return false;
  }
}
export function agreeToRules() {
  AsyncStorage.setItem(RULES_KEY, '1').catch(() => {});
}
