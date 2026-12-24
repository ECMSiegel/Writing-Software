import { CommentHighlights } from "../../comments/commentHighlights";
import type { LivePart } from "./index";

export const part: LivePart = { order: 0, build: (ports) => CommentHighlights.configure({ ports }) };
