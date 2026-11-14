import { describe, expect, test } from 'bun:test'
import { asksToOpen } from '../../src/services/assistant/studentBinding'

describe('asksToOpen', () => {
  test('asking to open, see or find something, in Spanish or English, with or without accents', () => {
    for (const message of [
      'Abre mi cuestionario', 'ábrelo', 'ábremela', 'abrir la tarea', 'Quiero ver mi tarea', 'quiero verla',
      'Muéstrame mis tarjetas', 'llévame a la sección de ecuaciones', '¿Dónde está mi tarea?', 'búscame la sección de fracciones',
      'open my essay', 'show me my flashcards', 'Where is my quiz?', 'take me to fractions', 'find my assignment',
    ]) expect({ message, opens: asksToOpen(message) }).toEqual({ message, opens: true })
  })

  test('a question is not a request to open anything', () => {
    for (const message of [
      'tell me about community health risks caused by industrial processes, waste management, and material consumption',
      '¿Qué es el equilibrio de Nash?', 'Explícame las fracciones', 'Resume la Revolución Mexicana',
      // Whole words only, and "tener que ver" means "to have to do with".
      'el abrelatas', '¿Qué tiene que ver la luz con las plantas?', 'What is photosynthesis?',
    ]) expect({ message, opens: asksToOpen(message) }).toEqual({ message, opens: false })
  })
})
