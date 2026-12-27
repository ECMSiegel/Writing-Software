import { useLayoutEffect, useRef } from "react";
import { FoldSection } from "../components/FoldSection";
import type { Annotation } from "../model";
import { chooses, CommentBody, commentName, type CommentActions } from "./CommentCard";
import { editOf, setDeletedOpen, useCommentView } from "./commentViewStore";

function Row({ comment, chosen, typed, act }: { comment: Annotation; chosen: boolean; typed?: string | null; act: CommentActions }) {
  const row = useRef<HTMLElement>(null);
  const { deletedOpen } = useCommentView();
  useLayoutEffect(() => {
    if (chosen && deletedOpen) row.current!.scrollIntoView({ block: "nearest" });
  }, [chosen, deletedOpen]);
  return (
    <article ref={row} className={"stack gap-2 comment-row" + (comment.resolved ? " is-done" : "")} aria-label={commentName(comment.quote)} {...chooses(comment.id, chosen, act)}>
      <CommentBody
        id={comment.id} mode={typed === undefined ? "view" : "edit"} text={typed ?? comment.text} createdAt={comment.createdAt}
        resolved={comment.resolved} quote={comment.quote} chosen={chosen} attach act={act}
      />
    </article>
  );
}

/** The one place of every comment whose section was deleted (K8.4), the same in every mode. */
export function DeletedComments({ comments, act }: { comments: Annotation[]; act: CommentActions }) {
  const { selectedId, deletedOpen, edits } = useCommentView();
  return (
    <section className="panel comment-card">
      <FoldSection id="comments-deleted" title={`From deleted sections (${comments.length})`} open={deletedOpen} onOpenChange={setDeletedOpen}>
        <div className="stack gap-2">
          {comments.map((comment, i) => [
            i > 0 && <div key={comment.id + " rule"} className="menu-rule" />,
            <Row key={comment.id} comment={comment} chosen={comment.id === selectedId} typed={editOf(edits, comment.id)} act={act} />,
          ])}
        </div>
      </FoldSection>
    </section>
  );
}
