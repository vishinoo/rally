import { router } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, View } from 'react-native';

import { FORMAT_LABELS, VERIFICATION_LABELS } from '@/core/schemas';
import { isMeasured, signedPoints, targetLabel } from '@/core/stakes';
import { useUserId } from '@/lib/auth';
import { useChallenges, type ChallengeWithMeta } from '@/lib/queries';
import { nameOf } from '@/lib/types';
import { Button, Card, EmptyState, ErrorNote, Loading, ProgressBar, Row, Screen, Segmented, T } from '@/ui/kit';
import { colors } from '@/ui/theme';

type Tab = 'active' | 'invites' | 'done';

export function daysLeft(deadline: string): string {
  const ms = Date.parse(deadline) - Date.now();
  if (ms <= 0) return 'ended';
  const h = Math.ceil(ms / 3_600_000);
  if (h < 24) return `${h}h left`;
  const d = Math.ceil(h / 24);
  return `${d} ${d === 1 ? 'day' : 'days'} left`;
}

export default function Challenges() {
  const uid = useUserId();
  const q = useChallenges();
  const [tab, setTab] = useState<Tab>('active');

  const mine = (c: ChallengeWithMeta) => c.participants.find((p) => p.user_id === uid);
  const all = q.data ?? [];
  const invites = all.filter((c) => c.status === 'open' && mine(c)?.status === 'invited');
  const active = all.filter((c) => c.status === 'open' && (mine(c)?.status === 'accepted' || (!mine(c) && c.room_id)));
  const done = all.filter((c) => c.status !== 'open' || mine(c)?.status === 'completed' || mine(c)?.status === 'failed');
  const list = tab === 'active' ? active : tab === 'invites' ? invites : done;

  return (
    <Screen refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} />}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="title">Challenges</T>
        <Button title="New" style={{ minHeight: 44 }} onPress={() => router.push('/challenge/new')} />
      </Row>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'active', label: 'Active' },
          { value: 'invites', label: invites.length ? `Invites · ${invites.length}` : 'Invites' },
          { value: 'done', label: 'Done' },
        ]}
      />
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorNote message="Couldn't load challenges." onRetry={() => q.refetch()} />
      ) : list.length === 0 ? (
        <EmptyState
          title={tab === 'invites' ? 'No invitations.' : tab === 'done' ? 'Nothing finished yet.' : 'No active challenges.'}
          body={tab === 'active' ? 'Pick a goal, put points on it, invite friends. Hit it and win the points; miss it and lose them. Never money.' : undefined}
          action={tab === 'active' ? 'Create a challenge' : undefined}
          onAction={() => router.push('/challenge/new')}
        />
      ) : (
        list.map((c, i) => <ChallengeCard key={c.id} c={c} uid={uid} featured={tab === 'active' && i === 0 && c.participants.length > 1} />)
      )}
    </Screen>
  );
}

function stakeLabel(c: ChallengeWithMeta): string {
  return c.at_stake && c.reward_points > 0 ? `${c.reward_points} pts at stake` : 'For fun';
}

function ChallengeCard({ c, uid, featured }: { c: ChallengeWithMeta; uid: string; featured?: boolean }) {
  const people = c.participants.filter((p) => p.status !== 'declined');
  const me = c.participants.find((p) => p.user_id === uid);
  const status =
    c.status === 'completed' ? 'Completed' : c.status === 'expired' ? 'Expired' : c.status === 'cancelled' ? 'Cancelled' : daysLeft(c.deadline);
  if (featured) {
    return (
      <Card tone="forest" onPress={() => router.push(`/challenge/${c.id}`)} accessibilityLabel={`Challenge: ${c.title}`} style={{ borderRadius: 26, padding: 20 }}>
        <T v="caption" color={colors.forestText}>{stakeLabel(c)} · {status}</T>
        <T v="title" color={colors.paper} style={{ fontSize: 28, lineHeight: 32, marginVertical: 8 }}>{c.title}</T>
        <View style={{ gap: 8 }}>
          {people.slice(0, 5).map((p) => (
            <Row key={p.user_id} style={{ justifyContent: 'space-between' }}>
              <T v="label" color={colors.paper} style={{ fontSize: 14 }}>{p.user_id === uid ? 'You' : nameOf(p.profile)}</T>
              <T v="caption" color={colors.forestText}>{p.status === 'completed' ? 'Done ✓' : p.status === 'invited' ? 'Invited' : 'In progress'}</T>
            </Row>
          ))}
        </View>
        <T v="caption" color={colors.forestText} style={{ marginTop: 12 }}>
          {isMeasured(c.metric) ? 'Measured by Rally' : `Verified by ${VERIFICATION_LABELS[c.verification].toLowerCase()}`}
        </T>
      </Card>
    );
  }
  return (
    <Card onPress={() => router.push(`/challenge/${c.id}`)} accessibilityLabel={`Challenge: ${c.title}`}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="label" style={{ flex: 1 }}>{c.title}</T>
        <T v="caption" color={colors.forest}>{stakeLabel(c)}</T>
      </Row>
      <T v="caption" color={colors.muted} style={{ marginTop: 6 }}>
        {targetLabel(c.metric, c.target, c.unit)} · {people.length > 1 ? `${FORMAT_LABELS[c.format]} · ` : ''}{status}
      </T>
      {me?.status === 'invited' ? <T v="caption" color={colors.brass} style={{ marginTop: 6 }}>You’re invited · tap to respond</T> : null}
      {me?.points_delta ? (
        <T v="caption" color={me.points_delta > 0 ? colors.forest : colors.danger} style={{ marginTop: 6 }}>
          {me.points_delta > 0 ? 'Won' : 'Missed'} · {signedPoints(me.points_delta)} pts
        </T>
      ) : null}
      {people.length > 1 ? (
        <View style={{ marginTop: 10 }}>
          <ProgressBar value={people.filter((p) => p.status === 'completed').length / people.length} />
        </View>
      ) : null}
    </Card>
  );
}
