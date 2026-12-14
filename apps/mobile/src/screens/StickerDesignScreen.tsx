/**
 * Sticker designer. The preview is the sticker itself, redrawn on every change.
 * Changing the look of a live sticker keeps its code; issuing a new one withdraws the old.
 */
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, useWindowDimensions, View } from 'react-native';
import { Button } from '@xaui/native/button';
import { Card } from '@xaui/native/card';
import { Dialog } from '@xaui/native/dialog';
import { Segment } from '@xaui/native/segment';
import { Icon } from '@xaui/native/system';
import { Switch } from '@xaui/native/switch';
import { TextField } from '@xaui/native/text-field';
import { useXAUITheme } from '@xaui/native/theme';
import { Typography } from '@xaui/native/typography';
import { Column, Row } from '@xaui/native/view';
import { api, ApiError } from '../api/client';
import type { Merchant, StickerDesign, StickerSize, StickerTemplate } from '../api/types';
import { CheckIcon } from '../components/icons';
import { Sticker } from '../components/Sticker';
import { Loading, Notice, Page, SectionLabel } from '../components/ui';
import { DEFAULT_DESIGN, HEADLINE_RE, NAME_RE, SIZES, STICKER_COLORS, TEMPLATES } from '../lib/sticker';
import type { Props } from '../navigation';

export function StickerDesignScreen({ navigation, route }: Props<'StickerDesign'>) {
  const t = useXAUITheme();
  const { width } = useWindowDimensions();
  const { tillId, tillLabel, codeId, replacing } = route.params;
  const editing = !!codeId;
  const [m, setM] = useState<Merchant | null>(null);
  const [design, setDesign] = useState<StickerDesign>(route.params.design ?? DEFAULT_DESIGN);
  const [name, setName] = useState(route.params.name ?? `Till ${tillLabel} sticker`);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    navigation.setOptions({ title: editing ? 'Change the look' : 'New sticker' });
    api<Merchant>('GET', '/v1/merchants/me').then(setM).catch((e) => setErr(e instanceof ApiError ? e.message : 'No connection. Go back and try again.'));
  }, [navigation, editing]);

  const set = <K extends keyof StickerDesign>(k: K, v: StickerDesign[K]) => setDesign((d) => ({ ...d, [k]: v }));
  const headlineErr = !design.headline.trim() ? 'Write a few words, like "Scan to pay".' : !HEADLINE_RE.test(design.headline) ? 'Use letters, numbers, spaces and . , \' ! & ? - only.' : null;
  const nameErr = !name.trim() ? 'Give the sticker a name you will recognise.' : !NAME_RE.test(name) ? 'Use letters, numbers, spaces and . , \' & ( ) # / - only.' : null;

  const save = async () => {
    setBusy(true); setErr(null);
    const body = { name: name.trim(), design: { ...design, headline: design.headline.trim() } };
    try {
      if (editing) await api('PATCH', `/v1/merchants/me/codes/${codeId}`, body);
      else await api('POST', `/v1/tills/${tillId}/codes/static`, body);
      navigation.goBack();
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'No connection. Nothing was changed. Try again.'); }
    finally { setBusy(false); setConfirm(false); }
  };
  const submit = () => (!editing && replacing ? setConfirm(true) : save());

  if (!m) return err ? <Page><Notice tone="danger">{err}</Notice></Page> : <Loading label="Loading" />;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Page>
        <Card alignItems="center" paddingVertical={24} backgroundColor={t.colors.surface}>
          <Sticker design={design} shop={m.trading_name} merchantCode={m.code} till={tillLabel} width={Math.min(width - 96, 280)} />
          <Typography variant="body-xs" color={t.colors.muted} marginTop={12}>
            {editing ? 'Same code, new look. Reprint it when you are ready.' : 'Preview. The real code is made when you issue it.'}
          </Typography>
        </Card>

        {err ? <Notice tone="danger">{err}</Notice> : null}

        <Column gap={10}>
          <SectionLabel>Style</SectionLabel>
          <Segment value={design.template} onValueChange={(v) => set('template', v as StickerTemplate)}>
            {TEMPLATES.map((x) => <Segment.Item key={x.id} value={x.id}><Segment.Label>{x.name}</Segment.Label></Segment.Item>)}
          </Segment>
        </Column>

        <Column gap={10}>
          <SectionLabel>Colour</SectionLabel>
          <Row gap={12} flexWrap="wrap" accessibilityRole="radiogroup">
            {STICKER_COLORS.map((c) => {
              const on = design.color === c.id;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => set('color', c.id)}
                  accessibilityRole="radio"
                  accessibilityLabel={c.name}
                  accessibilityState={{ checked: on }}
                  hitSlop={6}
                  style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.92 : 1 }] })}
                >
                  <View style={{ width: 44, height: 44, borderRadius: 22, padding: 3, borderWidth: 2, borderColor: on ? c.hex : 'transparent' }}>
                    <View style={{ flex: 1, borderRadius: 18, backgroundColor: c.hex, alignItems: 'center', justifyContent: 'center' }}>
                      {on ? <Icon as={CheckIcon} size={18} color="#FFFFFF" /> : null}
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </Row>
        </Column>

        <TextField isInvalid={!!headlineErr}>
          <TextField.Label>Headline</TextField.Label>
          <TextField.Field value={design.headline} onChangeText={(v) => set('headline', v)} maxLength={28} autoCapitalize="sentences" />
          {headlineErr ? <TextField.Error>{headlineErr}</TextField.Error> : <TextField.Description>{28 - design.headline.length} characters left</TextField.Description>}
        </TextField>

        <Card>
          <Card.Body>
            <Switch isSelected={design.showTill} onSelectedChange={(v) => set('showTill', v)} justifyContent="space-between">
              <Switch.Label flex={1}>Show the till number</Switch.Label>
              <Switch.Track><Switch.Thumb /></Switch.Track>
            </Switch>
          </Card.Body>
        </Card>

        <Column gap={10}>
          <SectionLabel>Print size</SectionLabel>
          <Segment value={design.size} onValueChange={(v) => set('size', v as StickerSize)}>
            {SIZES.map((x) => <Segment.Item key={x.id} value={x.id}><Segment.Label>{`${x.name} · ${x.mm / 10} cm`}</Segment.Label></Segment.Item>)}
          </Segment>
        </Column>

        <TextField isInvalid={!!nameErr}>
          <TextField.Label>Sticker name</TextField.Label>
          <TextField.Field value={name} onChangeText={setName} maxLength={40} />
          {nameErr ? <TextField.Error>{nameErr}</TextField.Error> : <TextField.Description>Only you see this, in your list of stickers.</TextField.Description>}
        </TextField>

        <Notice tone="info">The line telling customers to check the shop name is always printed. It is what keeps a fake sticker from working.</Notice>

        <Button size="lg" onPress={submit} isLoading={busy} isDisabled={!!headlineErr || !!nameErr}>
          {editing ? 'Save the look' : 'Issue sticker'}
        </Button>
      </Page>

      <Dialog isOpen={confirm} onOpenChange={setConfirm}>
        <Dialog.Overlay />
        <Dialog.Content gap={12}>
          <Dialog.Title>Replace your current sticker?</Dialog.Title>
          <Dialog.Description>Your current sticker stops working as soon as the new one is issued. Until the new one is printed and on your till, take payments with New sale.</Dialog.Description>
          <Column gap={8} marginTop={8}>
            <Button isLoading={busy} onPress={save}>Issue new sticker</Button>
            <Button variant="ghost" onPress={() => setConfirm(false)}>Cancel</Button>
          </Column>
        </Dialog.Content>
      </Dialog>
    </KeyboardAvoidingView>
  );
}
