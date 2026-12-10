import React from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/context/AppContext';

export type Tone = 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'purple' | 'muted';

export function useToneColors(tone: Tone) {
  const { colors } = useApp();
  switch (tone) {
    case 'primary':
      return { fg: colors.primary, bg: colors.primarySoft };
    case 'success':
      return { fg: colors.success, bg: colors.successSoft };
    case 'warning':
      return { fg: colors.warning, bg: colors.warningSoft };
    case 'danger':
      return { fg: colors.danger, bg: colors.dangerSoft };
    case 'info':
      return { fg: colors.info, bg: colors.infoSoft };
    case 'purple':
      return { fg: colors.purple, bg: colors.purpleSoft };
    default:
      return { fg: colors.textSecondary, bg: colors.cardAlt };
  }
}

export function Card({
  children,
  style,
  onPress,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
}) {
  const { colors } = useApp();
  const baseStyle = [
    styles.card,
    { backgroundColor: colors.card, borderColor: colors.border },
    style,
  ];
  if (onPress) {
    return (
      <TouchableOpacity activeOpacity={0.78} onPress={onPress} style={baseStyle}>
        {children}
      </TouchableOpacity>
    );
  }
  return <View style={baseStyle}>{children}</View>;
}

export function Badge({ label, tone = 'muted', small }: { label: string; tone?: Tone; small?: boolean }) {
  const { fg, bg } = useToneColors(tone);
  return (
    <View style={[styles.badge, { backgroundColor: bg }, small && styles.badgeSmall]}>
      <Text style={[styles.badgeText, { color: fg }, small && styles.badgeTextSmall]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function StatTile({
  label,
  value,
  sub,
  tone = 'primary',
  icon,
  style,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: Tone;
  icon?: keyof typeof Ionicons.glyphMap;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useApp();
  const { fg, bg } = useToneColors(tone);
  return (
    <View style={[styles.statTile, { backgroundColor: colors.card, borderColor: colors.border }, style]}>
      <View style={styles.statHeader}>
        <Text style={[styles.statLabel, { color: colors.textSecondary }]} numberOfLines={1}>
          {label}
        </Text>
        {icon && (
          <View style={[styles.statIconWrap, { backgroundColor: bg }]}>
            <Ionicons name={icon} size={14} color={fg} />
          </View>
        )}
      </View>
      <Text style={[styles.statValue, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      {!!sub && (
        <Text style={[styles.statSub, { color: colors.textMuted }]} numberOfLines={1}>
          {sub}
        </Text>
      )}
    </View>
  );
}

export function Button({
  title,
  onPress,
  tone = 'primary',
  variant = 'solid',
  icon,
  loading,
  disabled,
  size = 'md',
  style,
}: {
  title: string;
  onPress: () => void;
  tone?: Tone;
  variant?: 'solid' | 'soft' | 'outline';
  icon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  disabled?: boolean;
  size?: 'sm' | 'md';
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useApp();
  const { fg, bg } = useToneColors(tone);

  const containerStyle: ViewStyle =
    variant === 'solid'
      ? { backgroundColor: fg, borderColor: fg }
      : variant === 'soft'
        ? { backgroundColor: bg, borderColor: 'transparent' }
        : { backgroundColor: 'transparent', borderColor: colors.borderStrong };

  const textColor = variant === 'solid' ? '#FFFFFF' : tone === 'muted' ? colors.text : fg;

  return (
    <TouchableOpacity
      activeOpacity={0.75}
      disabled={disabled || loading}
      onPress={onPress}
      style={[
        styles.btn,
        size === 'sm' ? styles.btnSm : styles.btnMd,
        containerStyle,
        (disabled || loading) && { opacity: 0.55 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : (
        <>
          {icon && <Ionicons name={icon} size={size === 'sm' ? 14 : 16} color={textColor} style={{ marginRight: 6 }} />}
          <Text style={[styles.btnText, size === 'sm' && styles.btnTextSm, { color: textColor }]} numberOfLines={1}>
            {title}
          </Text>
        </>
      )}
    </TouchableOpacity>
  );
}

export function InputField({
  label,
  hint,
  style,
  ...rest
}: TextInputProps & { label?: string; hint?: string }) {
  const { colors } = useApp();
  return (
    <View style={styles.fieldWrap}>
      {!!label && <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{label}</Text>}
      <TextInput
        placeholderTextColor={colors.textMuted}
        {...rest}
        style={[
          styles.input,
          { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text },
          style,
        ]}
      />
      {!!hint && <Text style={[styles.fieldHint, { color: colors.textMuted }]}>{hint}</Text>}
    </View>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useApp();
  return (
    <View style={[styles.segmentWrap, { backgroundColor: colors.cardAlt, borderColor: colors.border }, style]}>
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <TouchableOpacity
            key={opt.value}
            activeOpacity={0.8}
            onPress={() => onChange(opt.value)}
            style={[
              styles.segmentItem,
              active && { backgroundColor: colors.primary },
            ]}
          >
            <Text
              style={[
                styles.segmentText,
                { color: active ? '#FFFFFF' : colors.textSecondary },
              ]}
              numberOfLines={1}
            >
              {opt.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export function SectionTitle({ title, right }: { title: string; right?: React.ReactNode }) {
  const { colors } = useApp();
  return (
    <View style={styles.sectionHeader}>
      <Text style={[styles.sectionTitle, { color: colors.text }]}>{title}</Text>
      {right}
    </View>
  );
}

export function ProgressBar({ ratio, tone = 'primary', height = 6 }: { ratio: number; tone?: Tone; height?: number }) {
  const { colors } = useApp();
  const { fg } = useToneColors(tone);
  const clamped = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  return (
    <View style={[styles.progressTrack, { height, backgroundColor: colors.cardAlt }]}>
      <View style={[styles.progressFill, { width: `${Math.round(clamped * 100)}%`, backgroundColor: fg }]} />
    </View>
  );
}

export function EmptyBox({
  icon = 'cube-outline',
  title,
  subtitle,
  action,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  const { colors } = useApp();
  return (
    <View style={styles.emptyBox}>
      <View style={[styles.emptyIcon, { backgroundColor: colors.cardAlt }]}>
        <Ionicons name={icon} size={28} color={colors.textMuted} />
      </View>
      <Text style={[styles.emptyTitle, { color: colors.text }]}>{title}</Text>
      {!!subtitle && <Text style={[styles.emptySub, { color: colors.textMuted }]}>{subtitle}</Text>}
      {action && <View style={{ marginTop: 14 }}>{action}</View>}
    </View>
  );
}

export function SheetModal({
  visible,
  onClose,
  title,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  const { colors } = useApp();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]} onPress={onClose}>
        <Pressable
          style={[styles.modalSheet, { backgroundColor: colors.bgElevated, borderColor: colors.border }]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={[styles.modalHandle, { backgroundColor: colors.borderStrong }]} />
          <View style={styles.modalHeader}>
            <Text style={[styles.modalTitle, { color: colors.text }]} numberOfLines={1}>
              {title}
            </Text>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 28 }}>
            {children}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function ToastBanner() {
  const { toast, colors } = useApp();
  if (!toast) return null;
  const toneColor =
    toast.tone === 'success'
      ? colors.success
      : toast.tone === 'warning'
        ? colors.warning
        : toast.tone === 'danger'
          ? colors.danger
          : colors.primary;
  return (
    <View pointerEvents="none" style={styles.toastWrap}>
      <View style={[styles.toastBox, { backgroundColor: colors.card, borderColor: toneColor }]}>
        <View style={[styles.toastDot, { backgroundColor: toneColor }]} />
        <Text style={[styles.toastText, { color: colors.text }]} numberOfLines={2}>
          {toast.message}
        </Text>
      </View>
    </View>
  );
}

export function RealmPill() {
  const { realm, setRealm, colors } = useApp();
  return (
    <TouchableOpacity
      activeOpacity={0.75}
      onPress={() => setRealm(realm === 'cn' ? 'global' : 'cn')}
      style={[styles.realmPill, { backgroundColor: colors.primarySoft, borderColor: colors.border }]}
    >
      <Ionicons name="globe-outline" size={13} color={colors.primary} />
      <Text style={[styles.realmPillText, { color: colors.primary }]}>
        {realm === 'cn' ? '国内 CN' : '国际 Global'}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
  badgeSmall: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  badgeTextSmall: {
    fontSize: 10,
  },
  statTile: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    flex: 1,
    minWidth: 140,
  },
  statHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  statLabel: {
    fontSize: 12,
    fontWeight: '500',
    flex: 1,
  },
  statIconWrap: {
    width: 24,
    height: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statValue: {
    fontSize: 21,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  statSub: {
    fontSize: 11,
    marginTop: 4,
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
  },
  btnMd: {
    height: 44,
    paddingHorizontal: 16,
  },
  btnSm: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  btnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  btnTextSm: {
    fontSize: 12,
  },
  fieldWrap: {
    marginBottom: 12,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  fieldHint: {
    fontSize: 11,
    marginTop: 4,
  },
  segmentWrap: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  segmentItem: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '600',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    marginTop: 4,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  progressTrack: {
    width: '100%',
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 44,
    paddingHorizontal: 24,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  emptySub: {
    fontSize: 12,
    marginTop: 4,
    textAlign: 'center',
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 10,
    maxHeight: '88%',
  },
  modalHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    flex: 1,
    marginRight: 12,
  },
  toastWrap: {
    position: 'absolute',
    top: 56,
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 999,
  },
  toastBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 6,
    maxWidth: 420,
  },
  toastDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  toastText: {
    fontSize: 13,
    fontWeight: '600',
  },
  realmPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  realmPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
