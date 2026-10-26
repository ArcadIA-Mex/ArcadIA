import { useState } from 'react';
import { APP_NAME } from '@/global';
import { Badge, Button, Card, CardHeader, Checkbox, ContentCard, EmptyState, ErrorState, Grid, Icon, IconButton, Logo, Row, Select, Skeleton, Spinner, Stack, Switch, Tag, TextArea, TextField } from '@/ui';
import leaf from '../assets/figma/photo-leaf.png';
import globe from '../assets/figma/photo-globe.png';
import numbers from '../assets/figma/photo-numbers.png';
import reading from '../assets/figma/photo-reading.png';
import styles from './Foundations.module.css';

const palette = ['coral', 'yellow', 'green', 'green-dark', 'green-ink', 'cream', 'beige', 'purple', 'lavender', 'mint', 'black', 'gray', 'gray-light', 'white'] as const;
const photos = [{ src: leaf, alt: 'Hoja verde' }, { src: globe, alt: 'Libro y globo terráqueo' }, { src: numbers, alt: 'Bloques de números' }, { src: reading, alt: 'Lectura en una tableta' }];

/** Development gallery, not a public marketing page or a live account form. */
export function Foundations() {
  const [count, setCount] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [attempted, setAttempted] = useState(false);
  return <main className={styles.page}>
    <header className={styles.header}>
      <Logo />
      <Tag>Biblioteca de componentes</Tag>
      <h1>Fundamentos visuales</h1>
      <p>Colores, tipografía y componentes reutilizables de {APP_NAME}.</p>
      <nav aria-label="Secciones"><a href="#colors">Colores</a><a href="#type">Tipografía</a><a href="#controls">Controles</a><a href="#cards">Tarjetas</a><a href="#photos">Imágenes</a></nav>
    </header>
    <section id="colors" className={styles.section} aria-labelledby="colors-title">
      <h2 id="colors-title">Colores</h2>
      <div className={styles.swatches}>{palette.map(color => <div className={styles.swatch} key={color}>
        <div style={{ background: `var(--palette-${color})` }} /><code>{color}</code>
      </div>)}</div>
    </section>
    <section id="type" className={styles.section} aria-labelledby="type-title">
      <h2 id="type-title">Tipografía</h2>
      <p className={styles.display}>Aprender abre caminos</p>
      <h3>Una nueva forma de aprender</h3><h4>Explora a tu ritmo</h4>
      <p className={styles.lead}>Contenido claro, cercano y diseñado para cada estudiante.</p>
      <p>Texto base · 16 px. Las fuentes usan SF Pro cuando está disponible y la fuente del sistema como alternativa.</p>
      <small>Texto auxiliar · 12 px</small>
    </section>
    <section id="controls" className={styles.section} aria-labelledby="controls-title">
      <h2 id="controls-title">Controles</h2>
      <Row><Button onClick={() => setCount(v => v + 1)}>Continuar</Button><Button variant="secondary" onClick={() => setCount(0)}>Restablecer</Button><Button variant="ghost" onClick={() => setCount(v => v + 1)}>Ver más</Button><Button disabled>No disponible</Button><Button loading>Cargando</Button></Row>
      <Row><Button size="sm" onClick={() => setCount(v => v + 1)}>Compacto</Button><Button size="sm" variant="secondary" onClick={() => setCount(0)}>Restablecer</Button><Button variant="danger" onClick={() => setCount(0)}>Limpiar</Button><IconButton label="Mostrar opciones" aria-expanded={menuOpen} aria-controls="preview-options" onClick={() => setMenuOpen(v => !v)}><Icon name="menu" /></IconButton></Row>
      <p role="status">Interacciones: {count}</p>
      {menuOpen && <Card id="preview-options">Opciones de ejemplo</Card>}
      <Grid min={280}>
        <form className={styles.form} noValidate onSubmit={event => { event.preventDefault(); setAttempted(true); setMessage(name.trim() ? 'Validación correcta. Esta demostración no envía datos.' : 'Escribe tu nombre.'); }}>
          <TextField label="Nombre" value={name} onChange={event => setName(event.target.value)} placeholder="Tu nombre" hint="Como quieres que te llamemos" error={attempted && !name.trim() ? 'Escribe tu nombre.' : undefined} required />
          <TextField label="Contraseña de ejemplo" type="password" autoComplete="off" hint="Solo para probar el control visual" />
          <Select label="Nivel educativo" options={[{ value: 'secundaria', label: 'Secundaria' }, { value: 'preparatoria', label: 'Preparatoria' }]} />
          <TextArea label="Comentario" placeholder="Escribe aquí" hint="Campo de ejemplo" />
          <Checkbox label="Acepto la selección de ejemplo" /><Switch label="Activar opción de ejemplo" />
          <Button type="submit">Probar formulario</Button><p role="status">{message}</p>
        </form>
        <Stack><TextField label="Campo deshabilitado" disabled value="No editable" /><TextField label="Campo con error" error="Revisa este valor" defaultValue="Ejemplo" /><Select label="Selector deshabilitado" disabled options={[{ value: '', label: 'No disponible' }]} /><TextArea label="Comentario deshabilitado" disabled /></Stack>
      </Grid>
    </section>
    <section id="cards" className={styles.section} aria-labelledby="cards-title">
      <h2 id="cards-title">Tarjetas y estados</h2>
      <Grid min={280}><ContentCard title="Ciencias" category="Materia" body="Descubre nuevas ideas y explora el mundo a través de la ciencia." href="#controls" linkLabel="Explorar" />
        <Card><CardHeader title="Estados compartidos" /><Stack gap={4}><Row><Tag>Categoría</Tag><Badge tone="success">Listo</Badge><Badge tone="warning">Pendiente</Badge><Badge tone="danger">Error</Badge></Row><Spinner label="Cargando contenido" /><Skeleton height={60} /><EmptyState title="Sin resultados" text="Aquí aparecerá el contenido." /><ErrorState title="No se pudo cargar" text="Ejemplo del estado de error." /></Stack></Card>
      </Grid>
    </section>
    <section id="photos" className={styles.section} aria-labelledby="photos-title">
      <h2 id="photos-title">Imágenes de Figma</h2><div className={styles.photos}>{photos.map(photo => <img key={photo.src} src={photo.src} alt={photo.alt} loading="lazy" />)}</div>
    </section>
  </main>;
}
