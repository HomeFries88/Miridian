// Run with: npx tsx tests/logic.test.ts   (or adapt to Vitest)
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { LINES, TYPE_META, alongAxis, dayAt, linesOf, quadrantOf, score, typeColor } from '../src/lib/scoring';
import { generatePlan, rebuildPlan, segDone, splitEven } from '../src/lib/scheduler';
import { addDays, daysBetween } from '../src/lib/dates';
import { DEFAULT_SETTINGS, type Assignment, type AssignmentType, type PersistedState } from '../src/types';
import { THEMES, THEME_GROUPS } from '../src/lib/themes';
import { BIGGEST, blockStars, exportStars, finishStars, mealsOn, partStars, pebbles, sizeFor, studyLeft, tailPoints, tailsFor, toNextTail } from '../src/lib/moments';
import { applyStep, makeStep } from '../src/lib/history';
import { POWERS, REACTS, type Power } from '../src/lib/petReacts';
import { PETS, SETTLES, petSvg, poseHeight, type PetKind, type Pose, buildOf, highAt, walkStep } from '../src/lib/petArt';
import { BACKS } from '../src/lib/petBacks';
import { CLIMBERS, jump } from '../src/lib/petJumps';
import { calledOff } from '../src/lib/petDots';
import { grabFrom } from '../src/lib/petActs';
import { AGED, CAP, MILESTONES, SETTLE, altOf, blot, mergeProgress, progressOf, settle } from '../src/lib/milestones';
import { LOOKS } from '../src/lib/petArt';
import { mergeVisits, streakOf, visit } from '../src/lib/streak';
import { SEASON_GOAL, mergeSeasons, outfitOf, seasonOf, settleSeason } from '../src/lib/seasons';
import { SEASONS, coatColor, hatFit } from '../src/lib/petArt';
import { addDays as plusDays } from '../src/lib/dates';
import { eq, merge, sameContent, scrubSamples } from '../src/lib/merge';

const today = '2026-11-25';
const mk = (id: string, type: AssignmentType, est: number, d: number): Assignment => ({
  id, title: id, type, estimatedMinutes: est, minutesLogged: 0, completed: false,
  dueDate: addDays(today, d), createdAt: today,
});

const r1 = (n: number) => Math.round(n * 10) / 10;
const cases: [Assignment, number, number, number, string][] = [
  [mk('bio', 'exam', 240, -1), 9.6, 10.0, 9.8, 'do'],
  [mk('chem', 'exam', 180, 3), 9.2, 5.1, 7.2, 'plan'],
  [mk('essay', 'project', 360, 4), 9.0, 5.1, 7.1, 'plan'],
  [mk('spanish', 'daily', 20, 0), 2.1, 10.0, 6.1, 'quick'],
  [mk('calc', 'quiz', 30, 1), 4.2, 7.6, 5.9, 'quick'],
  [mk('fair', 'project', 600, 12), 9.0, 0.6, 4.8, 'plan'],
];
for (const [a, I, U, P, q] of cases) {
  const s = score(a, today, 180);
  assert.deepEqual([r1(s.I), r1(s.U), r1(s.P), s.quadrant], [I, U, P, q], a.id);
}
console.log('scoring: worked examples match');

// DST / timezone sanity
assert.equal(daysBetween('2026-03-07', '2026-03-09'), 2);
assert.equal(daysBetween('2026-11-25', '2026-12-01'), 6);

const plan = generatePlan([cases[1][0], cases[2][0], cases[3][0]], DEFAULT_SETTINGS, today);
const rows = plan.blocks.map((b) => `${b.start}-${b.end} ${b.kind} ${b.segments.map((s) => `${s.assignmentId}:${s.minutes}`).join(',')}`);
console.log(rows.join('\n'));
assert.deepEqual(rows, [
  '16:00-16:45 study chem:45',
  '16:45-16:55 break ',
  '16:55-17:40 study chem:15,essay:30',
  '17:40-17:50 break ',
  '17:50-18:35 study essay:45',
  '18:35-18:45 break ',
  '18:45-19:20 study essay:15,spanish:20',
]);
assert.equal(plan.overloadMinutes, 0);

const plan2 = generatePlan([cases[0][0], cases[1][0], cases[2][0], cases[3][0]], DEFAULT_SETTINGS, today);
assert.equal(plan2.overloadMinutes, 230);
console.log('scheduler: example plan and overload (230) match');

// ── Study window: nothing scheduled after the end time, and never past midnight ──
{
  const three = [cases[1][0], cases[2][0], cases[3][0]]; // 170 min of study, as above
  const show = (p: ReturnType<typeof generatePlan>) => p.blocks.map((b) => `${b.start}-${b.end} ${b.kind}`);
  // Ends at 18:05 → only 105 of the 170 min fit, and the rest goes to "didn't fit". What's
  // cut is the work due latest (essay), not spanish, which is due today.
  const p1 = generatePlan(three, { ...DEFAULT_SETTINGS, studyEndTime: '18:05' }, today);
  assert.deepEqual(show(p1).slice(-1), ['17:45-18:05 study']);
  assert.deepEqual(p1.overload, [{ assignmentId: 'essay', minutes: 65 }]);
  assert.ok(p1.blocks.every((b) => b.end <= '18:05'));
  assert.equal(p1.overloadMinutes, 170 - (45 + 45 + 15));
  assert.equal(p1.windowCut, true);
  // Fewer than 15 minutes left after a break → no stub block; it all moves to "didn't fit".
  const p2 = generatePlan(three, { ...DEFAULT_SETTINGS, studyEndTime: '17:05' }, today);
  assert.deepEqual(show(p2), ['16:00-16:45 study']);
  assert.equal(p2.overloadMinutes, 170 - 45);
  // Already past the end time → nothing scheduled, everything listed as didn't fit.
  const p3 = generatePlan(three, DEFAULT_SETTINGS, today, { nowMin: 23 * 60 + 10 });
  assert.equal(p3.blocks.length, 0);
  assert.equal(p3.overloadMinutes, 170);
  // A late start with the end set to 11:59 PM stops before midnight (no wrap to 00:xx).
  const p4 = generatePlan(three, { ...DEFAULT_SETTINGS, studyEndTime: '23:59' }, today, { nowMin: 22 * 60 + 30 });
  assert.ok(p4.blocks.length > 0 && p4.blocks.every((b) => b.start >= '22:30' && b.end <= '23:59' && b.end > b.start));
  // A window that fits everything changes nothing.
  assert.deepEqual(show(generatePlan(three, { ...DEFAULT_SETTINGS, studyEndTime: '22:00' }, today)), show(plan));
  console.log('scheduler: study window end time is respected, and plans never cross midnight');
}

// ── A short evening: every checked task due soon still gets its time ──
{
  // From 9:30 PM, study ends 11:30 PM, 30 m blocks + 20 m breaks: 80 min of study fit.
  // Finals (3 h, due in 2 days) is worth more than the slides (30 m, due tomorrow), but
  // the slides have no later day to catch up, so they keep their 30 m.
  const S = { ...DEFAULT_SETTINGS, studyEndTime: '23:30', blockMinutes: 30, breakMinutes: 20 };
  const finals = mk('finals', 'exam', 180, 2);
  const slides = mk('slides', 'project', 30, 1);
  const p = generatePlan([finals, slides], S, today, { nowMin: 21 * 60 + 30, picks: ['finals', 'slides'] });
  const mins = (id: string) => p.blocks.flatMap((b) => b.segments).filter((x) => x.assignmentId === id).reduce((t, x) => t + x.minutes, 0);
  assert.equal(mins('slides'), 30);
  assert.equal(mins('finals'), 50);
  assert.ok(p.blocks.every((b) => b.end <= '23:30'));
  // Only the part of today's share that didn't fit is overload (finals: 90 − 50), not
  // the extra you'd have got ahead on if there were time.
  assert.deepEqual(p.overload, [{ assignmentId: 'finals', minutes: 40 }]);
  assert.equal(p.windowCut, true);
  // With a later end time both fit, and nothing is over.
  const late = generatePlan([finals, slides], { ...S, studyEndTime: '23:59' }, today, { nowMin: 21 * 60 + 30, picks: ['finals', 'slides'] });
  assert.equal(late.blocks.flatMap((b) => b.segments).filter((x) => x.assignmentId === 'slides').reduce((t, x) => t + x.minutes, 0), 30);
  // Extra (pull-ahead) time that's cut at the end time isn't counted as overload.
  const far = generatePlan([mk('far', 'project', 600, 10)], { ...S, studyEndTime: '23:59' }, today, { nowMin: 21 * 60 + 30, picks: ['far'] });
  assert.equal(far.overloadMinutes, 0);
  console.log('scheduler: when the window is short, the soonest-due shares keep their time');
}

// ── Rebuilding mid-day keeps what has started (the running block keeps going) ──
{
  const three = [cases[1][0], cases[2][0], cases[3][0]];
  const base = generatePlan(three, DEFAULT_SETTINGS, today); // 16:00–19:20, as above
  const show = (p: ReturnType<typeof generatePlan>) => p.blocks.map((b) => `${b.start}-${b.end} ${b.kind}`);
  const studyMin = (p: ReturnType<typeof generatePlan>) =>
    p.blocks.filter((b) => b.kind === 'study').reduce((t, b) => t + b.segments.reduce((s, x) => s + x.minutes, 0), 0);
  const at = (h: number, m: number) => h * 60 + m;

  // 5:10 PM, mid-block: lowering the budget keeps the past + running blocks, same ids.
  const low = rebuildPlan(base, three, { ...DEFAULT_SETTINGS, dailyStudyMinutes: 60 }, at(17, 10));
  assert.deepEqual(low.blocks, base.blocks.slice(0, 3));
  // Raising it keeps them too, then plans more after a break — within the new budget.
  const high = rebuildPlan(base, three, { ...DEFAULT_SETTINGS, dailyStudyMinutes: 240 }, at(17, 10));
  assert.deepEqual(high.blocks.slice(0, 3), base.blocks.slice(0, 3));
  assert.equal(show(high)[3], '17:40-17:50 break');
  assert.ok(studyMin(high) > studyMin(base) && studyMin(high) <= 240);
  // Work already in the kept blocks isn't scheduled twice (chem had 15 m there).
  const chemNew = high.blocks.slice(3).flatMap((b) => b.segments).filter((x) => x.assignmentId === 'chem');
  assert.ok(chemNew.reduce((t, x) => t + x.minutes, 0) <= 180 - 60);
  // During a break: the break stays, the next study block starts right when it ends.
  const brk = rebuildPlan(base, three, { ...DEFAULT_SETTINGS, blockMinutes: 30 }, at(16, 50));
  assert.deepEqual(show(brk).slice(0, 3), ['16:00-16:45 study', '16:45-16:55 break', '16:55-17:25 study']);
  // Before the plan starts nothing is frozen — same as a fresh plan.
  assert.deepEqual(show(rebuildPlan(base, three, DEFAULT_SETTINGS, at(15, 0))), show(base));
  // A deleted assignment drops out of the kept blocks; an emptied block goes away.
  const noChem = rebuildPlan(base, three.filter((a) => a.id !== 'chem'), DEFAULT_SETTINGS, at(16, 30));
  assert.ok(!noChem.blocks.some((b) => b.segments.some((x) => x.assignmentId === 'chem')));
  // An end time that cuts into the running block shortens it (the timer keeps going, to 5:20).
  const cutRun = rebuildPlan(base, three, { ...DEFAULT_SETTINGS, studyEndTime: '17:20' }, at(17, 10));
  assert.deepEqual(show(cutRun), ['16:00-16:45 study', '16:45-16:55 break', '16:55-17:20 study']);
  assert.equal(cutRun.blocks[2].id, base.blocks[2].id); // same block, so no alert fires
  assert.deepEqual(cutRun.blocks[2].segments, [{ assignmentId: 'chem', minutes: 15 }, { assignmentId: 'essay', minutes: 10 }]);
  // Widening the window again restores the cut block to its full size (same block).
  const back = rebuildPlan(cutRun, three, DEFAULT_SETTINGS, at(17, 12));
  assert.deepEqual(back.blocks.slice(0, 3).map(({ full, ...b }) => b), base.blocks.slice(0, 3));
  assert.equal(back.blocks[2].full, undefined);
  // An end time already past: the running block stops there; nothing more is planned.
  const ended = rebuildPlan(base, three, { ...DEFAULT_SETTINGS, studyEndTime: '17:00' }, at(17, 10));
  assert.deepEqual(show(ended), ['16:00-16:45 study', '16:45-16:55 break', '16:55-17:00 study']);
  // Moving the start time later drops unchecked blocks before it; the plan starts there.
  const later = rebuildPlan(base, three, { ...DEFAULT_SETTINGS, studyStartTime: '20:00' }, at(17, 10));
  assert.equal(later.blocks[0].start, '20:00');
  // …and a start time inside the running block trims its front (it keeps running).
  const mid = rebuildPlan(base, three, { ...DEFAULT_SETTINGS, studyStartTime: '17:00' }, at(17, 10));
  assert.deepEqual(show(mid).slice(0, 2), ['17:00-17:40 study', '17:40-17:50 break']);
  // Checked-off work is never moved or trimmed, even outside the new window.
  const doneFirst = { ...base, blocks: base.blocks.map((b, i) => (i === 0 ? { ...b, done: true } : b)), locked: true };
  const kept = rebuildPlan(doneFirst, three, { ...DEFAULT_SETTINGS, studyStartTime: '20:00' }, at(17, 10));
  assert.deepEqual(kept.blocks[0], doneFirst.blocks[0]);
  console.log('scheduler: rebuilding keeps past + running blocks, fits them to a new study window');
}

// ── Moving the start time into the past: you began then, so time is already used ──
{
  const three = [cases[1][0], cases[2][0], cases[3][0]];
  const S = { ...DEFAULT_SETTINGS, studyStartTime: '21:30', studyEndTime: '23:30', blockMinutes: 30, breakMinutes: 20 };
  const now = 21 * 60 + 34;
  const show = (p: ReturnType<typeof generatePlan>) => p.blocks.map((b) => `${b.start}-${b.end} ${b.kind}`);
  // Made at 9:34 PM, the plan starts at the next quarter hour…
  const base = generatePlan(three, { ...S, studyStartTime: '16:00' }, today, { nowMin: now });
  assert.equal(base.blocks[0].start, '21:45');
  // …but setting the start to 9:30 PM means you began then: the first block is already running.
  const began = rebuildPlan(base, three, S, now, 21 * 60 + 30);
  assert.deepEqual(show(began).slice(0, 3), ['21:30-22:00 study', '22:00-22:20 break', '22:20-22:50 study']);
  assert.ok(began.blocks.every((b) => b.end <= '23:30'));
  // A later rebuild keeps that running block as it is (same block, so its timer carries on).
  const later = rebuildPlan(began, three, S, now + 5);
  assert.equal(later.blocks[0].id, began.blocks[0].id);
  assert.equal(later.blocks[0].start, '21:30');
  // Changing your mind (9:00 PM, then 9:30 PM): the untouched 9:00 PM plan doesn't stick.
  const nine = rebuildPlan(base, three, { ...S, studyStartTime: '21:00' }, now, 21 * 60);
  assert.equal(nine.blocks[0].start, '21:00');
  const back = rebuildPlan(nine, three, S, now, 21 * 60 + 30);
  assert.deepEqual(show(back).slice(0, 1), ['21:30-22:00 study']);
  // …but a block you checked off stays put.
  const doneNine = { ...nine, blocks: nine.blocks.map((b, i) => (i === 0 ? { ...b, done: true } : b)), locked: true };
  const keepDone = rebuildPlan(doneNine, three, S, now, 21 * 60 + 30);
  assert.deepEqual(keepDone.blocks[0], doneNine.blocks[0]);
  // A start time that isn't past changes nothing about where the plan starts.
  assert.deepEqual(show(rebuildPlan(base, three, S, now, now + 10)), show(rebuildPlan(base, three, S, now)));
  console.log('scheduler: a start time set in the past plans from then (time already used)');
}

// ── "Add to plan": only the overload that fits before the end time is worth adding ──
{
  const all = [cases[0][0], cases[1][0], cases[2][0], cases[3][0], cases[4][0]];
  const S = { ...DEFAULT_SETTINGS, studyEndTime: '23:00' };
  const study = (p: ReturnType<typeof generatePlan>) =>
    p.blocks.filter((b) => b.kind === 'study').reduce((t, b) => t + b.segments.reduce((n, x) => n + x.minutes, 0), 0);
  for (const now of [15 * 60, 21 * 60 + 50]) {
    const p = rebuildPlan(generatePlan(all, S, today), all, S, now);
    const raisedAll = rebuildPlan(p, all, { ...S, dailyStudyMinutes: S.dailyStudyMinutes + p.overloadMinutes }, now);
    const fits = study(raisedAll) - study(p);
    assert.ok(fits > 0 && fits < p.overloadMinutes, `some but not all fits at ${now}`);
    // Raising by just what fits adds exactly that much…
    const applied = rebuildPlan(p, all, { ...S, dailyStudyMinutes: S.dailyStudyMinutes + fits }, now);
    assert.equal(study(applied) - study(p), fits);
    // …and afterwards there's no more room, so the button goes away.
    const again = rebuildPlan(applied, all, { ...S, dailyStudyMinutes: S.dailyStudyMinutes + fits + applied.overloadMinutes }, now);
    assert.equal(study(again), study(applied));
  }
  console.log('scheduler: "add to plan" adds only what fits before the end time');
}

// ── Editing a block by hand: rebuilds keep it, and plan the rest around it ──
{
  const three = [cases[1][0], cases[2][0], cases[3][0]];
  const base = generatePlan(three, DEFAULT_SETTINGS, today); // 16:00 chem45 · 16:55 chem15+essay30 · 17:50 essay45 · 18:45 essay15+spanish20
  // At 3 PM, switch the 5:50 PM block from essay to spanish.
  const blocks = base.blocks.map((b, i) => (i === 4 ? { ...b, segments: [{ assignmentId: 'spanish', minutes: 45 }], edited: true } : b));
  const edited = { ...base, blocks };
  const re = rebuildPlan(edited, three, { ...DEFAULT_SETTINGS, blockMinutes: 30 }, 15 * 60);
  // Everything up to the edited block stays exactly as it was (despite the new 30 m blocks)…
  const strip = (bs: typeof blocks) => bs.map((b) => (b.kind === 'break' ? { ...b, id: '' } : b)); // breaks get new ids
  assert.deepEqual(strip(re.blocks.slice(0, 5)), strip(blocks.slice(0, 5)));
  // A new break length re-times them, keeping what's in each and the order.
  const longer = rebuildPlan(edited, three, { ...DEFAULT_SETTINGS, breakMinutes: 20 }, 15 * 60);
  const at = (p: typeof base) => p.blocks.slice(0, 5).map((b) => `${b.start}-${b.end} ${b.kind} ${b.segments.map((x) => x.assignmentId).join('+')}`);
  assert.deepEqual(at(longer), ['16:00-16:45 study chem', '16:45-17:05 break ', '17:05-17:50 study chem+essay', '17:50-18:10 break ', '18:10-18:55 study spanish']);
  assert.equal(longer.blocks[4].id, blocks[4].id);
  assert.equal(longer.blocks[4].edited, true);
  // On a break right now: it takes the new length (and ends now at the earliest).
  const onBreak = 16 * 60 + 50; // 16:45–16:55 break
  const brk = (p: typeof base) => p.blocks.find((b) => b.start === '16:45')!;
  assert.equal(brk(rebuildPlan(base, three, { ...DEFAULT_SETTINGS, breakMinutes: 20 }, onBreak)).end, '17:05');
  assert.equal(rebuildPlan(base, three, { ...DEFAULT_SETTINGS, breakMinutes: 20 }, onBreak).blocks.find((b) => b.kind === 'study' && b.start > '16:45')!.start, '17:05');
  const cut = rebuildPlan(base, three, { ...DEFAULT_SETTINGS, breakMinutes: 5 }, onBreak);
  assert.equal(brk(cut).end, '16:50');
  // Changed your mind the same minute (e.g. typing "20" passes through "2"): the break stretches back.
  assert.equal(brk(rebuildPlan(cut, three, { ...DEFAULT_SETTINGS, breakMinutes: 20 }, onBreak)).end, '17:05');
  // …and spanish isn't planned again after it (its 20 m are already covered).
  assert.ok(!re.blocks.slice(5).some((b) => b.segments.some((x) => x.assignmentId === 'spanish')));
  // The essay time moved out of that block is planned later instead.
  assert.ok(re.blocks.slice(5).some((b) => b.segments.some((x) => x.assignmentId === 'essay')));
  // A mid-day rebuild with nothing changed gives the same plan: tasks already worked on
  // today don't get a second day's share, and the overload doesn't grow.
  const segs = (p: ReturnType<typeof generatePlan>) => p.blocks.map((b) => `${b.start} ${b.kind} ${b.segments.map((x) => `${x.assignmentId}:${x.minutes}`).join(',')}`);
  for (const now of [16 * 60 + 10, 17 * 60 + 10, 18 * 60 + 50]) {
    const same = rebuildPlan(base, three, DEFAULT_SETTINGS, now);
    assert.deepEqual(segs(same), segs(base), `rebuild at ${now}`);
    assert.equal(same.overloadMinutes, base.overloadMinutes);
  }
  const five = [cases[0][0], cases[1][0], cases[2][0], cases[3][0], cases[4][0]];
  const busy = generatePlan(five, DEFAULT_SETTINGS, today);
  const busyRe = rebuildPlan(busy, five, DEFAULT_SETTINGS, 17 * 60 + 10);
  assert.deepEqual(segs(busyRe), segs(busy));
  assert.equal(busyRe.overloadMinutes, busy.overloadMinutes);
  console.log('scheduler: hand-edited blocks survive rebuilds (re-timed to new breaks); the rest re-plans around them');
}

// ── One break's length set by hand ──
{
  const three = [cases[1][0], cases[2][0], cases[3][0]];
  const base = generatePlan(three, DEFAULT_SETTINGS, today); // 16:00 chem45 · 16:45 break · 16:55 … · 17:40 break · 17:50 …
  const at = (p: typeof base) => p.blocks.slice(0, 6).map((b) => `${b.start}-${b.end} ${b.kind}`);
  // The break after the 4:55 block becomes 30 m: just that break grows; everything after moves.
  const set30 = { ...base, blocks: base.blocks.map((b, i) => (i === 2 ? { ...b, breakAfter: 30 } : b)) };
  const re = rebuildPlan(set30, three, DEFAULT_SETTINGS, 15 * 60);
  assert.deepEqual(at(re), ['16:00-16:45 study', '16:45-16:55 break', '16:55-17:40 study', '17:40-18:10 break', '18:10-18:55 study', '18:55-19:05 break']);
  // It survives a later change of the usual break length (which applies to the other breaks).
  const re2 = rebuildPlan(re, three, { ...DEFAULT_SETTINGS, breakMinutes: 5 }, 15 * 60);
  assert.deepEqual(at(re2), ['16:00-16:45 study', '16:45-16:50 break', '16:50-17:35 study', '17:35-18:05 break', '18:05-18:50 study', '18:50-18:55 break']);
  // 0 = no break at all.
  const none = rebuildPlan({ ...base, blocks: base.blocks.map((b, i) => (i === 0 ? { ...b, breakAfter: 0 } : b)) }, three, DEFAULT_SETTINGS, 15 * 60);
  assert.deepEqual(at(none).slice(0, 2), ['16:00-16:45 study', '16:45-17:30 study']);
  // On that break right now: it takes your length, not the usual one.
  const onIt = rebuildPlan({ ...base, blocks: base.blocks.map((b, i) => (i === 0 ? { ...b, breakAfter: 25 } : b)) }, three, DEFAULT_SETTINGS, 16 * 60 + 50);
  assert.equal(onIt.blocks[1].end, '17:10');
  assert.equal(onIt.blocks[2].start, '17:10');
  console.log('scheduler: one break can be set by hand; it survives rebuilds and the rest moves to fit');
}

// ── One checkbox per task: a partly checked-off block ──
{
  const three = [cases[1][0], cases[2][0], cases[3][0]];
  const base = generatePlan(three, DEFAULT_SETTINGS, today); // 16:55 block = chem 15 + essay 30
  // Chem's 15 m in the 4:55 block is checked off (and logged); essay's 30 m isn't.
  const blocks = base.blocks.map((b, i) => (i === 2 ? { ...b, segments: [{ ...b.segments[0], done: true }, b.segments[1]] } : b));
  const logged = three.map((a) => (a.id === 'chem' ? { ...a, minutesLogged: 15 } : a));
  const re = rebuildPlan({ ...base, blocks }, logged, { ...DEFAULT_SETTINGS, blockMinutes: 30 }, 15 * 60);
  // The block with checked-off work is kept as is (with everything before it) and locks the plan…
  const noBreakIds = (bs: typeof blocks) => bs.map((b) => (b.kind === 'break' ? { ...b, id: '' } : b));
  assert.deepEqual(noBreakIds(re.blocks.slice(0, 3)), noBreakIds(blocks.slice(0, 3)));
  assert.equal(re.locked, true);
  // …and nothing is planned twice: the rest matches the original plan's totals.
  const total = (p: { blocks: typeof blocks }) => p.blocks.filter((b) => b.kind === 'study').reduce((t, b) => t + b.segments.reduce((n, x) => n + x.minutes, 0), 0);
  assert.equal(total(re), total(base));
  assert.equal(segDone(blocks[2], blocks[2].segments[0]), true);
  assert.equal(segDone(blocks[2], blocks[2].segments[1]), false);
  assert.equal(segDone({ ...blocks[2], done: true }, blocks[2].segments[1]), true); // older plans: whole block checked
  console.log('scheduler: each task in a block can be checked off on its own');
}

// ── Choosing what to work on today ──
{
  const all = [cases[0][0], cases[1][0], cases[2][0], cases[3][0], cases[4][0]];
  const ids = (p: ReturnType<typeof generatePlan>) => new Set(p.blocks.flatMap((b) => b.segments.map((x) => x.assignmentId)));
  const picked = generatePlan(all, DEFAULT_SETTINGS, today, { picks: ['essay', 'calc'] });
  assert.deepEqual([...ids(picked)].sort(), ['calc', 'essay']);
  assert.deepEqual(picked.picks, ['essay', 'calc']);
  // The budget goes to what you picked (essay has 360 m left, so it fills the 180 m day).
  const mins = picked.blocks.reduce((t, b) => t + b.segments.reduce((s, x) => s + x.minutes, 0), 0);
  assert.equal(mins, 180);
  // Unpicked work isn't listed as "didn't fit".
  assert.ok(picked.overload.every((o) => ['essay', 'calc'].includes(o.assignmentId)));
  // A pick that's all done just leaves less to plan; no picks = the usual automatic plan.
  const small = generatePlan(all, DEFAULT_SETTINGS, today, { picks: ['spanish'] });
  assert.deepEqual([...ids(small)], ['spanish']);
  assert.deepEqual(generatePlan(all, DEFAULT_SETTINGS, today, { picks: [] }).blocks.map((b) => b.kind), generatePlan(all, DEFAULT_SETTINGS, today).blocks.map((b) => b.kind));
  // Rebuilding keeps your picks.
  const re = rebuildPlan(picked, all, { ...DEFAULT_SETTINGS, blockMinutes: 30 }, 15 * 60);
  assert.deepEqual(re.picks, ['essay', 'calc']);
  assert.deepEqual([...ids(re)].sort(), ['calc', 'essay']);
  console.log('scheduler: chosen assignments get the day; picks survive a rebuild');
}

// ── Un-ticking a task in "Work on" takes it out of blocks that haven't finished ──
{
  const all = [cases[2][0], cases[4][0]];
  const s = { ...DEFAULT_SETTINGS, studyStartTime: '16:00', studyEndTime: '23:00', blockMinutes: 45 };
  const blk = (id: string, start: string, end: string, segs: { assignmentId: string; minutes: number; done?: boolean }[]) =>
    ({ id, start, end, kind: 'study' as const, segments: segs, done: false });
  const base = {
    date: today,
    locked: false,
    overloadMinutes: 0,
    overload: [],
    picks: ['essay'],
    blocks: [
      blk('past', '16:00', '16:45', [{ assignmentId: 'essay', minutes: 30 }, { assignmentId: 'calc', minutes: 15 }]),
      { id: 'br', start: '16:45', end: '17:15', kind: 'break' as const, segments: [], done: false },
      blk('now', '17:15', '18:00', [{ assignmentId: 'essay', minutes: 35 }, { assignmentId: 'calc', minutes: 10 }]),
    ],
  };
  const re = rebuildPlan(base, all, s, 17 * 60 + 30);
  // Finished block: kept as history. Running block: calc comes out and the block ends after essay's 35 m.
  assert.deepEqual(re.blocks[0].segments.map((x) => x.assignmentId), ['essay', 'calc']);
  const now = re.blocks.find((b) => b.start === '17:15')!;
  assert.deepEqual(now.segments.map((x) => x.assignmentId), ['essay']);
  assert.equal(now.end, '17:50');
  assert.ok(!re.blocks.slice(2).some((b) => b.segments.some((x) => x.assignmentId === 'calc')));
  // Checked-off calc work stays, though.
  const checked = { ...base, blocks: [...base.blocks.slice(0, 2), blk('now', '17:15', '18:00', [{ assignmentId: 'essay', minutes: 35 }, { assignmentId: 'calc', minutes: 10, done: true }])] };
  const re2 = rebuildPlan(checked, all, s, 17 * 60 + 30);
  assert.deepEqual(re2.blocks.find((b) => b.start === '17:15')!.segments.map((x) => x.assignmentId), ['essay', 'calc']);
  // Finished work added by hand for extra practice stays, even though it isn't a pick.
  const doneCalc = [cases[2][0], { ...cases[4][0], completed: true }];
  const re4 = rebuildPlan(base, doneCalc, s, 17 * 60 + 30);
  assert.deepEqual(re4.blocks.find((b) => b.start === '17:15')!.segments.map((x) => x.assignmentId), ['essay', 'calc']);
  // Without picks, nothing is taken out.
  const re3 = rebuildPlan({ ...base, picks: undefined }, all, s, 17 * 60 + 30);
  assert.equal(re3.blocks.find((b) => b.start === '17:15')!.segments.length, 2);
  // Splitting a block's time between tasks: 5-minute steps, all of it used.
  assert.deepEqual(splitEven(45, 2), [25, 20]);
  assert.deepEqual(splitEven(45, 3), [15, 15, 15]);
  assert.deepEqual(splitEven(47, 2), [27, 20]);
  console.log('scheduler: un-picked work leaves unfinished blocks; block time splits evenly');
}

// ── Auto-sync merge: newest change wins, per item ─────────────────────────────
{
  const T = (n: number) => 1_800_000_000_000 + n * 1000; // fixed timestamps
  const at = (a: Assignment, t: number): Assignment => ({ ...a, updatedAt: T(t) });
  const A = at(mk('a', 'quiz', 30, 1), 1);
  const B = at(mk('b', 'exam', 120, 3), 1);
  const C = at(mk('c', 'daily', 20, 0), 1);
  const st = (assignments: Assignment[], extra: Partial<PersistedState> = {}): PersistedState => ({ schemaVersion: 1, assignments, settings: DEFAULT_SETTINGS, ...extra });
  const ids = (d: PersistedState) => d.assignments.map((x) => x.id).sort().join(',');
  const get = (d: PersistedState, id: string) => d.assignments.find((x) => x.id === id);
  const NOW = T(100);

  // Key order doesn't matter (Postgres jsonb reorders keys).
  assert.ok(eq({ x: 1, y: { p: 1, q: 2 } }, { y: { q: 2, p: 1 }, x: 1 }));

  // Each side adds something different → both kept.
  const D = at(mk('d', 'task', 0, 2), 5), E = at(mk('e', 'task', 0, 2), 6);
  assert.equal(ids(merge(st([A, B, C, D]), st([A, B, C, E]), NOW)), 'a,b,c,d,e');

  // THE BUG SEEN IN THE BROWSER: a tab holding an older copy (missing a newer item,
  // no deletion recorded) must not delete it — the newer item survives.
  const added = at(mk('new', 'task', 0, 1), 9);
  assert.equal(ids(merge(st([A, B]), st([A, B, added]), NOW)), 'a,b,new');
  assert.equal(ids(merge(st([A, B, added]), st([A, B]), NOW)), 'a,b,new');

  // A real deletion (tombstone newer than the item's last edit) wins, from either side.
  assert.equal(ids(merge(st([A, C], { deleted: [{ id: 'b', at: T(3) }] }), st([A, B, C]), NOW)), 'a,c');
  assert.equal(ids(merge(st([A, B, C]), st([A, C], { deleted: [{ id: 'b', at: T(3) }] }), NOW)), 'a,c');
  // …but an edit made after the deletion brings it back, and the marker is dropped.
  const Blate = at({ ...B, title: 'edited later' }, 4);
  const revived = merge(st([A, C], { deleted: [{ id: 'b', at: T(3) }] }), st([A, Blate, C]), NOW);
  assert.equal(get(revived, 'b')?.title, 'edited later');
  assert.equal((revived.deleted ?? []).length, 0);

  // Newer edit wins regardless of side.
  const Bdone = at({ ...B, completed: true }, 2);
  assert.equal(get(merge(st([A, B, C]), st([A, Bdone, C]), NOW), 'b')?.completed, true);
  assert.equal(get(merge(st([A, Bdone, C]), st([A, B, C]), NOW), 'b')?.completed, true);

  // Same timestamp, different content → same winner on both devices (no ping-pong).
  const C1 = at({ ...C, title: 'one' }, 7), C2 = at({ ...C, title: 'two' }, 7);
  assert.equal(get(merge(st([C1]), st([C2]), NOW), 'c')?.title, get(merge(st([C2]), st([C1]), NOW), 'c')?.title);

  // Settings: whoever changed them last.
  const m = merge(st([A], { settings: { ...DEFAULT_SETTINGS, theme: 'sakura' }, settingsAt: T(5) }), st([A], { settings: { ...DEFAULT_SETTINGS, theme: 'lagoon' }, settingsAt: T(8) }), NOW);
  assert.equal(m.settings.theme, 'lagoon');

  // Order-independent and stable: merging either way gives the same data, and re-merging changes nothing.
  const left = st([A, Bdone, D], { deleted: [{ id: 'c', at: T(4) }] });
  const right = st([A, B, C, E], { settings: { ...DEFAULT_SETTINGS, blockMinutes: 30 }, settingsAt: T(3) });
  const lr = merge(left, right, NOW), rl = merge(right, left, NOW);
  assert.ok(sameContent(lr, rl));
  assert.ok(sameContent(merge(lr, right, NOW), lr));
  assert.ok(sameContent(merge(lr, lr, NOW), lr));

  // Old data without timestamps still merges (identical copies stay identical).
  const plainA = mk('a', 'quiz', 30, 1);
  assert.ok(sameContent(merge(st([plainA]), st([plainA]), NOW), st([plainA])));
  console.log('auto-sync: merge keeps the newest change per item and never drops newer items');

  // Samples: scrubbed out with deletion markers, so they vanish on other devices too.
  const S1 = mk('sample-1', 'quiz', 30, 1), S2 = at(mk('sample-2', 'exam', 60, 2), 3);
  const polluted = st([A, S1, S2]);
  const clean = scrubSamples(polluted, NOW);
  assert.equal(ids(clean), 'a');
  assert.deepEqual((clean.deleted ?? []).map((t) => t.id).sort(), ['sample-1', 'sample-2']);
  assert.equal(scrubSamples(clean, NOW), clean); // nothing to do → same object
  // Another device still holding the samples: merging with the cleaned copy removes them.
  assert.equal(ids(merge(st([A, S1, S2]), clean, NOW)), 'a');
  // And the cleaned result is stable (no back-and-forth).
  const settled = merge(clean, st([A, S1, S2]), NOW);
  assert.ok(sameContent(merge(settled, clean, NOW), settled));
  console.log('auto-sync: sample assignments are removed everywhere and stay removed');
}

// ---- Tasks in the Plan's to-do list ----
{
  const { taskList } = await import('../src/lib/tasks');
  const t = (id: string, d: number, more: Partial<Assignment> = {}): Assignment => ({ ...mk(id, 'task', 0, d), ...more });
  const late = new Date(2026, 10, 25, 22, 30).toISOString(); // 10:30 PM local: already tomorrow in UTC for the US
  const l = taskList(
    [
      t('week', 7), t('far', 8), t('today', 0), t('today-9am', 0, { dueTime: '09:00' }), t('overdue', -2),
      t('r0', 0, { recurrenceId: 'r' }), t('r1', 1, { recurrenceId: 'r' }), t('r2', 2, { recurrenceId: 'r' }),
      t('done-tonight', 0, { completed: true, completedAt: late }),
      t('done-before', 0, { completed: true, completedAt: new Date(2026, 10, 24, 12).toISOString() }),
      mk('essay', 'project', 60, 0),
    ],
    today,
  );
  // Soonest first; a repeating task shows today's and just the next one; study work isn't a task.
  assert.deepEqual(l.now.map((a) => a.id), ['overdue', 'today-9am', 'r0', 'today', 'r1', 'week']);
  assert.deepEqual(l.later.map((a) => a.id), ['far']);
  assert.deepEqual(l.done.map((a) => a.id), ['done-tonight']);
  console.log('to-do: tasks list soonest first, repeats once, and evening check-offs count as today');
}

// ---- Forever-repeating series ----
{
  const { topUpSeries, SERIES_AHEAD_DAYS } = await import('../src/lib/recurrence');
  const NOW = 1_800_000_000_000;
  const first: Assignment = { ...mk('gym', 'event', 60, 0), recurrenceId: 'r1', repeat: 'weekly', dueTime: '17:00' };
  const added = topUpSeries([first], [], today, NOW);
  // Weekly, two weeks ahead → the next 2 weeks, copying time/type/length, with series+date ids.
  assert.deepEqual(added.map((a) => a.id), [`r1@${addDays(today, 7)}`, `r1@${addDays(today, 14)}`]);
  assert.ok(added.every((a) => a.dueTime === '17:00' && a.type === 'event' && a.repeat === 'weekly' && !a.completed));
  // Already full → nothing more; same result on any device (deterministic ids).
  assert.equal(topUpSeries([first, ...added], [], today, NOW).length, 0);
  assert.deepEqual(topUpSeries([first], [], today, NOW + 5).map((a) => a.id), added.map((a) => a.id));
  // A deleted occurrence isn't made again; the series carries on past it.
  const later = topUpSeries([first, added[0]], [{ id: added[1].id, at: NOW }], addDays(today, 7), NOW); // a week on
  assert.ok(!later.some((a) => a.id === added[1].id));
  assert.equal(later[0].id, `r1@${addDays(today, 21)}`);
  // Daily covers the whole window; weeks away from the app skip the missed days (no back-fill).
  const daily: Assignment = { ...mk('read', 'daily', 20, -30), recurrenceId: 'r2', repeat: 'daily' };
  const d2 = topUpSeries([daily], [], today, NOW);
  assert.equal(d2[0].dueDate, today);
  assert.equal(d2[d2.length - 1].dueDate, addDays(today, SERIES_AHEAD_DAYS));
  // Weekdays never land on a weekend; a series that stopped (no `repeat`) gets nothing.
  const wk = topUpSeries([{ ...daily, recurrenceId: 'r3', repeat: 'weekdays', dueDate: today }], [], today, NOW);
  assert.ok(wk.every((a) => ![0, 6].includes(new Date(`${a.dueDate}T12:00`).getDay())));
  assert.equal(topUpSeries([{ ...first, repeat: undefined }], [], today, NOW).length, 0);
  console.log('recurrence: forever series top up ahead, skip deleted/missed dates, and stop when told');
}

// ── Pet moments: whose special move does this set off? ──
{
  const settings = { dailyStudyMinutes: DEFAULT_SETTINGS.dailyStudyMinutes };
  const NOW = new Date(`${today}T10:00`).getTime();
  const earlier = (iso: string): Assignment => ({ ...mk('earlier', 'task', 10, 0), completed: true, completedAt: new Date(`${iso}T08:00`).toISOString() });
  const finish = (a: Assignment, plan?: PersistedState['plan'], planAfter = plan, rest = [earlier(today)]) => {
    const before = { assignments: [a, ...rest], plan, today, settings };
    const after = { ...before, assignments: [{ ...a, completed: true }, ...rest], plan: planAfter };
    return finishStars(before, after, a.id, NOW).map((g) => g.map((m) => m.pet).join('+'));
  };
  assert.deepEqual(finish(mk('bio', 'exam', 240, -1)), ['cerberus', 'baku', 'phoenix', 'dragon+wendigo', 'wendigo']); // rarest first
  assert.equal(finish(mk('fair', 'project', 600, 12))[0], 'redpanda');
  assert.deepEqual(finish(mk('spanish', 'daily', 20, 0)), ['bunny+dog+wendigo']); // they take turns
  assert.deepEqual(finish({ ...mk('bio', 'exam', 240, 1), completed: true }), []); // un-checking isn't a moment
  assert.deepEqual(finish(mk('lab', 'event', 60, 0)), []);
  // The first one finished today is the xiuhcoatl's, whatever was finished yesterday.
  assert.deepEqual(finish(mk('spanish', 'daily', 20, 0), undefined, undefined, [earlier(addDays(today, -1))]), ['xiuhcoatl', 'bunny+dog+wendigo']);
  assert.deepEqual(finish(mk('spanish', 'daily', 20, 0), undefined, undefined, []), ['xiuhcoatl', 'bunny+dog+wendigo']);
  // Two or more days early is the raiju's.
  const early = (days: number) => finish(mk('essay', 'quiz', 30, days)).join().includes('raiju');
  assert.deepEqual([-1, 0, 1, 2, 9].map(early), [false, false, false, true, true]);

  const block = (id: string, start: string, end: string, done: boolean) => ({ id, kind: 'study', start, end, done, segments: [{ assignmentId: id, label: id, minutes: 60, done }] });
  const planOf = (...done: boolean[]) => ({ date: today, locked: true, blocks: done.map((d, i) => block(`b${i}`, `${10 + i}:00`, `${11 + i}:00`, d)) }) as unknown as NonNullable<PersistedState['plan']>;
  const snap = (...done: boolean[]) => ({ assignments: [], plan: planOf(...done), today, settings });
  const pets = (a: ReturnType<typeof snap>, b: ReturnType<typeof snap>, id: string) => blockStars(a, b, id).map((g) => g[0].pet);
  assert.deepEqual(pets(snap(false, false), snap(true, false), 'b0'), ['penguin']);
  assert.deepEqual(pets(snap(true, false), snap(true, true), 'b1'), ['unicorn', 'penguin']); // that was the last of it
  assert.deepEqual(pets(snap(true, false), snap(false, false), 'b0'), []);
  assert.equal(finish(mk('b1', 'exam', 60, 0), planOf(true, false), planOf(true, true))[0], 'unicorn');
  // The baku only comes for the last overdue one.
  {
    const [late, later] = [mk('late', 'quiz', 30, -1), mk('later', 'quiz', 30, -3)];
    const stars = (list: Assignment[]) => finishStars({ assignments: list, today, settings }, { assignments: list.map((a) => (a.id === 'late' ? { ...a, completed: true } : a)), today, settings }, 'late', NOW).flat().map((m) => m.pet);
    assert.ok(!stars([late, later]).includes('baku') && stars([late, later]).includes('phoenix'));
    assert.ok(stars([late, { ...later, completed: true }]).includes('baku'));
    assert.ok(stars([late, mk('lab', 'event', 60, -2)]).includes('baku')); // a past event isn't overdue work
  }
  // The wendigo: bigger with everything it eats, until the day's over.
  {
    const done = (id: string) => ({ ...mk(id, 'task', 10, 0), completed: true });
    const list = [done('a'), done('b'), mk('c', 'task', 10, 0)];
    const meals = { day: today, ids: ['a', 'b', 'c', 'deleted'] };
    assert.equal(mealsOn(meals, list, today), 3); // ('c' was un-finished again)
    assert.equal(mealsOn(meals, list, addDays(today, 1)), 0);
    assert.equal(mealsOn(undefined, list, today), 0);
    assert.equal(sizeFor(0), 0);
    for (let n = 1; n < 30; n++) assert.ok(sizeFor(n) > sizeFor(n - 1) && sizeFor(n) < BIGGEST);
  }
  // The otter: one task of a shared block, but not a block with only one, and not for un-checking.
  {
    const shared = (...done: boolean[]) => ({ assignments: [], today, settings, plan: { date: today, blocks: [{ ...block('s', '10:00', '11:00', done.every(Boolean)), segments: done.map((d, i) => ({ assignmentId: `${i}`, label: '', minutes: 20, done: d })) }] } as unknown as NonNullable<PersistedState['plan']> });
    assert.deepEqual(partStars(shared(false, false, false), shared(true, false, false), 's'), [[{ pet: 'otter', n: 2 }]]);
    assert.deepEqual(partStars(shared(true, false, false), shared(false, false, false), 's'), []);
    assert.deepEqual(partStars(shared(false), shared(true), 's'), []);
  }
  assert.deepEqual([exportStars(0), exportStars(17), exportStars(900)].map((g) => g[0][0].n), [1, 3, 5]);
  assert.equal(pebbles(snap(true, false, true)), 2);
  assert.equal(studyLeft(snap(false), 10.25 * 3600)?.left, 0.75);
  assert.equal(studyLeft(snap(true), 10.25 * 3600), null);

  const done = (type: AssignmentType, n: number, pre = '') => Array.from({ length: n }, (_, i) => ({ ...mk(`${pre}${type}${i}`, type, 30, 0), completed: true }));
  assert.equal(tailsFor([]), 3);
  assert.equal(tailsFor(done('daily', 9)), 3);
  assert.equal(tailsFor(done('daily', 10)), 4);
  assert.equal(tailsFor(done('exam', 40)), 9); // 200 points: all nine
  assert.equal(tailPoints([...done('project', 2), ...done('exam', 3, 'sample-')]), 8); // examples don't count
  assert.equal(toNextTail(done('exam', 1), 3), 5);
  assert.equal(toNextTail(done('exam', 60), 9), 0);
  console.log('moments: the rarest one gets the stage; pebbles and tails add up');
}

// ── Undo: each step takes back only what it did ──
{
  const [a, b, c] = ['a', 'b', 'c'].map((id) => mk(id, 'quiz', 30, 2));
  const ids = (l: Assignment[]) => l.map((x) => x.id).join('');
  // Delete, then undo: back in the same place, whatever else changed meanwhile.
  const del = makeStep('delete', '', [a, b, c], [a, c]);
  const back = applyStep([a, { ...c, title: 'edited since' }], del, 'undo');
  assert.equal(ids(back.list), 'abc');
  assert.equal(back.list[2].title, 'edited since');
  assert.equal(ids(applyStep(back.list, back.step, 'redo').list), 'ac');
  assert.equal(applyStep(back.list, del, 'undo').ids.length, 0); // already back: nothing to do
  // Complete, then edit, then undo: un-checked, but the edit stays.
  const done = { ...a, completed: true, completedAt: 'now' };
  const chk = makeStep('complete', '', [a, b], [done, b], ['a']);
  const open = applyStep([{ ...done, title: 'renamed' }, b], chk, 'undo').list[0];
  assert.deepEqual([open.completed, open.completedAt, open.title], [false, undefined, 'renamed']);
  assert.equal(applyStep([b], chk, 'undo').ids.length, 0); // deleted since
  // Add, edit, undo, redo: comes back with the edit. A repeating one goes with occurrences made since.
  const add = makeStep('add', '', [a], [a, b]);
  const un = applyStep([a, { ...b, title: 'edited' }], add, 'undo');
  assert.equal(ids(un.list), 'a');
  assert.equal(applyStep(un.list, un.step, 'redo').list[1].title, 'edited');
  const [r1x, r2x] = [{ ...b, recurrenceId: 'r' }, { ...c, recurrenceId: 'r' }];
  const rep = applyStep([a, r1x, r2x], makeStep('add', '', [a], [a, r1x]), 'undo');
  assert.equal(ids(rep.list), 'a');
  assert.equal(ids(applyStep(rep.list, rep.step, 'redo').list), 'abc');
  // Stopped a series: the later ones return, and so does the repeat.
  const was = { ...r1x, repeat: 'weekly' as const };
  const stop = applyStep([r1x], makeStep('delete', '', [was, r2x], [r1x]), 'undo').list;
  assert.deepEqual([ids(stop), stop[0].repeat], ['bc', 'weekly']);
  console.log('undo: takes back adding, deleting and completing, and nothing else');
}

// ── Pets: who reacts to whose power ──
{
  const known = new Set<string>(PETS.map((p) => p.id));
  for (const power of Object.keys(REACTS) as Power[]) {
    const who = Object.keys(REACTS[power]);
    assert.ok(who.length && who.every((k) => known.has(k)), power);
    assert.ok(!who.includes(POWERS[power].who), `${power}: nobody reacts to their own power`);
  }
  // Nobody but the dragon is left standing in the fire without a thought (the fliers are above it).
  assert.deepEqual([...known].filter((k) => !(k in REACTS.fire)).sort(), ['bat', 'bird', 'dragon', 'owl']);
  // When the moon goes, somebody has to make a fuss.
  assert.ok(Object.keys(REACTS.moon).length > 8);
  console.log('pets: the reaction table makes sense');
}

// ── Pets: getting up onto windows and back down ──
{
  const fx = { kick() {}, thud() {} };
  // These can climb, and these can fly up. Everyone else stays on the ground.
  const can = (test: (p: (typeof PETS)[number]) => unknown) => PETS.filter(test).map((p) => p.id).sort().join(' ');
  assert.equal(can((p) => p.climbs), 'cat fox frog kitsune raccoon raiju redpanda wendigo xiuhcoatl');
  assert.equal(can((p) => p.move === 'fly'), 'bakunawa bat bird dragon ghost owl phoenix');
  assert.equal(can((p) => !p.climbs && p.move !== 'fly'), 'axolotl baku bunny capybara cerberus dog duck mimic otter panda penguin unicorn');
  assert.equal(Object.keys(CLIMBERS).sort().join(' '), can((p) => p.climbs));
  for (const id of Object.keys(CLIMBERS) as PetKind[])
    for (const tall of id === 'wendigo' ? [0, 0.5, 1.2] : [0])
    for (const h of [30, 90, 111, 200, 480, 600])
      for (const way of ['up', 'down', 'fall'] as const) {
        const name = `${id} ${way} ${h} ${tall}`;
        const trip = { x0: 100, y0: way === 'up' ? 0 : h, x1: 120, y1: way === 'up' ? h : 0, fall: way === 'fall', tall, big: 1 + tall * 1.24, mem: {} };
        let [x, y, t] = [trip.x0, trip.y0, 0];
        for (; t < 12; t += 1 / 60) {
          const f = jump(id, t, trip, fx);
          if (!f) break;
          assert.ok(Math.abs(f.y - y) < 34 && Math.abs(f.x - x) < 12, `${name}: jerks at ${t.toFixed(2)}s (${x},${y} to ${f.x},${f.y})`);
          assert.ok(f.y >= -1, `${name}: goes through the floor`);
          [x, y] = [f.x, f.y];
        }
        assert.ok(t < 8, `${name}: never gets there`);
        assert.ok(Math.abs(y - trip.y1) < 1 && Math.abs(x - trip.x1) < 1, `${name}: ends at ${x},${y}`);
      }
  // Windows face you, so whoever climbs one has its back to you for the whole middle of the trip.
  for (const id of Object.keys(BACKS) as PetKind[])
    for (const way of ['up', 'down'] as const) {
      if (way === 'down' && !['raccoon', 'redpanda', 'xiuhcoatl'].includes(id)) continue; // (the rest jump off)
      const trip = { x0: 100, y0: way === 'up' ? 0 : 400, x1: 100, y1: way === 'up' ? 400 : 0, mem: {} };
      for (let t = 0; t < 12; t += 1 / 60) {
        const f = jump(id, t, trip, fx);
        if (!f) break;
        if (f.y > 60 && f.y < 330) assert.equal(f.pose.pose, 'climb', `${id} ${way}: side on at ${f.y}`);
      }
    }
  console.log('pets: every way up and down is smooth and ends in the right place');
}

// ── Pets: lying down to sleep (it sinks to halfway, changes picture, and settles; the stretch is limited to 0.62–1.5) ──
{
  for (const { id } of PETS) {
    // (some lie down first, and then curl up)
    const stages: Pose[] = [{ pose: 'sit' }, ...(SETTLES.includes(id) ? [{ pose: 'sleep', step: 1 } as Pose] : []), { pose: 'sleep' }];
    for (let i = 1; i < stages.length; i++) {
      const [a, b] = [poseHeight(id, stages[i - 1]), poseHeight(id, stages[i])];
      const half = Math.sqrt(a * b);
      assert.ok(a > 0 && b > 0 && half / a >= 0.62 && half / b <= 1.5 && half / a <= 1.5 && half / b >= 0.62, `${id}: ${a} to ${b} is too far to go without a jump`);
    }
    if (SETTLES.includes(id)) assert.notEqual(petSvg(id, stages[1]), petSvg(id, stages[2]), `${id} never curls up`);
  }
  console.log('pets: all of them can lie down without a jump');
}

// --- themes: dark ones run dark → light, light ones the other way, and all of them can be read ---
{
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  assert.deepEqual(THEME_GROUPS.map((g) => [g.name, g.themes.length]), [['Dark', 21], ['Light', 8]]);
  assert.equal(new Set(THEMES.map((t) => t.id)).size, THEMES.length);
  for (const t of THEMES) {
    const v = t.vars, text = v['--white'] ?? '#ffffff', light = t.mode === 'light';
    assert.equal(lum(v['--ink']) > lum(text), light, t.id);
    if (light) {
      assert.ok(lum(v['--ink']) > lum(v['--space']) && lum(v['--space']) > lum(v['--space-2']) && lum(v['--space-2']) > lum(v['--cerulean']) && lum(v['--cerulean']) > lum(v['--sky']) && lum(v['--sky']) > lum(text), `${t.id}: light → dark`);
      assert.ok(contrast(v['--sky'], v['--space']) > 4 && contrast(v['--signal'], v['--space']) > 4.5, `${t.id}: accents`);
    }
    for (const bg of ['--ink', '--space', '--space-2']) assert.ok(contrast(text, v[bg]) > 7, `${t.id}: text on ${bg}`);
    for (const type of Object.keys(TYPE_META) as AssignmentType[]) assert.ok(contrast(typeColor(type, t.id), v['--space']) > 4, `${t.id}: ${type} dots`);
  }
}
console.log('themes: dark and light are grouped, ordered and readable');

// --- Matrix settings: the lines go where you put them, and the closer look at soon is a proper axis ---
{
  assert.deepEqual(linesOf(DEFAULT_SETTINGS), LINES);
  assert.equal(quadrantOf(5, 2), 'do');
  assert.equal(quadrantOf(5, 2, linesOf({ matrixUrgentDays: 1 })), 'plan');
  assert.equal(quadrantOf(5, 2, linesOf({ matrixImportantAt: 6 })), 'quick');
  for (const max of [7, 21, 60])
    for (const scale of ['even', 'soon'] as const) {
      assert.ok(Math.abs(alongAxis(0, max, scale)) < 1e-9 && Math.abs(alongAxis(max, max, scale) - max) < 1e-9, 'both ends stay put');
      for (let d = 0.5; d < max; d += 0.5) {
        assert.ok(alongAxis(d, max, scale) > alongAxis(d - 0.5, max, scale), 'later is further along');
        assert.ok(Math.abs(dayAt(alongAxis(d, max, scale), max, scale) - d) < 1e-9, 'and back');
      }
    }
  assert.ok(alongAxis(2, 21, 'soon') > 2 * alongAxis(2, 21, 'even'));
  console.log('matrix: its settings move the lines and stretch the axis');
}

// The tour: everything it points at is still somewhere in the app.
{
  const dir = new URL('../src/components/', import.meta.url);
  const read = (f: string) => readFileSync(new URL(f, dir), 'utf8');
  const tour = read('Tour.tsx');
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8') + readdirSync(dir).filter((f) => f !== 'Tour.tsx').map(read).join('\n');
  const spots = [...tour.matchAll(/(?:target|scroll): '([\w-]+)'/g)].map((m) => m[1]);
  assert.ok(spots.length > 20);
  for (const s of new Set(spots)) {
    const marked = [`data-tour="${s}"`, ` tour="${s}"`].some((x) => app.includes(x)) || new RegExp(`data-tour=\\{[^}]*'${s}'`).test(app);
    assert.ok(marked, `the tour points at “${s}”, which isn't there`);
  }
}
console.log('tour: every step has something to point at');

// The wendigo's walk: an even stream of small steps, whatever its size.
{
  for (const size of [0, 1.5, BIGGEST]) {
    const { tall, big } = buildOf(size);
    let last = walkStep('wendigo', 0, tall, big).step;
    let held = 0;
    for (let d = 0; d < 600; d += 0.25) {
      const { step } = walkStep('wendigo', d, tall, big);
      held = step === last ? held + 0.25 : 0;
      assert.ok(held <= 2.75, `size ${size}: stuck on one drawing for ${held}px`);
      assert.ok((step - last + 8) % 8 < 0.51, `size ${size}: skipped from ${last} to ${step}`);
      last = step;
    }
  }
  assert.ok(highAt(BIGGEST) > 4 * highAt(0), 'it gets a lot bigger');
  for (let n = 0; n < 30; n++) assert.ok(highAt(sizeFor(n + 1)) > highAt(sizeFor(n)));
  console.log('wendigo: walks evenly at every size');
}

// Every pet is listed once, as an animal or a creature of myth, and says something of its own.
{
  const myths = PETS.filter((p) => p.myth).map((p) => p.id).sort().join(' ');
  assert.equal(myths, 'baku bakunawa cerberus dragon ghost kitsune mimic phoenix raiju unicorn wendigo xiuhcoatl');
  assert.equal(new Set(PETS.map((p) => p.hint)).size, PETS.length);
  assert.equal(new Set(PETS.map((p) => p.show)).size, PETS.length);
  console.log('pets: animals and mythical creatures are listed apart');
}

// You change your mind before the pet gets there: it's called off.
{
  const one = (id: string, completed = false) => ({ id, title: id, dueDate: '2026-12-20', type: 'quiz', estimatedMinutes: 30, minutesLogged: 0, completed, createdAt: '' }) as Assignment;
  // Deleted (or finished) before the fox got to it; still there, or only one of several gone: carries on.
  assert.ok(calledOff('fox', ['a'], []));
  assert.ok(calledOff('fox', ['a'], [one('a', true)]));
  assert.ok(!calledOff('fox', ['a'], [one('a')]));
  assert.ok(!calledOff('raccoon', ['a', 'b'], [one('b')]));
  // Finished, then undone.
  assert.ok(!calledOff('dragon', ['a'], [one('a', true)]));
  assert.ok(calledOff('dragon', ['a'], [one('a')]));
  // Deleting and bringing back count for finished ones, too.
  assert.ok(!calledOff('frog', ['a'], []));
  assert.ok(calledOff('frog', ['a'], [one('a', true)]));
  assert.ok(!calledOff('ghost', ['a'], [one('a', true)]));
  // Not about any assignment.
  assert.ok(!calledOff('wendigo', undefined, []) && !calledOff('penguin', [], []) && !calledOff('bat', ['a'], [one('a')]));
  console.log('pets: called off if you change your mind');
}

// The wendigo stays upright all the way down, whatever its size, and ends up on the ground.
{
  for (const [tall, big] of [[0, 1], [0.6, 1.74], [1.2, 2.48]])
    for (const H of [40, 120, 300, 480]) {
      const trip = { x0: 100, y0: H, x1: 130, y1: 0, tall, big, mem: {} };
      let last = H;
      let x = 100;
      for (let t = 0; t < 12; t += 1 / 60) {
        const f = jump('wendigo', t, trip, { kick() {}, thud() {} });
        if (!f) break;
        assert.ok(Math.abs(f.rot ?? 0) <= 14, `tipped over: ${f.rot}`);
        assert.ok(f.y >= 0 && f.y <= last + 0.01 && last - f.y < 12, `height ${last} to ${f.y}`);
        assert.ok(Math.abs(f.x - x) < 6);
        (last = f.y), (x = f.x);
      }
      assert.ok(last < 1 && Math.abs(x - 130) < 3, `ends at ${x}, ${last}`);
    }
  console.log('wendigo: climbs down without toppling');
}

// The wendigo grabs a node it can reach (crouching for a low one), and only jumps for one it can't.
{
  const at = (size: number) => ({ kind: 'wendigo' as const, info: PETS.find((p) => p.id === 'wendigo')!, x: 300, y: 0, base: 0, dir: 1 as const, dist: 0, seed: 0, ...buildOf(size) });
  assert.equal(grabFrom(at(0), 300), null, 'too small to reach that high');
  assert.equal(grabFrom(at(0), 40), 1, 'reaches one just above the ground');
  assert.equal(grabFrom(at(BIGGEST), 300), 1, 'reaches it, grown');
  assert.equal(grabFrom(at(BIGGEST), 60), 2, 'crouches for a low one');
  assert.equal(grabFrom(at(BIGGEST), 900), null, 'jumps for one way up');
  // Whatever its size, a node anywhere from the ground up to as high as it can reach: no gaps between crouching and standing.
  for (let size = 0; size <= BIGGEST; size += 0.25) {
    let top = 0;
    while (grabFrom(at(size), top + 1)) top++;
    assert.ok(top > 40, `reaches ${top}px at size ${size}`);
    for (let y = 10; y < top; y += 2) assert.ok(grabFrom(at(size), y), `size ${size}: can't reach ${y}px, but can reach ${top}px`);
  }
  console.log('wendigo: grabs what it can reach');
}

// Milestones: only real, settled work counts toward the creatures' new looks.
{
  const H = 3600e3;
  const now = Date.parse('2026-12-17T20:00:00');
  const today = '2026-12-17';
  let n = 0;
  /** Finished `done` hours ago, added `added` hours before that. */
  const job = (o: Partial<Assignment> & { done?: number; added?: number } = {}): Assignment => {
    const { done = 1, added = 5, ...rest } = o;
    const at = now - done * H;
    return { id: `j${n++}`, title: 'x', dueDate: '2026-12-25', type: 'quiz', estimatedMinutes: 30, minutesLogged: 0, completed: true, completedAt: new Date(at).toISOString(), createdAt: new Date(at - added * H).toISOString(), ...rest };
  };
  const run = (assignments: Assignment[], settings: Partial<typeof DEFAULT_SETTINGS> = {}, when = now) => settle({ assignments, settings: { ...DEFAULT_SETTINGS, ...settings }, today }, when);
  const got = (r: ReturnType<typeof run>, pet: PetKind) => r?.petProgress?.[pet]?.got.length ?? 0;
  const exam = (o: Parameters<typeof job>[0] = {}) => job({ type: 'exam', planMinutes: 30, ...o });

  assert.equal(got(run([exam()]), 'cerberus'), 1, 'a real exam counts');
  assert.equal(run([exam({ added: 1 })]), null, 'added and ticked off straight away: no');
  assert.equal(got(run([exam({ shapedAt: now - 1.5 * H })]), 'cerberus'), 0, 'turned into an exam just before: no');
  assert.equal(run([exam({ done: (SETTLE / H) * 0.5 })]), null, 'not settled yet');
  assert.equal(run([exam({ completed: false })]), null, 'undone: no');
  assert.equal(run([exam({ id: 'sample-1' })]), null, 'samples: no');
  assert.equal(run([job({ type: 'event' })]), null, 'events: no');
  // Exams and projects: only if you studied for them in the plan.
  assert.equal(got(run([exam({ planMinutes: 0, minutesLogged: 60 })]), 'cerberus'), 0, 'typed-in minutes: no');
  assert.equal(got(run([exam({ estimatedMinutes: 120, planMinutes: 40 })]), 'cerberus'), 0, 'not half of it');
  assert.equal(got(run([exam({ estimatedMinutes: 120, planMinutes: 60 })]), 'cerberus'), 1, 'half of it');
  assert.equal(got(run([exam({ estimatedMinutes: 10, planMinutes: 10 })]), 'cerberus'), 0, 'at least half an hour');
  assert.equal(got(run([job({ type: 'project', planMinutes: 0 })]), 'redpanda'), 0, 'an unstudied project');
  assert.equal(progressOf(run([exam({ planMinutes: 0 })])!.petProgress!.kitsune, MILESTONES.kitsune!), 1, 'an unstudied exam is worth a task to the kitsune');
  // Once each, ever.
  const one = exam();
  const first = run([one])!;
  assert.equal(run([one], { petProgress: first.petProgress }), null, 'already counted');
  // So many a day.
  const day = [0, 1, 2, 3, 4].map((i) => exam({ done: 1 + i * 0.1 }));
  assert.equal(got(run(day), 'cerberus'), CAP, `only ${CAP} a day`);
  // …but every day's work toward the xiuhcoatl's days and the kitsune's points (also capped).
  assert.equal(got(run(day), 'xiuhcoatl'), 1, 'one day');
  assert.equal(progressOf(run(day)!.petProgress!.kitsune, MILESTONES.kitsune!), CAP * 5, 'points');
  // Overdue, and the last of them.
  const late = (o: Parameters<typeof job>[0] = {}) => job({ dueDate: '2026-12-10', added: 24 * 9, ...o });
  assert.equal(got(run([late({ added: 5 })]), 'phoenix'), 0, 'added already overdue: no');
  assert.equal(got(run([late({ added: 5 })]), 'baku'), 0, 'added already overdue: no');
  assert.equal(got(run([late()]), 'phoenix'), 1, 'overdue');
  assert.equal(got(run([late()]), 'baku'), 1, 'the last overdue one');
  assert.equal(got(run([late(), late({ completed: false, completedAt: undefined })]), 'baku'), 0, 'another still overdue');
  assert.equal(got(run([late({ done: 2 }), late({ done: 1 })]), 'baku'), 1, 'the second cleared the last');
  // Early.
  assert.equal(got(run([job({ dueDate: '2026-12-20', added: 25 })]), 'raiju'), 1, 'days early');
  assert.equal(got(run([job({ dueDate: '2026-12-20', added: 5 })]), 'raiju'), 0, 'added the same day: no');
  assert.equal(got(run([job({ dueDate: '2026-12-18' })]), 'raiju'), 0, 'only a day early');
  // The wendigo's big days.
  assert.equal(got(run([0, 1, 2, 3, 4].map((i) => job({ done: 1 + i * 0.1 }))), 'wendigo'), 1, 'five in a day');
  assert.equal(got(run([0, 1, 2, 3].map((i) => job({ done: 1 + i * 0.1 }))), 'wendigo'), 0, 'four is not enough');
  // The unicorn: a whole day's plan, still done a while later.
  const plan = (done: boolean, minutes = 60) => ({ date: today, locked: false, overloadMinutes: 0, overload: [], blocks: [{ id: 'b', start: '16:00', end: '17:00', kind: 'study' as const, done, segments: [{ assignmentId: 'j', minutes }] }] });
  const withPlan = (p: ReturnType<typeof plan>, s: Partial<typeof DEFAULT_SETTINGS> = {}, when = now) => settle({ assignments: [], settings: { ...DEFAULT_SETTINGS, ...s }, plan: p, today }, when);
  const pending = withPlan(plan(true))!;
  assert.ok(pending.petPlanDone && got(pending, 'unicorn') === 0, 'waits a while first');
  assert.equal(got(withPlan(plan(true), { petPlanDone: pending.petPlanDone }, now + SETTLE), 'unicorn'), 1, 'still done: counts');
  assert.equal(withPlan(plan(false), { petPlanDone: pending.petPlanDone }, now + SETTLE)!.petPlanDone, undefined, 'undone: forgotten');
  assert.equal(withPlan(plan(true, 20)), null, 'too small a plan');
  // Reaching it.
  const ten = Array.from({ length: 10 }, (_, i) => exam({ done: 1 + Math.floor(i / CAP) * 24 }));
  const all = run(ten)!;
  assert.deepEqual(all.reached, ['cerberus'], 'ten exams over four days');
  assert.equal(all.petProgress!.cerberus!.at, today);
  // Two devices: everything either counted.
  const a = run([exam({ id: 'a' })])!.petProgress;
  const b = run([exam({ id: 'b' })])!.petProgress;
  assert.equal(mergeProgress(a, b)!.cerberus!.got.length, 2, 'merged');
  // The clean record: a day at a time, once it's over.
  const daysAgo = (k: number, o: Parameters<typeof job>[0] = {}) => job({ done: 24 * k, added: 5, ...o });
  const tidy = Array.from({ length: 25 }, (_, k) => daysAgo(k + 1));
  const clean = run(tidy)!;
  assert.equal(altOf(clean.petProgress!.phoenix, MILESTONES.phoenix!), 25, 'every day clean');
  assert.equal(altOf(clean.petProgress!.baku, MILESTONES.baku!), 25);
  assert.deepEqual(clean.reached.sort(), ['baku', 'phoenix', 'xiuhcoatl'], 'never late: both earned');
  // Something left overdue for a few days: the phoenix starts over, and the baku skips those days.
  const slip = job({ dueDate: '2026-12-08', added: 24 * 20, completed: false, completedAt: undefined });
  slip.completed = true;
  slip.completedAt = new Date(Date.parse('2026-12-11T12:00:00')).toISOString(); // (late on the 9th, 10th and 11th)
  const messy = run([...tidy, slip])!;
  assert.equal(altOf(messy.petProgress!.phoenix, MILESTONES.phoenix!), 5, 'the streak starts again after it (the 12th to the 16th)');
  assert.equal(altOf(messy.petProgress!.baku, MILESTONES.baku!), 25 - 2, 'the day it was cleared still ends clean');
  // Days with nothing finished don't count, but don't break it either.
  const gappy = run(Array.from({ length: 12 }, (_, k) => daysAgo(2 * k + 1)))!;
  assert.equal(altOf(gappy.petProgress!.phoenix, MILESTONES.phoenix!), 12, 'gaps are fine');
  // Deleting or pushing back something overdue spoils that day.
  const gone = job({ dueDate: '2026-12-15', added: 24 * 5, completed: false, completedAt: undefined });
  const s1 = blot(DEFAULT_SETTINGS, gone, Date.parse('2026-12-16T10:00:00'));
  assert.deepEqual(s1.petBlots, ['2026-12-16'], 'noted');
  assert.equal(blot(DEFAULT_SETTINGS, job({ completed: false, completedAt: undefined }), now), DEFAULT_SETTINGS, 'not overdue: nothing noted');
  const spoiled = run(tidy, { petBlots: ['2026-12-16'] })!;
  assert.ok(spoiled.petProgress!.phoenix!.broke!.includes('2026-12-16') && !spoiled.petProgress!.baku!.alt!.includes('2026-12-16'));
  // Two devices: both lists kept.
  const m2 = mergeProgress({ phoenix: { got: [], alt: ['2026-12-01'] } }, { phoenix: { got: [], alt: ['2026-12-02'], broke: ['2026-11-30'] } })!;
  assert.deepEqual([m2.phoenix!.alt, m2.phoenix!.broke], [['2026-12-01', '2026-12-02'], ['2026-11-30']]);
  // Every creature with a milestone has a look to earn, and the other way round.
  assert.deepEqual(Object.keys(MILESTONES).sort(), Object.keys(LOOKS).sort());
  assert.ok(AGED >= 3600e3);
  console.log('pets: new looks only for real, settled work');
}

// The daily streak.
{
  let v = visit(undefined, '2026-12-01');
  assert.equal(streakOf(v, '2026-12-01'), 1, 'day one');
  assert.equal(visit(v, '2026-12-01'), v, 'once a day');
  for (let i = 1; i < 5; i++) v = visit(v, plusDays('2026-12-01', i));
  assert.equal(streakOf(v, '2026-12-05'), 5, 'five in a row');
  assert.equal(streakOf(v, '2026-12-06'), 5, 'not in yet today: still going');
  assert.equal(streakOf(v, '2026-12-07'), 0, 'missed a day: gone');
  v = visit(v, '2026-12-07');
  assert.deepEqual([streakOf(v, '2026-12-07'), v.best], [1, 5], 'starts again, best kept');
  // Two devices: the days join up.
  const phone = { days: ['2026-12-10', '2026-12-12'], best: 1 };
  const laptop = { days: ['2026-12-11', '2026-12-13'], best: 1 };
  const both = mergeVisits(phone, laptop, '2026-12-13')!;
  assert.deepEqual([streakOf(both, '2026-12-13'), both.best], [4, 4], 'merged');
  // A long run keeps all its days, and old ones beyond it go.
  let long = visit(undefined, '2026-01-01');
  for (let i = 1; i < 100; i++) long = visit(long, plusDays('2026-01-01', i));
  assert.equal(streakOf(long, plusDays('2026-01-01', 99)), 100, 'a hundred days');
  // The dog's look: a long enough streak.
  const S = (visits: typeof v, petProgress = {}) => settle({ assignments: [], settings: { ...DEFAULT_SETTINGS, visits, petProgress }, today: '2026-12-31' }, Date.parse('2026-12-31T12:00:00'));
  assert.equal(S({ days: [], best: 29 }), null, 'not yet');
  const got = S({ days: [], best: 30 })!;
  assert.deepEqual(got.reached, ['dog'], 'thirty days');
  assert.equal(S({ days: [], best: 31 }, got.petProgress), null, 'only once');
  assert.equal(progressOf(undefined, MILESTONES.dog!, { settings: { ...DEFAULT_SETTINGS, visits: long }, today: plusDays('2026-01-01', 99) }), 100);
  console.log('streak: counts the days in a row, joins up across devices, and earns the dog its look');
}

// The seasons.
{
  const s = (day: string, south = false) => seasonOf(day, south);
  assert.deepEqual(s('2026-12-17'), { season: 'winter', key: 'winter-2026', start: '2026-12-01', end: '2027-02-28' }, 'winter runs into the new year');
  assert.equal(s('2027-02-28').key, 'winter-2026', 'still the same winter');
  assert.equal(s('2028-02-29').end, '2028-02-29', 'a leap year');
  assert.deepEqual(s('2026-03-01'), { season: 'spring', key: 'spring-2026', start: '2026-03-01', end: '2026-05-31' });
  assert.equal(s('2026-07-04').season, 'summer');
  assert.deepEqual(s('2026-11-30'), { season: 'autumn', key: 'autumn-2026', start: '2026-09-01', end: '2026-11-30' });
  assert.equal(s('2026-12-17', true).season, 'summer', 'the other way round, down south');
  // Earning this season's coat: finished work on ten different days, while it lasts.
  const H = 3600e3;
  const now = Date.parse('2026-12-17T20:00:00');
  let n = 0;
  const done = (day: string): Assignment => {
    const at = Date.parse(`${day}T12:00:00`);
    return { id: `s${n++}`, title: 'x', dueDate: '2027-01-10', type: 'quiz', estimatedMinutes: 30, minutesLogged: 0, completed: true, completedAt: new Date(at).toISOString(), createdAt: new Date(at - 5 * H).toISOString() };
  };
  const scene = (assignments: Assignment[], settings: Partial<typeof DEFAULT_SETTINGS> = {}, today = '2026-12-17') => ({ assignments, settings: { ...DEFAULT_SETTINGS, ...settings }, today });
  const nine = Array.from({ length: SEASON_GOAL - 1 }, (_, i) => done(`2026-12-${String(i + 1).padStart(2, '0')}`));
  const some = settleSeason(scene(nine), now)!;
  assert.deepEqual([some.petSeason.days.length, some.earned], [9, undefined], 'nine days: not yet');
  const ten = settleSeason(scene([...nine, done('2026-12-15')]), now)!;
  assert.deepEqual([ten.earned, ten.petCoats], ['winter', ['winter']], 'ten: earned');
  assert.equal(settleSeason(scene([...nine, done('2026-12-15')], { petCoats: ['winter'] }), now), null, 'only once');
  assert.equal(settleSeason(scene([...nine.slice(0, 5), ...nine.slice(0, 5).map((a) => ({ ...a, id: a.id + 'b' }))]), now)!.petSeason.days.length, 5, 'days, not assignments');
  assert.equal(settleSeason(scene([done('2026-11-20'), done('2026-11-21')]), now)!.petSeason.days.length, 0, 'last season’s work doesn’t count');
  assert.equal(settleSeason(scene([], { petSeason: { key: 'autumn-2026', days: ['2026-11-01'] } }), now)!.petSeason.days.length, 0, 'a new season starts from nothing');
  // Two devices.
  const m = mergeSeasons({ ...DEFAULT_SETTINGS, petCoats: ['autumn'], petSeason: { key: 'winter-2026', days: ['2026-12-01'] } }, { ...DEFAULT_SETTINGS, petCoats: ['summer'], petSeason: { key: 'winter-2026', days: ['2026-12-02'] } }, '2026-12-17');
  assert.deepEqual([m.petCoats, m.petSeason?.days], [['autumn', 'summer'], ['2026-12-01', '2026-12-02']]);
  // What they wear: this season's outfit, and only a coat that's been earned.
  assert.deepEqual(outfitOf({ ...DEFAULT_SETTINGS, petCoat: 'spring' }, '2026-12-17'), { wear: 'winter', coat: undefined });
  assert.deepEqual(outfitOf({ ...DEFAULT_SETTINGS, petHat: 'none', petCoats: ['spring'], petCoat: 'spring' }, '2026-12-17'), { wear: undefined, coat: 'spring' });
  // An earned season's hat, any time of year; one that isn't earned is this season's instead.
  assert.equal(outfitOf({ ...DEFAULT_SETTINGS, petHat: 'summer', petCoats: ['summer'] }, '2026-12-17').wear, 'summer');
  assert.equal(outfitOf({ ...DEFAULT_SETTINGS, petHat: 'spring', petCoats: ['summer'] }, '2026-12-17').wear, 'winter');
  assert.equal(outfitOf({ ...DEFAULT_SETTINGS }, '2026-07-01').wear, 'summer');
  // Every creature can wear every outfit, in every coat (and its eyes stay as they are).
  for (const p of PETS)
    for (const w of SEASONS)
      for (const pose of ['sit', 'walk', 'run', 'sleep'] as const) {
        const plain = petSvg(p.id, { pose });
        const worn = petSvg(p.id, { pose, wear: w }, undefined, w);
        assert.ok(worn.length > plain.length * 0.9 && (p.id === 'bat' && pose === 'sleep' ? true : worn.includes('overflow') || worn.length > plain.length), `${p.id} ${pose} in ${w}`);
      }
  assert.equal(coatColor('#1f140c', 'winter'), '#1f140c', 'dark eyes stay dark');
  // Winter's is Christmas colors: red, with pine green or snowy white, on everyone.
  const hue = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return r > g + 40 && r > b + 40 ? 'red' : g > r + 20 && g > b ? 'green' : r > 200 && g > 200 && b > 190 ? 'white' : 'other';
  };
  for (const p of PETS) {
    const fills = [...petSvg(p.id, { pose: 'sit' }, undefined, 'winter').matchAll(/fill="(#[0-9a-f]{6})"/g)].map((m) => hue(m[1]));
    assert.ok(fills.includes('red') && (fills.includes('green') || fills.includes('white')), `${p.id}: Christmas colors for winter`);
  }
  assert.notEqual(coatColor('#c08552', 'winter'), '#c08552');
  // Every hat stands out from the head it's on (every creature, look and coat, in all its poses), and stays the same
  // colors as it moves: walking, running, sitting and asleep.
  for (const p of PETS)
    for (const wear of SEASONS)
      for (const coat of [undefined, ...SEASONS])
        for (const look of [undefined, LOOKS[p.id]?.id]) {
          const fit = hatFit(p.id, wear, look, coat);
          const what = `${p.id} in ${wear}${coat ? `, ${coat} coat` : ''}${look ? `, ${look}` : ''}`;
          assert.ok(fit.gap >= 100, `${what}: its hat blends in (${Math.round(fit.gap)})`);
          if (coat === 'winter') assert.ok(fit.main.every((c) => Object.values(fit.gold).includes(c)), `${what}: a gold hat in the festive coat`);
          for (const pose of [{ pose: 'sit' }, { pose: 'walk', step: 2 }, { pose: 'run', step: 3 }, { pose: 'stand' }, { pose: 'jump' }] as Pose[]) {
            const svg = petSvg(p.id, { ...pose, wear }, look, coat);
            if (svg.includes('#241c2c')) assert.ok(fit.main.every((c) => svg.includes(`fill="${c}"`)), `${what}: the same hat when it's ${pose.pose}ing`);
          }
        }
  // A coat colors every pose the same way: each of a creature's own colors turns into one color, in every frame (so
  // nothing flickers as it moves: the dragon's spread wings on a wingbeat once turned it the wrong colors for a moment).
  const pixels = (svg: string) => {
    const pix = new Map<string, string>();
    for (const m of svg.matchAll(/fill="(#[0-9a-f]{6})" d="([^"]*)"/g)) for (const q of m[2].matchAll(/M(-?\d+) (-?\d+)h/g)) pix.set(`${q[1]},${q[2]}`, m[1]);
    return pix;
  };
  const frames: Pose[] = [
    { pose: 'sit' }, { pose: 'sleep' }, { pose: 'stand' }, { pose: 'jump' }, { pose: 'reach' }, { pose: 'tuck' }, { pose: 'float' }, { pose: 'chest' },
    ...[0, 1, 2, 3, 4, 5, 6, 7].flatMap((step) => [{ pose: 'walk', step }, { pose: 'run', step }, { pose: 'rise', step }, { pose: 'glide', step, neck: 0, down: 0 }] as Pose[]),
  ];
  for (const p of PETS)
    for (const coat of SEASONS)
      for (const look of [undefined, LOOKS[p.id]?.id]) {
        const turns = new Map<string, string>();
        for (const f of frames) {
          const own = pixels(petSvg(p.id, f, look));
          for (const [at, c] of pixels(petSvg(p.id, f, look, coat))) {
            const was = own.get(at)!;
            assert.equal(turns.get(was) ?? c, c, `${p.id}${look ? ` (${look})` : ''} in the ${coat} coat: ${was} changes color when it's ${f.pose}ing`);
            turns.set(was, c);
          }
        }
      }
  // Every hat stays put on its head as the creature moves: the same distance from its eye in every frame it has eyes
  // open in (the dragon's raised wings on a wingbeat once nudged it back and forth).
  for (const p of PETS) {
    const spots = new Set<string>();
    const { main } = hatFit(p.id, 'winter');
    for (const f of frames) {
      const pix = pixels(petSvg(p.id, { ...f, wear: 'winter' }));
      const plain = pixels(petSvg(p.id, f));
      const shut = pixels(petSvg(p.id, { ...f, eyes: 'blink' }));
      const eye = [...plain].filter(([at, c]) => shut.get(at) !== c).map(([at]) => at.split(',').map(Number));
      const hat = [...pix].filter(([at, c]) => main.includes(c) && plain.get(at) !== c).map(([at]) => at.split(',').map(Number)); // (the hat itself, not its outline)
      if (!eye.length || !hat.length || eye.length > 40) continue;
      const ex = Math.max(...eye.map((e) => e[0])), ey = Math.min(...eye.map((e) => e[1]));
      spots.add(`${Math.min(...hat.map((h) => h[0])) - ex},${Math.max(...hat.map((h) => h[1])) - ey}`);
    }
    assert.ok(spots.size <= 1, `${p.id}: its hat moves about on its head (${[...spots].join(' / ')})`);
  }
  // …and sits on it, not floating above: asleep too (where it goes by its shut eye), most of the hat's brim rests on it.
  for (const p of PETS)
    for (const wear of SEASONS)
      for (const f of [...frames, { pose: 'sleep', step: 1 }, { pose: 'sleep', step: 2 }] as Pose[]) {
        const plain = pixels(petSvg(p.id, f));
        const hat = [...pixels(petSvg(p.id, { ...f, wear }))].filter(([at, c]) => c !== '#241c2c' && plain.get(at) !== c).map(([at]) => at.split(',').map(Number));
        if (!hat.length) continue;
        const brim = Math.max(...hat.map((h) => h[1]));
        const row = hat.filter((h) => h[1] === brim);
        const resting = row.filter(([x, y]) => plain.has(`${x},${y}`) || plain.has(`${x},${y + 1}`)).length;
        assert.ok(resting * 2 >= row.length, `${p.id} ${f.pose}${f.step ?? ''}: its ${wear} hat floats above its head`);
      }
  // Worn, not perched: the near ear stands in front of the hat (some of the beanie's 23 pixels are behind it), and the
  // round top of a small head that isn't an ear, a duck's, is all under it.
  const beanie = (id: PetKind) => {
    const plain = pixels(petSvg(id, { pose: 'sit' }));
    return [...pixels(petSvg(id, { pose: 'sit', wear: 'winter' }))].filter(([at, c]) => c !== '#241c2c' && plain.get(at) !== c).length;
  };
  for (const id of ['fox', 'cat', 'raccoon'] as PetKind[]) assert.ok(beanie(id) < 23, `${id}: its near ear is behind its hat`);
  for (const id of ['duck', 'bird'] as PetKind[]) assert.equal(beanie(id), 23, `${id}: part of its head shows through its hat`);
  console.log('seasons: outfits for everyone, hats that stand out and are worn on their heads, coats the same in every pose, and only while the season lasts');
}
