import type { ActionState } from "@/server/session";
import { ActionForm, SubmitButton } from "@/components/action-form";

/** Nhắc xóa ảnh giấy tờ đã quá thời hạn giữ. App không tự xóa. */
export function ExpiredPhotos({ people, action }: { people: { id: number; name: React.ReactNode; plainName: string }[]; action: (state: ActionState, data: FormData) => Promise<ActionState> }) {
  if (people.length === 0) return null;
  return (
    <section className="mb-5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
      <h2 className="font-semibold">Ảnh giấy tờ đã quá thời hạn giữ</h2>
      <ul className="mt-2 divide-y divide-amber-200">
        {people.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0 truncate font-medium">{p.name}</span>
            <ActionForm action={action} confirmText={`Xóa ảnh giấy tờ của ${p.plainName}? Bản đã sao lưu trước đó vẫn còn trong bản sao lưu.`}>
              <input type="hidden" name="id" value={p.id} />
              <SubmitButton variant="outline" size="sm">
                Xóa ảnh
              </SubmitButton>
            </ActionForm>
          </li>
        ))}
      </ul>
    </section>
  );
}
