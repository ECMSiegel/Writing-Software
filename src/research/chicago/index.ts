import type { Source } from "../types";
import type { KindModule } from "./types";
import {bookKind} from "./book";
import {journalKind} from "./journal";
import {websiteKind} from "./website";
import {chapterKind} from "./chapter";
import {thesisKind} from "./thesis";
import {newspaperKind} from "./newspaper";
import {interviewKind} from "./interview";
import {mediaKind} from "./media";
import {reportKind} from "./report";
import {conferenceKind} from "./conference";
import {otherKind} from "./other";
export const kinds: Record<Source["kind"], KindModule> = {
  book: bookKind, journal: journalKind, website: websiteKind, chapter: chapterKind, thesis: thesisKind,
  newspaper: newspaperKind, interview: interviewKind, media: mediaKind, report: reportKind,
  conference: conferenceKind, other: otherKind,
};
