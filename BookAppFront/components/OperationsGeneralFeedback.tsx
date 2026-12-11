import { isAxiosError } from 'axios';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Badge, Chips, OpsCard, useOps } from '@/components/operations/OpsKit';
import { opsStyles as styles } from '@/components/styles/OpsKit.styles';
import AppButton from '@/components/ui/AppButton';
import ScreenState from '@/components/ui/ScreenState';
import { operationsApi, type OperationsFeedback, type OperationsFeedbackPage } from '@/src/services/api';
import { feedbackCategories, feedbackStatuses, type FeedbackCategory, type FeedbackStatus } from '@/src/utils/feedback';

const dateLabel = (value: string) => new Date(value).toLocaleString('ko-KR');

type Props = { revision: number; counts: Partial<Record<FeedbackStatus, number>>; onChanged: () => void };

/** 일반 피드백: 상태별 칸을 누르면 그 상태만 본다. 펼친 의견에서 상태를 바꾼다. */
export default function OperationsGeneralFeedback({ revision, counts, onChanged }: Props) {
  const { colors, text, muted } = useOps();
  const [category, setCategory] = useState<FeedbackCategory | ''>('');
  const [status, setStatus] = useState<FeedbackStatus | ''>('');
  const [cursors, setCursors] = useState<number[]>([]);
  const [page, setPage] = useState<OperationsFeedbackPage | null>(null);
  const [pageError, setPageError] = useState('');
  const [expanded, setExpanded] = useState<number>();
  const [saving, setSaving] = useState<FeedbackStatus>();
  const [savingError, setSavingError] = useState('');
  const saveRequest = useRef<AbortController | null>(null);
  const beforeId = cursors.at(-1);
  const nextCursor = page?.nextBeforeId;

  useEffect(() => {
    const controller = new AbortController();
    setPageError('');
    void operationsApi.feedback({ category, status, before_id: beforeId }, controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setPage(data);
    }).catch(() => {
      if (!controller.signal.aborted) setPageError('피드백을 불러오지 못했어요.');
    });
    return () => controller.abort();
  }, [beforeId, category, revision, status]);

  useEffect(() => () => saveRequest.current?.abort(), []);

  const resetList = () => {
    setCursors([]);
    setPage(null);
    setPageError('');
    setSavingError('');
    setExpanded(undefined);
  };

  const saveStatus = async (entry: OperationsFeedback, next: FeedbackStatus) => {
    if (saveRequest.current || entry.status === next) return;
    const controller = new AbortController();
    saveRequest.current = controller;
    setSaving(next);
    setSavingError('');
    try {
      await operationsApi.updateStatus(entry, next, controller.signal);
      if (!controller.signal.aborted) {
        const updated = { ...entry, status: next, statusVersion: entry.statusVersion + 1 };
        setPage(current => current && ({ ...current, items: current.items.flatMap(item => {
          if (item.id !== entry.id) return [item];
          return !status || status === next ? [updated] : [];
        }) }));
        onChanged();
      }
    } catch (failure) {
      if (controller.signal.aborted) return;
      setSavingError(isAxiosError(failure) && failure.response?.status === 409
        ? '상태가 이미 바뀌었어요. 새로고침한 뒤 다시 시도해주세요.' : '상태를 저장하지 못했어요. 다시 시도해주세요.');
    } finally {
      saveRequest.current = null;
      if (!controller.signal.aborted) setSaving(undefined);
    }
  };

  const total = feedbackStatuses.reduce((sum, item) => sum + (counts[item.value] ?? 0), 0);
  const pickStatus = (next: FeedbackStatus | '') => {
    if (saving || status === next) return;
    resetList();
    setStatus(next);
  };

  return (
    <View style={styles.stack}>
      <View style={styles.stats} accessibilityRole="radiogroup" accessibilityLabel="피드백 상태">
        {[{ value: '' as const, label: '전체' }, ...feedbackStatuses].map(item => {
          const on = status === item.value;
          const value = item.value ? counts[item.value] ?? 0 : total;
          const fresh = item.value === 'NEW' && value > 0;
          return (
            <Pressable key={item.value || 'all'} accessibilityRole="radio" accessibilityState={{ checked: on }}
              accessibilityLabel={`${item.label} ${value}건`} onPress={() => pickStatus(item.value)}
              style={[styles.stat, { flexBasis: 0, minWidth: 72, borderColor: on ? colors.text : colors.line,
                borderWidth: on ? 2 : 1, backgroundColor: colors.card }]}>
              <Text style={[styles.statLabel, muted]}>{item.label}</Text>
              <View style={styles.numberRow}>
                <Text style={[styles.number, styles.numberSmall, { color: fresh ? colors.danger : value ? colors.text : colors.inkSoft }]}>{value}</Text>
                <Text style={[styles.unit, muted]}>건</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <Chips label="피드백 유형" value={category} disabled={!!saving}
        options={[{ value: '' as const, label: '전체 유형' }, ...feedbackCategories]}
        onChange={next => { if (category !== next) { resetList(); setCategory(next); } }} />

      {pageError ? <ScreenState title={pageError} action="다시 시도" onAction={onChanged} />
        : !page ? <ScreenState title="피드백을 불러오고 있어요" loading />
        : !page.items.length ? <ScreenState title="이 조건의 피드백이 없어요" />
        : page.items.map(item => {
          const open = expanded === item.id;
          const label = feedbackCategories.find(entry => entry.value === item.category)?.label ?? item.category;
          const statusLabel = feedbackStatuses.find(entry => entry.value === item.status)?.label ?? item.status;
          return (
            <OpsCard key={item.id} title={label} meta={dateLabel(item.createdAt)}
              style={item.status === 'NEW' ? { borderLeftWidth: 3, borderLeftColor: colors.danger } : undefined}>
              <View style={styles.rowStart}>
                <Badge tone={item.status === 'NEW' ? 'danger' : item.status === 'RESOLVED' ? 'ok' : 'muted'}>{statusLabel}</Badge>
              </View>
              <Text selectable style={[styles.body, text, { marginTop: 4 }]} numberOfLines={open ? undefined : 3}>{item.message}</Text>
              <AppButton title={open ? '접기' : '상태 바꾸기'} compact variant="ghost" style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }}
                accessibilityState={{ expanded: open }} disabled={!!saving} onPress={() => {
                  setSavingError('');
                  setExpanded(open ? undefined : item.id);
                }} />
              {open ? (
                <>
                  <View style={styles.chips}>
                    {feedbackStatuses.map(option => (
                      <AppButton key={option.value} title={option.label} compact variant={option.value === item.status ? 'primary' : 'secondary'}
                        accessibilityState={{ selected: option.value === item.status }}
                        disabled={!!saving || option.value === item.status} loading={saving === option.value}
                        onPress={() => void saveStatus(item, option.value)} />
                    ))}
                  </View>
                  {savingError ? <Text accessibilityRole="alert" style={[styles.label, { color: colors.danger }]}>{savingError}</Text> : null}
                </>
              ) : null}
            </OpsCard>
          );
        })}
      {cursors.length || nextCursor ? (
        <View style={styles.row}>
          <AppButton title="최근 페이지" compact variant="secondary" disabled={!cursors.length || !!saving} onPress={() => {
            setPage(null); setExpanded(undefined); setCursors(current => current.slice(0, -1));
          }} />
          <AppButton title="오래된 의견 더 보기" compact variant="secondary" disabled={!nextCursor || !!saving} onPress={() => {
            if (nextCursor) { setCursors(current => [...current, nextCursor]); setPage(null); setExpanded(undefined); }
          }} />
        </View>
      ) : null}
    </View>
  );
}
