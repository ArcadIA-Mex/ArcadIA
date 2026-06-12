import createContextHook from '@nkzw/create-context-hook';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

export type SchoolType = 'secundaria' | 'preparatoria' | null;

const STORAGE_KEY = 'arcadia.schoolType';

export const [SchoolTypeProvider, useSchoolType] = createContextHook(() => {
  const [schoolType, setSchoolTypeState] = useState<SchoolType>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then(val => {
        if (val === 'secundaria' || val === 'preparatoria') {
          setSchoolTypeState(val);
        }
      })
      .finally(() => setIsLoaded(true));
  }, []);

  const setSchoolType = useCallback(async (type: SchoolType) => {
    setSchoolTypeState(type);
    if (type) {
      await AsyncStorage.setItem(STORAGE_KEY, type);
    } else {
      await AsyncStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  return { schoolType, setSchoolType, isLoaded };
});
