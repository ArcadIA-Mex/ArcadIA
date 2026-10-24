import { useState } from 'react';
import { MVP_MODE } from '@/lib/env';
import { useMutation } from '@tanstack/react-query';
import { Check, Sparkles } from 'lucide-react';
import type { FeatureKey } from '@/api/proposed';
import { features } from '@/api/proposed';
import { messageForError } from '@/api';
import { useAuth } from '@/auth';
import { useI18n } from '@/i18n';
import { storage } from '@/lib/storage';
import { Badge, Button, Card, FormError, IconBox, Muted, Stack, useToast } from '@/ui';
import styles from './flags.module.css';

const interestKey = (userId: string, feature: FeatureKey) => `arcadia.interest.${userId}.${feature}`;

/** Shown in place of a feature the school has as 'soon'. The real screen never loads. */
export function ComingSoonPage({ feature }: { feature: FeatureKey }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const key = interestKey(user?.id ?? 'anon', feature);
  const toast = useToast();
  const [sent, setSent] = useState(() => storage.get(key) === '1');

  const interest = useMutation({
    mutationFn: () => features.interest(feature),
    onSuccess: () => {
      setSent(true);
      toast.success(t('soon.thanksToast'));
      // Only a convenience; the server keeps one interest per user and feature.
      storage.set(key, '1');
    },
  });

  return (
    <Card className={styles.soon}>
      <Stack gap={4}>
        <IconBox tint="lavender" large>
          <Sparkles size={24} aria-hidden />
        </IconBox>
        <div>
          <Badge tone="info">{t('soon.badge')}</Badge>
        </div>
        <h1 className={styles.title}>{t(`soon.features.${feature}.title`)}</h1>
        <p className={styles.lead}>{t(`soon.features.${feature}.desc`)}</p>
        <Muted>{t('soon.body')}</Muted>
        <div aria-live="polite">
          {sent ? (
            <p className={styles.thanks}>
              <Check size={18} aria-hidden /> {t('soon.thanks')}
            </p>
          ) : (
            <Button disabled={MVP_MODE} onClick={() => interest.mutate()} loading={interest.isPending}>
              {t('soon.interest')}
            </Button>
          )}
          {interest.isError && <FormError>{messageForError(interest.error, t('errors.generic'))}</FormError>}
        </div>
      </Stack>
    </Card>
  );
}
