import React, { createContext, useContext } from 'react'
import { translations, type Lang } from '@/constants/i18n'

interface LangCtx {
  lang: Lang
  t: (key: string) => string
  tr: (section: keyof typeof translations['es']) => typeof translations['es'][keyof typeof translations['es']]
}

const LangContext = createContext<LangCtx>({
  lang: 'es',
  t: (k) => k,
  tr: (s) => translations['es'][s] as any,
})

function resolvePath(obj: any, path: string): string {
  const val = path.split('.').reduce((o, k) => o?.[k], obj)
  return typeof val === 'string' ? val : path
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const lang: Lang = 'es'

  const t = (key: string): string => resolvePath(translations[lang], key)

  const tr = (section: keyof typeof translations['es']) =>
    translations[lang][section] as any

  return (
    <LangContext.Provider value={{ lang, t, tr }}>
      {children}
    </LangContext.Provider>
  )
}

export const useLang = () => useContext(LangContext)
