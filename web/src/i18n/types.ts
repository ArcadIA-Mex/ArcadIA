import type { es } from './es';

type Widen<T> = T extends string ? string : { [K in keyof T]: Widen<T[K]> };

/** Shape of every locale: the Spanish tree with string leaves. */
export type Messages = Widen<typeof es>;

export type DeepPartial<T> = T extends string ? T : { [K in keyof T]?: DeepPartial<T[K]> };

type Join<K, P> = K extends string ? (P extends string ? `${K}.${P}` : never) : never;

/** Every dotted path to a string leaf, e.g. `auth.login.title`. */
export type MessageKey<T = Messages> = T extends string
  ? never
  : { [K in keyof T & string]: T[K] extends string ? K : Join<K, MessageKey<T[K]>> }[keyof T & string];

export type Locale = 'es' | 'en';
