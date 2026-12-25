import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Divider, Row, Txt } from './primitives';
import { lightHaptic } from './task';
import { useTheme } from '@/state/AppProvider';
import { HIT_SIZE, type PaletteToken } from '@/design/theme';

export interface SelectOption<T> {
  value: T;
  label: string;
  /** A second line, for disambiguating options that share a word. */
  detail?: string;
  token?: PaletteToken;
}

/**
 * A labelled dropdown.
 *
 * Deliberately a sheet rather than an inline expansion: the create form has
 * four of these stacked, and expanding one in place shoves the rest down the
 * screen mid-decision. The sheet also gives long lists - every project a user
 * has - somewhere to scroll without the form growing.
 */
export function Select<T extends string | null>({
  label,
  value,
  options,
  onChange,
  placeholder = 'Choose',
  disabled = false,
}: {
  label: string;
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const [isOpen, setIsOpen] = useState(false);

  const selected = options.find((option) => option.value === value);
  const token: PaletteToken = selected?.token ?? 'slate';

  return (
    <View style={{ gap: theme.spacing.xs }}>
      <Txt variant="caption" tone="tertiary" style={{ fontWeight: '600' }}>
        {label.toUpperCase()}
      </Txt>

      <Pressable
        onPress={() => {
          if (disabled) return;
          lightHaptic();
          setIsOpen(true);
        }}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityState={{ disabled, expanded: isOpen }}
        accessibilityLabel={`${label}: ${selected?.label ?? placeholder}`}
        style={({ pressed }) => ({
          minHeight: HIT_SIZE,
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.s,
          paddingHorizontal: theme.spacing.m,
          paddingVertical: theme.spacing.m,
          borderRadius: theme.radius.medium,
          backgroundColor: theme.color.surface,
          borderWidth: 1,
          borderColor: selected ? theme.palette[token] : theme.color.textTertiary,
          opacity: disabled ? 0.45 : pressed ? 0.75 : 1,
        })}
      >
        {selected?.token ? (
          <View
            style={{
              width: 10, height: 10, borderRadius: 5,
              backgroundColor: theme.palette[token],
            }}
          />
        ) : null}
        <Txt
          variant="callout"
          tone={selected ? 'primary' : 'tertiary'}
          style={{ flex: 1 }}
          numberOfLines={1}
        >
          {selected?.label ?? placeholder}
        </Txt>
        <Txt variant="caption" tone="tertiary">▾</Txt>
      </Pressable>

      <Modal
        visible={isOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsOpen(false)}
      >
        {/* Tapping away closes it: a dropdown that traps you is worse than no
            dropdown. */}
        <Pressable
          onPress={() => setIsOpen(false)}
          style={{
            flex: 1,
            justifyContent: 'flex-end',
            backgroundColor: 'rgba(0,0,0,0.35)',
          }}
        >
          <Pressable
            onPress={() => {}}
            style={{
              backgroundColor: theme.color.background,
              borderTopLeftRadius: theme.radius.card,
              borderTopRightRadius: theme.radius.card,
              paddingTop: theme.spacing.l,
              paddingBottom: theme.spacing.xxxl,
              maxHeight: '70%',
            }}
          >
            <Txt
              variant="headline"
              style={{ paddingHorizontal: theme.spacing.l, paddingBottom: theme.spacing.m }}
              accessibilityRole="header"
            >
              {label}
            </Txt>

            <ScrollView>
              {options.map((option, index) => {
                const isSelected = option.value === value;
                return (
                  <View key={`${String(option.value)}-${index}`}>
                    {index > 0 ? <Divider /> : null}
                    <Pressable
                      onPress={() => {
                        onChange(option.value);
                        lightHaptic();
                        setIsOpen(false);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      style={({ pressed }) => ({
                        minHeight: HIT_SIZE,
                        paddingHorizontal: theme.spacing.l,
                        paddingVertical: theme.spacing.m,
                        backgroundColor: pressed ? theme.color.surface : 'transparent',
                      })}
                    >
                      <Row gap={theme.spacing.s}>
                        {option.token ? (
                          <View
                            style={{
                              width: 10, height: 10, borderRadius: 5,
                              backgroundColor: theme.palette[option.token],
                            }}
                          />
                        ) : null}
                        <View style={{ flex: 1 }}>
                          <Txt variant="callout">{option.label}</Txt>
                          {option.detail ? (
                            <Txt variant="caption" tone="tertiary">{option.detail}</Txt>
                          ) : null}
                        </View>
                        {isSelected ? (
                          <Txt variant="callout" color={theme.color.accent}>✓</Txt>
                        ) : null}
                      </Row>
                    </Pressable>
                  </View>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
