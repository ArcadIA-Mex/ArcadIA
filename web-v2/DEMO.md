# Demo Day

The web app has a demo build for presentations. It runs entirely on the mock API (no backend,
no real students), turns every feature on, and keeps what you generate across page reloads.

```bash
npm run dev:demo      # local, on PORT or 3000
npm run build:demo    # static build in dist/client, for a demo deployment
```

- A **Demostración** badge sits in the top bar. **Reiniciar demo** clears everything you
  generated and reloads the example data. Do this before every run-through.
- The login page has one-click buttons for the demo teacher, student and admin.
- Data lives in the browser's local storage. A different browser or a private window starts
  from the example data.
- Generation is simulated: the mock returns prepared Spanish content with realistic delays.
  Say so if asked; the real generators depend on the backend endpoints in
  [`API_PROPOSALS.md`](API_PROPOSALS.md).

## Script (about 8 minutes)

The story is one unit taught end to end: *Ecuaciones lineales*, 2° de secundaria, group B.
Sign in as **docente**.

1. **Own material** (`/docente/materiales`). Show *Presentación: despejar ecuaciones*, tagged
   to the unit. Point: no other tool works from the teacher's own files.
2. **Slide deck** (`/docente/presentaciones`). Pick the class, the material and the unit
   *Despejar una incógnita*, then generate. Open a slide and show its source chip
   (file and page). Scroll to slide 4: it came back without a source, so it is hidden and
   will not be exported. Regenerate it. Export to PowerPoint.
   Point: every claim traces to the teacher's material, and ungrounded output never reaches
   the classroom.
3. **Lesson plan** (`/docente/lecciones`). Generate a 50-minute plan for the same unit.
   Show the timed sections, then the *Texto para estudiantes* and *Guion docente* tabs.
   Regenerate one section. Export to Word.
4. **Quiz** (`/docente/quizzes/nuevo`). 10 questions, 30% open, 15 minutes. Regenerate one
   question, then publish.
5. **Review open answers** (`/docente/quizzes`, open *Quiz 3*). Ximena ran out of time; her
   open answer has an AI draft of 0.5. Change it to 1 with a comment, approve, release.
   Point: AI drafts, the teacher decides, students only see released grades.
6. **Homework grading** (`/docente/tareas`, open an assignment). Batch upload, the rubric,
   and the review panel with the AI cap and the teacher bonus. Release.
7. **What students ask** (`/docente/preguntas`). Top topics per unit, no student names.
8. Optional: sign in as **estudiante** and open *Quiz 3* or the released homework to show
   what the student sees, including the teacher's comment.

## Before presenting

- Run **Reiniciar demo**, then do the script once to warm the screens.
- Use a desktop browser at 1280 px or wider; close other tabs.
- Have the exported PowerPoint and Word files open in a second window as a fallback.
