import {
  comboKey,
  createCourseDraft,
  resolveCombinationPar,
  sampleCourse,
} from '../src/course';
import {
  COURSE_TRANSFER_PREFIX,
  decodeCourseTransfer,
  encodeCourseTransfer,
} from '../src/courseTransfer';

test('encodes and decodes a course preserving tees, baskets, remapped combo pars, OB, and play procedure', () => {
  const encoded = encodeCourseTransfer(sampleCourse);
  expect(encoded.code.startsWith(COURSE_TRANSFER_PREFIX)).toBe(true);
  expect(encoded.fitsQr).toBe(true);

  let id = 0;
  // Simulate linebreaks inserted by SMS / chat apps.
  const wrapped = `${encoded.code.slice(0, 40)}\n  ${encoded.code.slice(40)}`;
  const imported = decodeCourseTransfer(wrapped, () => `imp-${++id}`);

  expect(imported.id).not.toBe(sampleCourse.id);
  expect(imported.sample).toBeUndefined();
  expect(imported.origin).toBe('local');
  expect(imported.name).toBe(sampleCourse.name);
  expect(imported.holes).toHaveLength(3);

  // Hole 1 Long -> Long par override (4) is remapped to the newly generated tee/basket IDs.
  const h1 = imported.holes[0]!;
  expect(resolveCombinationPar(h1, h1.tees[0]!.id, h1.baskets[0]!.id)).toBe(3);
  expect(resolveCombinationPar(h1, h1.tees[1]!.id, h1.baskets[1]!.id)).toBe(4);
  expect(h1.playProcedure).toContain('Mando left');

  // Hole 2 OB definition and movableBaskets preserved.
  const h2 = imported.holes[1]!;
  expect(h2.movableBaskets).toBe(true);
  expect(h2.obNotes).toContain('Paved path');
});

test('compresses a full 18-hole Short/Long course with combo pars and OB notes to fit inside a single QR code', () => {
  let id = 0;
  const nextId = () => `c18-${++id}`;
  const course = createCourseDraft('Pine Ridge 18', 18, nextId);
  course.city = 'Des Moines';
  course.region = 'IA';
  course.holes = course.holes.map((h) => {
    const tShort = { id: nextId(), label: 'Short' };
    const tLong = { id: nextId(), label: 'Long' };
    const bShort = { id: nextId(), label: 'Short' };
    const bLong = { id: nextId(), label: 'Long' };
    return {
      ...h,
      defaultPar: 3,
      tees: [tShort, tLong],
      baskets: [bShort, bLong],
      parOverrides: {
        [comboKey(tShort.id, bLong.id)]: 4,
        [comboKey(tLong.id, bLong.id)]: 5,
      },
      obNotes: h.number % 3 === 0 ? 'Road and beyond right.' : '',
      playProcedure: h.number % 3 === 0 ? 'Proceed to drop zone if never in bounds.' : '',
    };
  });

  const encoded = encodeCourseTransfer(course);
  expect(encoded.fitsQr).toBe(true);
  expect(encoded.length).toBeLessThan(800);

  const imported = decodeCourseTransfer(encoded.code, () => `r-${++id}`);
  expect(imported.name).toBe('Pine Ridge 18');
  expect(imported.holes).toHaveLength(18);
  const h3 = imported.holes[2]!;
  expect(resolveCombinationPar(h3, h3.tees[1]!.id, h3.baskets[1]!.id)).toBe(5);
  expect(h3.obNotes).toBe('Road and beyond right.');
  expect(h3.playProcedure).toBe('Proceed to drop zone if never in bounds.');
});

test('rejects invalid course transfer codes cleanly', () => {
  expect(() => decodeCourseTransfer('', () => '1')).toThrow(/paste/i);
  expect(() => decodeCourseTransfer('not-a-code', () => '1')).toThrow(/HC1:/i);
  expect(() => decodeCourseTransfer('HC1:!!!bad!!!', () => '1')).toThrow(/could not read/i);
});
