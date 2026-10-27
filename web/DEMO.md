# Demo build

The web app has a demo build for presentations. It runs entirely on the mock API (no backend, no
real students) and keeps what you do across page reloads.

```bash
npm run dev:demo      # local, on http://localhost:3002 (or PORT)
npm run build:demo    # static build in dist/client, for a demo deployment
```

- On the sign-in page, *Entrar como docente / estudiante / administración* fill in the demo account; then press *Entrar a mi aula*.
- Data lives in the browser's local storage, so a reload keeps it. A private window or a different
  browser starts from the example data; clear the site's data to reset.
- AI is simulated: the mock returns prepared Spanish content with realistic delays. Say so if asked.

## Script (about 8 minutes)

The story is one class taught end to end: *Saberes y pensamiento científico*, 2° de secundaria,
group B.

**Teacher** (`docente@demo.mx`)

1. **Home** (`/docente`). *Necesita tu atención* shows three submissions waiting for review and two
   students with no activity this week. Point: the teacher sees what needs doing first.
2. **Class page** (`/docente/clases/c-1`). *Estudiantes en foco* splits the class into students who
   need support and students doing well, from their quiz averages.
3. **New task** (`/docente/tareas/nueva`). Give it a title, pick the class and the unit *Despejar
   una incógnita*, continue, describe the task and generate questions. Show the answer keys, then
   publish. Point: questions come from the textbook unit, not the open internet.
4. **Review and release** (`/docente/tareas`, open the published task). Open a submission, show the
   AI-drafted score, adjust it, and release. Point: AI drafts, the teacher decides, students only
   see released grades.
5. **What students ask** (`/docente/preguntas`) and **trends** (`/docente/tendencias`).

**Student** (`estudiante@demo.mx`)

6. **Home** (`/estudiante`). *Para hoy* (today's classes and due work), *Continúa donde te quedaste*
   and *Mi progreso*.
7. **AI chat** (`/estudiante/agentes`). Ask Explica about the unit and point out the page citation.
8. Open the released task to show the grade and the teacher's comment.

**Admin** (`admin@demo.mx`, optional)

9. **Home** (`/admin`). The *Configura tu escuela* checklist walks a school through teachers, classes,
   timetables, invite codes and AI limits.

## Before presenting

- Open the demo in a fresh private window so it starts from the example data, and run through the
  script once to warm the screens.
- Use a desktop browser at 1280 px or wider; close other tabs.
