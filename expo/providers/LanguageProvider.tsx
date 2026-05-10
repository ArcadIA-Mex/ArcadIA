import AsyncStorage from '@react-native-async-storage/async-storage'
import React, { createContext, useContext, useEffect, useState } from 'react'
import { translations, type Lang } from '@/constants/i18n'

interface LangCtx {
  lang: Lang
  toggle: () => void
  t: (key: string) => string
  tr: (section: keyof typeof translations['es']) => typeof translations['es'][keyof typeof translations['es']]
}

const LangContext = createContext<LangCtx>({
  lang: 'es',
  toggle: () => {},
  t: (k) => k,
  tr: (s) => translations['es'][s] as any,
})

function resolvePath(obj: any, path: string): string {
  const val = path.split('.').reduce((o, k) => o?.[k], obj)
  return typeof val === 'string' ? val : path
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLang] = useState<Lang>('es')

  useEffect(() => {
    AsyncStorage.getItem('arcadia_lang').then((v) => {
      if (v === 'en' || v === 'es') setLang(v)
    })
  }, [])

  const toggle = () => {
    const next: Lang = lang === 'es' ? 'en' : 'es'
    setLang(next)
    AsyncStorage.setItem('arcadia_lang', next)
  }

  const t = (key: string): string => resolvePath(translations[lang], key)

  const tr = (section: keyof typeof translations['es']) =>
    translations[lang][section] as any

  return (
    <LangContext.Provider value={{ lang, toggle, t, tr }}>
      {children}
    </LangContext.Provider>
  )
}

export const useLang = () => useContext(LangContext)
