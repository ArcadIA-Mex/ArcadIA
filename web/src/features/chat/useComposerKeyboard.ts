// Adapted from LibreChat useTextarea.ts (MIT, Copyright (c) 2026 LibreChat).
// Source and changes documented in THIRD_PARTY_NOTICES.md.
import { useRef, type KeyboardEvent } from 'react';
export function useComposerKeyboard(send: () => void, disabled: boolean) {
  const isComposing = useRef(false);
  return {
    onCompositionStart: () => { isComposing.current = true; },
    onCompositionEnd: () => { isComposing.current = false; },
    onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => {
      // Safari IME input may report Process/keyCode 229 instead of isComposing.
      const composing = isComposing.current || e.nativeEvent.isComposing || e.key === 'Process' || e.keyCode === 229;
      if (e.key !== 'Enter' || e.shiftKey || composing) return;
      e.preventDefault();
      if (!disabled) send();
    },
  };
}
