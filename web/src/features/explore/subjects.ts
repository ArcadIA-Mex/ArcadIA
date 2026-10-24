import type { BookInfo } from '@/api';
import booksStack from '@/assets/photos/books-stack.jpg';
import classroomBooks from '@/assets/photos/photo-classroom-books.jpg';
import globe from '@/assets/photos/photo-globe.jpg';
import math from '@/assets/photos/photo-math.jpg';
import tablet from '@/assets/photos/photo-tablet.jpg';

export interface Subject {
  subject: string;
  books: BookInfo[];
  units: number;
}

/** Books grouped into "materias" (campos formativos), in first-seen order. */
export function groupBySubject(books: BookInfo[]): Subject[] {
  const map = new Map<string, Subject>();
  for (const b of books) {
    const s = map.get(b.subject) ?? { subject: b.subject, books: [], units: 0 };
    s.books.push(b);
    s.units += b.unit_count;
    map.set(b.subject, s);
  }
  return [...map.values()];
}

export const subjectPath = (subject: string) => `/estudiante/explorar/materia/${encodeURIComponent(subject)}`;
export const bookPath = (book: string) => `/estudiante/explorar/libro/${encodeURIComponent(book)}`;

/** Stock photos from the Figma design system, cycled for book thumbnails. */
export const BOOK_PHOTOS = [classroomBooks, globe, math, tablet];
export const SUBJECT_PHOTO = booksStack;
