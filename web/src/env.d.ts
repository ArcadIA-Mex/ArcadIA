/// <reference types="@rsbuild/core/types" />

interface ImportMetaEnv {
  readonly PUBLIC_API_URL?: string;
  /** '1' serves the API from MSW mocks (src/mocks). */
  readonly PUBLIC_API_MOCKS?: string;
  /** '1' with PUBLIC_API_MOCKS=1: Demo Day build, every feature on and mock data kept across reloads. */
  readonly PUBLIC_DEMO?: string;
  /** Where browser errors are reported (optional). */
  readonly PUBLIC_ERROR_ENDPOINT?: string;
  /** Release identifier attached to error reports (e.g. the git SHA). */
  readonly PUBLIC_RELEASE?: string;
  /** School contact address, offered as a mailto fallback when the contact form cannot send. */
  readonly PUBLIC_CONTACT_EMAIL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
