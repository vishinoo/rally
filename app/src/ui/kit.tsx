import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as RNText,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { avatarUrl } from '@/lib/storage';
import { avatarTints, colors, fonts, radius, shadow, space, statusStyle, type PresenceStatus } from './theme';

// ---------------------------------------------------------------- text
type Variant = 'display' | 'title' | 'heading' | 'body' | 'label' | 'caption' | 'number';
const variantStyle: Record<Variant, TextStyle> = {
  display: { fontFamily: fonts.serif, fontSize: 44, lineHeight: 46, letterSpacing: -0.5 },
  title: { fontFamily: fonts.serif, fontSize: 34, lineHeight: 38 },
  heading: { fontFamily: fonts.sansSemibold, fontSize: 17, lineHeight: 22 },
  body: { fontFamily: fonts.sans, fontSize: 15, lineHeight: 21 },
  label: { fontFamily: fonts.sansMedium, fontSize: 15, lineHeight: 20 },
  caption: { fontFamily: fonts.sans, fontSize: 12.5, lineHeight: 17 },
  number: { fontFamily: fonts.serif, fontSize: 30, lineHeight: 32, fontVariant: ['tabular-nums'] },
};

export function T({
  v = 'body',
  color,
  style,
  italic,
  ...rest
}: TextProps & { v?: Variant; color?: string; italic?: boolean }) {
  return (
    <RNText
      {...rest}
      style={[
        { color: color ?? colors.ink },
        variantStyle[v],
        italic && (v === 'display' || v === 'title' || v === 'number') ? { fontFamily: fonts.serifItalic } : null,
        style,
      ]}
    />
  );
}

// ---------------------------------------------------------------- layout
export function Screen({
  children,
  dark,
  scroll = true,
  edges = ['top'],
  contentStyle,
  refreshControl,
}: {
  children: ReactNode;
  dark?: boolean;
  scroll?: boolean;
  edges?: Edge[];
  contentStyle?: StyleProp<ViewStyle>;
  refreshControl?: React.ComponentProps<typeof ScrollView>['refreshControl'];
}) {
  const bg = dark ? colors.night : colors.paper;
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: bg }}>
      {scroll ? (
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          refreshControl={refreshControl}
          contentContainerStyle={[{ padding: space.xl, paddingBottom: 48, gap: space.lg }, contentStyle]}>
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1, padding: space.xl, gap: space.lg }, contentStyle]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Card({
  children,
  style,
  tone = 'light',
  onPress,
  accessibilityLabel,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  tone?: 'light' | 'dark' | 'forest' | 'sunk' | 'night';
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const bg = {
    light: colors.card,
    dark: colors.charcoal,
    forest: colors.forest,
    sunk: colors.paper2,
    night: colors.nightCard,
  }[tone];
  const base: ViewStyle = { backgroundColor: bg, borderRadius: radius.lg, padding: space.lg, ...(tone === 'light' ? shadow.card : null) };
  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        style={({ pressed }) => [base, style, pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] }]}>
        {children}
      </Pressable>
    );
  }
  return <View style={[base, style]}>{children}</View>;
}

export function Row({ children, style, gap = space.md }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function SectionHeader({ title, action, onAction, dark }: { title: string; action?: string; onAction?: () => void; dark?: boolean }) {
  return (
    <Row style={{ justifyContent: 'space-between', marginTop: space.sm }}>
      <T v="heading" color={dark ? colors.nightMuted : colors.ink}>
        {title}
      </T>
      {action && onAction ? (
        <Pressable accessibilityRole="button" onPress={onAction} hitSlop={12}>
          <T v="label" color={colors.forest} style={{ fontSize: 14 }}>
            {action}
          </T>
        </Pressable>
      ) : null}
    </Row>
  );
}

// ---------------------------------------------------------------- buttons
type ButtonKind = 'primary' | 'secondary' | 'forest' | 'ghost' | 'light' | 'nightGhost' | 'danger';
const buttonColors: Record<ButtonKind, { bg: string; fg: string; border?: string }> = {
  primary: { bg: colors.charcoal, fg: colors.paper },
  secondary: { bg: colors.card, fg: colors.ink },
  forest: { bg: colors.forest, fg: colors.paper },
  ghost: { bg: 'transparent', fg: colors.ink, border: '#CFC8B8' },
  light: { bg: colors.paper, fg: colors.ink },
  nightGhost: { bg: '#2E2F2B', fg: colors.nightText },
  danger: { bg: 'transparent', fg: colors.danger, border: colors.danger },
};

export function Button({
  title,
  kind = 'primary',
  loading,
  disabled,
  icon,
  style,
  haptic = true,
  onPress,
  ...rest
}: Omit<PressableProps, 'style'> & {
  title: string;
  kind?: ButtonKind;
  loading?: boolean;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  haptic?: boolean;
}) {
  const c = buttonColors[kind];
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      disabled={isDisabled}
      onPress={(e) => {
        if (haptic) Haptics.selectionAsync().catch(() => {});
        onPress?.(e);
      }}
      style={({ pressed }) => [
        {
          minHeight: 52,
          borderRadius: radius.md,
          paddingHorizontal: space.xl,
          backgroundColor: c.bg,
          borderWidth: c.border ? 1 : 0,
          borderColor: c.border,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: space.sm,
          opacity: isDisabled ? 0.5 : pressed ? 0.85 : 1,
        },
        style,
      ]}
      {...rest}>
      {loading ? <ActivityIndicator color={c.fg} /> : icon}
      <T v="label" color={c.fg} style={{ fontFamily: fonts.sansSemibold, fontSize: 16 }}>
        {title}
      </T>
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  dark,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  dark?: boolean;
}) {
  const bg = selected ? (dark ? colors.paper : colors.charcoal) : dark ? colors.nightRaised : colors.card;
  const fg = selected ? (dark ? colors.ink : colors.paper) : dark ? colors.nightText : colors.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={{ minHeight: 40, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: bg, justifyContent: 'center' }}>
      <T v="label" color={fg} style={{ fontSize: 14 }}>
        {label}
      </T>
    </Pressable>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: colors.paper3, borderRadius: 14, padding: 4 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={{ flex: 1, minHeight: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.card : 'transparent' }}>
            <T v="label" style={{ fontSize: 14 }}>
              {o.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------- inputs
export function Field({
  label,
  error,
  dark,
  style,
  ...rest
}: TextInputProps & { label: string; error?: string; dark?: boolean }) {
  return (
    <View style={{ gap: 6 }}>
      <T v="caption" color={dark ? colors.nightMuted : colors.muted}>
        {label}
      </T>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.faint}
        style={[
          {
            fontFamily: fonts.sans,
            fontSize: 16,
            minHeight: 50,
            borderRadius: radius.sm,
            paddingHorizontal: 14,
            paddingVertical: 12,
            color: dark ? colors.nightText : colors.ink,
            backgroundColor: dark ? colors.night : colors.card,
            borderWidth: 1,
            borderColor: error ? colors.danger : dark ? colors.nightLine : colors.hairline,
          },
          style,
        ]}
        {...rest}
      />
      {error ? (
        <T v="caption" color={colors.danger}>
          {error}
        </T>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------- people
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function tintFor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return avatarTints[h % avatarTints.length];
}

export function Avatar({
  id,
  name,
  path,
  size = 40,
  status,
  ring,
  ringColor,
  backdrop = colors.paper,
}: {
  id: string;
  name: string;
  path?: string | null;
  size?: number;
  status?: PresenceStatus;
  ring?: boolean;
  ringColor?: string;
  backdrop?: string;
}) {
  const uri = avatarUrl(path);
  return (
    <View
      accessibilityLabel={status ? `${name}, ${statusStyle[status].label}` : name}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: tintFor(id),
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: ring ? 2 : 0,
        borderColor: ringColor ?? colors.forest,
      }}>
      {uri ? (
        <Image source={{ uri }} style={{ width: size - (ring ? 4 : 0), height: size - (ring ? 4 : 0), borderRadius: size / 2 }} />
      ) : (
        <T v="label" style={{ fontFamily: fonts.sansSemibold, fontSize: Math.max(11, size * 0.32) }}>
          {initials(name)}
        </T>
      )}
      {status ? (
        <View
          style={{
            position: 'absolute',
            right: -1,
            bottom: -1,
            width: Math.max(10, size * 0.28),
            height: Math.max(10, size * 0.28),
            borderRadius: 99,
            backgroundColor: statusStyle[status].dot,
            borderWidth: 3,
            borderColor: backdrop,
          }}
        />
      ) : null}
    </View>
  );
}

export function AvatarStack({ people, size = 30, backdrop = colors.charcoal }: { people: { id: string; name: string; path?: string | null }[]; size?: number; backdrop?: string }) {
  return (
    <View style={{ flexDirection: 'row' }}>
      {people.slice(0, 5).map((p, i) => (
        <View key={p.id} style={{ marginLeft: i === 0 ? 0 : -8, borderRadius: 99, borderWidth: 3, borderColor: backdrop }}>
          <Avatar id={p.id} name={p.name} path={p.path} size={size} />
        </View>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------- small pieces
export function ProgressBar({ value, color = colors.forest, track = colors.paper2, height = 6 }: { value: number; color?: string; track?: string; height?: number }) {
  const pct = Math.max(0, Math.min(1, value));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}
      style={{ height, backgroundColor: track, borderRadius: height, overflow: 'hidden' }}>
      <View style={{ width: `${pct * 100}%`, height: '100%', backgroundColor: color, borderRadius: height }} />
    </View>
  );
}

export function Pill({ label, bg = colors.paper2, fg = colors.ink, dot }: { label: string; bg?: string; fg?: string; dot?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 99, backgroundColor: bg }}>
      {dot ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: dot }} /> : null}
      <T v="caption" color={fg}>
        {label}
      </T>
    </View>
  );
}

export function Stat({ value, label, tone = 'light' }: { value: string; label: string; tone?: 'light' | 'night' }) {
  return (
    <Card tone={tone} style={{ flex: 1, padding: 14 }}>
      <T v="number" color={tone === 'night' ? colors.nightText : colors.ink}>
        {value}
      </T>
      <T v="caption" color={tone === 'night' ? colors.nightMuted : colors.muted} style={{ marginTop: 4 }}>
        {label}
      </T>
    </Card>
  );
}

export function EmptyState({ title, body, action, onAction, dark }: { title: string; body?: string; action?: string; onAction?: () => void; dark?: boolean }) {
  return (
    <Card tone={dark ? 'night' : 'sunk'} style={{ alignItems: 'flex-start', gap: 8, padding: space.xl }}>
      <T v="title" color={dark ? colors.nightText : colors.ink} style={{ fontSize: 26, lineHeight: 30 }}>
        {title}
      </T>
      {body ? (
        <T color={dark ? colors.nightMuted : colors.ink2}>{body}</T>
      ) : null}
      {action && onAction ? <Button title={action} kind={dark ? 'light' : 'primary'} onPress={onAction} style={{ marginTop: 8, alignSelf: 'stretch' }} /> : null}
    </Card>
  );
}

export function ErrorNote({ message, onRetry, dark }: { message: string; onRetry?: () => void; dark?: boolean }) {
  return (
    <Card tone={dark ? 'night' : 'sunk'} style={{ gap: 10 }}>
      <T color={dark ? colors.nightText : colors.ink}>{message}</T>
      {onRetry ? <Button title="Try again" kind={dark ? 'nightGhost' : 'secondary'} onPress={onRetry} /> : null}
    </Card>
  );
}

export function Loading({ dark }: { dark?: boolean }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, backgroundColor: dark ? colors.night : 'transparent' }}>
      <ActivityIndicator color={dark ? colors.nightText : colors.forest} />
    </View>
  );
}

export function Divider({ dark }: { dark?: boolean }) {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: dark ? colors.nightLine : colors.hairline }} />;
}

export function DemoBadge() {
  return <Pill label="Demo" bg={colors.cream} fg={colors.ink} />;
}
