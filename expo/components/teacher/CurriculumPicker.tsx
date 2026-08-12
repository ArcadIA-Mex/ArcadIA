import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, input, typography } from '@/constants/theme';
import { teacher, type CurriculumDiscipline, type CurriculumNode, type CurriculumResponse } from '@/lib/api';

export interface SelectedUnit {
  tocItemId: string;
  title: string;
  discipline: string | null;
}

interface Props {
  classId: string | null;
  value: SelectedUnit | null;
  onSelect: (unit: SelectedUnit | null) => void;
}

/** Flatten a node and its descendants, so search can match at any level. */
function flatten(node: CurriculumNode, trail: string[] = []): Array<{ node: CurriculumNode; trail: string[] }> {
  const here = { node, trail };
  return node.children.reduce<Array<{ node: CurriculumNode; trail: string[] }>>(
    (acc, child) => acc.concat(flatten(child, [...trail, node.title])),
    [here],
  );
}

/**
 * Pick the curriculum unit a generation should be anchored to.
 *
 * Grouped by discipline, because a SEP campo formativo holds several: the flat
 * list this replaces showed a biology teacher twenty maths topics before any of
 * theirs, since it simply took the first twenty rows in book order.
 *
 * Availability is judged per discipline, not per unit. Chunk-to-unit binding
 * depends on page numbers recorded during PDF ingest, which are unreliable for
 * many books, so a per-unit count would read zero almost everywhere and disable
 * topics that do have content behind them.
 */
export function CurriculumPicker({ classId, value, onSelect }: Props) {
  const [data, setData] = useState<CurriculumResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [openDiscipline, setOpenDiscipline] = useState<string | null>(null);

  useEffect(() => {
    if (!classId) { setData(null); return; }
    setLoading(true);
    setError('');
    teacher.curriculum(classId)
      .then((res) => {
        setData(res);
        const only = res.books[0]?.disciplines;
        // Auto-open when there is nothing to choose between.
        setOpenDiscipline(only && only.length === 1 ? (only[0].name ?? '') : null);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'No se pudo cargar el índice.'))
      .finally(() => setLoading(false));
  }, [classId]);

  // Clear a selection that belongs to a different class.
  useEffect(() => { onSelect(null); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [classId]);

  const disciplines = useMemo<CurriculumDiscipline[]>(
    () => data?.books.flatMap((b) => b.disciplines) ?? [],
    [data],
  );

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    return disciplines.flatMap((d) =>
      d.units.flatMap((u) => flatten(u))
        .filter(({ node }) => node.title.toLowerCase().includes(q))
        .map(({ node, trail }) => ({ node, trail, discipline: d.name })),
    ).slice(0, 30);
  }, [query, disciplines]);

  if (!classId) {
    return <Text style={typography.caption}>Elige una clase para ver los temas del libro.</Text>;
  }
  if (loading) return <ActivityIndicator color={colors.accent} style={{ marginVertical: 12 }} />;
  if (error) return <Text style={[typography.caption, { color: colors.danger }]}>{error}</Text>;
  if (!data || disciplines.length === 0) {
    return (
      <Text style={typography.caption}>
        No hay índice cargado para esta materia. Pide al administrador que ingrese el libro.
      </Text>
    );
  }

  const renderUnit = (node: CurriculumNode, discipline: string | null, trail: string[] = []) => {
    const active = value?.tocItemId === node.id;
    const pages = node.pageStart
      ? `p. ${node.pageStart}${node.pageEnd && node.pageEnd !== node.pageStart ? `–${node.pageEnd}` : ''}`
      : '';
    return (
      <View key={node.id}>
        <TouchableOpacity
          onPress={() => onSelect(active ? null : { tocItemId: node.id, title: node.title, discipline })}
          style={{
            paddingVertical: 9,
            paddingHorizontal: 12,
            marginBottom: 4,
            marginLeft: trail.length * 14,
            borderRadius: 9,
            backgroundColor: active ? colors.accentBg : colors.bgCard,
            borderWidth: 1,
            borderColor: active ? colors.accent : colors.border,
          }}
        >
          <Text
            style={{
              fontSize: 13,
              fontWeight: active ? '700' : '500',
              color: active ? colors.accent : colors.textPrimary,
            }}
            numberOfLines={2}
          >
            {node.title}
          </Text>
          {pages ? <Text style={[typography.caption, { fontSize: 10, marginTop: 2 }]}>{pages}</Text> : null}
        </TouchableOpacity>
        {node.children.map((child) => renderUnit(child, discipline, [...trail, node.title]))}
      </View>
    );
  };

  return (
    <View>
      {value ? (
        <View
          style={{
            flexDirection: 'row', alignItems: 'center', gap: 8,
            padding: 10, borderRadius: 10, marginBottom: 10,
            backgroundColor: colors.accentBg, borderWidth: 1, borderColor: colors.accent,
          }}
        >
          <Ionicons name="bookmark" size={14} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={[typography.captionBold, { color: colors.accent, fontSize: 11 }]}>
              {value.discipline ? `${value.discipline} · tema seleccionado` : 'Tema seleccionado'}
            </Text>
            <Text style={[typography.bodyBold, { fontSize: 13 }]} numberOfLines={2}>{value.title}</Text>
          </View>
          <TouchableOpacity onPress={() => onSelect(null)} accessibilityLabel="Quitar tema">
            <Ionicons name="close-circle" size={20} color={colors.textMuted} />
          </TouchableOpacity>
        </View>
      ) : null}

      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Buscar un tema del libro…"
        placeholderTextColor={colors.textMuted}
        style={[input, { marginBottom: 10 }]}
      />

      {matches ? (
        <ScrollView style={{ maxHeight: 260 }} nestedScrollEnabled>
          {matches.length === 0 ? (
            <Text style={typography.caption}>Ningún tema del libro coincide con “{query.trim()}”.</Text>
          ) : (
            matches.map(({ node, trail, discipline }) => (
              <TouchableOpacity
                key={node.id}
                onPress={() => onSelect({ tocItemId: node.id, title: node.title, discipline })}
                style={{
                  paddingVertical: 9, paddingHorizontal: 12, marginBottom: 4, borderRadius: 9,
                  backgroundColor: value?.tocItemId === node.id ? colors.accentBg : colors.bgCard,
                  borderWidth: 1,
                  borderColor: value?.tocItemId === node.id ? colors.accent : colors.border,
                }}
              >
                <Text style={{ fontSize: 13, color: colors.textPrimary }} numberOfLines={2}>{node.title}</Text>
                <Text style={[typography.caption, { fontSize: 10, marginTop: 2 }]}>
                  {[discipline, ...trail].filter(Boolean).join(' › ')}
                </Text>
              </TouchableOpacity>
            ))
          )}
        </ScrollView>
      ) : (
        <ScrollView style={{ maxHeight: 300 }} nestedScrollEnabled>
          {disciplines.map((d) => {
            const key = d.name ?? '';
            const open = openDiscipline === key;
            const empty = d.chunkCount === 0;
            return (
              <View key={key || 'sin-disciplina'} style={{ marginBottom: 8 }}>
                <TouchableOpacity
                  onPress={() => setOpenDiscipline(open ? null : key)}
                  style={{
                    flexDirection: 'row', alignItems: 'center', gap: 8,
                    padding: 11, borderRadius: 10,
                    backgroundColor: colors.bgCardElevated,
                    borderWidth: 1, borderColor: colors.border,
                    opacity: empty ? 0.55 : 1,
                  }}
                >
                  <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={14} color={colors.textMuted} />
                  <Text style={[typography.bodyBold, { flex: 1, fontSize: 13 }]}>
                    {d.name ?? 'Temas del libro'}
                  </Text>
                  <Text style={[typography.caption, { fontSize: 10 }]}>
                    {empty ? 'sin libro cargado' : `${d.units.length} temas`}
                  </Text>
                </TouchableOpacity>
                {open ? (
                  <View style={{ marginTop: 6 }}>
                    {empty ? (
                      <Text style={[typography.caption, { paddingHorizontal: 12, paddingBottom: 6 }]}>
                        El libro de esta disciplina no está cargado; la IA no podría citarlo.
                      </Text>
                    ) : null}
                    {d.units.map((u) => renderUnit(u, d.name))}
                  </View>
                ) : null}
              </View>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}
