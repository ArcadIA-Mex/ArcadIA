import { useState } from 'react';
import { BookOpen, Mail, Plus } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  Dialog,
  EmptyState,
  ErrorState,
  IconBox,
  Meter,
  PageHeader,
  Select,
  Skeleton,
  Spinner,
  StatCard,
  StatGrid,
  Switch,
  Table,
  Tabs,
  TextField,
  useConfirm,
  useToast,
} from '@/ui';
import styles from './Dev.module.css';

const rows = [
  { id: '1', name: 'Valeria Ortiz Ramírez', score: 92 },
  { id: '2', name: 'Diego Martínez López', score: 78 },
];

/** Dev-only gallery of every UI kit component and state (issue #5). */
export function UiPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'a' | 'b'>('a');

  return (
    <main className={styles.page}>
      <PageHeader plain overline="UI kit" title="Componentes" subtitle="Cada componente y estado." actions={<Button icon={<Plus size={16} />}>Acción</Button>} />

      <section className={styles.section}>
        <h2>Buttons</h2>
        <div className={styles.row}>
          <Button>Primario</Button>
          <Button variant="secondary">Secundario</Button>
          <Button variant="ghost">Fantasma</Button>
          <Button variant="danger">Eliminar</Button>
          <Button loading>Guardando…</Button>
          <Button disabled>Deshabilitado</Button>
          <Button size="sm">Pequeño</Button>
        </div>
      </section>

      <section className={styles.section}>
        <h2>Fields</h2>
        <div className={styles.form}>
          <TextField label="Correo electrónico" placeholder="ejemplo@escuela.mx" icon={<Mail size={16} />} />
          <TextField label="Contraseña" type="password" placeholder="••••••••" hint="Mínimo 8 caracteres." />
          <TextField label="Con error" defaultValue="abc" error="La contraseña debe tener al menos 8 caracteres." />
          <Select label="Grupo" options={[{ value: 'a', label: '2° A' }, { value: 'b', label: '2° B' }]} />
        </div>
        <div className={styles.row}>
          <Checkbox label="Casilla" defaultChecked />
          <Switch label="Interruptor" />
        </div>
      </section>

      <section className={styles.section}>
        <h2>Surfaces</h2>
        <StatGrid>
          <StatCard tint="sage" icon={<BookOpen size={20} />} value="25M" label="Millones" description="de estudiantes en educación básica." />
          <StatCard tint="lavender" icon={<BookOpen size={20} />} value="240K" label="Escuelas" />
        </StatGrid>
        <Card>
          <CardHeader title="Tarjeta" action={<Badge tone="success">Publicado</Badge>} />
          <div className={styles.row}>
            <Badge>Neutral</Badge>
            <Badge tone="success">Aprobado</Badge>
            <Badge tone="warning">Pendiente</Badge>
            <Badge tone="danger">Error</Badge>
            <Badge tone="info">Borrador</Badge>
            <IconBox tint="coral">
              <BookOpen size={18} />
            </IconBox>
          </div>
          <Meter value={0.4} label="Uso" />
        </Card>
        <Tabs label="Ejemplo" value={tab} onChange={setTab} tabs={[{ value: 'a', label: 'Crear' }, { value: 'b', label: 'Historial' }]} />
        <Table
          caption="Ejemplo"
          rows={rows}
          rowKey={(r) => r.id}
          emptyText="Sin datos"
          columns={[
            { key: 'name', header: 'Estudiante', render: (r) => <strong>{r.name}</strong> },
            { key: 'score', header: 'Calificación', numeric: true, render: (r) => r.score },
          ]}
        />
      </section>

      <section className={styles.section}>
        <h2>States</h2>
        <Skeleton height={48} />
        <Spinner label="Cargando" />
        <EmptyState title="Aún no hay tareas" text="Cuando publiques una tarea aparecerá aquí." action={<Button variant="secondary">Crear tarea</Button>} />
        <ErrorState title="No pudimos cargar esta información." action={<Button variant="secondary" size="sm">Reintentar</Button>} />
      </section>

      <section className={styles.section}>
        <h2>Feedback</h2>
        <div className={styles.row}>
          <Button variant="secondary" onClick={() => toast.success('Tarea publicada.')}>Toast éxito</Button>
          <Button variant="secondary" onClick={() => toast.error('No se pudo publicar la tarea.')}>Toast error</Button>
          <Button
            variant="secondary"
            onClick={async () => {
              const ok = await confirm({ title: '¿Eliminar tarea?', message: 'Esta acción no se puede deshacer.', confirmLabel: 'Eliminar', destructive: true });
              toast.show(ok ? 'Confirmado' : 'Cancelado');
            }}
          >
            Confirmar
          </Button>
          <Button variant="secondary" onClick={() => setOpen(true)}>Diálogo</Button>
        </div>
        <Dialog open={open} onClose={() => setOpen(false)} title="Diálogo" actions={<Button onClick={() => setOpen(false)}>Cerrar</Button>}>
          <p>Contenido del diálogo.</p>
        </Dialog>
      </section>
    </main>
  );
}
