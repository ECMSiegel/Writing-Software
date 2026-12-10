import { describe, expect, it } from "vitest";
import { entry, newProject, validateProject } from "./model";
import { goalStatus, manuscriptWords, goalDate, goalBaselineKey, chooseBaseline } from "./goals";

function project() {
  const p = newProject("Goals");
  const section = { ...p.entries[0], text: "one two three four five" };
  const fragment = { ...entry("fragment", "Saved"), text: "six seven eight" };
  return { ...p, entries: [section, fragment] };
}

describe("writing goals", () => {
  it("counts manuscript sections only, not fragments", () => {
    expect(manuscriptWords(project())).toBe(5);
  });
  it("daily progress never goes negative after deleting text", () => {
    expect(goalStatus({ ...project(), goals: { dailyWords: 10 } }, "2026-10-18", 8).daily)
      .toEqual({ done: 0, target: 10 });
  });
  it("days left counts today and per-day need rounds up", () => {
    const p = { ...project(), goals: { totalWords: 10, deadline: "2026-10-20" } };
    expect(goalStatus(p, "2026-10-18", 0)).toEqual({
      total: { done: 5, target: 10 }, daysLeft: 3, perDayNeeded: 2,
    });
    expect(goalStatus(p, "2026-10-20", 0).daysLeft).toBe(1);
  });
  it("a past deadline reports zero days left and no per-day figure", () => {
    const result = goalStatus({ ...project(), goals: { totalWords: 10, deadline: "2026-10-17" } }, "2026-10-18", 0);
    expect(result.daysLeft).toBe(0);
    expect(result.perDayNeeded).toBeUndefined();
  });
  it("a total goal already met reports no negative per-day figure", () => {
    const result = goalStatus({ ...project(), goals: { totalWords: 1, deadline: "2026-10-20" } }, "2026-10-18", 0);
    expect(result.total).toEqual({ done: 5, target: 1 });
    expect(result.perDayNeeded).toBeUndefined();
  });
});


describe("explicit goal scope", () => {
  it("includes fragments only when selected", () => {
    const p = { ...project(), goals: { totalWords: 20, dailyWords: 10, scope: "manuscript-and-fragments" as const } };
    expect(goalStatus(p, "2026-10-22", 6)).toEqual({total:{done:8,target:20},daily:{done:2,target:10}});
  });
  it("keeps old projects on manuscript scope", () => {
    expect(goalStatus({...project(),goals:{totalWords:20}},"2026-10-22",0).total?.done).toBe(5);
  });
});


describe("goal calendar and baseline identity", () => {
  it("uses explicit UTC or local dates through DST boundaries", () => {
    const date = new Date("2026-11-01T03:30:00Z");
    expect(goalDate(date,"utc","America/New_York")).toBe("2026-11-01");
    expect(goalDate(date,"local","America/New_York")).toBe("2026-10-31");
    expect(goalDate(new Date("2026-11-01T06:30:00Z"),"local","America/New_York")).toBe("2026-11-01");
    expect(goalDate(date,"local","Asia/Tokyo")).toBe("2026-11-01");
  });
  it("retains legacy local baseline keys and separates opt-in modes", () => {
    const p=project();
    const legacy=`personal-word.goal-baseline.${p.id}`;
    expect(goalBaselineKey(p)).toBe(legacy);
    expect(goalBaselineKey({...p,goals:{scope:"manuscript",dayMode:"local"}})).toBe(legacy);
    expect(goalBaselineKey({...p,goals:{dayMode:"utc"}})).toBe(legacy+".manuscript.utc");
    expect(goalBaselineKey({...p,goals:{scope:"manuscript-and-fragments"}})).toBe(legacy+".manuscript-and-fragments.local");
  });
});


it("validates opt-in goal enums without losing old project defaults", () => {
  const p=project();
  expect(()=>validateProject({...p,goals:{scope:"manuscript-and-fragments",dayMode:"utc"}})).not.toThrow();
  expect(()=>validateProject({...p,goals:{scope:"everything"} as any})).toThrow(/scope/i);
  expect(()=>validateProject({...p,goals:{dayMode:"solar"} as any})).toThrow(/day mode/i);
});

describe("chooseBaseline", () => {
  const base = {
    saved: { date: "2026-10-18", words: 40, timeZone: "America/New_York" },
    projectId: "p1", context: "a", previous: { projectId: "p1", context: "a" },
    dayMode: "local" as const, zone: "America/New_York", day: "2026-10-18", currentWords: 100,
  };
  const fresh = { date: "2026-10-18", words: 100 };
  it("keeps the saved words when saved today and the profile is unchanged", () => {
    expect(chooseBaseline(base)).toEqual({ date: "2026-10-18", words: 40 });
  });
  it("starts fresh when saved on another day", () => {
    expect(chooseBaseline({ ...base, saved: { ...base.saved, date: "2026-10-17" } })).toEqual(fresh);
  });
  it("starts fresh when nothing was saved", () => {
    expect(chooseBaseline({ ...base, saved: null })).toEqual(fresh);
    expect(chooseBaseline({ ...base, saved: undefined })).toEqual(fresh);
  });
  it("resets when the context changes inside the same project", () => {
    expect(chooseBaseline({ ...base, context: "b" })).toEqual(fresh);
  });
  it("keeps when the context differs but the previous project was another one", () => {
    expect(chooseBaseline({ ...base, context: "b", previous: { projectId: "p0", context: "a" } })).toEqual({ date: "2026-10-18", words: 40 });
  });
  it("a null previous never counts as a changed profile", () => {
    expect(chooseBaseline({ ...base, previous: null })).toEqual({ date: "2026-10-18", words: 40 });
  });
  it("resets for a different zone in local mode", () => {
    expect(chooseBaseline({ ...base, zone: "Asia/Tokyo" })).toEqual(fresh);
  });
  it("keeps when the saved zone is missing", () => {
    expect(chooseBaseline({ ...base, saved: { date: "2026-10-18", words: 40 }, zone: "Asia/Tokyo" })).toEqual({ date: "2026-10-18", words: 40 });
  });
  it("ignores a differing zone in utc mode", () => {
    expect(chooseBaseline({ ...base, dayMode: "utc", zone: "Asia/Tokyo" })).toEqual({ date: "2026-10-18", words: 40 });
  });
  it("resets for negative, fractional or non-number words", () => {
    for (const words of [-1, 1.5, NaN, "40" as unknown as number])
      expect(chooseBaseline({ ...base, saved: { ...base.saved, words } })).toEqual(fresh);
  });
  it("keeps a saved zero", () => {
    expect(chooseBaseline({ ...base, saved: { ...base.saved, words: 0 } })).toEqual({ date: "2026-10-18", words: 0 });
  });
});
