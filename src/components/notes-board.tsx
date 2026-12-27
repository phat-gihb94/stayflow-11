import { addNoteAction, deleteNoteAction, editNoteAction, toggleNoteAction } from "@/app/ops-actions";
import { ActionForm, SubmitButton, TextareaField } from "@/components/action-form";
import { formatDateTime } from "@/lib/dates";
import type { listNotes } from "@/server/notes";

type Notes = Awaited<ReturnType<typeof listNotes>>;
type Note = Notes["open"][number];
const summaryClass = "inline-block cursor-pointer py-1 text-xs font-medium text-primary underline-offset-4 hover:underline";

/** Bảng ghi chú chung: quản lý viết, mọi người dùng app đều đọc được. */
export function NotesBoard({ notes, editable }: { notes: Notes; editable: boolean }) {
  return (
    <section className="mt-7">
      <h2 className="mb-3 font-semibold">Ghi chú chung</h2>
      {editable && (
        <ActionForm action={addNoteAction} resetOnSuccess className="mb-3 rounded-xl border bg-card p-3">
          <TextareaField name="content" label="Ghi chú mới" hint="Ai dùng app cũng đọc được, kể cả người chỉ xem." maxLength={500} rows={2} required />
          <SubmitButton size="sm" className="mt-2">
            Thêm ghi chú
          </SubmitButton>
        </ActionForm>
      )}
      {notes.open.length === 0 ? (
        <p className="text-sm text-muted-foreground">Chưa có ghi chú nào.</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {notes.open.map((n) => (
            <NoteRow key={n.id} note={n} editable={editable} />
          ))}
        </ul>
      )}
      {notes.done.length > 0 && (
        <details className="mt-2">
          <summary className={summaryClass}>Đã xong gần đây ({notes.done.length})</summary>
          <ul className="mt-1 divide-y rounded-xl border bg-card">
            {notes.done.map((n) => (
              <NoteRow key={n.id} note={n} editable={editable} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function NoteRow({ note: n, editable }: { note: Note; editable: boolean }) {
  const done = !!n.doneAt;
  return (
    <li className="p-3 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={done ? "break-words whitespace-pre-wrap text-muted-foreground line-through" : "break-words whitespace-pre-wrap"}>{n.content}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {n.createdBy.fullName}, {formatDateTime(n.createdAt)}
            {n.doneAt && ` · Xong ${formatDateTime(n.doneAt)}${n.doneBy ? `, ${n.doneBy.fullName}` : ""}`}
          </p>
        </div>
        {editable && (
          <ActionForm action={toggleNoteAction} className="shrink-0">
            <input type="hidden" name="id" value={n.id} />
            <input type="hidden" name="done" value={done ? "0" : "1"} />
            <SubmitButton variant="outline" size="sm">
              {done ? "Mở lại" : "Xong"}
            </SubmitButton>
          </ActionForm>
        )}
      </div>
      {editable && (
        <details key={n.version}>
          <summary className={summaryClass}>Sửa hoặc xóa</summary>
          <ActionForm action={editNoteAction} className="pt-2">
            <input type="hidden" name="id" value={n.id} />
            <input type="hidden" name="version" value={n.version} />
            <TextareaField name="content" label="Nội dung" defaultValue={n.content} maxLength={500} rows={2} required />
            <SubmitButton size="sm" className="mt-2">
              Lưu
            </SubmitButton>
          </ActionForm>
          <ActionForm action={deleteNoteAction} confirmText="Xóa ghi chú này?" className="mt-2">
            <input type="hidden" name="id" value={n.id} />
            <SubmitButton variant="outline" size="sm">
              Xóa
            </SubmitButton>
          </ActionForm>
        </details>
      )}
    </li>
  );
}
