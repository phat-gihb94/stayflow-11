import { ISSUE_PLACES } from "@/lib/issue-places";

/** Danh sách gợi ý cho ô Nơi cấp, dùng với `list="noi-cap"`. Vẫn gõ được nơi khác. */
export const IssuePlaces = () => (
  <datalist id="noi-cap">
    {ISSUE_PLACES.map((name) => (
      <option key={name} value={name} />
    ))}
  </datalist>
);
