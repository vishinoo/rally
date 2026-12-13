import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Alert, View } from 'react-native';

import {
  CHALLENGE_METRICS,
  createChallengeSchema,
  FORMAT_LABELS,
  METRIC_LABELS,
  VERIFICATION_LABELS,
  VERIFICATION_METHODS,
  type CreateChallengeInput,
} from '@/core/schemas';
import { deadlineFor, DURATIONS, entersHours, isMeasured, STAKE_OPTIONS, stakeProblem, targetLabel, toServerTarget } from '@/core/stakes';
import { qk, useCategories, useFriendships, useMyRooms, usePointsSummary } from '@/lib/queries';
import { rpc } from '@/lib/supabase';
import type { Challenge } from '@/lib/types';
import { nameOf } from '@/lib/types';
import { Button, Card, Chip, Field, Screen, T } from '@/ui/kit';
import { colors } from '@/ui/theme';

type Domain = 'study' | 'fitness' | 'lifestyle' | 'growth' | 'social';
const DOMAINS: { value: Domain; label: string }[] = [
  { value: 'study', label: 'Study' },
  { value: 'fitness', label: 'Fitness' },
  { value: 'lifestyle', label: 'Lifestyle' },
  { value: 'growth', label: 'Growth' },
  { value: 'social', label: 'Social' },
];

type Template = Pick<CreateChallengeInput, 'title' | 'category' | 'metric' | 'verification' | 'duration'> & { target?: number; unit?: string };

/** Every template has a measurable finish line. Study first; it's what Rally launches with. */
const TEMPLATES: Record<Domain, Template[]> = {
  study: [
    { title: 'Midterm grind: study 15 hours', category: 'focus_time', metric: 'focus_minutes', target: 15, duration: 'sunday', verification: 'self' },
    { title: 'Study 2 hours every day', category: 'focus_time', metric: 'daily_minutes', target: 2, duration: 7, verification: 'self' },
    { title: 'Five focus sessions', category: 'sessions', metric: 'sessions', target: 5, duration: 'sunday', verification: 'self' },
    { title: 'Read 100 pages', category: 'reading', metric: 'count', target: 100, unit: 'pages', duration: 7, verification: 'self' },
    { title: 'Attend every lecture', category: 'lectures', metric: 'count', target: 5, unit: 'lectures', duration: 'sunday', verification: 'vote' },
    { title: 'Finish the assignment by Friday', category: 'assignments', metric: 'manual', duration: 3, verification: 'image' },
    { title: 'Seven-day study streak', category: 'streaks', metric: 'streak_days', target: 7, duration: 7, verification: 'self' },
  ],
  fitness: [
    { title: 'Work out 4 times this week', category: 'workouts', metric: 'count', target: 4, unit: 'workouts', duration: 'sunday', verification: 'image' },
    { title: '70,000 steps this week', category: 'steps', metric: 'count', target: 70000, unit: 'steps', duration: 7, verification: 'image' },
  ],
  lifestyle: [
    { title: 'In bed by midnight, 5 nights', category: 'sleep', metric: 'count', target: 5, unit: 'nights', duration: 7, verification: 'vote' },
    { title: 'No-spend days', category: 'habits', metric: 'count', target: 5, unit: 'days', duration: 7, verification: 'self' },
  ],
  growth: [
    { title: 'Language practice, 7 days', category: 'languages', metric: 'count', target: 7, unit: 'days', duration: 7, verification: 'image' },
    { title: 'Ship a side project', category: 'skills', metric: 'manual', duration: 14, verification: 'vote' },
  ],
  social: [
    { title: 'Show up to 3 study meetups', category: 'social', metric: 'count', target: 3, unit: 'meetups', duration: 14, verification: 'vote' },
  ],
};

export default function NewChallenge() {
  const { friend, room } = useLocalSearchParams<{ friend?: string; room?: string }>();
  const qc = useQueryClient();
  const categories = useCategories();
  const friends = useFriendships();
  const rooms = useMyRooms();
  const points = usePointsSummary();
  const [domain, setDomain] = useState<Domain>('study');
  const [custom, setCustom] = useState(false);
  const { control, handleSubmit, setValue, formState } = useForm<CreateChallengeInput>({
    resolver: zodResolver(createChallengeSchema) as never,
    defaultValues: {
      title: '',
      description: '',
      category: 'focus_time',
      format: friend ? 'head_to_head' : 'group',
      metric: 'focus_minutes',
      target: undefined,
      unit: '',
      duration: 'sunday',
      reward_points: 100,
      verification: 'self',
      vote_threshold: 2,
      invitees: friend ? [friend] : [],
      room_id: room ?? null,
    },
  });
  const v = useWatch({ control });
  const invitees = useWatch({ control, name: 'invitees' }) ?? [];
  const metric = v.metric ?? 'focus_minutes';
  const measured = isMeasured(metric);
  const stake = v.reward_points ?? 0;
  const available = points.data?.available;
  const stakeError = stakeProblem(stake, available);

  const apply = (t: Template) => {
    setValue('title', t.title);
    setValue('category', t.category);
    setValue('metric', t.metric);
    setValue('target', t.target);
    setValue('unit', t.unit ?? '');
    setValue('duration', t.duration);
    setValue('verification', t.verification);
  };

  const submit = handleSubmit(async (x) => {
    if (stakeError) return Alert.alert('Not enough points', stakeError);
    try {
      const c = await rpc<Challenge>('create_challenge', {
        p_title: x.title,
        p_description: x.description,
        p_category: x.category,
        p_format: x.format,
        p_metric: x.metric,
        p_target: toServerTarget(x.metric, x.target),
        p_deadline: deadlineFor(x.duration, new Date()).toISOString(),
        p_reward_points: x.reward_points,
        p_verification: isMeasured(x.metric) ? 'self' : x.verification,
        p_vote_threshold: x.vote_threshold,
        p_room: x.room_id,
        p_invitees: x.invitees,
        p_at_stake: true,
        p_unit: x.metric === 'count' ? x.unit : null,
      });
      qc.invalidateQueries({ queryKey: qk.challenges });
      qc.invalidateQueries({ queryKey: qk.pointsSummary });
      router.dismiss();
      router.push(`/challenge/${c.id}`);
    } catch (e) {
      Alert.alert('Could not create challenge', (e as Error).message);
    }
  });

  const people = 1 + invitees.length;
  const domainCategories = (categories.data ?? []).filter((c) => c.domain === domain);

  return (
    <Screen edges={['top', 'bottom']}>
      <T v="title" style={{ marginTop: 8 }}>New challenge</T>
      <Section label="What kind?">
        {DOMAINS.map((d) => (
          <Chip key={d.value} label={d.label} selected={domain === d.value} onPress={() => setDomain(d.value)} />
        ))}
      </Section>
      <Section label="Pick one, or make your own">
        {TEMPLATES[domain].map((t) => (
          <Chip key={t.title} label={t.title} selected={v.title === t.title} onPress={() => { setCustom(false); apply(t); }} />
        ))}
        <Chip label="Custom…" selected={custom} onPress={() => setCustom(true)} />
      </Section>

      <Controller control={control} name="title" render={({ field, fieldState }) => <Field label="Name" value={field.value} onChangeText={field.onChange} error={fieldState.error?.message} maxLength={100} />} />

      <Section label="How do we know you did it?">
        {CHALLENGE_METRICS.map((m) => (
          <Chip key={m} label={METRIC_LABELS[m]} selected={metric === m} onPress={() => setValue('metric', m)} />
        ))}
      </Section>
      {metric !== 'manual' ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Controller
              control={control}
              name="target"
              render={({ field, fieldState }) => (
                <Field
                  label={entersHours(metric) ? (metric === 'daily_minutes' ? 'Hours each day' : 'Hours in total') : metric === 'sessions' ? 'Sessions' : metric === 'streak_days' ? 'Days in a row' : 'How many'}
                  keyboardType="decimal-pad"
                  value={field.value != null ? String(field.value) : ''}
                  onChangeText={(t) => field.onChange(t ? Number(t.replace(',', '.')) : undefined)}
                  error={fieldState.error?.message}
                />
              )}
            />
          </View>
          {metric === 'count' ? (
            <View style={{ flex: 1 }}>
              <Controller control={control} name="unit" render={({ field, fieldState }) => <Field label="Of what?" placeholder="pages" value={field.value} onChangeText={field.onChange} error={fieldState.error?.message} maxLength={20} />} />
            </View>
          ) : null}
        </View>
      ) : null}
      <T v="caption" color={colors.muted}>
        {measured
          ? 'Rally measures this from finished focus sessions. No proof needed, nobody can fake it.'
          : metric === 'count'
            ? 'Everyone logs their own count. Hitting the target finishes it; the group sees every log.'
            : 'You submit proof at the end and the group checks it.'}
      </T>
      {!measured ? (
        <Section label="Proof">
          {VERIFICATION_METHODS.map((m) => (
            <Chip key={m} label={VERIFICATION_LABELS[m]} selected={v.verification === m} onPress={() => setValue('verification', m)} />
          ))}
        </Section>
      ) : null}
      {!measured && v.verification === 'vote' ? (
        <Controller
          control={control}
          name="vote_threshold"
          render={({ field }) => (
            <Field label="Approvals needed" keyboardType="number-pad" value={String(field.value)} onChangeText={(t) => field.onChange(Number(t) || 1)} />
          )}
        />
      ) : null}

      <Section label="How long?">
        {DURATIONS.map((d) => (
          <Chip key={String(d.value)} label={d.label} selected={v.duration === d.value} onPress={() => setValue('duration', d.value)} />
        ))}
      </Section>

      <Section label={available != null ? `Points at stake · you have ${available} free` : 'Points at stake'}>
        {STAKE_OPTIONS.map((p) => (
          <Chip key={p} label={p === 0 ? 'Just for fun' : `${p}`} selected={stake === p} onPress={() => setValue('reward_points', p)} />
        ))}
      </Section>
      {stakeError ? <T v="caption" color={colors.danger}>{stakeError}</T> : null}

      <Section label="Who's in?">
        {(friends.data?.friends ?? []).length === 0 ? <T v="caption" color={colors.muted}>Add friends to challenge them. You can also go solo.</T> : null}
        {(friends.data?.friends ?? []).map((f) => (
          <Chip
            key={f.id}
            label={nameOf(f)}
            selected={invitees.includes(f.id)}
            onPress={() => setValue('invitees', invitees.includes(f.id) ? invitees.filter((x) => x !== f.id) : [...invitees, f.id], { shouldValidate: formState.isSubmitted })}
          />
        ))}
      </Section>
      {formState.errors.invitees ? <T v="caption" color={colors.danger}>{formState.errors.invitees.message}</T> : null}
      {invitees.length > 0 ? (
        <Section label="Who wins?">
          {(['group', 'head_to_head'] as const).map((f) => (
            <Chip key={f} label={FORMAT_LABELS[f]} selected={v.format === f} onPress={() => setValue('format', f)} />
          ))}
        </Section>
      ) : null}

      {custom ? (
        <>
          <Controller control={control} name="description" render={({ field }) => <Field label="Details (optional)" value={field.value} onChangeText={field.onChange} multiline maxLength={1000} />} />
          <Section label="Category">
            {domainCategories.map((c) => (
              <Chip key={c.slug} label={c.name} selected={v.category === c.slug} onPress={() => setValue('category', c.slug)} />
            ))}
          </Section>
          <Section label="Share with a room (optional)">
            <Chip label="No room" selected={!v.room_id} onPress={() => setValue('room_id', null)} />
            {(rooms.data ?? []).map((r) => (
              <Chip key={r.id} label={r.name} selected={v.room_id === r.id} onPress={() => setValue('room_id', r.id)} />
            ))}
          </Section>
        </>
      ) : null}

      <Card tone="sunk" style={{ gap: 4 }}>
        <T v="label">{v.title || 'Your challenge'}</T>
        <T v="caption" color={colors.muted}>
          {targetLabel(metric, toServerTarget(metric, v.target), v.unit)} · {DURATIONS.find((d) => d.value === v.duration)?.label.toLowerCase()}
        </T>
        <T v="caption" color={colors.ink2}>
          {stake === 0
            ? 'No points on the line.'
            : invitees.length > 0 && v.format === 'head_to_head'
              ? `${people} people put up ${stake} each. First to finish wins +${stake}; everyone else loses ${stake}.`
              : `${people === 1 ? 'You put' : `${people} people put`} up ${stake}${people === 1 ? '' : ' each'}. Finish: +${stake}. Miss it: −${stake}.`}
        </T>
      </Card>
      <Button title={stake ? `Commit ${stake} points` : 'Create challenge'} disabled={!!stakeError} loading={formState.isSubmitting} onPress={() => submit()} />
      <T v="caption" color={colors.faint} style={{ textAlign: 'center' }}>Points are virtual. No money, ever.</T>
    </Screen>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <T v="caption" color={colors.muted}>{label}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>
    </View>
  );
}
