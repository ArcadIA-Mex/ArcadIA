# LibreChat attribution

The composer composition/IME keyboard guard in `src/features/chat/useComposerKeyboard.ts`
is adapted from LibreChat's `client/src/hooks/Input/useTextarea.ts` at commit
`a378657583567310c841d652b0f6b00c83e2bd6b`:
https://github.com/LibreChat-AI/LibreChat/blob/a378657583567310c841d652b0f6b00c83e2bd6b/client/src/hooks/Input/useTextarea.ts

Changes: isolated the composition guard and keyboard behavior into a small React hook;
replaced LibreChat's shortcut resolver and state dependencies with ArcadIA's Enter-to-send,
Shift+Enter-to-newline and pending-request guard.

The student chat layout is inspired by LibreChat. Its messaging test scenarios were consulted:
https://github.com/LibreChat-AI/LibreChat/blob/a378657583567310c841d652b0f6b00c83e2bd6b/e2e/specs/messages.spec.ts
The e2e folder is a test suite, not a distributable chat component. ArcadIA uses its own
student API, navigation, styling, and session state; no LibreChat server is bundled.

Copyright (c) 2026 LibreChat. Licensed under MIT. The full license is distributed in
`public/licenses/LibreChat-MIT.txt` and is available at `/licenses/LibreChat-MIT.txt`.
