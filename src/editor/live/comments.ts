import { CommentHighlights } from "../../comments/commentHighlights";
import type { LivePart } from "./index";

export const part: LivePart = { build: (ports) => CommentHighlights.configure({ ports }) };
