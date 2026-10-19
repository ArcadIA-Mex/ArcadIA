import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { db } from '@/mocks/db';
import { renderApp, signIn } from '@/test/render';

async function ask(text: string) {
  await userEvent.type(await screen.findByLabelText('Escribe tu pregunta'), text);
  await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
}

describe('tutor agents (US-10)', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('lists the five live agents', async () => {
    signIn('estudiante@demo.mx');
    renderApp('/estudiante/agentes');
    for (const name of ['Explica', 'ResumIA', 'Destaca', 'Planifica', 'Busca']) {
      expect(await screen.findByRole('link', { name: `Abrir ${name}` })).toBeInTheDocument();
    }
  });

  it('answers with textbook citations', async () => {
    signIn('estudiante@demo.mx');
    renderApp('/estudiante/agentes/explica');
    await ask('¿Qué es una ecuación?');
    const sources = await screen.findByLabelText('Fuentes del libro');
    expect(within(sources).getByText(/pág\. 80 · Despejar una incógnita/)).toBeInTheDocument();
    expect(await screen.findByText('17 de 30 preguntas restantes hoy')).toBeInTheDocument();
  });

  it('gives hints instead of the answer for homework questions', async () => {
    signIn('estudiante@demo.mx');
    renderApp('/estudiante/agentes/explica');
    await ask('¿Cómo resuelvo la tarea de 3x + 5 = 20?');
    expect(await screen.findByText(/Modo pista/)).toBeInTheDocument();
    expect(screen.queryByText(/x = 5/)).not.toBeInTheDocument();
  });

  it('says so when the book has no source', async () => {
    signIn('estudiante@demo.mx');
    renderApp('/estudiante/agentes/busca');
    await ask('¿Quién ganó el partido de fútbol?');
    expect(await screen.findByText('Esta respuesta no cita tu libro. Compárala con tu libro o pregúntale a tu docente.')).toBeInTheDocument();
  });

  it('stops at the daily limit with a Spanish message', async () => {
    db.promptCounts['u-stu-1'] = 29;
    signIn('estudiante@demo.mx');
    renderApp('/estudiante/agentes/explica');
    await ask('Explica las ecuaciones');
    expect(await screen.findByText(/1 de 30|0 de 30/)).toBeInTheDocument();
    expect(await screen.findByRole('status')).toHaveTextContent('Llegaste a tu límite de preguntas de hoy');
    expect(screen.getByLabelText('Escribe tu pregunta')).toBeDisabled();
  });
});

describe('explorer', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('opens a book unit and asks about it', async () => {
    signIn('estudiante@demo.mx');
    renderApp('/estudiante/explorar');
    await userEvent.click(await screen.findByRole('link', { name: /^Saberes y pensamiento científico\s*\d+ unidades$/ }));
    await userEvent.click(await screen.findByRole('link', { name: /Saberes y pensamiento científico. Segundo grado/ }));
    await userEvent.click(await screen.findByRole('link', { name: /Despejar una incógnita/ }));
    expect(await screen.findByRole('heading', { name: 'Despejar una incógnita' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Explica Despejar una incógnita' }));
    expect(await screen.findByLabelText('Fuentes del libro')).toBeInTheDocument();
  });

  it('shows the unit\'s textbook page and pages through it', async () => {
    signIn('estudiante@demo.mx');
    renderApp(`/estudiante/explorar/libro/${encodeURIComponent('Saberes y pensamiento científico. Segundo grado')}/unidad/c-1-u1s1?nombre=${encodeURIComponent('Despejar una incógnita')}`);
    const page = await screen.findByRole('region', { name: 'pág. 80 de 240' });
    expect(page).toHaveTextContent('En estas páginas trabajarás despejar una incógnita.');
    expect(screen.getByRole('region', { name: 'Página del libro' })).toContainElement(page);
    await userEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
    expect(await screen.findByText('pág. 81 de 240')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Página anterior' }));
    expect(await screen.findByText('pág. 80 de 240')).toBeInTheDocument();
  });
});
