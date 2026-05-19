import React, { useEffect, useMemo, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { colors, typography } from '@/constants/theme';
import { gradeFullSecundariaLine } from '@/constants/spanishText';
import type { ClassRow } from '@/lib/api';

const GRADES = [6, 7, 8] as const;

type Props = {
  classes: ClassRow[];
  classId: string | null;
  onSelectClass: (id: string | null) => void;
  lt: (key: string) => string;
  yearLabel?: string;
  sectionLabel?: string;
  subjectLabel?: string;
};

export function ClassHierarchyPicker({
  classes,
  classId,
  onSelectClass,
  lt,
  yearLabel = 'Año',
  sectionLabel = 'Sección',
  subjectLabel = 'Materia',
}: Props) {
  const availableGrades = useMemo(
    () => GRADES.filter((g) => classes.some((c) => c.grade === g)),
    [classes],
  );

  const [selectedGrade, setSelectedGrade] = useState<number | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);

  useEffect(() => {
    if (classId) {
      const c = classes.find((x) => x.id === classId);
      if (c) {
        setSelectedGrade(c.grade);
        setSelectedGroup(c.group_name);
      }
    } else if (availableGrades.length > 0 && selectedGrade === null) {
      setSelectedGrade(availableGrades[0]);
    }
  }, [classId, classes, availableGrades, selectedGrade]);

  const groupsForGrade = useMemo(() => {
    if (selectedGrade === null) return [];
    return [...new Set(classes.filter((c) => c.grade === selectedGrade).map((c) => c.group_name))].sort();
  }, [classes, selectedGrade]);

  const subjectsForGroup = useMemo(() => {
    if (selectedGrade === null || !selectedGroup) return [];
    return classes
      .filter((c) => c.grade === selectedGrade && c.group_name === selectedGroup)
      .sort((a, b) => a.subject.localeCompare(b.subject));
  }, [classes, selectedGrade, selectedGroup]);

  const pickClassForGroup = (grade: number, group: string) => {
    const matches = classes.filter((c) => c.grade === grade && c.group_name === group);
    if (matches.length === 1) {
      onSelectClass(matches[0].id);
    } else {
      onSelectClass(null);
    }
  };

  useEffect(() => {
    if (selectedGrade === null) return;
    if (groupsForGrade.length > 0 && (!selectedGroup || !groupsForGrade.includes(selectedGroup))) {
      const grp = groupsForGrade[0];
      setSelectedGroup(grp);
      pickClassForGroup(selectedGrade, grp);
    }
  }, [groupsForGrade, selectedGroup, selectedGrade, classes]);

  useEffect(() => {
    if (subjectsForGroup.length === 1 && classId !== subjectsForGroup[0].id) {
      onSelectClass(subjectsForGroup[0].id);
    }
  }, [subjectsForGroup, classId]);

  if (classes.length === 0) {
    return <Text style={typography.caption}>No tienes clases asignadas.</Text>;
  }

  const pill = (active: boolean) => ({
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: active ? colors.accentBg : colors.bgCard,
    borderWidth: 1,
    borderColor: active ? colors.accent : colors.border,
    minWidth: 100,
  });

  const pillText = (active: boolean) => ({
    color: active ? colors.accent : colors.textMuted,
    fontWeight: '700' as const,
    fontSize: 11,
    textAlign: 'center' as const,
  });

  return (
    <View style={{ gap: 14, marginBottom: 16 }}>
      <View>
        <Text style={[typography.captionBold, { marginBottom: 8 }]}>{yearLabel}</Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {availableGrades.map((g) => {
            const active = selectedGrade === g;
            return (
              <TouchableOpacity
                key={g}
                onPress={() => {
                  setSelectedGrade(g);
                  setSelectedGroup(null);
                  onSelectClass(null);
                }}
                style={pill(active)}
              >
                <Text style={pillText(active)} numberOfLines={3}>
                  {gradeFullSecundariaLine(g, lt)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {selectedGrade !== null && groupsForGrade.length > 0 ? (
        <View>
          <Text style={[typography.captionBold, { marginBottom: 8 }]}>{sectionLabel}</Text>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {groupsForGrade.map((grp) => {
              const active = selectedGroup === grp;
              return (
                <TouchableOpacity
                  key={grp}
                onPress={() => {
                  setSelectedGroup(grp);
                  if (selectedGrade !== null) pickClassForGroup(selectedGrade, grp);
                }}
                  style={{
                    ...pill(active),
                    minWidth: 56,
                    paddingHorizontal: 16,
                  }}
                >
                  <Text style={{ ...pillText(active), fontSize: 14 }}>{grp}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ) : null}

      {selectedGroup && subjectsForGroup.length > 0 ? (
        <View>
          <Text style={[typography.captionBold, { marginBottom: 8 }]}>{subjectLabel}</Text>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {subjectsForGroup.map((c) => {
              const active = classId === c.id;
              return (
                <TouchableOpacity
                  key={c.id}
                  onPress={() => onSelectClass(c.id)}
                  style={{ ...pill(active), flex: 1, minWidth: 140 }}
                >
                  <Text style={pillText(active)} numberOfLines={2}>
                    {c.subject}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ) : null}
    </View>
  );
}
