import React, { useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { Button, Card, Mascot, Row, Txt } from './primitives';
import { lightHaptic } from './task';
import { useApp, useTheme } from '@/state/AppProvider';
import { ASSIGNABLE_TOKENS } from '@/design/theme';
import { createArea, createProject, createRole, updateProfile } from '@/db/repositories/catalog';
import { createGoal } from '@/db/repositories/catalog';
import { seedSampleData } from '@/services/seedService';
import { Priority } from '@/domain/core/priority';

const ROLES = [
  'Partner', 'Parent', 'Friend', 'Son or daughter', 'Professional',
  'Manager', 'Entrepreneur', 'Student', 'Volunteer', 'Creator',
];

const AREAS = [
  'Physical', 'Mental', 'Spiritual', 'Social',
  'Educational', 'Financial', 'Emotional', 'Creative',
];

/**
 * Onboarding teaches the idea by having the user do it once, with presets
 * doing most of the typing. Every step is skippable, and the whole thing can be
 * skipped outright — a first run that feels like a form is one people abandon.
 */
export function Onboarding() {
  const theme = useTheme();
  const { db, refresh, reloadProfile } = useApp();

  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [roles, setRoles] = useState<string[]>(['Partner', 'Professional']);
  const [areas, setAreas] = useState<string[]>(['Physical', 'Financial']);
  const [projects, setProjects] = useState<string[]>(['', '']);
  const [goal, setGoal] = useState('');
  const [why, setWhy] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const steps = 5;

  async function finish(withSample: boolean) {
    if (!db || isSaving) return;
    setIsSaving(true);
    try {
      await updateProfile(db, { displayName: name.trim(), hasCompletedOnboarding: true });

      if (withSample) {
        await seedSampleData(db);
      } else {
        // Even weights to start. The user tunes them once they have seen a
        // week of real data, which is the only point the question is answerable.
        for (const [index, role] of roles.entries()) {
          await createRole(db, {
            name: role,
            colorToken: ASSIGNABLE_TOKENS[index % ASSIGNABLE_TOKENS.length],
            intendedWeight: 10,
            sortOrder: index,
          });
        }
        for (const [index, area] of areas.entries()) {
          await createArea(db, {
            name: area,
            colorToken: ASSIGNABLE_TOKENS[(index + roles.length) % ASSIGNABLE_TOKENS.length],
            intendedWeight: 10,
            sortOrder: index,
          });
        }
        for (const [index, project] of projects.entries()) {
          const trimmed = project.trim();
          if (trimmed === '') continue;
          await createProject(db, {
            name: trimmed,
            colorToken: ASSIGNABLE_TOKENS[index % ASSIGNABLE_TOKENS.length],
            priority: Priority.high,
          });
        }
        if (goal.trim() !== '') {
          await createGoal(db, {
            title: goal.trim(),
            motivation: why.trim(),
            priority: Priority.critical,
          });
        }
      }

      await reloadProfile();
      refresh();
    } finally {
      setIsSaving(false);
    }
  }

  function toggle(list: string[], setList: (value: string[]) => void, item: string) {
    setList(list.includes(item) ? list.filter((value) => value !== item) : [...list, item]);
    lightHaptic();
  }

  const input = {
    color: theme.color.textPrimary,
    fontSize: theme.font.body,
    padding: theme.spacing.m,
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius.medium,
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.color.background }}>
      <Row gap={theme.spacing.xs} style={{ padding: theme.spacing.l, paddingTop: theme.spacing.xxl }}>
        {Array.from({ length: steps }, (_, index) => (
          <View
            key={index}
            style={{
              flex: 1, height: 3, borderRadius: 2,
              backgroundColor: index <= step ? theme.color.accent : theme.color.separator,
            }}
          />
        ))}
      </Row>

      <ScrollView
        contentContainerStyle={{ padding: theme.spacing.l, gap: theme.spacing.l, paddingBottom: theme.spacing.xxxl }}
        keyboardShouldPersistTaps="handled"
      >
        {step === 0 ? (
          <>
            <View style={{ alignItems: 'center' }}><Mascot size={72} /></View>
            <Txt variant="largeTitle">Most of us have more to do than time to do it</Txt>
            <Txt variant="body" tone="secondary">
              Spoken helps you tell the difference between work that moves something real forward
              and work that just feels productive. This takes a few minutes, and you can change any
              of it later.
            </Txt>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="What should we call you?"
              placeholderTextColor={theme.color.textTertiary}
              style={input}
            />
          </>
        ) : null}

        {step === 1 ? (
          <>
            <Txt variant="largeTitle">Which hats do you wear?</Txt>
            <Txt variant="body" tone="secondary">
              Roles are the responsibilities you carry. Pick the ones that feel true.
            </Txt>
            <Row gap={theme.spacing.s} style={{ flexWrap: 'wrap' }}>
              {ROLES.map((role) => (
                <Button
                  key={role}
                  label={role}
                  onPress={() => toggle(roles, setRoles, role)}
                  token={roles.includes(role) ? 'blue' : 'slate'}
                  prominent={roles.includes(role)}
                />
              ))}
            </Row>
          </>
        ) : null}

        {step === 2 ? (
          <>
            <Txt variant="largeTitle">What do you want to keep developing?</Txt>
            <Txt variant="body" tone="secondary">
              Life areas are parts of yourself you&apos;d like to grow, rather than jobs to finish.
            </Txt>
            <Row gap={theme.spacing.s} style={{ flexWrap: 'wrap' }}>
              {AREAS.map((area) => (
                <Button
                  key={area}
                  label={area}
                  onPress={() => toggle(areas, setAreas, area)}
                  token={areas.includes(area) ? 'sage' : 'slate'}
                  prominent={areas.includes(area)}
                />
              ))}
            </Row>
          </>
        ) : null}

        {step === 3 ? (
          <>
            <Txt variant="largeTitle">What are you working on right now?</Txt>
            <Txt variant="body" tone="secondary">
              A project is anything with several steps and an end in sight. Two is plenty to start.
            </Txt>
            {projects.map((project, index) => (
              <TextInput
                key={index}
                value={project}
                onChangeText={(value) => {
                  const next = [...projects];
                  next[index] = value;
                  setProjects(next);
                }}
                placeholder={`Project ${index + 1}`}
                placeholderTextColor={theme.color.textTertiary}
                style={input}
              />
            ))}
          </>
        ) : null}

        {step === 4 ? (
          <>
            <Txt variant="largeTitle">What outcome would make this year worthwhile?</Txt>
            <Txt variant="body" tone="secondary">
              Goals are results rather than actions. The reason behind one matters more than the
              wording.
            </Txt>
            <TextInput
              value={goal}
              onChangeText={setGoal}
              placeholder="The outcome"
              placeholderTextColor={theme.color.textTertiary}
              multiline
              style={input}
            />
            <TextInput
              value={why}
              onChangeText={setWhy}
              placeholder="Why it matters"
              placeholderTextColor={theme.color.textTertiary}
              multiline
              style={[input, { minHeight: 80 }]}
            />
          </>
        ) : null}
      </ScrollView>

      <View style={{ padding: theme.spacing.l, gap: theme.spacing.s }}>
        <Row gap={theme.spacing.s}>
          {step > 0 ? (
            <Button label="Back" onPress={() => setStep(step - 1)} token="slate" style={{ flex: 1 }} />
          ) : null}
          <Button
            label={step === steps - 1 ? 'Start' : 'Next'}
            onPress={() => (step === steps - 1 ? void finish(false) : setStep(step + 1))}
            prominent
            disabled={isSaving}
            style={{ flex: 2 }}
          />
        </Row>
        <Pressable onPress={() => void finish(true)} disabled={isSaving}>
          <Txt variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>
            Skip and explore with sample data
          </Txt>
        </Pressable>
      </View>
    </View>
  );
}
